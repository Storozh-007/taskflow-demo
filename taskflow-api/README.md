# taskflow-api

Серверна частина TaskFlow на Cloudflare Workers.

- **Практична № 9** — навчальний REST API на демонстраційному масиві (коміт `c4d0350`).
- **Практична № 10** — CRUD для проєктів і завдань із постійним зберіганням у **Cloudflare D1** (binding `DB`).
- **Практична № 11** — реєстрація, вхід, серверні сесії, контроль власника записів (`owner_id`).

| Файл | Призначення |
|------|-------------|
| `src/index.js` | точка входу: `/api/health`, `/api/auth/*`, захищені `/api/tasks`, `/api/projects`, `/api/statistics` |
| `src/http.js` | `HttpError`, JSON-відповіді (`Cache-Control: no-store`), перевірка тіла та тексту |
| `src/auth.js` | scrypt-хешування паролів, сесії (SHA-256 токена), rate limiting входу |
| `src/resources.js` | CRUD з фільтрацією за `owner_id` поточного користувача |
| `migrations/0001_initial.sql`, `0002_due_date.sql` | схема практичної № 10 |
| `migrations/0003_auth.sql` | `users`, `sessions`, `owner_id` у `projects` і `tasks` |
| `migrations/0004_login_attempts.sql` | лічильник невдалих спроб входу |
| `test/auth.spec.js` | 25 автотестів (Vitest + `@cloudflare/vitest-plugin`) |
| `scripts/check-auth.mjs` | сценарії 1–17 на запущеному `wrangler dev` |
| `API.md` | документація API |

```sh
npm install                       # .npmrc: legacy-peer-deps=true
npx wrangler d1 migrations apply DB --local
npx wrangler dev --port 8787
npm test                          # автотести
npm run check:auth                # сценарії 1–17 (потрібен запущений wrangler dev)
```

`compatibility_flags: ["nodejs_compat"]` потрібен для `node:crypto` (scrypt). scrypt вимогливий до CPU:
для віддаленого запуску може знадобитися Workers Paid.

`database_id` у `wrangler.jsonc` — заглушка для локальної роботи. Для хмарної бази виконайте
`npx wrangler login` і `npx wrangler d1 create taskflow-db`, підставте отриманий `database_id`.
Міграції `--remote` не застосовувалися.
