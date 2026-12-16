# TaskFlow

Навчальний PWA-застосунок: Vue 3, Framework7 та Vite.
Практична робота №7: постійне локальне зберігання завдань і проєктів у IndexedDB (бібліотека idb) з інтеграцією до Pinia.
Практична робота №9: окремий REST API на Cloudflare Workers (`taskflow-api/`) та клієнтський модуль `src/services/taskflowApi.js`.
Практична робота №10: база даних Cloudflare D1, CRUD для проєктів і завдань, клієнт `src/services/d1-client.js` і екран «Серверні дані» (`/server-data/`).
Практична робота №11: реєстрація, вхід, серверні сесії та контроль власника записів (гілка `practical-11-auth`).

Застосунок: https://taskflow-demo.kpidanil.workers.dev

Репозиторій: https://github.com/Storozh-007/taskflow-demo

Попередні версії збережено тегами `kp2-3-complete`, `kp2-4-complete`, `kp2-5-complete`, `kp2-6-complete`.

## Практична №11 — автентифікація та авторизація

- **Міграції:** `0003_auth.sql` — таблиці `users`, `sessions`, поле `owner_id` у `projects`/`tasks` (номер 0002 був зайнятий `0002_due_date.sql`); `0004_login_attempts.sql` — лічильник невдалих входів (дод. завдання 2). Старі записи мають `owner_id = NULL` і нікому не показуються.
- **Сервер** (`taskflow-api/src/`): `http.js` — `HttpError`, JSON-відповіді з `Cache-Control: no-store`; `auth.js` — scrypt (N=16384, r=8, p=5, сіль 16 байт), випадковий 256-бітний токен, у D1 лише його SHA-256, сесія 8 год, `timingSafeEqual`, однакова відповідь для невідомого email; `resources.js` — CRUD з `WHERE id = ? AND owner_id = ?`, власник береться із сесії, а не з JSON; `index.js` — нова точка входу. Старий незахищений `d1-api.js` видалено. У Wrangler увімкнено `nodejs_compat`.
- **Клієнт:** `src/services/secureApi.js` (Bearer-токен у `sessionStorage`), `src/stores/auth.js` (Pinia), `src/pages/AuthPage.vue`, `src/pages/SecureWorkspace.vue`, нова оболонка `src/App.vue`; попередня — `src/AppBeforeAuth.vue`. Vite proxy `/api → :8787`, Service Worker не обслуговує `/api/*`.
- **Адаптація до схеми №10:** ідентифікатори — UUID (TEXT), поля `projectId`, `dueDate`, `createdAt`, `updatedAt`.
- **Додаткові завдання:** повідомлення «Сесія завершилася» (таймер `expiresAt` + подія 401); rate limiting входу — 5 помилок за 15 хв → 429 + `Retry-After` на 15 хв, ключ `SHA-256(email|IP)`; тест, що `owner_id` у JSON ігнорується; пропозиція прив’язки IndexedDB до `user_id` — у звіті.

```sh
cd taskflow-api && npm install
npx wrangler d1 migrations apply DB --local
npx wrangler dev --port 8787          # термінал 1
npm run dev                           # термінал 2, у корені: http://localhost:5173
cd taskflow-api && npm test           # 25 автотестів (in-memory D1)
cd taskflow-api && npm run check:auth # сценарії 1–17 проти wrangler dev
```

## Практична №10 — Cloudflare D1 та CRUD

- `taskflow-api/migrations/0001_initial.sql` — таблиці `projects` і `tasks` (UUID, CHECK для статусу/пріоритету, `projectId REFERENCES projects(id) ON DELETE SET NULL`, індекси); `0002_due_date.sql` — поле `dueDate`.
- `taskflow-api/src/d1-api.js` (у №11 замінено на `auth.js` + `resources.js`) — `GET/POST/PUT/DELETE` для `/api/projects` і `/api/tasks`, `/api/health` з перевіркою БД, параметризовані запити `prepare().bind()`, валідація (400/404/405/415), CORS лише для Vite.
- Додаткові завдання: фільтр `?status=`, пошук `?q=` (LIKE з екрануванням), `dueDate`, `/api/statistics` (GROUP BY), `limit`/`offset`, окремі перевірки 404 при видаленні та 400 для зламаного JSON.
- `src/services/d1-client.js` і `src/pages/ServerDataPage.vue` — окремий екран «Серверні дані» (посилання на головній). Pinia, IndexedDB і локальні сторінки не змінювалися.

```sh
cd taskflow-api && npm install
npx wrangler d1 migrations apply taskflow-db --local
npx wrangler dev --port 8787
# у корені фронтенду: .env.local → VITE_API_URL=http://localhost:8787
npm run dev -- --port 5173 --strictPort
```

Документація: [`taskflow-api/API.md`](taskflow-api/API.md). Перевірка: `npm test`, `npm run check:auth` у `taskflow-api`.

## Практична №9 — REST API для TaskFlow

Серверна частина лежить у каталозі [`taskflow-api/`](taskflow-api/) — це окремий проєкт Cloudflare Worker зі своїм `package.json` і `wrangler.jsonc` (точка входу `src/index.js`). Документація маршрутів — [`taskflow-api/API.md`](taskflow-api/API.md).

| Метод | Шлях | Призначення | Код |
|-------|------|-------------|-----|
| GET | `/api/health` | перевірка доступності | 200 |
| GET | `/api/tasks` | перелік, фільтри `status`, `priority`, `q`, `limit`, `offset` | 200 / 422 |
| GET | `/api/tasks/{id}` | одне завдання | 200 / 404 |
| POST | `/api/tasks/validate` | перевірка даних без збереження | 200 / 400 / 422 |
| GET | `/api/stats` | кількість завдань за статусами | 200 |
| OPTIONS | `/api/...` | CORS preflight | 204 / 403 |

Клієнт: `src/services/taskflowApi.js` (`getHealth`, `getTasks`, `getTask`, `getStats`, `validateTask`), таймаут через `AbortController`, адреса API — змінна `VITE_TASKFLOW_API_URL` (див. `.env.example`). Pinia та IndexedDB не змінюються.

```sh
# термінал 1
cd taskflow-api && npm install && npx wrangler dev
# термінал 2
npm run dev
# Chrome DevTools → Console на http://localhost:5173
const api = await import('/src/services/taskflowApi.js')
await api.getTasks({ status: 'done' })
```

Перевірка API: `cd taskflow-api && npm run smoke` (12 сценаріїв на запущеному сервері) та `npm test` (23 автотести).

## Що реалізовано (практична №7)

1. **`src/services/database.js`** — база `taskflow-db` (версія 1) зі сховищами `tasks` (ключ `id`), `projects` (ключ `id`), `metadata`; читання знімка в одній `readonly`-транзакції та атомарний запис у `readwrite`-транзакції з явним `abort()` у разі помилки.
2. **`src/services/persistence.js`** — hydration через `$patch()` до монтування, одноразовий запис демонстраційних даних (прапорець `initialized`), `$subscribe()` на обох сховищах Pinia (зберігаються лише `tasks`, `projects`, `nextProjectId`; фільтри — ні), черга записів, стани `loading / saving / saved / error`, повторна спроба.
3. **`src/main.js`** — `bootstrap()`: Pinia → відновлення з IndexedDB → `app.mount()`.
4. **`TasksPage.vue`** — індикатор «Локальне збереження», кнопка «Повторити збереження», час останнього збереження, експорт та імпорт JSON.
5. **`src/css/persistence.css`** — оформлення індикатора (світла й темна теми, адаптивність).
6. Сховища Pinia (`store/tasks.js`, `store/projects.js`) не змінювалися.

### Додаткові завдання (1–6)

| № | Завдання | Де реалізовано |
|---|----------|----------------|
| 1 | Експорт JSON | `TasksPage.vue`, `buildExport()` |
| 2 | Імпорт JSON з перевіркою структури та підтвердженням | `validateSnapshot()`, `replaceAllData()` |
| 3 | Точкове видалення запису методом `delete()` | `deleteRecord()` у `database.js` |
| 4 | `lastSavedAt` у `metadata` та на сторінці | `writeSnapshot()`, `TasksPage.vue` |
| 5 | Сторінка «Налаштування» (лічильники з IndexedDB) | `SettingsPage.vue`, маршрут `/settings/` |
| 6 | Синхронізація двох вкладок через BroadcastChannel | `persistence.js` |

Із практичних №5–6 збережено пошук, фільтри, сортування, проєкти, статистику й видалення з підтвердженням.

## Запуск та тестування

```sh
npm ci
npm run dev
```

Юніт-тести сховища (Node.js Test Runner):

```sh
npm test
```

Production-збірка та локальний попередній перегляд:

```sh
npm run build
npm run preview
```

## Структура каталогу src

```text
src/
├── components/
│   ├── AppTabbar.vue
│   ├── PriorityBadge.vue
│   ├── StatusBadge.vue
│   ├── TaskCard.vue            # Оновлено (projectTitle)
│   ├── TaskCounter.vue
│   ├── TaskForm.vue            # Оновлено (практична №5)
│   └── TaskListControls.vue    # Створено (практична №5)
├── css/
│   ├── app.css
│   ├── task-components.css
│   └── task-list.css           # Створено (практична №5)
├── data/
│   └── tasks.js
├── pages/
│   ├── AboutPage.vue
│   ├── HelpPage.vue
│   ├── HomePage.vue
│   └── TasksPage.vue           # Оновлено (практична №5)
├── services/                   # database.js, persistence.js (IndexedDB)
├── store/
│   └── tasks.js                # Оновлено (практична №5)
├── App.vue
├── main.js
└── routes.js
tests/
└── store.test.mjs
```

## Автоматична публікація з GitHub

Cloudflare Workers Builds підключено до репозиторію `Storozh-007/taskflow-demo`.
- Production branch: `main`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

Після `git push origin main` Cloudflare збирає проєкт і автоматично оновлює PWA на https://taskflow-demo.kpidanil.workers.dev.
