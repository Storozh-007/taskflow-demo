// Контрольні сценарії практичної № 10 на запущеному сервері (npx wrangler dev --port 8787).
//   node scripts/smoke.mjs                 — частина 1: сценарії 1–5, 7–10, 14 (створює записи)
//   node scripts/smoke.mjs --after-restart — частина 2 після перезапуску Worker: 6, 11, 12, 13
import { readFileSync, writeFileSync } from 'node:fs'

const API = (process.env.API_URL || 'http://localhost:8787') + '/api'
const STATE = new URL('../.smoke-state.json', import.meta.url)
const json = { 'Content-Type': 'application/json' }
const rows = []

async function call(path, init = {}) {
  const response = await fetch(API + path, init)
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
}
const send = (method, path, data) => call(path, { method, headers: json, body: JSON.stringify(data) })
const short = (v) => (v === null ? '(без тіла)' : JSON.stringify(v).slice(0, 40))
function check(n, name, expected, r, ok) {
  rows.push({ '№': n, 'Перевірка': name, 'Очік.': expected, 'Факт': r.status, 'Відповідь': short(r.body), 'Результат': ok ? 'пройдено' : 'НЕ пройдено' })
}

if (!process.argv.includes('--after-restart')) {
  let r = await call('/health')
  check(1, 'GET /health', 200, r, r.status === 200 && r.body.database === 'connected')
  r = await send('POST', '/projects', { name: 'TaskFlow Lab 10', description: 'D1 practice' })
  const projectId = r.body?.data?.id
  check(2, 'POST /projects', 201, r, r.status === 201 && /^[0-9a-f-]{36}$/.test(projectId))
  r = await call(`/projects/${projectId}`)
  check(3, 'GET /projects/:id', 200, r, r.status === 200 && r.body.data.id === projectId)
  const task = { title: 'Implement CRUD', description: 'Test D1 persistence', status: 'todo', priority: 'high', projectId }
  r = await send('POST', '/tasks', task)
  const taskId = r.body?.data?.id
  check(4, 'POST /tasks з projectId', 201, r, r.status === 201 && r.body.data.projectId === projectId)
  r = await send('PUT', `/tasks/${taskId}`, { ...task, status: 'done' })
  check(5, 'PUT /tasks/:id status=done', 200, r, r.status === 200 && r.body.data.status === 'done')
  r = await send('POST', '/tasks', { title: ' ' })
  check(7, 'POST /tasks title=" "', 400, r, r.status === 400)
  r = await send('POST', '/tasks', { title: 'X', status: 'invalid' })
  check(8, 'POST /tasks status=invalid', 400, r, r.status === 400 && r.body.error === 'Invalid status')
  r = await send('POST', '/tasks', { title: 'X', projectId: 'no-such-project' })
  check(9, 'POST /tasks неіснуючий projectId', 400, r, r.status === 400 && r.body.error === 'Project not found')
  r = await call('/tasks/nonexistent')
  check(10, 'GET /tasks/nonexistent', 404, r, r.status === 404)
  r = await call('/tasks', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } })
  check(14, 'OPTIONS /tasks Origin :5173', 204, r, r.status === 204 && r.headers.get('Access-Control-Allow-Origin') === 'http://localhost:5173')
  writeFileSync(STATE, JSON.stringify({ projectId, taskId }))
  console.log(`projectId = ${projectId}\ntaskId    = ${taskId}`)
} else {
  const { projectId, taskId } = JSON.parse(readFileSync(STATE, 'utf8'))
  let r = await call('/tasks')
  check(6, 'GET /tasks після перезапуску', 200, r, r.status === 200 && r.body.data.some((t) => t.id === taskId && t.status === 'done'))
  r = await call(`/projects/${projectId}`, { method: 'DELETE' })
  check(11, 'DELETE /projects/:id', 204, r, r.status === 204 && r.body === null)
  r = await call(`/tasks/${taskId}`)
  check(12, 'GET /tasks/:id після видалення проєкту', 200, r, r.status === 200 && r.body.data.projectId === null)
  r = await call(`/tasks/${taskId}`, { method: 'DELETE' })
  const after = await call(`/tasks/${taskId}`)
  check(13, 'DELETE /tasks/:id, потім GET', '204/404', { status: `${r.status}/${after.status}`, body: after.body }, r.status === 204 && after.status === 404)
}
console.table(rows)
const failed = rows.filter((x) => x['Результат'] !== 'пройдено').length
console.log(failed ? `Не пройдено: ${failed}` : `Усі ${rows.length} сценаріїв пройдено.`)
process.exit(failed ? 1 : 0)
