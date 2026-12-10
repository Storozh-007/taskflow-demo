<template>
  <f7-page name="server-data">
    <f7-navbar title="Серверні дані" back-link="Назад" />
    <f7-block class="server-data">
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="busy" role="status">Завантаження...</p>
      <button :disabled="busy" @click="load">Оновити дані</button>
      <!-- Дод. 4: статистика з GET /api/statistics (GROUP BY status) -->
      <p v-if="stats" class="server-stats">
        Усього завдань: {{ stats.total }} · до виконання: {{ stats.byStatus.todo }} ·
        у роботі: {{ stats.byStatus.in_progress }} · виконано: {{ stats.byStatus.done }} ·
        проєктів: {{ stats.projects }}
      </p>
      <h2>Проєкти</h2>
      <form @submit.prevent="saveProject">
        <input v-model="project.name" required maxlength="100"
          placeholder="Назва проєкту" aria-label="Назва проєкту" />
        <textarea v-model="project.description" maxlength="2000"
          placeholder="Опис" aria-label="Опис проєкту" />
        <button :disabled="busy">{{ projectId ? 'Зберегти' : 'Додати' }}</button>
        <button type="button" :disabled="busy" @click="resetProject">Скасувати</button>
      </form>
      <article v-for="p in projects" :key="p.id">
        <strong>{{ p.name }}</strong><p>{{ p.description }}</p>
        <button :disabled="busy" @click="editProject(p)">Редагувати</button>
        <button :disabled="busy" @click="removeProject(p)">Видалити</button>
      </article>
      <h2>Завдання</h2>
      <form @submit.prevent="saveTask">
        <input v-model="task.title" required maxlength="150"
          placeholder="Назва завдання" aria-label="Назва завдання" />
        <textarea v-model="task.description" maxlength="2000"
          placeholder="Опис" aria-label="Опис завдання" />
        <label>Статус
          <select v-model="task.status">
            <option value="todo">До виконання</option>
            <option value="in_progress">У роботі</option>
            <option value="done">Виконано</option>
          </select>
        </label>
        <label>Пріоритет
          <select v-model="task.priority">
            <option value="low">Низький</option>
            <option value="medium">Середній</option>
            <option value="high">Високий</option>
          </select>
        </label>
        <label>Проєкт
          <select v-model="task.projectId">
            <option :value="null">Без проєкту</option>
            <option v-for="p in projects" :key="p.id" :value="p.id">
              {{ p.name }}
            </option>
          </select>
        </label>
        <!-- Дод. 3: дедлайн завдання -->
        <label>Дедлайн
          <input v-model="task.dueDate" type="date" aria-label="Дедлайн завдання" />
        </label>
        <button :disabled="busy">{{ taskId ? 'Зберегти' : 'Додати' }}</button>
        <button type="button" :disabled="busy" @click="resetTask">Скасувати</button>
      </form>
      <!-- Дод. 1, 2: фільтр за статусом і пошук за назвою виконуються на сервері -->
      <form class="server-filter" @submit.prevent="load">
        <label>Фільтр за статусом
          <select v-model="filter.status" @change="load">
            <option value="">Усі статуси</option>
            <option value="todo">До виконання</option>
            <option value="in_progress">У роботі</option>
            <option value="done">Виконано</option>
          </select>
        </label>
        <input v-model="filter.q" type="search" maxlength="150"
          placeholder="Пошук за назвою" aria-label="Пошук завдань за назвою" />
        <button :disabled="busy">Знайти</button>
      </form>
      <article v-for="t in tasks" :key="t.id">
        <strong>{{ t.title }}</strong><p>{{ t.description }}</p>
        <p>{{ t.status }} / {{ t.priority }} / {{ projectName(t.projectId) }}</p>
        <p v-if="t.dueDate">Дедлайн: {{ t.dueDate }}</p>
        <button :disabled="busy" @click="editTask(t)">Редагувати</button>
        <button :disabled="busy" @click="removeTask(t)">Видалити</button>
      </article>
      <p v-if="!busy && !tasks.length">Завдань не знайдено.</p>
    </f7-block>
  </f7-page>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { projectsApi, tasksApi, getStatistics } from '../services/d1-client.js';

const projects = ref([]);
const tasks = ref([]);
const stats = ref(null);
const busy = ref(false);
const error = ref('');
const projectId = ref(null);
const taskId = ref(null);
const filter = ref({ status: '', q: '' });

const newProject = () => ({ name: '', description: '' });
const newTask = () => ({ title: '', description: '', status: 'todo',
  priority: 'medium', projectId: null, dueDate: '' });
const project = ref(newProject());
const task = ref(newTask());

async function execute(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try { await action(); }
  catch (e) { error.value = e.message; }
  finally { busy.value = false; }
}

async function refresh() {
  const [p, t, s] = await Promise.all([
    projectsApi.list(), tasksApi.list(filter.value), getStatistics(),
  ]);
  projects.value = p;
  tasks.value = t;
  stats.value = s;
  if (task.value.projectId && !p.some(x => x.id === task.value.projectId)) {
    task.value.projectId = null;
  }
}

const load = () => execute(refresh);
onMounted(load);

function resetProject() {
  projectId.value = null;
  project.value = newProject();
}

function resetTask() {
  taskId.value = null;
  task.value = newTask();
}

function editProject(p) {
  projectId.value = p.id;
  project.value = { name: p.name, description: p.description };
}

function editTask(t) {
  taskId.value = t.id;
  task.value = { title: t.title, description: t.description,
    status: t.status, priority: t.priority, projectId: t.projectId,
    dueDate: t.dueDate || '' };
}

function projectName(id) {
  return projects.value.find(p => p.id === id)?.name || 'Без проєкту';
}

const saveProject = () => execute(async () => {
  if (projectId.value) await projectsApi.update(projectId.value, project.value);
  else await projectsApi.create(project.value);
  resetProject();
  await refresh();
});

const saveTask = () => execute(async () => {
  const data = { ...task.value, dueDate: task.value.dueDate || null };
  if (taskId.value) await tasksApi.update(taskId.value, data);
  else await tasksApi.create(data);
  resetTask();
  await refresh();
});

function removeProject(p) {
  if (!window.confirm(`Видалити проєкт ${p.name}?`)) return;
  return execute(async () => {
    await projectsApi.remove(p.id);
    if (projectId.value === p.id) resetProject();
    await refresh();
  });
}

function removeTask(t) {
  if (!window.confirm(`Видалити завдання ${t.title}?`)) return;
  return execute(async () => {
    await tasksApi.remove(t.id);
    if (taskId.value === t.id) resetTask();
    await refresh();
  });
}
</script>

<style scoped>
.server-data form, .server-data article {
  display: grid;
  gap: 8px;
  padding: 12px;
  margin: 12px 0;
  border: 1px solid var(--f7-list-item-border-color, #999);
  border-radius: 8px;
}
.server-data input, .server-data textarea, .server-data select,
.server-data button {
  box-sizing: border-box;
  width: 100%;
  padding: 8px;
  min-height: 40px;
  border: 1px solid #888;
  border-radius: 6px;
  color: inherit;
  background: transparent;
}
.server-data button { cursor: pointer; }
.server-data button:disabled { opacity: .5; cursor: default; }
.server-data p { overflow-wrap: anywhere; }
.server-data .server-stats { font-size: 14px; opacity: .8; }
</style>
