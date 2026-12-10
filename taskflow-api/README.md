# taskflow-api

Серверна частина TaskFlow на Cloudflare Workers.

- **Практична № 9** — навчальний REST API на демонстраційному масиві (тег `pr9-complete`).
- **Практична № 10** — CRUD для проєктів і завдань із постійним зберіганням у **Cloudflare D1** (binding `DB`).

| Файл | Призначення |
|------|-------------|
| `src/index.js` | точка входу, передає запит у `handleApi` |
| `src/d1-api.js` | маршрути, валідація, CRUD, CORS, додаткові завдання |
| `migrations/0001_initial.sql` | таблиці `projects`, `tasks`, індекси, зовнішній ключ |
| `migrations/0002_due_date.sql` | поле `dueDate` (дод. завдання) |
| `test/index.spec.js` | 26 автотестів (Vitest + `@cloudflare/vitest-plugin`) |
| `scripts/smoke.mjs` | 14 контрольних сценаріїв на запущеному сервері |
| `API.md` | документація API |

```sh
npm install                       # .npmrc: legacy-peer-deps=true
npx wrangler d1 migrations apply taskflow-db --local
npx wrangler dev --port 8787
```

`database_id` у `wrangler.jsonc` — заглушка для локальної роботи. Для хмарної бази виконайте
`npx wrangler login` і `npx wrangler d1 create taskflow-db`, підставте отриманий `database_id`.
Не виконуйте `wrangler deploy`, доки немає авторизації.
