// src/services/syncBoard.js
// Практична № 12: обмін дошки з сервером для одного власника.
import { readBoard, settle } from './boardDb.js';
import { api } from './secureApi.js';

export async function syncBoard(owner, token) {
  // Один обмін цього власника за раз, навіть якщо відкрито кілька вкладок профілю.
  await navigator.locks.request(`taskflow-board-${owner}`, async () => {
    const { pending } = await readBoard(owner);
    const decisions = [];
    for (const edit of pending) {
      if (edit.issue) continue; // конфлікт чекає рішення користувача
      try {
        await api(`/tasks/${edit.taskId}/status`, 'PATCH', {
          status: edit.status, version: edit.version,
        }, token);
        decisions.push({ edit });
      } catch (error) {
        // Мережа, 401 чи 5xx: черга лишається як була, наступна спроба повторить PATCH.
        if (![404, 409].includes(error.status)) throw error;
        decisions.push({
          edit,
          issueStatus: error.status, // № 13: за кодом дошка відрізняє конфлікт від недоступної картки
          issue: error.status === 409
            ? 'Статус змінився в іншій вкладці.'
            : 'Завдання більше недоступне.',
        });
      }
    }
    // Черга змінюється лише після успішного GET, разом зі знімком (settle).
    const rows = await api('/tasks', 'GET', undefined, token);
    const cards = rows.map(({ id, title, status, status_version }) =>
      ({ id, title, status, status_version }));
    await settle(owner, decisions, cards);
  });
}
