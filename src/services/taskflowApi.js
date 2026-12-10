// taskflow/src/services/taskflowApi.js
// Окремий клієнт HTTP API. Pinia та IndexedDB поки не змінюємо.
// Додаткове завдання 4: час очікування запиту через AbortController.

const API_BASE_URL =
  import.meta.env.VITE_TASKFLOW_API_URL || 'http://localhost:8787'

// Час очікування за замовчуванням, мс (можна передати свій через options.timeout)
const DEFAULT_TIMEOUT = 8000

async function apiRequest(path, options = {}) {
  const { timeout = DEFAULT_TIMEOUT, ...fetchOptions } = options
  const controller = new AbortController()
  const timerId = setTimeout(() => controller.abort(), timeout)

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchOptions,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
        ...fetchOptions.headers,
      },
    })
  } catch (cause) {
    // Сервер не відповів вчасно — окреме повідомлення про перевищення часу
    if (cause.name === 'AbortError') {
      const error = new Error(`Сервер не відповів за ${timeout} мс.`)
      error.status = 0
      error.code = 'TIMEOUT'
      throw error
    }
    // Помилка мережі або CORS: HTTP-відповіді немає взагалі
    const error = new Error('Не вдалося підключитися до API.')
    error.status = 0
    error.code = 'NETWORK'
    error.cause = cause
    throw error
  } finally {
    clearTimeout(timerId)
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const error = new Error(data?.message || data?.error || 'Помилка API')
    error.status = response.status
    error.details = data
    throw error
  }

  return data
}

export function getHealth(options) {
  return apiRequest('/api/health', options)
}

export function getTasks({ status = '', search = '', priority = '', limit, offset } = {}, options) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (search) params.set('q', search)
  if (priority) params.set('priority', priority)
  if (limit !== undefined) params.set('limit', limit)
  if (offset !== undefined) params.set('offset', offset)
  const query = params.toString()
  return apiRequest(`/api/tasks${query ? `?${query}` : ''}`, options)
}

export function getTask(id, options) {
  return apiRequest(`/api/tasks/${encodeURIComponent(id)}`, options)
}

export function getStats(options) {
  return apiRequest('/api/stats', options)
}

export function validateTask(task, options) {
  return apiRequest('/api/tasks/validate', {
    ...options,
    method: 'POST',
    body: JSON.stringify(task),
  })
}
