// src/stores/auth.js
// Практична № 11: Pinia-сховище сесії. Містить лише публічні дані користувача.
import { defineStore } from 'pinia';
import { api, session } from '../services/secureApi.js';

let expiryTimer = null;

export const useAuthStore = defineStore('auth', {
  state: () => ({ user: null, ready: false, notice: '' }),
  getters: { authenticated: state => Boolean(state.user) },
  actions: {
    reset() {
      clearTimeout(expiryTimer);
      session.clear();
      this.user = null;
    },
    // Дод. 1: повідомлення про завершення строку дії сесії та повторний вхід
    expire() {
      const wasSignedIn = Boolean(this.user);
      this.reset();
      if (wasSignedIn) this.notice = 'Сесія завершилася. Увійдіть знову.';
    },
    schedule(expiresAt) {
      clearTimeout(expiryTimer);
      const ms = expiresAt * 1000 - Date.now();
      // setTimeout приймає максимум ~24,8 доби; сесія триває 8 годин
      if (ms > 0 && ms < 2 ** 31) expiryTimer = setTimeout(() => this.expire(), ms);
    },
    // Практична № 12: викликається і під час старту, і кнопкою «Повторити»
    async restore() {
      this.ready = false;
      try {
        if (session.get()) {
          const { expiresAt, ...user } = await api('/auth/me');
          this.user = user;
          this.schedule(expiresAt);
        }
      } catch (error) {
        if (error.status === 401) this.reset();
        else throw error;
      } finally { this.ready = true; }
    },
    async authenticate(mode, email, password) {
      const { token, user, expiresAt } = await api(`/auth/${mode}`, 'POST', {
        email, password,
      });
      session.set(token);
      this.user = user;
      this.notice = '';
      this.schedule(expiresAt);
    },
    async logout() {
      try { await api('/auth/logout', 'POST'); }
      catch (error) {
        if (error.status !== 401) throw error;
      }
      this.reset();
    },
  },
});
