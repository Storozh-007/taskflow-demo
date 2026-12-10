// Перевірка 12 тестових сценаріїв на запущеному сервері (npx wrangler dev).
// Запуск: npm run smoke  (або API_URL=http://localhost:8787 node scripts/smoke.mjs)
const API = process.env.API_URL || 'http://localhost:8787'
const json = { 'Content-Type': 'application/json' }

const scenarios = [
  ['GET /api/health', '/api/health', {}, 200, (b) => b.status === 'ok'],
  ['GET /api/tasks', '/api/tasks', {}, 200, (b) => b.total === 3],
  ['GET /api/tasks?status=done', '/api/tasks?status=done', {}, 200, (b) => b.total === 1],
  ['GET /api/tasks?q=kanban', '/api/tasks?q=kanban', {}, 200, (b) => b.total === 1],
  ['GET /api/tasks/1', '/api/tasks/1', {}, 200, (b) => b.data.id === 1],
  ['GET /api/tasks/999', '/api/tasks/999', {}, 404, (b) => b.error === 'Not Found'],
  ['GET /api/tasks?status=invalid', '/api/tasks?status=invalid', {}, 422, (b) => Boolean(b.fields.status)],
  ['POST validate (коректні дані)', '/api/tasks/validate',
    { method: 'POST', headers: json, body: JSON.stringify({ title: 'Тест', status: 'todo', priority: 'high' }) },
    200, (b) => b.valid === true],
  ['POST validate (порожня назва)', '/api/tasks/validate',
    { method: 'POST', headers: json, body: JSON.stringify({ title: '' }) }, 422, (b) => Boolean(b.fields.title)],
  ['POST validate (некоректний JSON)', '/api/tasks/validate',
    { method: 'POST', headers: json, body: '{"title": ' }, 400, (b) => b.error === 'Bad Request'],
  ['DELETE /api/tasks', '/api/tasks', { method: 'DELETE' }, 405, (b) => b.error === 'Method Not Allowed'],
  ['OPTIONS + Origin localhost:5173', '/api/tasks/validate',
    { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' } },
    204, (b, r) => r.headers.get('Access-Control-Allow-Origin') === 'http://localhost:5173'],
]

const rows = []
for (const [name, path, init, expected, check] of scenarios) {
  const response = await fetch(API + path, init)
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  const ok = response.status === expected && check(body, response)
  rows.push({ 'Перевірка': name, 'Очікувано': expected, 'Фактично': response.status, 'Результат': ok ? 'OK' : 'FAIL' })
}
console.table(rows)
const failed = rows.filter((row) => row['Результат'] !== 'OK').length
console.log(failed === 0 ? `Усі ${rows.length} сценаріїв пройдено.` : `Не пройдено: ${failed}`)
process.exit(failed === 0 ? 0 : 1)
