// taskflow-api/src/status.js
// Практична № 12: зміна статусу картки з перевіркою версії та власника.
import { body, HttpError, json } from './http.js';

const statuses = ['todo', 'in_progress', 'done'];

export async function changeStatus(request, db, id, owner) {
  if (request.method !== 'PATCH') {
    throw new HttpError(405, 'Method not allowed');
  }
  const { status, version } = await body(request);
  if (!statuses.includes(status) || !Number.isSafeInteger(version) || version < 0) {
    throw new HttpError(400, 'Invalid status or version');
  }
  // Умови власника й версії перевіряє сам UPDATE: між перевіркою і записом немає паузи,
  // у яку встиг би вклинитися інший клієнт. status_version збільшує тригер.
  const result = await db.prepare(
    `UPDATE tasks SET status = ?, updatedAt = ?
     WHERE id = ? AND owner_id = ? AND status_version = ?`,
  ).bind(status, new Date().toISOString(), id, owner, version).run();
  if (result.meta.changes) return json({ ok: true });

  // Рядок не оновлено: з'ясовуємо, це повтор, конфлікт чи недоступна картка.
  const task = await db.prepare(
    'SELECT status FROM tasks WHERE id = ? AND owner_id = ?',
  ).bind(id, owner).first();
  if (!task) throw new HttpError(404, 'Task not found');
  if (task.status === status) return json({ ok: true });
  throw new HttpError(409, 'Status changed on the server');
}
