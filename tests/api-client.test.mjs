// Практична № 12: поведінка клієнта API, від якої залежить черга дошки.
import test from 'node:test'
import assert from 'node:assert/strict'
import { api, explain, session } from '../src/services/secureApi.js'

const storage = new Map()
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
}
globalThis.window = new EventTarget()
let unauthorized = 0
window.addEventListener('taskflow:unauthorized', () => { unauthorized += 1 })
const answer = (body, status) => { globalThis.fetch = async () => new Response(body, { status }) }

test('без зв’язку помилка має ознаку offline і зрозумілий текст', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  const error = await api('/tasks').catch((e) => e)
  assert.equal(error.offline, true)
  assert.equal(explain(error), 'Немає зв’язку із сервером')
})

test('HTML замість JSON з кодом 200 не вважається успіхом', async () => {
  answer('<!doctype html>', 200)
  await assert.rejects(api('/tasks/1/status', 'PATCH', {}), /Expected JSON/)
})

test('HTML-сторінка помилки Cloudflare (1102) дає код відповіді', async () => {
  answer('<!doctype html>', 503)
  const error = await api('/auth/login', 'POST', {}).catch((e) => e)
  assert.equal(explain(error), 'Помилка сервера (503). Спробуйте ще раз')
})

test('401 завершує лише ту сесію, з токеном якої пішов запит', async () => {
  answer('{"error":"Unauthorized"}', 401)
  session.set('token-b')
  await assert.rejects(api('/tasks', 'GET', undefined, 'token-a'), { status: 401 })
  assert.equal(session.get(), 'token-b')
  assert.equal(unauthorized, 0)
  await assert.rejects(api('/tasks'), { status: 401 })
  assert.equal(session.get(), null)
  assert.equal(unauthorized, 1)
})
