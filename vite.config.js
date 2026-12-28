import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  plugins: [vue(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
    manifest: {
      id: '/', name: 'TaskFlow', short_name: 'TaskFlow', description: 'PWA-менеджер завдань',
      start_url: '/', scope: '/', display: 'standalone',
      background_color: '#f5f7fb', theme_color: '#2563eb', lang: 'uk',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      navigateFallback: '/index.html',
      // Приватні відповіді API не обслуговуються Service Worker: ні з кешу, ні сторінкою index.html
      navigateFallbackDenylist: [/^\/api(?:\/|$)/],
      globPatterns: ['**/*.{html,js,css,png,svg,ico,woff2}'], cleanupOutdatedCaches: true },
  })],
  server: {
    host: '0.0.0.0', port: 5173,
    // Практична № 11: локальний dev proxy до wrangler dev (той самий origin для UI та /api)
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
