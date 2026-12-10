# TaskFlow API — документація (практична № 9)

Навчальний REST API на Cloudflare Workers. Дані — демонстраційний масив із 3 завдань, нічого не зберігається.

- Базова адреса (локально): `http://localhost:8787`
- Формат: JSON, заголовок `Content-Type: application/json; charset=utf-8`
- Кешування: `Cache-Control: no-store`
- CORS: дозволені origins `http://localhost:5173`, `http://127.0.0.1:5173`; методи `GET, POST, OPTIONS`
- Допустимі статуси: `todo`, `progress`, `done`; пріоритети: `low`, `medium`, `high`

## Формат помилок

| Код | Коли | Тіло |
|-----|------|------|
| 400 | тіло POST не є JSON або не є JSON-об’єктом | `{ "error": "Bad Request", "message": "..." }` |
| 404 | невідомий маршрут або завдання з таким ID немає | `{ "error": "Not Found", "message": "..." }` |
| 405 | маршрут існує, але метод не підтримується (є заголовок `Allow`) | `{ "error": "Method Not Allowed", "message": "..." }` |
| 422 | JSON коректний, але значення не проходять перевірку | `{ "error": "Validation Error", "fields": { "<поле>": "<опис>" } }` |

---

## GET /api/health

Перевірка доступності сервера.

```http
GET /api/health
```

`200 OK`

```json
{ "status": "ok", "service": "taskflow-api" }
```

## GET /api/tasks

Перелік демонстраційних завдань із фільтрами та посторінковим виведенням.

| Параметр | Тип | Опис |
|----------|-----|------|
| `status` | `todo` \| `progress` \| `done` | фільтр за статусом |
| `priority` | `low` \| `medium` \| `high` | фільтр за пріоритетом (дод. завдання 1) |
| `q` | рядок | пошук у назві та описі без урахування регістру |
| `limit` | ціле 1–100 | розмір сторінки (дод. завдання 2) |
| `offset` | ціле ≥ 0 | скільки записів пропустити (дод. завдання 2) |

`total` — кількість записів після фільтрації, але до розбиття на сторінки. Поля `limit` та `offset` з’являються у відповіді лише тоді, коли їх передано в запиті.

```http
GET /api/tasks?status=done
```

`200 OK`

```json
{
  "data": [
    { "id": 1, "title": "Підготувати макет інтерфейсу", "description": "Перевірити компоненти Framework7", "status": "done", "priority": "medium" }
  ],
  "total": 1
}
```

```http
GET /api/tasks?limit=2&offset=1
```

`200 OK` → `{ "data": [ {id: 2…}, {id: 3…} ], "total": 3, "limit": 2, "offset": 1 }`

Помилки: `422` для невідомого `status` / `priority`, від’ємного або нечислового `limit` / `offset`, `limit = 0` або `limit > 100`.

```json
{ "error": "Validation Error", "fields": { "status": "Невідомий статус фільтра." } }
```

## GET /api/tasks/{id}

Одне завдання за числовим ID.

```http
GET /api/tasks/1
```

`200 OK` → `{ "data": { "id": 1, "title": "Підготувати макет інтерфейсу", ... } }`

`GET /api/tasks/999` → `404` `{ "error": "Not Found", "message": "Завдання не знайдено." }`

## POST /api/tasks/validate

Серверна перевірка даних нового завдання **без збереження**.

Правила: `title` — 1–120 символів (після `trim`), `description` — до 500 символів, `status` за замовчуванням `todo`, `priority` за замовчуванням `medium`.

```http
POST /api/tasks/validate
Content-Type: application/json

{ "title": "Підготувати практичну роботу", "description": "Перевірити маршрути API", "status": "todo", "priority": "high" }
```

`200 OK`

```json
{
  "valid": true,
  "normalized": { "title": "Підготувати практичну роботу", "description": "Перевірити маршрути API", "status": "todo", "priority": "high" },
  "message": "Дані перевірено. Збереження до D1 буде в роботі № 10."
}
```

Некоректні дані `{ "title": " ", "priority": "urgent" }` → `422`

```json
{
  "error": "Validation Error",
  "fields": {
    "title": "Назва повинна містити від 1 до 120 символів.",
    "priority": "Недопустимий пріоритет завдання."
  }
}
```

Некоректний JSON `{"title": ` → `400` `{ "error": "Bad Request", "message": "Некоректний JSON." }`

## GET /api/stats

Додаткове завдання 3: кількість демонстраційних завдань загалом і за статусами. Не залежить від Pinia чи IndexedDB.

`200 OK`

```json
{ "data": { "total": 3, "byStatus": { "todo": 1, "progress": 1, "done": 1 } } }
```

## OPTIONS /api/...

Відповідь на CORS preflight. Для дозволеного `Origin` → `204` із заголовками `Access-Control-Allow-*`; для іншого `Origin` → `403` без `Access-Control-Allow-Origin`.

---

## Перевірка

```sh
npm install
npx wrangler dev      # сервер на http://localhost:8787
npm run smoke         # 12 сценаріїв розділу 6 на запущеному сервері
npm test              # 23 автотести vitest (@cloudflare/vitest-plugin)
```
