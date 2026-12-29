# TaskFlow

Навчальний PWA-застосунок: Vue 3, Framework7 та Vite.
Практична робота №7: постійне локальне зберігання завдань і проєктів у IndexedDB (бібліотека idb) з інтеграцією до Pinia.
Практична робота №9: окремий REST API на Cloudflare Workers (`taskflow-api/`) та клієнтський модуль `src/services/taskflowApi.js`.
Практична робота №10: база даних Cloudflare D1, CRUD для проєктів і завдань, клієнт `src/services/d1-client.js` і екран «Серверні дані» (`/server-data/`).
Практична робота №11: реєстрація, вхід, серверні сесії та контроль власника записів.
Практична робота №12: Kanban-дошка з офлайн-чергою, узгодження двох клієнтів, публікація PWA та API одним Worker.
Практична робота №13: лічильник невирішених конфліктів статусу на дошці.

Застосунок: https://taskflow-demo.kpidanil.workers.dev

Репозиторій: https://github.com/Storozh-007/taskflow-demo

Попередні версії збережено тегами `kp2-3-complete`, `kp2-4-complete`, `kp2-5-complete`, `kp2-6-complete`.

## Практична №13 — лічильник конфліктів

Рядок стану дошки показує два числа: «У черзі» — скільки змін ще зберігає браузер, «Конфліктів» — на скільки з них сервер відповів 409. Недоступна картка (404) лишається в черзі до рішення користувача, але конфліктом не вважається.

| Файл | Що змінено |
|------|------------|
| `src/services/syncBoard.js` | для 409 і 404 передає код відповіді в полі `issueStatus` |
| `src/services/boardDb.js` | `settle()` записує `issueStatus` разом із поясненням `issue` |
| `src/services/statusConflict.js` | `isStatusConflict()`: код 409, а для записів, збережених до №13, — текст причини |
| `src/pages/KanbanPage.vue` | `conflictCount` поряд із довжиною черги |
| `tests/conflict-count.test.mjs` | чотири тести: `node --test tests/conflict-count.test.mjs` |

Структура IndexedDB не змінилася, тому нова міграція бази не потрібна. Якщо в профілі вже відкривали попередню збірку, нова з’явиться після повторного оновлення сторінки: спершу її має завантажити service worker.

## Практична №12 — офлайн-дошка та публікація

Картку можна перенести в іншу колонку без мережі. Зміна одразу видна на дошці з позначкою «Очікує», лежить у черзі IndexedDB і підтверджується після відповіді API. Якщо статус уже змінив інший клієнт, власник бачить конфлікт і приймає стан сервера.

| Файл | Призначення |
|------|-------------|
| `taskflow-api/migrations/0005_status_revision.sql` | стовпець `status_version` і тригер, що рахує зміни статусу |
| `taskflow-api/src/status.js` | `PATCH /api/tasks/:id/status`: умовний `UPDATE` за id, власником і версією |
| `src/services/boardDb.js` | база `taskflow-board-v12`: `snapshots` (ключ `owner`) і `outbox` (ключ `[owner, taskId]`) |
| `src/services/syncBoard.js` | надсилання черги, свіжий список і запис результату однією транзакцією |
| `src/pages/KanbanPage.vue` | дошка, лічильник черги, панель конфліктів |
| `src/App.vue` | перевірка сесії з кнопкою «Повторити», перемикач «Дошка» / «Завдання і проєкти» |
| `wrangler.jsonc` | один Worker: `dist` для сторінок, `/api` та `/api/*` для коду, прив’язка `DB` |

Черга передається одразу після події `online`, кнопкою «Синхронізувати», після повернення на вкладку, а якщо зв’язок зник непомітно для браузера — повторно кожні 15 секунд.

Реєстрація, вхід і форми працюють лише з мережею. Після перезавантаження дошка відкривається, коли сервер перевірить сесію.

### Локальний запуск

Потрібен Node.js 24 LTS. Усі команди виконуються з кореня репозиторію.

```sh
npm ci
npx wrangler d1 migrations apply DB --local
npm run build
npm run local                 # http://127.0.0.1:8787, сайт і API за однією адресою
```

### Перевірка

```sh
npm test                      # у другому терміналі, поки працює npm run local
npm ci --prefix taskflow-api
npm test --prefix taskflow-api
```

`npm test` перевіряє чергу та синхронізацію (`tests/board.test.mjs`), лічильник конфліктів (`tests/conflict-count.test.mjs`), клієнт API (`tests/api-client.test.mjs`) і зібраний реліз на запущеному Worker (`tests/release.test.mjs`, створює два навчальні акаунти у локальній D1). Тести в `taskflow-api` запускають Worker з окремою базою в пам’яті.

### Публікація

```sh
npx wrangler login
npx wrangler d1 create taskflow-lab12              # отриманий UUID → database_id у wrangler.jsonc
npx wrangler d1 migrations apply DB --remote
npm run deploy                                     # збірка і wrangler deploy
```

## Практична №11 — автентифікація та авторизація

- **Міграції:** `0003_auth.sql` — таблиці `users`, `sessions`, поле `owner_id` у `projects`/`tasks` (номер 0002 був зайнятий `0002_due_date.sql`); `0004_login_attempts.sql` — лічильник невдалих входів (дод. завдання 2). Старі записи мають `owner_id = NULL` і нікому не показуються.
- **Сервер** (`taskflow-api/src/`): `http.js` — `HttpError`, JSON-відповіді з `Cache-Control: no-store`; `auth.js` — scrypt (N=16384, r=8, p=5, сіль 16 байт), випадковий 256-бітний токен, у D1 лише його SHA-256, сесія 8 год, `timingSafeEqual`, однакова відповідь для невідомого email; `resources.js` — CRUD з `WHERE id = ? AND owner_id = ?`, власник береться із сесії, а не з JSON; `index.js` — нова точка входу. Старий незахищений `d1-api.js` видалено. У Wrangler увімкнено `nodejs_compat`.
- **Клієнт:** `src/services/secureApi.js` (Bearer-токен у `sessionStorage`), `src/stores/auth.js` (Pinia), `src/pages/AuthPage.vue`, `src/pages/SecureWorkspace.vue`, нова оболонка `src/App.vue`; попередня — `src/AppBeforeAuth.vue`. Vite proxy `/api → :8787`, Service Worker не обслуговує `/api/*`.
- **Адаптація до схеми №10:** ідентифікатори — UUID (TEXT), поля `projectId`, `dueDate`, `createdAt`, `updatedAt`.
- **Додаткові завдання:** повідомлення «Сесія завершилася» (таймер `expiresAt` + подія 401); rate limiting входу — 5 помилок за 15 хв → 429 + `Retry-After` на 15 хв, ключ `SHA-256(email|IP)`; тест, що `owner_id` у JSON ігнорується; пропозиція прив’язки IndexedDB до `user_id` — у звіті.

```sh
npm run local                         # термінал 1
npm run dev                           # термінал 2: http://localhost:5173, /api іде на :8787
cd taskflow-api && npm run check:auth # сценарії 1–17 проти запущеного Worker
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

Серверна частина лежить у каталозі [`taskflow-api/`](taskflow-api/) (точка входу `src/index.js`). З практичної №12 її конфігурація — у кореневому `wrangler.jsonc`. Документація маршрутів — [`taskflow-api/API.md`](taskflow-api/API.md).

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

Після `git push origin main` Cloudflare збирає проєкт і автоматично оновлює PWA та API на https://taskflow-demo.kpidanil.workers.dev. Міграції D1 ця збірка не запускає: перед пушем виконайте `npx wrangler d1 migrations apply DB --remote`.
