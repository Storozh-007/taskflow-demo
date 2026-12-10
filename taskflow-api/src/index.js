// taskflow-api/src/index.js
// Точка входу Worker. З практичної № 10 усі маршрути /api/health, /api/projects,
// /api/tasks (та додатковий /api/statistics) обробляє модуль d1-api.js над базою D1.
// Демонстраційний API практичної № 9 збережено в історії Git (тег pr9-complete).
import { handleApi } from './d1-api.js';

export default {
  async fetch(request, env) {
    return handleApi(request, env);
  },
};
