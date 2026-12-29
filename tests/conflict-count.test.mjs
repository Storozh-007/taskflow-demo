// Практична № 13: лічильник конфліктів статусу. Запуск: node --test tests/conflict-count.test.mjs
// IndexedDB дає fake-indexeddb, сервер замінено на fakeServer().
import 'fake-indexeddb/auto'
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { openDB } from 'idb'
import { discard, enqueue, readBoard } from '../src/services/boardDb.js'
import { isStatusConflict } from '../src/services/statusConflict.js'
import { syncBoard } from '../src/services/syncBoard.js'

const CONFLICT = 'Статус змінився в іншій вкладці.'
const MISSING = 'Завдання більше недоступне.'

// Відповідає так само, як PATCH /api/tasks/:id/status і GET /api/tasks
function fakeServer(...ids) {
  const cards = new Map(ids.map((id) => [id, { id, title: `Картка ${id}`, status: 'todo', status_version: 0 }]))
  const reply = (status, data) => new Response(JSON.stringify(data), { status })
  globalThis.fetch = async (url, { method, body }) => {
    if (method === 'GET') return reply(200, [...cards.values()])
    const card = cards.get(url.split('/')[3])
    if (!card) return reply(404, { error: 'Task not found' })
    const { status, version } = JSON.parse(body)
    if (card.status_version === version && card.status !== status) {
      Object.assign(card, { status, status_version: version + 1 })
    }
    return card.status === status ? reply(200, { ok: true }) : reply(409, { error: 'Status changed on the server' })
  }
  return {
    // Те, що тим часом зробив другий профіль
    change: (id, status) => Object.assign(cards.get(id), { status, status_version: cards.get(id).status_version + 1 }),
    remove: (id) => cards.delete(id),
  }
}

let owner
beforeEach(() => { owner = crypto.randomUUID() })
const sync = () => syncBoard(owner, 'token')
const pending = async () => (await readBoard(owner)).pending
// Ті самі два числа, які показує дошка
const board = async () => {
  const edits = await pending()
  return { queue: edits.length, conflicts: edits.filter(isStatusConflict).length }
}
async function moveAll(status) {
  for (const card of (await readBoard(owner)).cards) await enqueue(owner, card, status)
}

test('новий запис: конфлікт визначає код 409, а не текст', () => {
  assert.equal(isStatusConflict({ issue: CONFLICT, issueStatus: 409 }), true)
  assert.equal(isStatusConflict({ issue: 'Інший текст', issueStatus: 409 }), true)
  assert.equal(isStatusConflict({ issue: MISSING, issueStatus: 404 }), false)
})

test('запис, збережений до № 13, рахується за текстом і після синхронізації', async () => {
  fakeServer('a', 'b', 'c')
  await sync()
  const db = await openDB('taskflow-board-v12')
  for (const [taskId, issue] of [['a', CONFLICT], ['b', MISSING], ['c', null]]) {
    await db.add('outbox', { owner, taskId, title: `Картка ${taskId}`, status: 'done', version: 0, key: crypto.randomUUID(), issue })
  }
  db.close()
  assert.deepEqual(await board(), { queue: 3, conflicts: 1 })

  // Запис без причини піде на сервер, два відхилені й далі чекають рішення
  await sync()
  assert.deepEqual(await board(), { queue: 2, conflicts: 1 })
})

test('офлайн у черзі два записи без конфліктів, після двох відповідей 409 — два конфлікти', async () => {
  const server = fakeServer('a', 'b')
  await sync()
  await moveAll('in_progress')
  assert.deepEqual(await board(), { queue: 2, conflicts: 0 })

  server.change('a', 'done')
  server.change('b', 'done')
  await sync()
  assert.deepEqual(await board(), { queue: 2, conflicts: 2 })
  assert.deepEqual((await pending()).map((edit) => [edit.issueStatus, edit.issue]), [[409, CONFLICT], [409, CONFLICT]])
})

test('кожне прийняте рішення зменшує лічильник на один, запис із 404 у ньому не враховано', async () => {
  const server = fakeServer('a', 'b', 'c')
  await sync()
  await moveAll('in_progress')
  server.change('a', 'done')
  server.change('b', 'done')
  server.remove('c')
  await sync()
  const [first, second, missing] = await pending()
  assert.equal(missing.issueStatus, 404)
  assert.deepEqual(await board(), { queue: 3, conflicts: 2 })

  await discard(first)
  assert.deepEqual(await board(), { queue: 2, conflicts: 1 })
  await discard(second)
  assert.deepEqual(await board(), { queue: 1, conflicts: 0 })
  await discard(missing)
  assert.deepEqual(await board(), { queue: 0, conflicts: 0 })
})
