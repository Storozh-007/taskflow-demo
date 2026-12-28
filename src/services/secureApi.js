// src/services/secureApi.js
// Практична № 11: клієнт захищеного API. Bearer-токен зберігається в sessionStorage
// (навчальний варіант; для production — HttpOnly/Secure cookie + CSRF-захист).
// Практична № 12: токен можна передати явно, а відсутність зв'язку має окрему ознаку offline.
const key = 'taskflow.session';

export const session = {
  get: () => sessionStorage.getItem(key),
  set: token => sessionStorage.setItem(key, token),
  clear: () => sessionStorage.removeItem(key),
};

export async function api(path, method = 'GET', data, token = session.get()) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
  } catch {
    // fetch відхиляється лише тоді, коли відповіді не було зовсім
    throw Object.assign(new Error('Offline'), { offline: true });
  }
  const result = await response.json().catch(() => null);
  if (response.ok && result === null) throw new Error('Expected JSON');
  if (!response.ok) {
    const error = new Error(result?.error ?? 'Request failed');
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('Retry-After')) || null;
    // Відповідь на запит зі старим токеном не завершує сесію, відкриту після нього
    if (response.status === 401 && !path.startsWith('/auth/login') && token === session.get()) {
      session.clear();
      window.dispatchEvent(new Event('taskflow:unauthorized'));
    }
    throw error;
  }
  return result;
}

// Зрозумілі українські повідомлення для типових відповідей API
const messages = {
  'Offline': 'Немає зв’язку із сервером',
  'Expected JSON': 'Замість відповіді API надійшла не JSON-сторінка',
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
  if (error.status >= 500) return `Помилка сервера (${error.status}). Спробуйте ще раз`;
  return messages[error.message] ?? error.message;
}
