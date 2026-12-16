<script setup>
// Практична № 11: приватний робочий простір — CRUD проєктів і завдань
// поточного користувача через захищений API.
import { ref, computed, onMounted } from 'vue';
import { api, explain } from '../services/secureApi.js';
import { useAuthStore } from '../stores/auth.js';

const auth = useAuthStore();
const kind = ref('tasks');
const rows = ref([]);
const projects = ref([]);
const editing = ref(null);
const title = ref('');
const status = ref('todo');
const priority = ref('medium');
const description = ref('');
const projectId = ref(null);
const error = ref('');
const busy = ref(false);

const statusLabel = { todo: 'Нове', in_progress: 'У процесі', done: 'Виконано' };
const statusClass = { todo: 'status-todo', in_progress: 'status-progress', done: 'status-done' };
const priorityLabel = { low: 'Низький', medium: 'Середній', high: 'Високий' };
const projectName = computed(() => Object.fromEntries(projects.value.map(p => [p.id, p.name])));

function reset() {
  editing.value = null; title.value = ''; description.value = '';
  status.value = 'todo'; priority.value = 'medium'; projectId.value = null;
}
async function load() {
  projects.value = await api('/projects');
  rows.value = kind.value === 'projects' ? projects.value : await api('/tasks');
}
async function run(action) {
  if (busy.value) return;
  busy.value = true; error.value = '';
  try { await action(); }
  catch (e) { error.value = explain(e); }
  finally { busy.value = false; }
}
function switchKind(value) {
  if (kind.value === value) return;
  kind.value = value; reset(); run(load);
}
function edit(row) {
  editing.value = row.id; title.value = row.title ?? row.name;
  description.value = row.description ?? ''; status.value = row.status ?? 'todo';
  priority.value = row.priority ?? 'medium'; projectId.value = row.projectId ?? null;
}
function save() {
  return run(async () => {
    const data = kind.value === 'projects'
      ? { name: title.value, description: description.value }
      : {
          title: title.value, description: description.value, status: status.value,
          priority: priority.value, projectId: projectId.value,
        };
    const base = `/${kind.value}`;
    await api(editing.value === null ? base : `${base}/${editing.value}`,
      editing.value === null ? 'POST' : 'PUT', data);
    reset(); await load();
  });
}
function remove(id) {
  return run(async () => {
    await api(`/${kind.value}/${id}`, 'DELETE'); reset(); await load();
  });
}
onMounted(() => run(load));
</script>

<template>
  <div class="secure-shell">
    <div class="secure-user">
      <div class="secure-user__avatar" aria-hidden="true">{{ auth.user.email[0].toUpperCase() }}</div>
      <div class="secure-user__info">
        <span>Ви увійшли як</span>
        <strong data-testid="current-email">{{ auth.user.email }}</strong>
      </div>
      <button class="button button-outline" :disabled="busy" @click="run(() => auth.logout())">Вийти</button>
    </div>

    <div class="segmented segmented-strong secure-tabs" role="tablist">
      <button class="button" :class="{ 'button-active': kind === 'tasks' }" :disabled="busy"
        role="tab" :aria-selected="kind === 'tasks'" @click="switchKind('tasks')">Завдання</button>
      <button class="button" :class="{ 'button-active': kind === 'projects' }" :disabled="busy"
        role="tab" :aria-selected="kind === 'projects'" @click="switchKind('projects')">Проєкти</button>
    </div>

    <form class="secure-form" @submit.prevent="save">
      <h2>{{ editing === null ? 'Новий запис' : 'Редагування' }} · {{ kind === 'tasks' ? 'завдання' : 'проєкт' }}</h2>
      <fieldset :disabled="busy">
        <label class="secure-field">Назва
          <input v-model="title" required :maxlength="kind === 'tasks' ? 150 : 100" />
        </label>
        <label class="secure-field">Опис
          <textarea v-model="description" maxlength="2000" rows="2" />
        </label>
        <div v-if="kind === 'tasks'" class="secure-grid">
          <label class="secure-field">Статус
            <select v-model="status">
              <option value="todo">Нове</option>
              <option value="in_progress">У процесі</option>
              <option value="done">Виконано</option>
            </select>
          </label>
          <label class="secure-field">Пріоритет
            <select v-model="priority">
              <option value="low">Низький</option>
              <option value="medium">Середній</option>
              <option value="high">Високий</option>
            </select>
          </label>
          <label class="secure-field">Проєкт
            <select v-model="projectId">
              <option :value="null">Без проєкту</option>
              <option v-for="p in projects" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </label>
        </div>
        <div class="secure-actions">
          <button class="button button-fill" type="submit">{{ editing === null ? 'Створити' : 'Зберегти' }}</button>
          <button class="button" type="button" @click="reset">Скасувати</button>
        </div>
      </fieldset>
      <p v-if="error" class="secure-error" role="alert">{{ error }}</p>
    </form>

    <div class="section-header">
      <h2>{{ kind === 'tasks' ? 'Мої завдання' : 'Мої проєкти' }}</h2>
      <span>{{ rows.length }} запис(ів)</span>
    </div>
    <p v-if="!rows.length" class="secure-empty">Немає записів</p>
    <div class="task-list">
      <article v-for="row in rows" :key="row.id" class="task-card" :class="{ 'task-card--editing': editing === row.id }">
        <div v-if="kind === 'tasks'" class="task-card__top">
          <span class="task-card__status" :class="statusClass[row.status]">{{ statusLabel[row.status] }}</span>
          <span class="task-card__priority" :class="`priority-${row.priority}`">{{ priorityLabel[row.priority] }}</span>
        </div>
        <h3 class="task-card__title">{{ row.title ?? row.name }}</h3>
        <p v-if="row.description" class="task-card__description">{{ row.description }}</p>
        <p v-if="row.projectId" class="secure-meta">📁 {{ projectName[row.projectId] }}</p>
        <div class="secure-actions">
          <button class="button button-small button-tonal" :disabled="busy" @click="edit(row)">Ред.</button>
          <button class="button button-small color-red" :disabled="busy" @click="remove(row.id)">Вид.</button>
        </div>
      </article>
    </div>
  </div>
</template>
