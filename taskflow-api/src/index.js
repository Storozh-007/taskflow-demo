// taskflow-api/src/index.js
// Практична № 11: точка входу API з автентифікацією.
// Старі незахищені маршрути практичної № 10 (d1-api.js) вимкнено й видалено:
// до /api/tasks, /api/projects, /api/statistics можна дістатися лише з дійсною сесією.
// Практична № 12: PATCH /api/tasks/:id/status. Файли з dist віддає платформа
// (assets у wrangler.jsonc), сюди потрапляють лише /api та /api/*.
import { HttpError, json } from './http.js';
import { authRoute, currentUser } from './auth.js';
import { resourceRoute } from './resources.js';
import { changeStatus } from './status.js';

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
      const statusRoute = path.match(/^\/api\/tasks\/([^/]+)\/status\/?$/);
      if (statusRoute) {
        const user = await currentUser(request, env.DB);
        return await changeStatus(request, env.DB, statusRoute[1], user.id);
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
