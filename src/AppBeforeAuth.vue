<template>
  <f7-app v-bind="appParams"><f7-view main url="/" class="safe-areas" /></f7-app>
</template>
<script setup>
// Оболонка практичних № 2–10 з локальними даними. Не входить до збірки релізу.
// Перед монтуванням їй потрібен initializePersistence(pinia) з services/persistence.js.
import routes from './routes.js';
const appParams = { name: 'TaskFlow', id: 'com.taskflow.app', theme: 'auto', routes };
</script>
