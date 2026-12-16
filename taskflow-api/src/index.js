// taskflow-api/src/index.js
// Практична № 11: точка входу API з автентифікацією.
// Старі незахищені маршрути практичної № 10 (d1-api.js) вимкнено й видалено:
// до /api/tasks, /api/projects, /api/statistics можна дістатися лише з дійсною сесією.
import { HttpError, json } from './http.js';
import { authRoute, currentUser } from './auth.js';
import { resourceRoute } from './resources.js';

export default {
  async fetch(request, env) {
    try {
      const path = new URL(request.url).pathname;
      if (path === '/api/health' && request.method === 'GET') {
        return json({ ok: true });
      }
      if (path.startsWith('/api/auth/')) {
        return await authRoute(request, env.DB, path);
      }
      if (/^\/api\/(tasks|projects|statistics)(?:\/|$)/.test(path)) {
        const user = await currentUser(request, env.DB);
        return await resourceRoute(request, env.DB, path, user.id);
      }
      return json({ error: 'Not found' }, 404);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message }, error.status, error.headers);
      }
      // Пароль, токен і тіло запиту не потрапляють у журнал
      console.error('Request failed', error.name);
      return json({ error: 'Internal server error' }, 500);
    }
  },
};
