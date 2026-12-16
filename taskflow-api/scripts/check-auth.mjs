// Практична № 11: сценарії 1–17 з розділу 14 проти запущеного `wrangler dev`.
// Використання: node scripts/check-auth.mjs [http://localhost:8787/api] [--json file]
// Токени зберігаються лише в пам'яті процесу й не виводяться.
import { writeFileSync } from 'node:fs'

const base = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://localhost:8787/api').replace(/\/$/, '')
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const run = Date.now().toString(36)
const A = `test-a-${run}@example.test`, B = `test-b-${run}@example.test`
const PASS = 'Lab-only-pass-2026!'

async function call(method, path, { token, data } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}
const task = (o = {}) => ({ title: 'Task A', description: 'Lab', status: 'todo', priority: 'medium', projectId: null, ...o })
const rows = []
function check(n, scenario, expected, r, ok, note = '') {
  rows.push({ n, scenario, expected, actual: r.status, pass: ok, note })
}

let r, tokenA, tokenB, projectA, taskA
r = await call('POST', '/auth/register', { data: { email: A, password: PASS } }); tokenA = r.body.token
check(1, 'POST /auth/register, новий email', '201', r, r.status === 201, 'token + user')
r = await call('POST', '/auth/register', { data: { email: A, password: PASS } })
check(2, 'Повторна реєстрація того ж email', '409', r, r.status === 409, r.body.error)
r = await call('POST', '/auth/login', { data: { email: A, password: 'wrong-password-1' } })
check(3, 'POST /auth/login, неправильний пароль', '401', r, r.status === 401, r.body.error)
r = await call('POST', '/auth/login', { data: { email: A, password: PASS } }); tokenA = r.body.token
check(4, 'POST /auth/login, правильний пароль', '200, token', r, r.status === 200 && /^[a-f0-9]{64}$/.test(tokenA), 'token: 64 hex')
tokenB = (await call('POST', '/auth/register', { data: { email: B, password: PASS } })).body.token
r = await call('GET', '/tasks')
check(5, 'GET /tasks без токена', '401', r, r.status === 401, r.body.error)
r = await call('GET', '/auth/me', { token: tokenA })
check(6, 'GET /auth/me з tokenA', '200, email A', r, r.status === 200 && r.body.email === A, 'email = test-a-…')
const p = await call('POST', '/projects', { token: tokenA, data: { name: 'Project A' } }); projectA = p.body.id
r = await call('POST', '/tasks', { token: tokenA, data: task({ projectId: projectA }) }); taskA = r.body.id
check(7, 'POST /projects і /tasks з tokenA', '201', r, p.status === 201 && r.status === 201, `projects ${p.status}, tasks ${r.status}`)
r = await call('GET', '/tasks', { token: tokenB })
check(8, 'GET /tasks з tokenB', 'Немає записів A', r, r.status === 200 && r.body.length === 0, `[] (${r.body.length} записів)`)
r = await call('GET', `/tasks/${taskA}`, { token: tokenB })
check(9, 'GET /tasks/{idA} з tokenB', '404', r, r.status === 404, r.body.error)
r = await call('PUT', `/tasks/${taskA}`, { token: tokenB, data: task({ title: 'hacked' }) })
check(10, 'PUT /tasks/{idA} з tokenB', '404', r, r.status === 404, r.body.error)
r = await call('DELETE', `/tasks/${taskA}`, { token: tokenB })
check(11, 'DELETE /tasks/{idA} з tokenB', '404', r, r.status === 404, r.body.error)
r = await call('POST', '/tasks', { token: tokenB, data: task({ projectId: projectA }) })
check(12, 'POST /tasks з чужим projectId', '404', r, r.status === 404, r.body.error)
r = await call('PUT', `/tasks/${taskA}`, { token: tokenA, data: task({ priority: 'high', projectId: projectA }) })
check(13, 'PUT /tasks/{idA} з tokenA', '200', r, r.status === 200 && r.body.priority === 'high', 'priority → high')
r = await call('DELETE', `/projects/${projectA}`, { token: tokenA })
check(14, 'DELETE /projects/{idA} із завданням', '409', r, r.status === 409, r.body.error)
r = await call('POST', '/auth/logout', { token: tokenA })
check(15, 'POST /auth/logout з tokenA', '200', r, r.status === 200, JSON.stringify(r.body))
r = await call('GET', '/auth/me', { token: tokenA })
check(16, 'GET /auth/me зі старим tokenA', '401', r, r.status === 401, r.body.error)
r = await call('GET', '/tasks', { token: 'f'.repeat(64) })
check(17, 'GET /tasks з вигаданим токеном', '401', r, r.status === 401, r.body.error)

console.table(rows.map(({ n, scenario, expected, actual, pass }) => ({ '№': n, scenario, expected, actual, result: pass ? 'PASS' : 'FAIL' })))
const failed = rows.filter(x => !x.pass).length
console.log(failed ? `FAILED: ${failed}` : `ALL ${rows.length} PASSED`)
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ base, rows }, null, 2))
process.exit(failed ? 1 : 0)
