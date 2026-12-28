<script setup>
// Практична № 11: форма входу та реєстрації
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth.js';
import { explain } from '../services/secureApi.js';

const auth = useAuthStore();
const mode = ref('login');
const email = ref('');
const password = ref('');
const error = ref('');
const busy = ref(false);


async function submit() {
  error.value = '';
  auth.notice = '';
  busy.value = true;
  try {
    await auth.authenticate(mode.value, email.value, password.value);
  } catch (e) {
    error.value = explain(e);
  } finally { busy.value = false; password.value = ''; }
}
function toggle() {
  mode.value = mode.value === 'login' ? 'register' : 'login';
  error.value = '';
}
</script>

<template>
  <div class="secure-shell">
    <div class="auth-card">
      <div class="auth-card__logo" aria-hidden="true">✓</div>
      <h1>{{ mode === 'login' ? 'Вхід' : 'Реєстрація' }}</h1>
      <p class="auth-card__hint">
        {{ mode === 'login' ? 'Увійдіть, щоб побачити свої проєкти й завдання' : 'Створіть акаунт TaskFlow' }}
      </p>
      <p v-if="auth.notice" class="secure-notice" role="status">{{ auth.notice }}</p>
      <form @submit.prevent="submit">
        <label class="secure-field">Email
          <input v-model="email" name="email" type="email" autocomplete="email" required maxlength="254"
            placeholder="name@example.test" />
        </label>
        <label class="secure-field">Пароль
          <input v-model="password" name="password" type="password"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            required minlength="12" maxlength="128" placeholder="Не менше 12 символів" />
        </label>
        <p v-if="error" class="secure-error" role="alert">{{ error }}</p>
        <button class="button button-fill button-large" :disabled="busy" type="submit">
          {{ busy ? 'Зачекайте…' : mode === 'login' ? 'Увійти' : 'Створити акаунт' }}
        </button>
      </form>
      <button class="button auth-card__switch" :disabled="busy" type="button" @click="toggle">
        {{ mode === 'login' ? 'Немає акаунта? Реєстрація' : 'Вже маю акаунт' }}
      </button>
    </div>
  </div>
</template>
