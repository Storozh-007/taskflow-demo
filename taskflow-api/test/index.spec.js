// Автоматична перевірка контракту навчального API (12 сценаріїв розділу 6 + додаткові завдання)
import { SELF } from 'cloudflare:test'
import { describe, it, expect } from 'vitest'

const BASE = 'http://localhost:8787'
const ORIGIN = 'http://localhost:5173'

async function call(path, init) {
  const response = await SELF.fetch(`${BASE}${path}`, init)
  const text = await response.text()
  return { response, body: text ? JSON.parse(text) : null }
}

function post(path, body) {
  return call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
}

describe('Базові сценарії практичної № 9', () => {
  it('1. GET /api/health → 200, status = ok', async () => {
    const { response, body } = await call('/api/health')
    expect(response.status).toBe(200)
    expect(body).toEqual({ status: 'ok', service: 'taskflow-api' })
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('2. GET /api/tasks → 200, total = 3', async () => {
    const { response, body } = await call('/api/tasks')
    expect(response.status).toBe(200)
    expect(body.total).toBe(3)
    expect(body.data).toHaveLength(3)
  })

  it('3. GET /api/tasks?status=done → total = 1', async () => {
    const { body } = await call('/api/tasks?status=done')
    expect(body.total).toBe(1)
  })

  it('4. GET /api/tasks?q=kanban → total = 1', async () => {
    const { body } = await call('/api/tasks?q=kanban')
    expect(body.total).toBe(1)
    expect(body.data[0].id).toBe(2)
  })

  it('5. GET /api/tasks/1 → id = 1', async () => {
    const { response, body } = await call('/api/tasks/1')
    expect(response.status).toBe(200)
    expect(body.data.id).toBe(1)
  })

  it('6. GET /api/tasks/999 → 404', async () => {
    const { response, body } = await call('/api/tasks/999')
    expect(response.status).toBe(404)
    expect(body.error).toBe('Not Found')
  })

  it('7. GET /api/tasks?status=invalid → 422', async () => {
    const { response, body } = await call('/api/tasks?status=invalid')
    expect(response.status).toBe(422)
    expect(body.fields.status).toBeTruthy()
  })

  it('8. POST /api/tasks/validate (коректні дані) → 200, valid = true', async () => {
    const { response, body } = await post('/api/tasks/validate', JSON.stringify({
      title: '  Підготувати практичну роботу ', description: 'Перевірити маршрути API',
      status: 'todo', priority: 'high',
    }))
    expect(response.status).toBe(200)
    expect(body.valid).toBe(true)
    expect(body.normalized.title).toBe('Підготувати практичну роботу')
  })

  it('9. POST /api/tasks/validate (порожня назва) → 422, fields.title', async () => {
    const { response, body } = await post('/api/tasks/validate', JSON.stringify({ title: '   ' }))
    expect(response.status).toBe(422)
    expect(body.fields.title).toBeTruthy()
  })

  it('10. POST /api/tasks/validate (некоректний JSON) → 400', async () => {
    const { response, body } = await post('/api/tasks/validate', '{"title": ')
    expect(response.status).toBe(400)
    expect(body.error).toBe('Bad Request')
  })

  it('11. DELETE /api/tasks → 405 + Allow', async () => {
    const { response } = await call('/api/tasks', { method: 'DELETE' })
    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET, OPTIONS')
  })

  it('12. OPTIONS з дозволеним Origin → 204 + CORS', async () => {
    const response = await SELF.fetch(`${BASE}/api/tasks/validate`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' },
    })
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  })

  it('OPTIONS з чужим Origin → 403 без Allow-Origin', async () => {
    const response = await SELF.fetch(`${BASE}/api/tasks`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://evil.example' },
    })
    expect(response.status).toBe(403)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})

describe('Граничні випадки (крок 11)', () => {
  it('назва 121 символ → 422', async () => {
    const { response, body } = await post('/api/tasks/validate', JSON.stringify({ title: 'a'.repeat(121) }))
    expect(response.status).toBe(422)
    expect(body.fields.title).toBeTruthy()
  })
  it('назва рівно 120 символів → 200', async () => {
    const { response } = await post('/api/tasks/validate', JSON.stringify({ title: 'a'.repeat(120) }))
    expect(response.status).toBe(200)
  })
  it('опис 501 символ → 422', async () => {
    const { response, body } = await post('/api/tasks/validate', JSON.stringify({ title: 'Ок', description: 'b'.repeat(501) }))
    expect(response.status).toBe(422)
    expect(body.fields.description).toBeTruthy()
  })
  it('невідомий статус і пріоритет → 422 з двома полями', async () => {
    const { response, body } = await post('/api/tasks/validate', JSON.stringify({ title: 'Ок', status: 'archived', priority: 'urgent' }))
    expect(response.status).toBe(422)
    expect(Object.keys(body.fields).sort()).toEqual(['priority', 'status'])
  })
  it('JSON-масив замість об’єкта → 400', async () => {
    const { response } = await post('/api/tasks/validate', '[]')
    expect(response.status).toBe(400)
  })
  it('невідомий маршрут → 404', async () => {
    const { response, body } = await call('/api/unknown')
    expect(response.status).toBe(404)
    expect(body.message).toBe('Маршрут не знайдено.')
  })
  it('GET /api/tasks/validate → 405', async () => {
    const { response } = await call('/api/tasks/validate')
    expect(response.status).toBe(405)
  })
})

describe('Додаткові завдання', () => {
  it('1. ?priority=high → 1 завдання; ?priority=urgent → 422', async () => {
    const ok = await call('/api/tasks?priority=high')
    expect(ok.body.total).toBe(1)
    const bad = await call('/api/tasks?priority=urgent')
    expect(bad.response.status).toBe(422)
    expect(bad.body.fields.priority).toBeTruthy()
  })
  it('2. limit / offset', async () => {
    const page = await call('/api/tasks?limit=2&offset=1')
    expect(page.body.data.map((t) => t.id)).toEqual([2, 3])
    expect(page.body.total).toBe(3)
    for (const q of ['limit=-1', 'limit=0', 'limit=abc', 'offset=-5', 'limit=101']) {
      const bad = await call(`/api/tasks?${q}`)
      expect(bad.response.status).toBe(422)
    }
  })
  it('3. GET /api/stats', async () => {
    const { response, body } = await call('/api/stats')
    expect(response.status).toBe(200)
    expect(body.data).toEqual({ total: 3, byStatus: { todo: 1, progress: 1, done: 1 } })
  })
})
