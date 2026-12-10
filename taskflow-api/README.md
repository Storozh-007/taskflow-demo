# taskflow-api

Серверна частина TaskFlow (практична робота № 9): навчальний REST API на Cloudflare Workers.
Дані демонстраційні (масив із 3 завдань), POST `/api/tasks/validate` лише перевіряє дані без збереження.
Справжнє збереження (Cloudflare D1) — у практичній № 10.

- `src/index.js` — маршрути, CORS, валідація, JSON-відповіді
- `test/index.spec.js` — 23 автотести (vitest + `@cloudflare/vitest-plugin`)
- `scripts/smoke.mjs` — 12 сценаріїв розділу 6 на запущеному сервері
- `API.md` — документація API (додаткове завдання 5)

```sh
npm install          # .npmrc містить legacy-peer-deps=true (див. звіт, розділ «Проблеми»)
npx wrangler dev     # http://localhost:8787
npm run smoke
npm test
```
