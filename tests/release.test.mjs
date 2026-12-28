// Практична № 12: перевірка зібраного релізу на запущеному Worker.
// Термінал 1: npm run build && npm run local. Термінал 2: npm test.
// Створює два навчальні акаунти у локальній D1; паролі випадкові й ніде не виводяться.
import test, { before } from 'node:test'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:8787'
const run = Date.now().toString(36)
let tokenA, tokenB

async function call(method, path, token, data) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  })
  return { status: response.status, body: await response.json() }
}
async function register(name) {
  const { status, body } = await call('POST', '/auth/register', null, {
    email: `${name}-${run}@example.test`, password: crypto.randomUUID(),
  })
  assert.equal(status, 201)
  return body.token
}
const create = async () => (await call('POST', '/tasks', tokenA, { title: 'Перевірити мобільну версію' })).body
const patch = async (id, status, version, token = tokenA) =>
  (await call('PATCH', `/tasks/${id}/status`, token, { status, version })).status
const read = async (id) => {
  const { status, status_version: version } = (await call('GET', `/tasks/${id}`, tokenA)).body
  return { status, version }
}

before(async () => {
  await fetch(`${base}/api/health`).catch(() => {
    throw new Error(`Worker не відповідає на ${base}. Запустіть npm run build і npm run local в іншому терміналі.`)
  })
  tokenA = await register('lab12-a')
  tokenB = await register('lab12-b')
})

test('сценарій 1: перехід із версією 0 дає 200, статус і версію 1 у D1', async () => {
  const { id, status_version } = await create()
  assert.equal(status_version, 0)
  assert.equal(await patch(id, 'in_progress', 0), 200)
  assert.deepEqual(await read(id), { status: 'in_progress', version: 1 })
})

test('сценарій 2: повтор того самого PATCH зі старою версією дає 200, лічильник той самий', async () => {
  const { id } = await create()
  await patch(id, 'in_progress', 0)
  assert.equal(await patch(id, 'in_progress', 0), 200)
  assert.deepEqual(await read(id), { status: 'in_progress', version: 1 })
})

test('сценарій 3: стара версія та інший статус дають 409, стан сервера зберігається', async () => {
  const { id } = await create()
  await patch(id, 'in_progress', 0)
  assert.equal(await patch(id, 'done', 0), 409)
  assert.deepEqual(await read(id), { status: 'in_progress', version: 1 })
})

test('сценарій 4: чужа сесія отримує 404, картка власника незмінна', async () => {
  const { id } = await create()
  assert.equal(await patch(id, 'done', 0, tokenB), 404)
  assert.deepEqual(await read(id), { status: 'todo', version: 0 })
  assert.deepEqual((await call('GET', '/tasks', tokenB)).body, [])
})

test('сценарій 5: видалена картка дає 404', async () => {
  const { id } = await create()
  await call('DELETE', `/tasks/${id}`, tokenA)
  assert.equal(await patch(id, 'done', 0), 404)
})

test('один origin: сторінки віддає dist, а /api завжди відповідає JSON', async () => {
  for (const path of ['/', '/tasks/']) {
    const page = await fetch(base + path)
    assert.match(page.headers.get('Content-Type'), /text\/html/)
    assert.match(await page.text(), /<title>TaskFlow<\/title>/)
  }
  for (const [path, status] of [['/api/health', 200], ['/api', 404], ['/api/unknown', 404], ['/api/tasks', 401]]) {
    const response = await fetch(base + path, { headers: { 'Sec-Fetch-Mode': 'navigate' } })
    assert.equal(response.status, status, path)
    assert.match(response.headers.get('Content-Type'), /application\/json/, path)
  }
})

test('service worker кешує оболонку і не торкається /api', async () => {
  const sw = await (await fetch(`${base}/sw.js`)).text()
  const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map((match) => match[1])
  assert.ok(urls.includes('index.html'))
  assert.deepEqual(urls.filter((url) => url.includes('api')), [])
  assert.match(sw, /denylist:\[\/\^\\\/api\(\?:\\\/\|\$\)\/\]/)
})
