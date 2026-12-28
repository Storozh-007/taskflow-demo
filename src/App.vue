<script setup>
// Практична № 11: оболонка TaskFlow з автентифікацією.
// Практична № 12: після перевірки сесії відкривається дошка, форми № 11 — поруч.
// Попередня версія з локальним Kanban і маршрутами збережена в AppBeforeAuth.vue.
import { onMounted, onUnmounted, ref } from 'vue';
import { useAuthStore } from './stores/auth.js';
import { explain } from './services/secureApi.js';
import AuthPage from './pages/AuthPage.vue';
import KanbanPage from './pages/KanbanPage.vue';
import SecureWorkspace from './pages/SecureWorkspace.vue';
import './css/secure.css';

const auth = useAuthStore();
const screen = ref('board');
const startError = ref('');
const leaving = ref(false);
const leaveError = ref('');

// Приватна дошка відкривається лише після відповіді сервера про сесію
async function checkSession() {
  startError.value = '';
  try { await auth.restore(); }
  catch (e) { startError.value = explain(e); }
}
async function leave() {
  leaving.value = true;
  leaveError.value = '';
  try {
    await auth.logout();
    screen.value = 'board';
  } catch (e) {
    leaveError.value = `${explain(e)}. Сесію не завершено.`;
  } finally {
    leaving.value = false;
  }
}
const unauthorized = () => auth.expire();

onMounted(() => {
  window.addEventListener('taskflow:unauthorized', unauthorized);
  checkSession();
});
onUnmounted(() => window.removeEventListener('taskflow:unauthorized', unauthorized));
</script>

<template>
  <f7-app name="TaskFlow" theme="auto">
    <f7-view main>
      <f7-page>
        <f7-navbar title="TaskFlow" />
        <f7-block v-if="!auth.ready">Перевірка сесії…</f7-block>
        <div v-else-if="startError" class="secure-shell">
          <div class="auth-card" role="alert">
            <h1>{{ startError }}</h1>
            <p class="auth-card__hint">
              Дошка відкриється, коли сервер перевірить сесію.
              Непередані зміни залишаються в цьому браузері.
            </p>
            <button class="button button-fill button-large" type="button" @click="checkSession">Повторити</button>
          </div>
        </div>
        <div v-else-if="auth.authenticated" class="app-shell">
          <header class="secure-user">
            <div class="secure-user__avatar" aria-hidden="true">{{ auth.user.email[0].toUpperCase() }}</div>
            <div class="secure-user__info">
              <span>Ви увійшли як</span>
              <strong data-testid="current-email">{{ auth.user.email }}</strong>
            </div>
            <button class="button button-outline" type="button" :disabled="leaving" @click="leave">Вийти</button>
          </header>
          <p v-if="leaveError" class="secure-error" role="alert">{{ leaveError }}</p>
          <div class="segmented segmented-strong secure-tabs" role="tablist">
            <button class="button" :class="{ 'button-active': screen === 'board' }" role="tab"
              :aria-selected="screen === 'board'" @click="screen = 'board'">Дошка</button>
            <button class="button" :class="{ 'button-active': screen === 'workspace' }" role="tab"
              :aria-selected="screen === 'workspace'" @click="screen = 'workspace'">Завдання і проєкти</button>
          </div>
          <KanbanPage v-if="screen === 'board'" :key="auth.user.id" :owner="auth.user.id"
            @open-workspace="screen = 'workspace'" />
          <SecureWorkspace v-else :key="auth.user.id" />
        </div>
        <AuthPage v-else />
      </f7-page>
    </f7-view>
  </f7-app>
</template>
