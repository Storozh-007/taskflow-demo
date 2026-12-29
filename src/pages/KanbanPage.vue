<script setup>
// Практична № 12: дошка, що працює без мережі.
// Показує підтверджений знімок, а поверх нього — наміри з черги IndexedDB.
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { discard, enqueue, readBoard } from '../services/boardDb.js';
import { isStatusConflict } from '../services/statusConflict.js';
import { syncBoard } from '../services/syncBoard.js';
import { explain, session } from '../services/secureApi.js';
import '../css/kanban.css';

const props = defineProps({ owner: { type: String, required: true } });
defineEmits(['open-workspace']);

const statuses = { todo: 'Нові', in_progress: 'У роботі', done: 'Виконано' };
const RETRY_MS = 15_000;

// Компонент живе в межах однієї сесії (:key в App.vue), тож токен завжди належить цьому owner
const token = session.get();

const cards = ref(null); // null — сервер ще не підтвердив жодного списку
const pending = ref([]);
const online = ref(navigator.onLine);
const syncing = ref(false);
const error = ref('');

const columns = computed(() => {
  const edits = new Map(pending.value.map(edit => [edit.taskId, edit]));
  const shown = (cards.value ?? []).map(card => {
    const edit = edits.get(card.id);
    // Відкладена зміна видна одразу; після конфлікту показуємо стан сервера
    return { ...card, edit, status: edit && !edit.issue ? edit.status : card.status };
  });
  return Object.entries(statuses).map(([id, title]) =>
    ({ id, title, cards: shown.filter(card => card.status === id) }));
});

// Для конфлікту (409) картка є у знімку, для недоступного завдання (404) — уже ні
const problems = computed(() => pending.value.filter(edit => edit.issue).map(edit =>
  ({ ...edit, server: cards.value?.find(card => card.id === edit.taskId)?.status })));

// Практична № 13: зміни, на які сервер відповів 409. Запис із 404 лишається в черзі, але сюди не входить
const conflictCount = computed(() => pending.value.filter(isStatusConflict).length);

const hint = computed(() => {
  if (error.value) return error.value;
  if (syncing.value) return 'Обмін із сервером…';
  if (problems.value.length) return 'Є відхилені сервером зміни. Потрібне ваше рішення.';
  if (pending.value.length) {
    return online.value
      ? 'Чекає підтвердження сервера.'
      : 'Збережено в браузері, піде на сервер після підключення.';
  }
  if (!cards.value) return online.value ? 'Завантаження дошки…' : 'Щоб завантажити дошку, потрібна мережа.';
  return online.value ? 'Усі зміни підтверджено сервером.' : 'Дошка показує останній підтверджений список.';
});

async function refresh() {
  const state = await readBoard(props.owner);
  cards.value = state.cards;
  pending.value = state.pending;
}

let again = false;
let closed = false;
let retry;
async function sync() {
  // Зміна, додана під час обміну, піде наступним колом
  if (syncing.value) { again = true; return; }
  clearTimeout(retry);
  syncing.value = true;
  error.value = '';
  try {
    do {
      again = false;
      await syncBoard(props.owner, token);
      await refresh();
    } while (again && !closed);
  } catch (e) {
    // Черга не зачеплена: наступна спроба повторить той самий запит
    error.value = `${explain(e)}.${pending.value.length ? ' Черга збережена в браузері.' : ''}`;
    // Зв'язок може зникнути й без події offline, тоді повторюємо самі
    if (e.offline && online.value && !closed && pending.value.some(edit => !edit.issue)) {
      retry = setTimeout(sync, RETRY_MS);
    }
  } finally {
    syncing.value = false;
  }
}

async function move(card, select) {
  error.value = '';
  try {
    await enqueue(props.owner, card, select.value);
  } catch (e) {
    select.value = card.status;
    if (e.name !== 'ConstraintError') {
      error.value = 'Браузер не зміг зберегти зміну.';
      return;
    }
    // Зміну цієї картки вже поставила в чергу інша вкладка: покажемо саме її
    error.value = 'Попередню зміну цієї картки ще не узгоджено.';
  }
  await refresh();
  if (online.value) sync();
}

async function resolve(edit) {
  await discard(edit);
  await refresh();
}

async function open() {
  try {
    await refresh();
  } catch {
    error.value = 'Браузер не відкрив локальну базу дошки.';
    return;
  }
  if (online.value) sync();
}
// Поки вкладка була у фоні, картку могли змінити в іншій вкладці або на іншому пристрої
function returned() { if (document.visibilityState === 'visible') open(); }
function connected() { online.value = true; sync(); }
function disconnected() { online.value = false; error.value = ''; }

onMounted(() => {
  window.addEventListener('online', connected);
  window.addEventListener('offline', disconnected);
  document.addEventListener('visibilitychange', returned);
  open();
});
onUnmounted(() => {
  closed = true;
  clearTimeout(retry);
  window.removeEventListener('online', connected);
  window.removeEventListener('offline', disconnected);
  document.removeEventListener('visibilitychange', returned);
});
</script>

<template>
  <section class="kanban" aria-label="Kanban-дошка">
    <div class="kanban-sync" :class="{ 'kanban-sync--offline': !online }">
      <div role="status">
        <p class="kanban-sync__state">
          <span class="kanban-sync__dot" aria-hidden="true" />
          {{ online ? 'Онлайн' : 'Офлайн' }} · У черзі: {{ pending.length }} · Конфліктів: {{ conflictCount }}
        </p>
        <p class="kanban-sync__hint">{{ hint }}</p>
      </div>
      <button class="button button-outline" type="button" :disabled="syncing" @click="sync">
        Синхронізувати
      </button>
    </div>

    <article v-for="edit in problems" :key="edit.key" class="kanban-problem" role="alert">
      <div>
        <p><strong>{{ edit.title }}</strong> · {{ edit.issue }}</p>
        <p>
          <template v-if="edit.server">Стан сервера: {{ statuses[edit.server] }}. </template>
          Ваш вибір: {{ statuses[edit.status] }}.
        </p>
      </div>
      <button class="button button-fill" type="button" @click="resolve(edit)">
        {{ edit.server ? 'Прийняти стан сервера' : 'Прибрати намір' }}
      </button>
    </article>

    <p v-if="cards === null" class="secure-empty">Картки з’являться після першого обміну із сервером</p>
    <template v-else>
      <div class="kanban-columns">
        <section v-for="column in columns" :key="column.id" class="kanban-column" :class="`kanban-column--${column.id}`">
          <h2>{{ column.title }} <span>{{ column.cards.length }}</span></h2>
          <article v-for="card in column.cards" :key="card.id" class="kanban-card"
            :class="{ 'kanban-card--pending': card.edit && !card.edit.issue, 'kanban-card--conflict': card.edit?.issue }">
            <h3>{{ card.title }}</h3>
            <p v-if="card.edit" class="kanban-card__badge">{{ card.edit.issue ? 'Конфлікт' : 'Очікує' }}</p>
            <label class="secure-field">Статус
              <!-- Новий вибір заблоковано, доки попередній не узгоджено -->
              <select name="status" :value="card.status" :disabled="Boolean(card.edit)" @change="move(card, $event.target)">
                <option v-for="(title, id) in statuses" :key="id" :value="id">{{ title }}</option>
              </select>
            </label>
          </article>
          <p v-if="!column.cards.length" class="kanban-column__empty">Немає карток</p>
        </section>
      </div>
      <p v-if="!cards.length" class="kanban-start">
        На дошці поки порожньо. Створіть першу картку в розділі
        <button type="button" @click="$emit('open-workspace')">«Завдання і проєкти»</button>.
      </p>
    </template>
  </section>
</template>
