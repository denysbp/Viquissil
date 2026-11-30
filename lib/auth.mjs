// Own authentication for Cloudflare Workers + D1 (AUTH_MODE=local).
// Passwords: PBKDF2-SHA256 (100k iterations, per-user salt). Sessions: random 256-bit token in an
// HttpOnly/Secure/SameSite=Lax cookie; only its SHA-256 is stored in D1.
const enc = new TextEncoder();
const ITERATIONS = 100000; // Workers' WebCrypto maximum for PBKDF2.
const SESSION_DAYS = 90;
const SESSION_MS = SESSION_DAYS * 86400000;
const SESSION_RENEW_MS = 86400000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
export const SESSION_COOKIE_SECURE = '__Host-vq_session';
export const SESSION_COOKIE_DEV = 'vq_session';

export class AuthError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, message, code) => {
  throw new AuthError(status, message, code);
};
const nowIso = () => new Date().toISOString();
const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export async function sha256(text) {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256),
  );
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64url(salt)}$${b64url(await pbkdf2(password, salt, ITERATIONS))}`;
}
export async function verifyPassword(password, stored) {
  const [scheme, iter, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2' || !salt || !hash) return false;
  const actual = await pbkdf2(password, fromB64url(salt), Number(iter));
  return safeEqual(actual, fromB64url(hash));
}

export const normalizeEmail = (e) =>
  String(e || '')
    .trim()
    .toLowerCase();
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;
function validPassword(p) {
  if (typeof p !== 'string' || p.length < 10 || p.length > 200)
    fail(400, 'A palavra-passe tem de ter entre 10 e 200 caracteres.', 'weak_password');
  if (!/[A-Za-zÀ-ÿ]/.test(p) || !/\d/.test(p))
    fail(400, 'Use letras e números na palavra-passe.', 'weak_password');
}

export const emailConfigured = (env) =>
  !!(String(env.RESEND_API_KEY || '').trim() && String(env.EMAIL_FROM || '').trim());

export async function sendEmail(env, to, subject, html) {
  if (!emailConfigured(env)) return false;
  const r = await (env.EMAIL_FETCH || fetch)('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY.trim(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!r.ok) console.error('Email provider error', r.status);
  return r.ok;
}

async function issueToken(db, userId, purpose, ttlMs) {
  const token = randomToken();
  await db
    .prepare(
      'INSERT INTO auth_tokens (id,user_id,purpose,expires_at,created_at) VALUES (?,?,?,?,?)',
    )
    .bind(
      await sha256(token),
      userId,
      purpose,
      new Date(Date.now() + ttlMs).toISOString(),
      nowIso(),
    )
    .run();
  return token;
}
async function consumeToken(db, token, purpose) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const id = await sha256(token);
  const row = await db
    .prepare('SELECT * FROM auth_tokens WHERE id = ? AND purpose = ?')
    .bind(id, purpose)
    .first();
  if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) return null;
  const used = await db
    .prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(nowIso(), id)
    .run();
  return used.meta.changes === 1 ? row : null;
}

async function sendVerification(db, env, user, base) {
  if (!emailConfigured(env)) return false;
  const token = await issueToken(db, user.id, 'verify', 48 * 3600 * 1000);
  const link = `${base}/api/auth/verify?token=${encodeURIComponent(token)}`;
  return sendEmail(
    env,
    user.email,
    'Confirme o seu e-mail · Viquissil',
    `<p>Olá ${escapeHtml(user.name)},</p><p>Confirme o seu e-mail para ativar todas as funcionalidades da sua conta Viquissil:</p><p><a href="${link}">Confirmar e-mail</a></p><p>A ligação é válida durante 48 horas. Se não criou esta conta, ignore esta mensagem.</p>`,
  );
}
export const escapeHtml = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

async function tooManyAttempts(db, keys) {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MS).toISOString();
  for (const key of keys) {
    const r = await db
      .prepare('SELECT COUNT(*) AS n FROM auth_attempts WHERE key = ? AND created_at > ?')
      .bind(key, since)
      .first();
    if ((r?.n || 0) >= MAX_ATTEMPTS) return true;
  }
  return false;
}
async function recordAttempt(db, keys) {
  for (const key of keys)
    await db
      .prepare('INSERT INTO auth_attempts (key,created_at) VALUES (?,?)')
      .bind(key, nowIso())
      .run();
  await db
    .prepare('DELETE FROM auth_attempts WHERE created_at < ?')
    .bind(new Date(Date.now() - 24 * 3600 * 1000).toISOString())
    .run();
}

async function createSession(db, userId) {
  const token = randomToken();
  const created = nowIso();
  await db
    .prepare(
      'INSERT INTO auth_sessions (id,user_id,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?)',
    )
    .bind(
      await sha256(token),
      userId,
      created,
      new Date(Date.now() + SESSION_MS).toISOString(),
      created,
    )
    .run();
  return token;
}

export function sessionCookie(token, secure, maxAge = SESSION_DAYS * 86400) {
  const name = secure ? SESSION_COOKIE_SECURE : SESSION_COOKIE_DEV;
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function readSessionToken(request) {
  const cookie = request.headers.get('cookie') || '';
  for (const part of cookie.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE_SECURE || k === SESSION_COOKIE_DEV) {
      const t = v.join('=');
      if (/^[A-Za-z0-9_-]{30,100}$/.test(t)) return t;
    }
  }
  return null;
}

/**
 * @param {any} db
 * @param {Request} request
 * @param {((cookie: string) => void) | null} [onRenew]
 */
export async function resolveSession(db, request, onRenew = null) {
  const token = readSessionToken(request);
  if (!token) return null;
  const id = await sha256(token);
  const row = await db
    .prepare(
      'SELECT s.id AS sid, s.expires_at, s.last_seen_at, u.id, u.email, u.name, u.email_verified FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id WHERE s.id = ?',
    )
    .bind(id)
    .first();
  if (!row) return null;
  const now = Date.now();
  const expiry = Date.parse(row.expires_at);
  if (!Number.isFinite(expiry) || expiry <= now) {
    await db.prepare('DELETE FROM auth_sessions WHERE id = ? AND expires_at <= ?')
      .bind(id, new Date(now).toISOString()).run();
    return null;
  }
  // Renew both the server expiry and the persistent browser cookie together,
  // at most daily. Previously issued valid 30-day sessions also migrate here.
  if (onRenew && expiry <= now + SESSION_MS - SESSION_RENEW_MS) {
    const seen = new Date(now).toISOString();
    const nextExpiry = new Date(now + SESSION_MS).toISOString();
    const updated = await db
      .prepare('UPDATE auth_sessions SET expires_at = ?, last_seen_at = ? WHERE id = ? AND expires_at > ?')
      .bind(nextExpiry, seen, id, seen).run();
    if (!updated.meta.changes) return null;
    onRenew(sessionCookie(token, new URL(request.url).protocol === 'https:'));
  } else if (Date.parse(row.last_seen_at) < now - 3600000) {
    await db.prepare('UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?')
      .bind(new Date(now).toISOString(), id).run();
  }
  return { id: row.id, email: row.email, name: row.name, verified: row.email_verified === 1 };
}

// Identity id exposed to the application. Prefix keeps it distinct from ChatGPT Sites ids.
export const identityId = (userId) => 'local:' + userId;

export async function handleAuthApi(db, env, request, path) {
  const url = new URL(request.url);
  const secure = url.protocol === 'https:';
  const base = String(env.APP_URL || '').replace(/\/$/, '') || url.origin;
  const reply = (data, status = 200, headers = {}) =>
    Response.json(data, {
      status,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
    });
  try {
    if (path === 'auth/verify' && request.method === 'GET') {
      const row = await consumeToken(db, url.searchParams.get('token'), 'verify');
      if (row)
        await db
          .prepare('UPDATE auth_users SET email_verified = 1, updated_at = ? WHERE id = ?')
          .bind(nowIso(), row.user_id)
          .run();
      return Response.redirect(`${url.origin}/entrar?verificado=${row ? '1' : '0'}`, 303);
    }
    if (path === 'auth/session' && request.method === 'GET') {
      const headers = {};
      const user = await resolveSession(db, request, cookie => { headers['Set-Cookie'] = cookie; });
      return reply({
        authenticated: !!user,
        user: user && { email: user.email, name: user.name, email_verified: user.verified },
        email_delivery: emailConfigured(env),
      }, 200, headers);
    }
    if (request.method !== 'POST') return reply({ error: 'Método inválido.' }, 405);
    if (
      request.headers.get('origin') !== url.origin ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      return reply({ error: 'Origem do pedido inválida.' }, 403);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return reply({ error: 'Formato inválido.' }, 415);
    const raw = await request.text();
    if (raw.length > 5000) return reply({ error: 'Pedido demasiado grande.' }, 413);
    let d;
    try {
      d = JSON.parse(raw);
    } catch {
      return reply({ error: 'Pedido inválido.' }, 400);
    }
    if (!d || typeof d !== 'object') return reply({ error: 'Pedido inválido.' }, 400);
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const ipKey = 'ip:' + (await sha256(ip));

    if (path === 'auth/register') {
      const email = normalizeEmail(d.email);
      const name = String(d.name || '').trim();
      if (!validEmail(email)) fail(400, 'Indique um e-mail válido.');
      if (name.length < 2 || name.length > 120) fail(400, 'Indique o seu nome.');
      validPassword(d.password);
      if (await tooManyAttempts(db, [ipKey]))
        fail(429, 'Demasiadas tentativas. Aguarde 15 minutos.');
      await recordAttempt(db, [ipKey]);
      const owner = normalizeEmail(env.VQ_OWNER_EMAIL);
      let verified = 0;
      if (owner && email === owner) {
        // The direction account is never granted by an unverified email alone.
        const setup = String(env.VQ_OWNER_SETUP_TOKEN || '');
        if (!setup || setup.length < 16 || String(d.setup_token || '') !== setup)
          fail(
            403,
            'Este e-mail está reservado à direção. Indique o código de configuração definido no Cloudflare (VQ_OWNER_SETUP_TOKEN).',
            'owner_setup_required',
          );
        verified = 1;
      }
      const id = crypto.randomUUID();
      const created = nowIso();
      const hash = await hashPassword(d.password);
      const ins = await db
        .prepare(
          'INSERT OR IGNORE INTO auth_users (id,email,name,password_hash,email_verified,created_at,updated_at,last_login_at) VALUES (?,?,?,?,?,?,?,?)',
        )
        .bind(id, email, name, hash, verified, created, created, created)
        .run();
      if (ins.meta.changes !== 1)
        fail(
          409,
          'Já existe uma conta com este e-mail. Entre ou recupere a palavra-passe.',
          'exists',
        );
      const sent = verified ? false : await sendVerification(db, env, { id, email, name }, base);
      const token = await createSession(db, id);
      return reply({ ok: true, email_verified: !!verified, verification_sent: sent }, 200, {
        'Set-Cookie': sessionCookie(token, secure),
      });
    }

    if (path === 'auth/login') {
      const email = normalizeEmail(d.email);
      const emailKey = 'email:' + (await sha256(email));
      if (await tooManyAttempts(db, [emailKey, ipKey]))
        fail(429, 'Demasiadas tentativas. Aguarde 15 minutos ou recupere a palavra-passe.');
      const user = validEmail(email)
        ? await db.prepare('SELECT * FROM auth_users WHERE email = ?').bind(email).first()
        : null;
      const ok = await verifyPassword(
        String(d.password || ''),
        user?.password_hash ||
          // Constant work for unknown emails (avoids user enumeration by timing).
          'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      );
      if (!user || !ok) {
        await recordAttempt(db, [emailKey, ipKey]);
        fail(401, 'E-mail ou palavra-passe incorretos.', 'invalid_credentials');
      }
      await db
        .prepare('UPDATE auth_users SET last_login_at = ? WHERE id = ?')
        .bind(nowIso(), user.id)
        .run();
      const token = await createSession(db, user.id);
      return reply({ ok: true, email_verified: user.email_verified === 1 }, 200, {
        'Set-Cookie': sessionCookie(token, secure),
      });
    }

    if (path === 'auth/admin') {
      const o = ownerSetup(env);
      if (!o)
        fail(
          503,
          'Acesso da direção por configurar: defina VQ_OWNER_EMAIL e VQ_OWNER_SETUP_TOKEN (mín. 16 caracteres) no Cloudflare.',
          'owner_not_configured',
        );
      const key = 'admin:' + ipKey;
      if (await tooManyAttempts(db, [key, 'admin:all']))
        fail(429, 'Demasiadas tentativas. Aguarde 15 minutos.');
      const okEmail = strEqual(normalizeEmail(d.email), o.email);
      const okToken = strEqual(String(d.token || ''), o.token);
      if (!okEmail || !okToken) {
        await recordAttempt(db, [key]);
        fail(401, 'E-mail ou token da direção incorretos.', 'invalid_credentials');
      }
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      headers.append('Set-Cookie', adminCookie(await adminCookieValue(env), secure));
      return Response.json({ ok: true }, { status: 200, headers });
    }

    if (path === 'auth/logout') {
      const token = readSessionToken(request);
      if (token)
        await db
          .prepare('DELETE FROM auth_sessions WHERE id = ?')
          .bind(await sha256(token))
          .run();
      const headers = new Headers({ 'Cache-Control': 'no-store' });
      headers.append('Set-Cookie', sessionCookie('', secure, 0));
      headers.append('Set-Cookie', adminCookie('', secure, 0));
      return Response.json({ ok: true }, { headers });
    }

    if (path === 'auth/resend-verification') {
      const user = await resolveSession(db, request);
      if (!user) fail(401, 'Entre com a sua conta.');
      if (user.verified) return reply({ ok: true, email_verified: true });
      if (!emailConfigured(env))
        fail(
          503,
          'O envio de e-mails ainda não está configurado. Contacte a Viquissil.',
          'email_not_configured',
        );
      if (await tooManyAttempts(db, ['verify:' + user.id]))
        fail(429, 'Já enviámos várias mensagens. Aguarde 15 minutos.');
      await recordAttempt(db, ['verify:' + user.id]);
      return reply({ ok: true, verification_sent: await sendVerification(db, env, user, base) });
    }

    if (path === 'auth/forgot') {
      const email = normalizeEmail(d.email);
      if (!emailConfigured(env))
        fail(
          503,
          'A recuperação por e-mail ainda não está configurada. Contacte a Viquissil pelo Instagram.',
          'email_not_configured',
        );
      const key = 'forgot:' + (await sha256(email));
      if (await tooManyAttempts(db, [key, ipKey]))
        fail(429, 'Demasiados pedidos. Aguarde 15 minutos.');
      await recordAttempt(db, [key]);
      const user = validEmail(email)
        ? await db.prepare('SELECT * FROM auth_users WHERE email = ?').bind(email).first()
        : null;
      if (user) {
        const token = await issueToken(db, user.id, 'reset', 3600 * 1000);
        await sendEmail(
          env,
          user.email,
          'Recuperar palavra-passe · Viquissil',
          `<p>Olá ${escapeHtml(user.name)},</p><p>Para definir uma nova palavra-passe, abra esta ligação (válida durante 1 hora):</p><p><a href="${base}/entrar?reset=${encodeURIComponent(token)}">Definir nova palavra-passe</a></p><p>Se não pediu a recuperação, ignore esta mensagem.</p>`,
        );
      }
      // Same answer whether the account exists or not.
      return reply({ ok: true });
    }

    if (path === 'auth/reset') {
      validPassword(d.password);
      const row = await consumeToken(db, d.token, 'reset');
      if (!row) fail(400, 'A ligação expirou ou já foi usada. Peça uma nova recuperação.');
      await db
        .prepare(
          'UPDATE auth_users SET password_hash = ?, email_verified = 1, updated_at = ? WHERE id = ?',
        )
        .bind(await hashPassword(d.password), nowIso(), row.user_id)
        .run();
      await db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(row.user_id).run();
      const token = await createSession(db, row.user_id);
      return reply({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, secure) });
    }
    return reply({ error: 'Página não encontrada.' }, 404);
  } catch (e) {
    if (e instanceof AuthError) return reply({ error: e.message, code: e.code }, e.status);
    console.error('Auth error');
    return reply({ error: 'Não foi possível concluir. Tente novamente.' }, 500);
  }
}

// ── Direction (admin) access with VQ_OWNER_EMAIL + VQ_OWNER_SETUP_TOKEN, no account in the DB ──
// Stateless signed cookie: payload {email, exp} + HMAC-SHA256 keyed by the setup token, so
// changing VQ_OWNER_SETUP_TOKEN in Cloudflare immediately ends every admin session.
export const ADMIN_COOKIE_SECURE = '__Host-vq_admin';
export const ADMIN_COOKIE_DEV = 'vq_admin';
const ADMIN_HOURS = 7 * 24; // Privileged setup-token access retains a bounded lifetime.
export const OWNER_IDENTITY = 'owner';
const ownerSetup = (env) => {
  const email = normalizeEmail(env.VQ_OWNER_EMAIL);
  const token = String(env.VQ_OWNER_SETUP_TOKEN || '');
  return email && token.length >= 16 ? { email, token } : null;
};
async function hmacB64(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode('vq-admin:' + secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
function strEqual(a, b) {
  const x = enc.encode(String(a)),
    y = enc.encode(String(b));
  return safeEqual(x, y);
}
export async function adminCookieValue(env, now = Date.now()) {
  const o = ownerSetup(env);
  const payload = b64url(
    enc.encode(JSON.stringify({ e: o.email, x: now + ADMIN_HOURS * 3600000 })),
  );
  return payload + '.' + (await hmacB64(o.token, payload));
}
export function adminCookie(value, secure, maxAge = ADMIN_HOURS * 3600) {
  const name = secure ? ADMIN_COOKIE_SECURE : ADMIN_COOKIE_DEV;
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export async function resolveAdmin(env, request) {
  const o = ownerSetup(env || {});
  if (!o) return null;
  const cookie = request.headers.get('cookie') || '';
  for (const part of cookie.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== ADMIN_COOKIE_SECURE && k !== ADMIN_COOKIE_DEV) continue;
    const [payload, sig] = v.join('=').split('.');
    if (!payload || !sig || !strEqual(sig, await hmacB64(o.token, payload))) return null;
    try {
      const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
      if (data.e !== o.email || !(data.x > Date.now())) return null;
      return { id: OWNER_IDENTITY, email: o.email, name: 'Direção Viquissil', verified: true };
    } catch {
      return null;
    }
  }
  return null;
}

const TRUSTED_PREFIXES = ['oai-authenticated-user-', 'x-vq-'];

// Builds the request passed to the application with identity headers the app can trust:
// incoming copies are always removed first so they can never be forged by a client.
/**
 * @param {any} db
 * @param {Request} request
 * @param {'local' | 'sites'} mode
 * @param {any} [env]
 * @param {((cookie: string) => void) | null} [onRenew]
 */
export async function withTrustedIdentity(db, request, mode, env = null, onRenew = null) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()])
    if (
      (mode === 'local' && TRUSTED_PREFIXES.some((p) => name.startsWith(p))) ||
      (mode === 'sites' && name.startsWith('x-vq-'))
    )
      headers.delete(name);
  if (mode === 'local') {
    const user =
      (await resolveAdmin(env, request)) || (db ? await resolveSession(db, request, onRenew) : null);
    if (user) {
      headers.set('oai-authenticated-user-id', identityId(user.id));
      headers.set('oai-authenticated-user-email', user.email);
      headers.set('oai-authenticated-user-full-name', encodeURIComponent(user.name));
      headers.set('oai-authenticated-user-full-name-encoding', 'percent-encoded-utf-8');
      headers.set('x-vq-email-verified', user.verified ? '1' : '0');
    }
  }
  return new Request(request, { headers });
}

export function authMode(env) {
  return String(env.AUTH_MODE || '')
    .trim()
    .toLowerCase() === 'sites'
    ? 'sites'
    : 'local';
}

export function safeReturnTo(value) {
  const v = String(value || '/');
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return '/';
  try {
    const u = new URL(v, 'https://app.local');
    if (u.origin !== 'https://app.local') return '/';
    if (['/entrar', '/sair', '/signin-with-chatgpt', '/signout-with-chatgpt'].includes(u.pathname))
      return '/';
    return u.pathname + u.search + u.hash;
  } catch {
    return '/';
  }
}
