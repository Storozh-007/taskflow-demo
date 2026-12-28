# taskflow-api

Серверна частина TaskFlow на Cloudflare Workers.

- **Практична № 9** — навчальний REST API на демонстраційному масиві (коміт `c4d0350`).
- **Практична № 10** — CRUD для проєктів і завдань із постійним зберіганням у **Cloudflare D1** (binding `DB`).
- **Практична № 11** — реєстрація, вхід, серверні сесії, контроль власника записів (`owner_id`).
- **Практична № 12** — версія статусу і `PATCH /api/tasks/:id/status`. Цей самий Worker віддає зібраний сайт.

| Файл | Призначення |
|------|-------------|
| `src/index.js` | точка входу: `/api/health`, `/api/auth/*`, захищені `/api/tasks`, `/api/projects`, `/api/statistics` |
| `src/http.js` | `HttpError`, JSON-відповіді (`Cache-Control: no-store`), перевірка тіла та тексту |
| `src/auth.js` | scrypt-хешування паролів, сесії (SHA-256 токена), rate limiting входу |
| `src/resources.js` | CRUD з фільтрацією за `owner_id` поточного користувача |
| `src/status.js` | зміна статусу картки з перевіркою версії та власника |
| `migrations/0001_initial.sql`, `0002_due_date.sql` | схема практичної № 10 |
| `migrations/0003_auth.sql` | `users`, `sessions`, `owner_id` у `projects` і `tasks` |
| `migrations/0004_login_attempts.sql` | лічильник невдалих спроб входу |
| `migrations/0005_status_revision.sql` | `tasks.status_version` і тригер, що її збільшує |
| `test/auth.spec.js`, `test/status.spec.js` | 35 автотестів (Vitest + `@cloudflare/vitest-plugin`) |
| `scripts/check-auth.mjs` | сценарії 1–17 на запущеному `wrangler dev` |
| `API.md` | документація API |

Конфігурація Worker — у кореневому `wrangler.jsonc`, команди Wrangler виконуються з кореня репозиторію:

```sh
npx wrangler d1 migrations apply DB --local
npm run build && npm run local    # http://127.0.0.1:8787
```

Перевірка з цього каталогу:

```sh
npm install                       # .npmrc: legacy-peer-deps=true
npm test                          # автотести в окремій in-memory D1
npm run check:auth                # сценарії 1–17 практичної № 11, потрібен npm run local
```

`compatibility_flags: ["nodejs_compat"]` потрібен для `node:crypto` (scrypt). scrypt вимогливий до CPU:
на безкоштовному тарифі Workers (10 мс на запит) реєстрація або вхід можуть завершитися помилкою 1102.
