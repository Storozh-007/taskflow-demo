// taskflow-api/src/resources.js
// Практична № 11: захищений CRUD проєктів і завдань з перевіркою власника.
// owner_id завжди береться із серверної сесії (user.id), а не з JSON клієнта.
// Адаптація до схеми практичної № 10: ідентифікатори — UUID (TEXT),
// поля projectId, dueDate, createdAt, updatedAt у camelCase.
import { HttpError, json, body, text } from './http.js';

const statuses = ['todo', 'in_progress', 'done'];
const priorities = ['low', 'medium', 'high'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Білий список таблиць і полів: назви ніколи не беруться із запиту
const FIELDS = {
  projects: ['name', 'description'],
  tasks: ['title', 'description', 'status', 'priority', 'projectId', 'dueDate'],
};

function choice(value, values) {
  if (!values.includes(value)) throw new HttpError(400, 'Invalid value');
  return value;
}

function dueDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'Invalid dueDate');
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Invalid dueDate');
  }
  return value;
}

async function values(db, table, data, owner) {
  const description = text(data.description ?? '', 2000, false);
  if (table === 'projects') return [text(data.name, 100), description];
  const project = data.projectId ?? null;
  if (project !== null) {
    if (typeof project !== 'string' || !UUID.test(project)) {
      throw new HttpError(400, 'Invalid project');
    }
    // Проєкт має належати тому самому користувачу, інакше 404 (не розкриваємо існування)
    const row = await db.prepare(`SELECT id FROM projects
      WHERE id = ? AND owner_id = ?`).bind(project, owner).first();
    if (!row) throw new HttpError(404, 'Project not found');
  }
  return [text(data.title, 150), description,
    choice(data.status ?? 'todo', statuses),
    choice(data.priority ?? 'medium', priorities), project, dueDate(data.dueDate)];
}

async function statistics(db, owner) {
  const { results } = await db.prepare(`SELECT status, COUNT(*) AS count
    FROM tasks WHERE owner_id = ? GROUP BY status`).bind(owner).all();
  const byStatus = Object.fromEntries(statuses.map(s => [s, 0]));
  let total = 0;
  for (const row of results) { byStatus[row.status] = row.count; total += row.count; }
  const projects = await db.prepare('SELECT COUNT(*) AS count FROM projects WHERE owner_id = ?')
    .bind(owner).first();
  return { total, byStatus, projects: projects.count };
}

export async function resourceRoute(request, db, path, owner) {
  if (/^\/api\/statistics\/?$/.test(path)) {
    if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    return json(await statistics(db, owner));
  }
  const match = path.match(/^\/api\/(tasks|projects)(?:\/([^/]+))?\/?$/);
  if (!match) throw new HttpError(404, 'Not found');
  const [, table, id = null] = match;
  if (id !== null && !UUID.test(id)) throw new HttpError(400, 'Invalid id');
  const method = request.method;
  const fields = FIELDS[table];

  if (method === 'GET' && id === null) {
    const { results } = await db.prepare(`SELECT * FROM ${table}
      WHERE owner_id = ? ORDER BY createdAt DESC, id DESC`).bind(owner).all();
    return json(results);
  }
  if (method === 'GET' && id !== null) {
    const row = await db.prepare(`SELECT * FROM ${table}
      WHERE id = ? AND owner_id = ?`).bind(id, owner).first();
    if (!row) throw new HttpError(404, 'Not found');
    return json(row);
  }
  if (method === 'POST' && id === null) {
    const v = await values(db, table, await body(request), owner);
    const stamp = new Date().toISOString();
    const columns = ['id', ...fields, 'owner_id', 'createdAt', 'updatedAt'];
    const row = await db.prepare(`INSERT INTO ${table}
      (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
      RETURNING *`)
      .bind(crypto.randomUUID(), ...v, owner, stamp, stamp).first();
    return json(row, 201);
  }
  if (method === 'PUT' && id !== null) {
    const v = await values(db, table, await body(request), owner);
    const assignments = fields.map(f => `${f} = ?`).join(', ');
    // RETURNING читає рядок до тригера, тому status_version у цій відповіді ще попередня.
    // Актуальну версію повертає наступний GET.
    const row = await db.prepare(`UPDATE ${table} SET ${assignments}, updatedAt = ?
      WHERE id = ? AND owner_id = ? RETURNING *`)
      .bind(...v, new Date().toISOString(), id, owner).first();
    if (!row) throw new HttpError(404, 'Not found');
    return json(row);
  }
  if (method === 'DELETE' && id !== null) {
    if (table === 'projects') {
      const task = await db.prepare(`SELECT id FROM tasks
        WHERE projectId = ? AND owner_id = ? LIMIT 1`)
        .bind(id, owner).first();
      if (task) throw new HttpError(409, 'Project is not empty');
    }
    const result = await db.prepare(`DELETE FROM ${table}
      WHERE id = ? AND owner_id = ?`).bind(id, owner).run();
    if (!result.meta.changes) throw new HttpError(404, 'Not found');
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}
