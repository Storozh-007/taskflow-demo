<script setup>
import { storeToRefs } from 'pinia';
import AppTabbar from '../components/AppTabbar.vue';
import TaskCard from '../components/TaskCard.vue';
import { useTasksStore } from '../store/tasks';
import { useProjectsStore } from '../store/projects';
import '../css/task-components.css';
import '../css/task-list.css';

const taskStore = useTasksStore();
const projectStore = useProjectsStore();
// Статистика та список — це getters сховища; storeToRefs() зберігає реактивність.
const { totalTasks, completedTasks, progressTasks, plannedTasks, completionPercent, activeTasks } = storeToRefs(taskStore);
const { projectCount, projectStats } = storeToRefs(projectStore);
</script>
<template>
  <f7-page name="home">
    <f7-navbar title="TaskFlow"><f7-nav-right><f7-link href="/about/" aria-label="Інформація про TaskFlow"><f7-icon f7="info_circle" aria-hidden="true" /></f7-link></f7-nav-right></f7-navbar>
    <div class="app-content tf3-container">
      <div class="page-heading"><h1>Головна</h1><p>Огляд ваших завдань. Проєктів: {{ projectCount }}.</p></div>
      <section class="stats-grid" aria-label="Статистика завдань">
        <div class="stat-card tf3-stat"><f7-icon f7="square_list" aria-hidden="true" /><strong class="stat-value">{{ totalTasks }}</strong><div class="stat-label">Усього завдань</div></div>
        <div class="stat-card stat-card-progress tf3-stat"><f7-icon f7="arrow_2_circlepath" aria-hidden="true" /><strong class="stat-value">{{ progressTasks }}</strong><div class="stat-label">У роботі</div></div>
        <div class="stat-card stat-card-success tf3-stat"><f7-icon f7="checkmark_circle" aria-hidden="true" /><strong class="stat-value">{{ completedTasks }}</strong><div class="stat-label">Виконано</div></div>
        <div class="stat-card stat-card-planned tf3-stat"><f7-icon f7="clock" aria-hidden="true" /><strong class="stat-value">{{ plannedTasks }}</strong><div class="stat-label">Заплановано</div></div>
      </section>
      <section class="tf3-completion"><div><span>Прогрес виконання</span><strong>{{ completionPercent }}%</strong></div><progress :value="completedTasks" :max="totalTasks || 1" aria-label="Частка виконаних завдань">{{ completionPercent }}%</progress></section>
      <section>
        <div class="section-heading"><h2>Актуальні завдання</h2><f7-link href="/tasks/">Переглянути всі</f7-link></div>
        <div v-if="activeTasks.length" class="task-list tf3-task-grid"><TaskCard v-for="task in activeTasks" :key="task.id" :task="task" :project-title="projectStore.projectTitle(task.projectId)" @status-change="taskStore.setTaskStatus" @priority-change="taskStore.setTaskPriority" /></div>
        <div v-else class="tf3-empty">Наразі всі завдання виконані.</div>
      </section>
      <section class="tf6-home-projects" aria-label="Проєкти">
        <div class="section-heading"><h2>Проєкти</h2></div>
        <ul class="tf6-home-list">
          <li v-for="project in projectStats" :key="project.id" class="tf6-home-item">
            <span class="tf6-home-name">{{ project.title }}</span>
            <span class="tf6-home-meta">Невиконаних: <strong>{{ project.activeCount }}</strong> · {{ project.percent }}%</span>
          </li>
        </ul>
      </section>
      <f7-block class="tf10-server-link">
        <f7-link href="/server-data/">Серверні дані</f7-link>
        <span>Проєкти та завдання з бази даних Cloudflare D1</span>
      </f7-block>
      <f7-button fill large href="/tasks/" class="page-action">Перейти до завдань</f7-button>
    </div>
    <template #fixed><AppTabbar active="home" /></template>
  </f7-page>
</template>
