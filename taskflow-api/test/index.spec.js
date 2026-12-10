// Автотести контракту D1 CRUD API (15 контрольних сценаріїв + додаткові завдання)
import { SELF, env } from 'cloudflare:test'
import { describe, it, expect, beforeAll } from 'vitest'

const BASE = 'http://localhost:8787/api'
const ORIGIN = 'http://localhost:5173'
const json = { 'Content-Type': 'application/json' }

async function call(path, init = {}) {
  const response = await SELF.fetch(`${BASE}${path}`, init)
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
}
const send = (method, path, data) => call(path, { method, headers: json, body: JSON.stringify(data) })

describe('Контрольні сценарії практичної № 10', () => {
  let projectId
  let taskId

  it('1. GET /health → 200, database: connected', async () => {
    const r = await call('/health')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ status: 'ok', database: 'connected' })
  })

  it('2. POST /projects → 201, UUID', async () => {
    const r = await send('POST', '/projects', { name: 'TaskFlow Lab 10', description: 'D1 practice' })
    expect(r.status).toBe(201)
    expect(r.body.data.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(r.body.data.createdAt).toMatch(/Z$/)
    projectId = r.body.data.id
  })

  it('3. GET /projects/:id → 200', async () => {
    const r = await call(`/projects/${projectId}`)
    expect(r.status).toBe(200)
    expect(r.body.data.name).toBe('TaskFlow Lab 10')
  })

  it('4. POST /tasks з projectId → 201', async () => {
    const r = await send('POST', '/tasks', {
      title: 'Implement CRUD', description: 'Test D1 persistence', status: 'todo', priority: 'high', projectId,
    })
    expect(r.status).toBe(201)
    expect(r.body.data.projectId).toBe(projectId)
    taskId = r.body.data.id
  })

  it('5. PUT /tasks/:id зі status: done → 200', async () => {
    const r = await send('PUT', `/tasks/${taskId}`, {
      title: 'Implement CRUD', description: 'Test D1 persistence', status: 'done', priority: 'high', projectId,
    })
    expect(r.status).toBe(200)
    expect(r.body.data.status).toBe('done')
    expect(r.body.data.updatedAt >= r.body.data.createdAt).toBe(true)
  })

  it('6. Запис є в таблиці D1 (SQL)', async () => {
    const row = await env.DB.prepare('SELECT status FROM tasks WHERE id = ?').bind(taskId).first()
    expect(row.status).toBe('done')
  })

  it('7. POST /tasks з title " " → 400', async () => {
    const r = await send('POST', '/tasks', { title: ' ' })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('title: invalid length')
  })

  it('8. POST /tasks зі status: invalid → 400', async () => {
    const r = await send('POST', '/tasks', { title: 'X', status: 'invalid' })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('Invalid status')
  })

  it('9. POST /tasks з неіснуючим projectId → 400', async () => {
    const r = await send('POST', '/tasks', { title: 'X', projectId: 'missing' })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('Project not found')
  })

  it('10. GET /tasks/nonexistent → 404', async () => {
    expect((await call('/tasks/nonexistent')).status).toBe(404)
  })

  it('11–12. DELETE /projects/:id → 204, завдання залишилося з projectId = null', async () => {
    const del = await call(`/projects/${projectId}`, { method: 'DELETE' })
    expect(del.status).toBe(204)
    expect(del.body).toBeNull()
    const r = await call(`/tasks/${taskId}`)
    expect(r.status).toBe(200)
    expect(r.body.data.projectId).toBeNull()
  })

  it('13. DELETE /tasks/:id → 204, далі GET → 404', async () => {
    expect((await call(`/tasks/${taskId}`, { method: 'DELETE' })).status).toBe(204)
    expect((await call(`/tasks/${taskId}`)).status).toBe(404)
  })

  it('14. OPTIONS /tasks з Origin localhost:5173 → 204 + CORS', async () => {
    const r = await call('/tasks', { method: 'OPTIONS', headers: { Origin: ORIGIN } })
    expect(r.status).toBe(204)
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(r.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
  })
})

describe('Помилки протоколу', () => {
  it('415 без Content-Type: application/json', async () => {
    const r = await call('/tasks', { method: 'POST', body: '{"title":"X"}' })
    expect(r.status).toBe(415)
  })
  it('400 Invalid JSON', async () => {
    const r = await call('/tasks', { method: 'POST', headers: json, body: '{"title": ' })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('Invalid JSON')
  })
  it('404 при видаленні неіснуючого запису', async () => {
    expect((await call('/projects/nope', { method: 'DELETE' })).status).toBe(404)
  })
  it('404 при PUT неіснуючого запису', async () => {
    expect((await send('PUT', '/projects/nope', { name: 'X' })).status).toBe(404)
  })
  it('405 для PUT на колекцію', async () => {
    expect((await send('PUT', '/tasks', { title: 'X' })).status).toBe(405)
  })
  it('403 для чужого Origin', async () => {
    expect((await call('/tasks', { headers: { Origin: 'http://evil.example' } })).status).toBe(403)
  })
  it('404 для невідомого маршруту', async () => {
    expect((await call('/unknown')).status).toBe(404)
  })
  it('SQL-ін’єкція в назві зберігається як текст', async () => {
    const title = "x'); DROP TABLE tasks; --"
    const r = await send('POST', '/tasks', { title })
    expect(r.status).toBe(201)
    expect(r.body.data.title).toBe(title)
    expect((await call('/tasks')).status).toBe(200)
  })
})

describe('Додаткові завдання', () => {
  beforeAll(async () => {
    await env.DB.prepare('DELETE FROM tasks').run()
    for (const [title, status] of [['Alpha 100%', 'todo'], ['Beta report', 'done'], ['Gamma report', 'done'], ['Delta', 'in_progress']]) {
      await send('POST', '/tasks', { title, status })
    }
  })
  it('1. ?status=done → WHERE status = ?', async () => {
    const r = await call('/tasks?status=done')
    expect(r.body.data).toHaveLength(2)
    expect((await call('/tasks?status=archived')).status).toBe(400)
  })
  it('2. ?q= → параметризований LIKE з екрануванням', async () => {
    expect((await call('/tasks?q=report')).body.data).toHaveLength(2)
    expect((await call('/tasks?q=100%25')).body.data).toHaveLength(1)
    expect((await call('/tasks?q=%25')).body.data).toHaveLength(1)
  })
  it('3. dueDate: збереження і валідація', async () => {
    const ok = await send('POST', '/tasks', { title: 'With deadline', dueDate: '2026-12-31' })
    expect(ok.status).toBe(201)
    expect(ok.body.data.dueDate).toBe('2026-12-31')
    expect((await send('POST', '/tasks', { title: 'Bad', dueDate: '2026-02-30' })).status).toBe(400)
    expect((await send('POST', '/tasks', { title: 'Bad', dueDate: '31.12.2026' })).status).toBe(400)
    await call(`/tasks/${ok.body.data.id}`, { method: 'DELETE' })
  })
  it('4. GET /api/statistics → GROUP BY status', async () => {
    const r = await call('/statistics')
    expect(r.status).toBe(200)
    expect(r.body.data.byStatus).toEqual({ todo: 1, in_progress: 1, done: 2 })
    expect(r.body.data.total).toBe(4)
  })
  it('5. limit / offset з перевіркою меж', async () => {
    const r = await call('/tasks?limit=2&offset=1')
    expect(r.body.data).toHaveLength(2)
    expect(r.body.total).toBe(4)
    for (const q of ['limit=0', 'limit=101', 'limit=-1', 'offset=-1', 'limit=abc']) {
      expect((await call(`/tasks?${q}`)).status).toBe(400)
    }
  })
})
