// src/services/secureApi.js
// Практична № 11: клієнт захищеного API. Bearer-токен зберігається в sessionStorage
// (навчальний варіант; для production — HttpOnly/Secure cookie + CSRF-захист).
const key = 'taskflow.session';

export const session = {
  get: () => sessionStorage.getItem(key),
  set: token => sessionStorage.setItem(key, token),
  clear: () => sessionStorage.removeItem(key),
};

export async function api(path, method = 'GET', data) {
  const token = session.get();
  const response = await fetch(`/api${path}`, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error ?? 'Request failed');
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('Retry-After')) || null;
    if (response.status === 401 && !path.startsWith('/auth/login')) {
      session.clear();
      window.dispatchEvent(new Event('taskflow:unauthorized'));
    }
    throw error;
  }
  return result;
}

// Зрозумілі українські повідомлення для типових відповідей API
const messages = {
  'Invalid credentials': 'Неправильний email або пароль',
  'Email already registered': 'Цей email уже зареєстровано',
  'Invalid email or password': 'Перевірте email і пароль (мінімум 12 символів)',
  'Project is not empty': 'Не можна видалити проєкт, у якому є завдання (409)',
  'Project not found': 'Проєкт не знайдено (404)',
  'Not found': 'Запис не знайдено (404)',
  'Unauthorized': 'Потрібно увійти (401)',
  'Invalid text': 'Перевірте довжину полів',
};
export function explain(error) {
  if (error.status === 429) {
    return `Забагато спроб входу. Спробуйте через ${Math.ceil((error.retryAfter ?? 900) / 60)} хв.`;
  }
  return messages[error.message] ?? error.message;
}
