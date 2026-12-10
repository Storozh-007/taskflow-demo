# TaskFlow API — документація (практична № 10, Cloudflare D1)

REST API на Cloudflare Workers із постійним зберіганням у D1 (binding `DB`).
Демонстраційний API практичної № 9 збережено в історії Git (тег `pr9-complete`).

- Базова адреса (локально): `http://localhost:8787/api`
- Тіло POST/PUT: `Content-Type: application/json` (інакше — 415)
- Відповідь: `{"data": ...}` або `{"error": "..."}`; `Cache-Control: no-store`
- ID — UUID від сервера (`crypto.randomUUID()`), `createdAt`/`updatedAt` — UTC ISO 8601
- CORS: лише `http://localhost:5173`, `http://127.0.0.1:5173`; інший `Origin` → 403
- `status`: `todo` | `in_progress` | `done`; `priority`: `low` | `medium` | `high`

> Контролю доступу ще немає: не виконуйте `wrangler deploy` до практичної з авторизацією.

## Маршрути

| Метод | Шлях | Опис | Успіх |
|-------|------|------|-------|
| GET | `/api/health` | `SELECT 1` до D1 → `{"status":"ok","database":"connected"}` | 200 |
| GET | `/api/projects` | усі проєкти (нові першими) | 200 |
| GET | `/api/projects/:id` | один проєкт | 200 |
| POST | `/api/projects` | створити `{name, description?}` | 201 |
| PUT | `/api/projects/:id` | повне оновлення `{name, description?}` | 200 |
| DELETE | `/api/projects/:id` | видалити; `tasks.projectId` → `NULL` (ON DELETE SET NULL) | 204 |
| GET | `/api/tasks` | завдання; `?status=`, `?q=`, `?limit=`, `?offset=` | 200 |
| GET | `/api/tasks/:id` | одне завдання | 200 |
| POST | `/api/tasks` | створити `{title, description?, status?, priority?, projectId?, dueDate?}` | 201 |
| PUT | `/api/tasks/:id` | повне оновлення (ті самі поля) | 200 |
| DELETE | `/api/tasks/:id` | видалити | 204 |
| GET | `/api/statistics` | кількість за статусами (`GROUP BY status`) | 200 |
| OPTIONS | `/api/...` | CORS preflight | 204 |

## Валідація

| Поле | Правило | Помилка (400) |
|------|---------|---------------|
| `name` | рядок, 1–100 символів після trim | `name: invalid length` / `name: expected string` |
| `title` | рядок, 1–150 символів після trim | `title: invalid length` |
| `description` | рядок до 2000 символів, за замовч. `''` | `description: invalid length` |
| `status` | todo / in_progress / done, за замовч. `todo` | `Invalid status` |
| `priority` | low / medium / high, за замовч. `medium` | `Invalid priority` |
| `projectId` | `null` або id наявного проєкту | `Invalid projectId` / `Project not found` |
| `dueDate` | `null` або `YYYY-MM-DD`, реальна дата | `dueDate: expected YYYY-MM-DD` / `dueDate: invalid date` |

Інші помилки: 400 `Invalid JSON` / `Expected JSON object`, 403 `Origin not allowed`, 404 `Not found` / `Route not found`,
405 `Method not allowed`, 415 `Expected application/json`, 500 `Internal server error`.

## Приклади

```http
POST /api/tasks
Content-Type: application/json

{"title":"Implement CRUD","description":"Test D1 persistence","status":"todo","priority":"high","projectId":"62f53525-5cec-40b0-82bb-9f4c04396f72"}
```

`201 Created`

```json
{"data":{"id":"908bb5be-a41f-4fe4-a2f7-b11620929769","title":"Implement CRUD","description":"Test D1 persistence",
 "status":"todo","priority":"high","projectId":"62f53525-5cec-40b0-82bb-9f4c04396f72",
 "createdAt":"2026-12-10T20:43:07.561Z","updatedAt":"2026-12-10T20:43:07.561Z","dueDate":null}}
```

`GET /api/tasks?limit=2&offset=1` → `{"data":[...2 записи],"total":5,"limit":2,"offset":1}`
(`limit` 1–100, `offset` ≥ 0; без цих параметрів відповідь — лише `{"data":[...]}`)

`GET /api/tasks?q=100%25` — пошук `title LIKE ? ESCAPE '\'`, символи `%` і `_` екрануються.

`GET /api/statistics` → `{"data":{"total":5,"byStatus":{"todo":2,"in_progress":1,"done":2},"projects":0}}`

## Міграції та запуск

```sh
npm install
npx wrangler d1 migrations apply taskflow-db --local   # 0001_initial.sql, 0002_due_date.sql
npx wrangler dev --port 8787
npm run smoke                     # сценарії 1–5, 7–10, 14
# Ctrl+C, знову npx wrangler dev --port 8787
npm run smoke -- --after-restart  # сценарії 6, 11–13
npm test                          # 26 автотестів (in-memory D1 з тими самими міграціями)
```
