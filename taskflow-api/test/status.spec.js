// Практична № 12: версія статусу в D1 і PATCH /api/tasks/:id/status.
// Окрема in-memory D1 з міграціями 0001–0005, як і в auth.spec.js.
import { SELF, env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'

const BASE = 'http://localhost:8787/api'
const PASS = 'Lab-only-pass-2026!'
let tokenA, tokenB

async function call(method, path, token, data) {
  const response = await SELF.fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  })
  return { status: response.status, body: await response.json() }
}
const register = async email =>
  (await call('POST', '/auth/register', null, { email, password: PASS })).body.token
const create = async (over = {}) =>
  (await call('POST', '/tasks', tokenA, { title: 'Перевірити мобільну версію', ...over })).body
const patch = (id, status, version, token = tokenA) =>
  call('PATCH', `/tasks/${id}/status`, token, { status, version })
const read = async id => (await call('GET', `/tasks/${id}`, tokenA)).body

beforeAll(async () => {
  tokenA = await register('board-a@example.test')
  tokenB = await register('board-b@example.test')
})

describe('Версія статусу в D1', () => {
  it('нова картка має status_version = 0', async () => {
    expect((await create()).status_version).toBe(0)
  })

  it('стовпець NOT NULL DEFAULT 0, тому 0 отримують і записи, створені до міграції', async () => {
    const column = (await env.DB.prepare('PRAGMA table_info(tasks)').all()).results
      .find(row => row.name === 'status_version')
    expect(column).toMatchObject({ type: 'INTEGER', notnull: 1, dflt_value: '0' })
  })

  it('форма (PUT): зміна опису версію не чіпає, зміна статусу збільшує на 1', async () => {
    const task = await create()
    await call('PUT', `/tasks/${task.id}`, tokenA, { ...task, description: 'Новий опис' })
    expect((await read(task.id)).status_version).toBe(0)

    const saved = await call('PUT', `/tasks/${task.id}`, tokenA, { ...task, status: 'done' })
    // RETURNING виконується до тригера, тому версію читаємо окремим GET
    expect(saved.body).toMatchObject({ status: 'done', status_version: 0 })
    expect(await read(task.id)).toMatchObject({ status: 'done', status_version: 1 })
  })
})

describe('PATCH /api/tasks/:id/status', () => {
  it('власна картка з тією самою версією: 200, версія +1, решта полів без змін', async () => {
    const task = await create({ description: 'Опис', priority: 'high' })
    expect(await patch(task.id, 'in_progress', 0)).toEqual({ status: 200, body: { ok: true } })
    const after = await read(task.id)
    expect(after).toMatchObject({ status: 'in_progress', status_version: 1, description: 'Опис', priority: 'high' })
    expect(after.updatedAt >= task.updatedAt).toBe(true)
  })

  it('повтор того самого запиту зі старою версією: 200, лічильник той самий', async () => {
    const task = await create()
    await patch(task.id, 'in_progress', 0)
    expect((await patch(task.id, 'in_progress', 0)).status).toBe(200)
    expect((await read(task.id)).status_version).toBe(1)
  })

  it('застаріла версія та інший статус: 409, сервер зберігає поточний стан', async () => {
    const task = await create()
    await patch(task.id, 'in_progress', 0)
    const stale = await patch(task.id, 'done', 0)
    expect(stale).toEqual({ status: 409, body: { error: 'Status changed on the server' } })
    expect(await read(task.id)).toMatchObject({ status: 'in_progress', status_version: 1 })
  })

  it('два одночасні запити з однією версією: рівно один 200 і один 409', async () => {
    const task = await create()
    const codes = (await Promise.all([
      patch(task.id, 'in_progress', 0), patch(task.id, 'done', 0),
    ])).map(r => r.status).sort()
    expect(codes).toEqual([200, 409])
    expect((await read(task.id)).status_version).toBe(1)
  })

  it('чужа картка: 404, запис власника не змінюється', async () => {
    const task = await create()
    expect((await patch(task.id, 'done', 0, tokenB)).status).toBe(404)
    expect(await read(task.id)).toMatchObject({ status: 'todo', status_version: 0 })
  })

  it('видалена картка: 404', async () => {
    const task = await create()
    await call('DELETE', `/tasks/${task.id}`, tokenA)
    expect(await patch(task.id, 'done', 0)).toEqual({ status: 404, body: { error: 'Task not found' } })
  })

  it('без сесії 401, інший метод 405, некоректні дані 400', async () => {
    const task = await create()
    expect((await patch(task.id, 'done', 0, null)).status).toBe(401)
    expect((await call('GET', `/tasks/${task.id}/status`, tokenA)).status).toBe(405)
    for (const [status, version] of [['closed', 0], ['done', -1], ['done', 1.5], ['done', '0'], ['done', undefined]]) {
      expect((await patch(task.id, status, version)).status).toBe(400)
    }
    expect(await read(task.id)).toMatchObject({ status: 'todo', status_version: 0 })
  })
})
