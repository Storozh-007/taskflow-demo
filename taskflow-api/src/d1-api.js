// taskflow-api/src/d1-api.js
// Практична № 10: REST API TaskFlow із постійним зберіганням у Cloudflare D1.
// Базовий код — з методичних вказівок; додаткові завдання позначені коментарями «Дод. N».

const origins = new Set([
  'http://localhost:5173', 'http://127.0.0.1:5173',
]);

const resources = {
  projects: ['name', 'description'],
  // Дод. 3: поле dueDate додано міграцією 0002_due_date.sql
  tasks: ['title', 'description', 'status', 'priority', 'projectId', 'dueDate'],
};

const STATUSES = ['todo', 'in_progress', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];
const MAX_LIMIT = 100; // Дод. 5: верхня межа розміру сторінки

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function textField(value, name, max, required = false) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${name}: expected string`);
  }
  const s = value.trim();
  if ((required && !s) || s.length > max) {
    throw new ApiError(400, `${name}: invalid length`);
  }
  return s;
}

async function readBody(request) {
  if (!request.headers.get('Content-Type')?.includes('application/json')) {
    throw new ApiError(415, 'Expected application/json');
  }
  let body;
  try { body = await request.json(); }
  catch { throw new ApiError(400, 'Invalid JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Expected JSON object');
  }
  return body;
}

// Дод. 3: дедлайн — рядок YYYY-MM-DD з реальною календарною датою або null
function dueDateField(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, 'dueDate: expected YYYY-MM-DD');
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, 'dueDate: invalid date');
  }
  return value;
}

async function validate(db, resource, input) {
  const description = textField(input.description ?? '', 'description', 2000);
  if (resource === 'projects') {
    return { name: textField(input.name, 'name', 100, true), description };
  }
  const title = textField(input.title, 'title', 150, true);
  const status = input.status ?? 'todo';
  const priority = input.priority ?? 'medium';
  if (!STATUSES.includes(status)) {
    throw new ApiError(400, 'Invalid status');
  }
  if (!PRIORITIES.includes(priority)) {
    throw new ApiError(400, 'Invalid priority');
  }
  const projectId = input.projectId ?? null;
  if (projectId !== null) {
    if (typeof projectId !== 'string' || !projectId) {
      throw new ApiError(400, 'Invalid projectId');
    }
    const project = await db.prepare('SELECT id FROM projects WHERE id = ?')
      .bind(projectId).first();
    if (!project) throw new ApiError(400, 'Project not found');
  }
  const dueDate = dueDateField(input.dueDate);
  return { title, description, status, priority, projectId, dueDate };
}

// Дод. 5: limit / offset — цілі невід’ємні числа в межах
function intParam(params, name, min, max) {
  const raw = params.get(name);
  if (raw === null) return null;
  if (!/^\d+$/.test(raw)) throw new ApiError(400, `${name}: expected integer`);
  const value = Number(raw);
  if (value < min || value > max) throw new ApiError(400, `${name}: out of range ${min}..${max}`);
  return value;
}

// Дод. 1, 2, 5: список завдань із фільтром status, пошуком q і пагінацією
async function listTasks(db, params) {
  const where = [];
  const values = [];
  const status = params.get('status');
  if (status !== null) {
    if (!STATUSES.includes(status)) throw new ApiError(400, 'Invalid status filter');
    where.push('status = ?');
    values.push(status);
  }
  const q = (params.get('q') ?? '').trim();
  if (q) {
    if (q.length > 150) throw new ApiError(400, 'q: too long');
    // Символи % і _ екрануються, тому шукається саме введений текст
    where.push("title LIKE ? ESCAPE '\\'");
    values.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
  }
  const limit = intParam(params, 'limit', 1, MAX_LIMIT);
  const offset = intParam(params, 'offset', 0, 1000000);
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';

  if (limit === null && offset === null) {
    const result = await db.prepare(
      `SELECT * FROM tasks${whereSql} ORDER BY createdAt DESC, id DESC`
    ).bind(...values).all();
    return { data: result.results };
  }
  const pageSize = limit ?? MAX_LIMIT;
  const start = offset ?? 0;
  const [page, count] = await db.batch([
    db.prepare(`SELECT * FROM tasks${whereSql} ORDER BY createdAt DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...values, pageSize, start),
    db.prepare(`SELECT COUNT(*) AS total FROM tasks${whereSql}`).bind(...values),
  ]);
  return { data: page.results, total: count.results[0].total, limit: pageSize, offset: start };
}

// Дод. 4: статистика за статусами через GROUP BY
async function statistics(db) {
  const result = await db.prepare(
    'SELECT status, COUNT(*) AS count FROM tasks GROUP BY status'
  ).all();
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  let total = 0;
  for (const row of result.results) {
    byStatus[row.status] = row.count;
    total += row.count;
  }
  const projects = await db.prepare('SELECT COUNT(*) AS count FROM projects').first();
  return { total, byStatus, projects: projects.count };
}

async function crud(request, db, resource, id, json) {
  // Table and column names come only from the fixed allowlist.
  const fields = resources[resource];
  const method = request.method;

  if (method === 'GET' && !id) {
    if (resource === 'tasks') {
      return json(await listTasks(db, new URL(request.url).searchParams));
    }
    const result = await db.prepare(
      `SELECT * FROM ${resource} ORDER BY createdAt DESC, id DESC`
    ).all();
    return json({ data: result.results });
  }

  if (method === 'GET' && id) {
    const row = await db.prepare(`SELECT * FROM ${resource} WHERE id = ?`)
      .bind(id).first();
    if (!row) throw new ApiError(404, 'Not found');
    return json({ data: row });
  }

  if (method === 'POST' && !id) {
    const body = await validate(db, resource, await readBody(request));
    const now = new Date().toISOString();
    const values = fields.map(key => body[key]);
    const columns = ['id', ...fields, 'createdAt', 'updatedAt'];
    const marks = columns.map(() => '?').join(', ');
    const row = await db.prepare(
      `INSERT INTO ${resource} (${columns.join(', ')})
       VALUES (${marks}) RETURNING *`
    ).bind(crypto.randomUUID(), ...values, now, now).first();
    return json({ data: row }, 201);
  }

  if (method === 'PUT' && id) {
    const body = await validate(db, resource, await readBody(request));
    const assignments = fields.map(key => `${key} = ?`).join(', ');
    const row = await db.prepare(
      `UPDATE ${resource} SET ${assignments}, updatedAt = ?
       WHERE id = ? RETURNING *`
    ).bind(...fields.map(key => body[key]), new Date().toISOString(), id)
      .first();
    if (!row) throw new ApiError(404, 'Not found');
    return json({ data: row });
  }

  if (method === 'DELETE' && id) {
    const result = await db.prepare(`DELETE FROM ${resource} WHERE id = ?`)
      .bind(id).run();
    if (!result.meta.changes) throw new ApiError(404, 'Not found');
    return new Response(null, { status: 204, headers: json.headers });
  }

  throw new ApiError(405, 'Method not allowed');
}

export async function handleApi(request, env) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  });
  if (origins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  json.headers = headers;

  try {
    if (origin && !origins.has(origin)) {
      throw new ApiError(403, 'Origin not allowed');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    const path = new URL(request.url).pathname;
    if (path === '/api/health' && request.method === 'GET') {
      await env.DB.prepare('SELECT 1 AS ok').first();
      return json({ status: 'ok', database: 'connected' });
    }
    // Дод. 4: GET /api/statistics
    if (/^\/api\/statistics\/?$/.test(path)) {
      if (request.method !== 'GET') throw new ApiError(405, 'Method not allowed');
      return json({ data: await statistics(env.DB) });
    }
    const match = /^\/api\/(projects|tasks)(?:\/([^/]+))?\/?$/.exec(path);
    if (!match) throw new ApiError(404, 'Route not found');
    return await crud(request, env.DB, match[1], match[2], json);
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: error.message }, error.status);
    }
    console.error(error);
    return json({ error: 'Internal server error' }, 500);
  }
}
