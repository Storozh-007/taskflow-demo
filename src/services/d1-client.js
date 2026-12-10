// taskflow/src/services/d1-client.js
// Клієнт серверного CRUD API практичної № 10 (Cloudflare D1).
// Pinia, IndexedDB і клієнт попередньої роботи (taskflowApi.js) не змінюються.
const base = (import.meta.env.VITE_API_URL ||
  'http://localhost:8787').replace(/\/$/, '');

async function request(path, method = 'GET', data) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(`${base}/api${path}`, options);
  if (response.status === 204) return null;
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }
  return payload.data;
}

// Додаткові завдання 1, 2, 5: необов’язкові параметри status, q, limit, offset
function query(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function resource(name) {
  const path = `/${name}`;
  const item = id => `${path}/${encodeURIComponent(id)}`;
  return {
    list: (params) => request(`${path}${query(params)}`),
    get: id => request(item(id)),
    create: data => request(path, 'POST', data),
    update: (id, data) => request(item(id), 'PUT', data),
    remove: id => request(item(id), 'DELETE'),
  };
}

export const projectsApi = resource('projects');
export const tasksApi = resource('tasks');
// Додаткове завдання 4: статистика за статусами
export const getStatistics = () => request('/statistics');
