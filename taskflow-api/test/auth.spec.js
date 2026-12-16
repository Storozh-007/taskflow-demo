// Практична № 11: автотести автентифікації, авторизації та ізоляції записів.
// Запускаються в локальному workerd з окремою in-memory D1 (міграції 0001–0004).
import { SELF, env } from 'cloudflare:test'
import { describe, it, expect } from 'vitest'

const BASE = 'http://localhost:8787/api'
const PASS = 'Lab-only-pass-2026!'
const A = 'test-a@example.test'
const B = 'test-b@example.test'

async function call(method, path, { token, data, headers = {} } = {}) {
  const response = await SELF.fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  })
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
}
const task = (over = {}) => ({ title: 'Task A', description: 'Lab', status: 'todo', priority: 'medium', projectId: null, ...over })

describe('Таблиця перевірок 1–17 (розділ 14)', () => {
  let tokenA, tokenB, projectA, taskA

  it('1. POST /auth/register, новий email → 201', async () => {
    const r = await call('POST', '/auth/register', { data: { email: A, password: PASS } })
    expect(r.status).toBe(201)
    expect(r.body.token).toMatch(/^[a-f0-9]{64}$/)
    expect(r.body.user.email).toBe(A)
    expect(r.body.user).not.toHaveProperty('password_hash')
  })

  it('2. Повторна реєстрація того ж email (інший регістр) → 409', async () => {
    const r = await call('POST', '/auth/register', { data: { email: 'Test-A@Example.test', password: PASS } })
    expect(r.status).toBe(409)
  })

  it('3. POST /auth/login, неправильний пароль → 401', async () => {
    const r = await call('POST', '/auth/login', { data: { email: A, password: 'wrong-password-123' } })
    expect(r.status).toBe(401)
    expect(r.body.error).toBe('Invalid credentials')
  })

  it('4. POST /auth/login, правильний пароль → 200, token', async () => {
    const r = await call('POST', '/auth/login', { data: { email: A, password: PASS } })
    expect(r.status).toBe(200)
    expect(r.body.token).toMatch(/^[a-f0-9]{64}$/)
    tokenA = r.body.token
    const b = await call('POST', '/auth/register', { data: { email: B, password: PASS } })
    expect(b.status).toBe(201)
    tokenB = b.body.token
  })

  it('5. GET /tasks без токена → 401', async () => {
    expect((await call('GET', '/tasks')).status).toBe(401)
  })

  it('6. GET /auth/me з tokenA → 200, email A', async () => {
    const r = await call('GET', '/auth/me', { token: tokenA })
    expect(r.status).toBe(200)
    expect(r.body.email).toBe(A)
  })

  it('7. POST /projects і /tasks з tokenA → 201', async () => {
    const p = await call('POST', '/projects', { token: tokenA, data: { name: 'Project A' } })
    expect(p.status).toBe(201)
    projectA = p.body.id
    const t = await call('POST', '/tasks', { token: tokenA, data: task({ projectId: projectA }) })
    expect(t.status).toBe(201)
    expect(t.body.projectId).toBe(projectA)
    taskA = t.body.id
  })

  it('8. GET /tasks з tokenB → немає записів A', async () => {
    const r = await call('GET', '/tasks', { token: tokenB })
    expect(r.status).toBe(200)
    expect(r.body).toEqual([])
    expect((await call('GET', '/projects', { token: tokenB })).body).toEqual([])
  })

  it('9. GET /tasks/{idA} з tokenB → 404', async () => {
    expect((await call('GET', `/tasks/${taskA}`, { token: tokenB })).status).toBe(404)
  })

  it('10. PUT /tasks/{idA} з tokenB → 404', async () => {
    expect((await call('PUT', `/tasks/${taskA}`, { token: tokenB, data: task({ title: 'hacked' }) })).status).toBe(404)
  })

  it('11. DELETE /tasks/{idA} з tokenB → 404', async () => {
    expect((await call('DELETE', `/tasks/${taskA}`, { token: tokenB })).status).toBe(404)
    const row = await env.DB.prepare('SELECT title FROM tasks WHERE id = ?').bind(taskA).first()
    expect(row.title).toBe('Task A')
  })

  it('12. POST /tasks з чужим projectId → 404', async () => {
    const r = await call('POST', '/tasks', { token: tokenB, data: task({ projectId: projectA }) })
    expect(r.status).toBe(404)
  })

  it('13. PUT /tasks/{idA} з tokenA → 200', async () => {
    const r = await call('PUT', `/tasks/${taskA}`, { token: tokenA, data: task({ priority: 'high', status: 'in_progress', projectId: projectA }) })
    expect(r.status).toBe(200)
    expect(r.body.priority).toBe('high')
  })

  it('14. DELETE /projects/{idA} із завданням → 409', async () => {
    expect((await call('DELETE', `/projects/${projectA}`, { token: tokenA })).status).toBe(409)
  })

  it('15. POST /auth/logout з tokenA → 200', async () => {
    const r = await call('POST', '/auth/logout', { token: tokenA })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ ok: true })
  })

  it('16. GET /auth/me зі старим tokenA → 401', async () => {
    expect((await call('GET', '/auth/me', { token: tokenA })).status).toBe(401)
  })

  it('17. GET /tasks з вигаданим токеном → 401', async () => {
    expect((await call('GET', '/tasks', { token: 'f'.repeat(64) })).status).toBe(401)
    expect((await call('GET', '/tasks', { token: 'not-a-token' })).status).toBe(401)
  })
})

describe('Зберігання секретів', () => {
  it('пароль — scrypt-ключ із сіллю; однакові паролі дають різні хеші', async () => {
    const { results } = await env.DB.prepare('SELECT password_hash, salt FROM users').all()
    expect(results.length).toBeGreaterThanOrEqual(2)
    for (const u of results) {
      expect(u.password_hash).toMatch(/^[a-f0-9]{64}$/)
      expect(u.salt).toMatch(/^[a-f0-9]{32}$/)
      expect(u.password_hash).not.toContain(PASS)
    }
    expect(results[0].password_hash).not.toBe(results[1].password_hash)
  })

  it('у sessions зберігається лише SHA-256 токена', async () => {
    const login = await call('POST', '/auth/login', { data: { email: B, password: PASS } })
    const row = await env.DB.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').bind(login.body.token).first()
    expect(row).toBeNull()
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(login.body.token))
    const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
    expect(await env.DB.prepare('SELECT 1 AS ok FROM sessions WHERE token_hash = ?').bind(hex).first()).toEqual({ ok: 1 })
  })

  it('відповіді API мають Cache-Control: no-store', async () => {
    const r = await call('GET', '/health')
    expect(r.headers.get('Cache-Control')).toBe('no-store')
  })

  it('400 для некоректного email / короткого пароля, 415 без JSON', async () => {
    expect((await call('POST', '/auth/register', { data: { email: 'bad', password: PASS } })).status).toBe(400)
    expect((await call('POST', '/auth/register', { data: { email: 'c@example.test', password: 'short' } })).status).toBe(400)
    const r = await SELF.fetch(`${BASE}/auth/login`, { method: 'POST', body: 'x' })
    expect(r.status).toBe(415)
  })
})

describe('Додаткові завдання', () => {
  it('Дод. 3: owner_id у JSON клієнта ігнорується — запис не передається іншому користувачу', async () => {
    const victim = await call('POST', '/auth/register', { data: { email: 'victim@example.test', password: PASS } })
    const attacker = await call('POST', '/auth/register', { data: { email: 'attacker@example.test', password: PASS } })
    const victimId = victim.body.user.id
    const created = await call('POST', '/tasks', {
      token: attacker.body.token, data: task({ title: 'Injected', owner_id: victimId, ownerId: victimId }),
    })
    expect(created.status).toBe(201)
    expect(created.body.owner_id).toBe(attacker.body.user.id)
    // PUT з owner_id також не змінює власника
    const updated = await call('PUT', `/tasks/${created.body.id}`, {
      token: attacker.body.token, data: task({ title: 'Injected 2', owner_id: victimId }),
    })
    expect(updated.body.owner_id).toBe(attacker.body.user.id)
    expect((await call('GET', '/tasks', { token: victim.body.token })).body).toEqual([])
  })

  it('Дод. 2: після 5 невдалих спроб вхід блокується (429 + Retry-After), інша IP не заблокована', async () => {
    const email = 'limit@example.test'
    await call('POST', '/auth/register', { data: { email, password: PASS } })
    const ip = { 'CF-Connecting-IP': '203.0.113.7' }
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/auth/login', { data: { email, password: 'wrong-password-123' }, headers: ip })
      expect(r.status).toBe(401)
    }
    const locked = await call('POST', '/auth/login', { data: { email, password: PASS }, headers: ip })
    expect(locked.status).toBe(429)
    expect(Number(locked.headers.get('Retry-After'))).toBeGreaterThan(800)
    const other = await call('POST', '/auth/login', { data: { email, password: PASS }, headers: { 'CF-Connecting-IP': '198.51.100.9' } })
    expect(other.status).toBe(200)
  })

  it('Дод. 1: прострочена сесія → 401; /auth/me повертає expiresAt', async () => {
    const r = await call('POST', '/auth/login', { data: { email: B, password: PASS } })
    const me = await call('GET', '/auth/me', { token: r.body.token })
    expect(me.body.expiresAt - Math.floor(Date.now() / 1000)).toBeGreaterThan(8 * 3600 - 60)
    await env.DB.prepare('UPDATE sessions SET expires_at = 0').run()
    expect((await call('GET', '/auth/me', { token: r.body.token })).status).toBe(401)
  })

  it('Старі записи (owner_id = NULL) не видно жодному акаунту', async () => {
    const stamp = new Date().toISOString()
    await env.DB.prepare(`INSERT INTO tasks (id, title, description, status, priority, createdAt, updatedAt)
      VALUES ('00000000-0000-4000-8000-000000000099', 'Legacy', '', 'todo', 'low', ?, ?)`).bind(stamp, stamp).run()
    const r = await call('POST', '/auth/register', { data: { email: 'fresh@example.test', password: PASS } })
    expect((await call('GET', '/tasks', { token: r.body.token })).body).toEqual([])
    expect((await call('GET', '/tasks/00000000-0000-4000-8000-000000000099', { token: r.body.token })).status).toBe(404)
  })
})
