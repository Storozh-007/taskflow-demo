// Практична № 12: черга IndexedDB і синхронізація дошки без браузера.
// Web Locks є в Node.js 24, IndexedDB дає fake-indexeddb, сервер замінено на fakeServer().
import 'fake-indexeddb/auto'
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { discard, enqueue, readBoard, settle } from '../src/services/boardDb.js'
import { syncBoard } from '../src/services/syncBoard.js'

const storage = new Map()
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
}
globalThis.window = new EventTarget()

// Повторює контракт PATCH /tasks/:id/status і GET /tasks. Справжній Worker перевіряють
// tests/release.test.mjs і taskflow-api/test/status.spec.js.
function fakeServer(...cards) {
  const server = {
    cards: new Map(cards.map((card) => [card.id, { status: 'todo', status_version: 0, ...card }])),
    log: [], tokens: new Set(), online: true, dropGet: false, code: null,
    change(id, status) {
      const card = server.cards.get(id)
      if (card.status !== status) card.status_version += 1
      card.status = status
    },
  }
  const reply = (status, data) => new Response(JSON.stringify(data), { status })
  globalThis.fetch = async (url, { method, body, headers }) => {
    if (!server.online || (server.dropGet && method === 'GET')) throw new TypeError('Failed to fetch')
    server.log.push(method)
    server.tokens.add(headers.Authorization)
    if (server.code && method === 'PATCH') return reply(server.code, { error: 'Test' })
    if (method === 'GET') return reply(200, [...server.cards.values()].map((card) => ({ ...card, description: 'приватний опис' })))
    const card = server.cards.get(url.split('/')[3])
    const { status, version } = JSON.parse(body)
    if (!card) return reply(404, { error: 'Task not found' })
    if (card.status_version === version) server.change(card.id, status)
    return card.status === status ? reply(200, { ok: true }) : reply(409, { error: 'Status changed on the server' })
  }
  return server
}

// Кожен тест працює зі своїм власником, тому записи не перетинаються
let owner
beforeEach(() => { owner = crypto.randomUUID() })
const sync = () => syncBoard(owner, 'token')
const firstCard = async () => (await readBoard(owner)).cards[0]

test('до першої синхронізації знімка немає, після неї в ньому лише чотири поля картки', async () => {
  fakeServer({ id: 'a', title: 'Картка' })
  assert.deepEqual(await readBoard(owner), { cards: null, pending: [] })
  await sync()
  assert.deepEqual((await readBoard(owner)).cards, [{ id: 'a', title: 'Картка', status: 'todo', status_version: 0 }])
})

test('офлайн: намір лежить у черзі, знімок і сервер незмінні', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  server.online = false
  await enqueue(owner, await firstCard(), 'in_progress')
  await assert.rejects(sync(), { offline: true })

  const { cards, pending } = await readBoard(owner)
  assert.equal(cards[0].status, 'todo')
  assert.equal(server.cards.get('a').status, 'todo')
  assert.equal(pending.length, 1)
  const { key, ...edit } = pending[0]
  assert.deepEqual(edit, { owner, taskId: 'a', title: 'Картка', status: 'in_progress', version: 0, issue: null })
  assert.match(key, /^[0-9a-f-]{36}$/)
})

test('повернення онлайн: PATCH, потім GET, черга порожня, версія +1', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'in_progress')
  server.log.length = 0
  await sync()
  assert.deepEqual(server.log, ['PATCH', 'GET'])
  const { cards, pending } = await readBoard(owner)
  assert.deepEqual(pending, [])
  assert.deepEqual(cards[0], { id: 'a', title: 'Картка', status: 'in_progress', status_version: 1 })
})

test('друга зміна тієї самої картки не потрапляє в чергу, доки перша не узгоджена', async () => {
  fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'in_progress')
  await assert.rejects(enqueue(owner, await firstCard(), 'done'), { name: 'ConstraintError' })
  assert.equal((await readBoard(owner)).pending[0].status, 'in_progress')
})

test('зв’язок зник між PATCH і GET: запис лишається, повтор не збільшує версію вдруге', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'done')
  server.dropGet = true
  await assert.rejects(sync(), { offline: true })
  assert.equal(server.cards.get('a').status_version, 1)
  assert.equal((await readBoard(owner)).pending.length, 1)

  server.dropGet = false
  await sync()
  const { cards, pending } = await readBoard(owner)
  assert.deepEqual(pending, [])
  assert.deepEqual([cards[0].status, cards[0].status_version], ['done', 1])
})

test('409: показано стан сервера, намір чекає рішення і повторно не надсилається', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'done')
  server.change('a', 'in_progress')
  await sync()

  let { cards, pending } = await readBoard(owner)
  assert.deepEqual([cards[0].status, cards[0].status_version], ['in_progress', 1])
  assert.equal(pending[0].issue, 'Статус змінився в іншій вкладці.')
  assert.equal(pending[0].status, 'done')

  server.log.length = 0
  await sync()
  assert.deepEqual(server.log, ['GET'])

  // «Прийняти стан сервера», а потім новий вибір уже з актуальною версією
  await discard(pending[0])
  await enqueue(owner, await firstCard(), 'done')
  await sync();
  ({ cards, pending } = await readBoard(owner))
  assert.deepEqual(pending, [])
  assert.deepEqual([cards[0].status, cards[0].status_version], ['done', 2])
})

test('404: недоступна картка позначена, решта черги узгоджена', async () => {
  const server = fakeServer({ id: 'a', title: 'Видалена' }, { id: 'b', title: 'Жива' })
  await sync()
  const { cards } = await readBoard(owner)
  for (const card of cards) await enqueue(owner, card, 'done')
  server.cards.delete('a')
  await sync()

  const state = await readBoard(owner)
  assert.deepEqual(state.cards.map((card) => [card.id, card.status]), [['b', 'done']])
  assert.deepEqual(state.pending.map((edit) => [edit.taskId, edit.issue]), [['a', 'Завдання більше недоступне.']])
  await discard(state.pending[0])
  assert.deepEqual((await readBoard(owner)).pending, [])
})

test('PATCH із кодом 401 або 500 не чіпає чергу: це не рішення сервера щодо картки', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'done')
  for (const code of [401, 500]) {
    server.code = code
    await assert.rejects(sync(), { status: code })
    assert.equal((await readBoard(owner)).pending[0].issue, null)
  }
})

test('рішення щодо старої зміни не стирає новішу: порівнюється key', async () => {
  fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'in_progress')
  const [old] = (await readBoard(owner)).pending
  await discard(old)
  await enqueue(owner, await firstCard(), 'done')

  await settle(owner, [{ edit: old }], (await readBoard(owner)).cards)
  await discard(old)
  assert.equal((await readBoard(owner)).pending[0].status, 'done')
})

test('дві синхронізації одного власника виконуються по черзі: PATCH один', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'done')
  server.log.length = 0
  await Promise.all([sync(), sync()])
  assert.deepEqual(server.log, ['PATCH', 'GET', 'GET'])
})

test('черги двох власників ізольовані, запит іде з переданим токеном', async () => {
  const server = fakeServer({ id: 'a', title: 'Картка' })
  await sync()
  await enqueue(owner, await firstCard(), 'done')
  const other = crypto.randomUUID()
  server.log.length = 0
  server.tokens.clear()
  await syncBoard(other, 'token-b')
  assert.deepEqual(server.log, ['GET'])
  assert.deepEqual([...server.tokens], ['Bearer token-b'])
  assert.deepEqual((await readBoard(other)).pending, [])
  assert.equal((await readBoard(owner)).pending.length, 1)
})
