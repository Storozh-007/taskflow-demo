# TaskFlow API (практична № 11)

Базова адреса локально: `http://localhost:8787/api` (у клієнті — через Vite proxy `/api`).
Усі відповіді — JSON з `Cache-Control: no-store`. Помилки: `{ "error": "..." }`.

## Автентифікація

| Метод і маршрут | Тіло | Результат |
|---|---|---|
| `POST /auth/register` | `{ email, password }` (пароль 12–128 символів) | `201 { token, expiresAt, user: { id, email } }`, `409` якщо email зайнятий |
| `POST /auth/login` | `{ email, password }` | `200 { token, expiresAt, user }`, `401 Invalid credentials`, `429` + `Retry-After` після 5 помилок за 15 хв |
| `GET /auth/me` | — | `200 { id, email, expiresAt }` |
| `POST /auth/logout` | — | `200 { ok: true }`, сесію видалено |

Приватні запити передають `Authorization: Bearer <token>` (64 hex). Без дійсної сесії — `401 Unauthorized`.
Сесія діє 8 годин; у D1 зберігається лише SHA-256 токена.

## Ресурси (лише записи поточного користувача)

| Метод і маршрут | Результат |
|---|---|
| `GET /tasks`, `GET /projects` | масив власних записів |
| `POST /tasks`, `POST /projects` | `201` новий запис |
| `GET /tasks/{id}`, `GET /projects/{id}` | запис або `404` (зокрема для чужого) |
| `PUT /tasks/{id}`, `PUT /projects/{id}` | оновлений запис або `404` |
| `DELETE /tasks/{id}`, `DELETE /projects/{id}` | `{ ok: true }`, `404`, або `409` для проєкту із завданнями |
| `GET /statistics` | `{ total, byStatus, projects }` для поточного користувача |

`id` — UUID, інакше `400 Invalid id`.

Поля проєкту: `name` (1–100), `description` (≤ 2000).
Поля завдання: `title` (1–150), `description`, `status` (`todo` / `in_progress` / `done`),
`priority` (`low` / `medium` / `high`), `projectId` (UUID власного проєкту або `null`, чужий → `404`),
`dueDate` (`YYYY-MM-DD` або `null`). Поле `owner_id` з JSON ігнорується — власник береться із сесії.

`GET /health` → `{ ok: true }` (без автентифікації).
