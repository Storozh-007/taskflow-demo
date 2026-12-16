// taskflow-api/src/auth.js
// Практична № 11: облікові записи, scrypt-хешування паролів і серверні сесії.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { Buffer } from 'node:buffer';
import { HttpError, body, json } from './http.js';

const derive = promisify(scrypt);
const hashToken = token => createHash('sha256').update(token).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

export const SESSION_TTL = 8 * 60 * 60; // 8 годин
// Дод. 2: не більше 5 невдалих спроб за 15 хвилин, потім блокування на 15 хвилин
export const LOGIN_LIMIT = { failures: 5, window: 15 * 60, lock: 15 * 60 };

async function key(password, salt) {
  // OWASP-профіль scrypt: N=2^14, r=8, p=5; ліміт пам'яті 64 MiB
  return derive(password, Buffer.from(salt, 'hex'), 32, {
    N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024,
  });
}

function credentials(data) {
  const email = typeof data.email === 'string'
    ? data.email.trim().toLowerCase() : '';
  const password = data.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || typeof password !== 'string' || password.length < 12
      || password.length > 128) {
    throw new HttpError(400, 'Invalid email or password');
  }
  return { email, password };
}

async function startSession(db, user) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = now() + SESSION_TTL;
  // Прибирання прострочених сесій під час кожного входу
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?')
    .bind(now()).run();
  await db.prepare(`INSERT INTO sessions
    (token_hash, user_id, expires_at) VALUES (?, ?, ?)`)
    .bind(hashToken(token), user.id, expiresAt).run();
  return { token, expiresAt, user: { id: user.id, email: user.email } };
}

export async function currentUser(request, db) {
  const token = request.headers.get('Authorization')
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) throw new HttpError(401, 'Unauthorized');
  const tokenHash = hashToken(token);
  const user = await db.prepare(`SELECT u.id, u.email, s.expires_at AS expiresAt
    FROM sessions s JOIN users u ON s.user_id = u.id
    WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(tokenHash, now()).first();
  if (!user) throw new HttpError(401, 'Unauthorized');
  return { ...user, tokenHash };
}

// ---- Дод. 2: rate limiting входу ----
function attemptKey(request, email) {
  // Cloudflare передає реальну IP-адресу клієнта в CF-Connecting-IP
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  return hashToken(`${email}|${ip}`);
}

async function assertNotLocked(db, keyHash) {
  const row = await db.prepare('SELECT locked_until FROM login_attempts WHERE key_hash = ?')
    .bind(keyHash).first();
  const wait = (row?.locked_until ?? 0) - now();
  if (wait > 0) {
    throw new HttpError(429, 'Too many login attempts', { 'Retry-After': String(wait) });
  }
}

async function registerFailure(db, keyHash) {
  const t = now();
  // Атомарний upsert: нове вікно, якщо старе минуло; блокування на 5-й помилці
  await db.prepare(`INSERT INTO login_attempts (key_hash, failures, window_start, locked_until)
    VALUES (?1, 1, ?2, 0)
    ON CONFLICT(key_hash) DO UPDATE SET
      failures = CASE WHEN window_start <= ?2 - ?3 THEN 1 ELSE failures + 1 END,
      window_start = CASE WHEN window_start <= ?2 - ?3 THEN ?2 ELSE window_start END,
      locked_until = CASE
        WHEN window_start > ?2 - ?3 AND failures + 1 >= ?4 THEN ?2 + ?5
        ELSE locked_until END`)
    .bind(keyHash, t, LOGIN_LIMIT.window, LOGIN_LIMIT.failures, LOGIN_LIMIT.lock).run();
}

export async function authRoute(request, db, path) {
  const method = request.method;
  if (path === '/api/auth/register' && method === 'POST') {
    const { email, password } = credentials(await body(request));
    const salt = randomBytes(16).toString('hex');
    const passwordHash = (await key(password, salt)).toString('hex');
    const user = { id: crypto.randomUUID(), email };
    const result = await db.prepare(`INSERT INTO users
      (id, email, password_hash, salt) VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO NOTHING`)
      .bind(user.id, email, passwordHash, salt).run();
    if (!result.meta.changes) {
      throw new HttpError(409, 'Email already registered');
    }
    return json(await startSession(db, user), 201);
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const { email, password } = credentials(await body(request));
    const limitKey = attemptKey(request, email);
    await assertNotLocked(db, limitKey);
    const user = await db.prepare('SELECT * FROM users WHERE email = ?')
      .bind(email).first();
    // Для невідомого email scrypt усе одно виконується: час відповіді однаковий
    const actual = await key(password, user?.salt ?? '00'.repeat(16));
    const expected = Buffer.from(user?.password_hash ??
      '00'.repeat(32), 'hex');
    if (!timingSafeEqual(actual, expected) || !user) {
      await registerFailure(db, limitKey);
      throw new HttpError(401, 'Invalid credentials');
    }
    await db.prepare('DELETE FROM login_attempts WHERE key_hash = ?').bind(limitKey).run();
    return json(await startSession(db, user));
  }
  if (path === '/api/auth/me' && method === 'GET') {
    const { id, email, expiresAt } = await currentUser(request, db);
    return json({ id, email, expiresAt });
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    const { tokenHash } = await currentUser(request, db);
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash).run();
    return json({ ok: true });
  }
  throw new HttpError(404, 'Not found');
}
