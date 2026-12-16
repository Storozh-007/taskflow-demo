<script setup>
// Практична № 11: навчальна оболонка TaskFlow з автентифікацією.
// Попередня версія з Kanban, IndexedDB і маршрутами збережена в AppBeforeAuth.vue.
import { onMounted, onUnmounted, ref } from 'vue';
import { useAuthStore } from './stores/auth.js';
import AuthPage from './pages/AuthPage.vue';
import SecureWorkspace from './pages/SecureWorkspace.vue';
import './css/secure.css';

const auth = useAuthStore();
const error = ref('');
const unauthorized = () => auth.expire();
onMounted(async () => {
  window.addEventListener('taskflow:unauthorized', unauthorized);
  try { await auth.restore(); }
  catch (e) { error.value = e.message; }
});
onUnmounted(() => window.removeEventListener('taskflow:unauthorized', unauthorized));
</script>

<template>
  <f7-app name="TaskFlow" theme="auto">
    <f7-view main>
      <f7-page>
        <f7-navbar title="TaskFlow" />
        <f7-block v-if="!auth.ready">Перевірка сесії…</f7-block>
        <f7-block v-else-if="error">
          {{ error }}. Оновіть сторінку після відновлення мережі.
        </f7-block>
        <SecureWorkspace v-else-if="auth.authenticated" :key="auth.user.id" />
        <AuthPage v-else />
      </f7-page>
    </f7-view>
  </f7-app>
</template>
