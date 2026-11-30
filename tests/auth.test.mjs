// Own authentication (AUTH_MODE=local) over a real SQLite database (D1 shim).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './fixtures/d1.mjs';
import {
  handleAuthApi,
  withTrustedIdentity,
  hashPassword,
  verifyPassword,
  safeReturnTo,
  authMode,
} from '../lib/auth.mjs';
import { service } from '../lib/service.mjs';

const ORIGIN = 'https://viquissil.example';
const OWNER = 'direcao@viquissil.example';
const env = { VQ_OWNER_EMAIL: OWNER, VQ_OWNER_SETUP_TOKEN: 'setup-token-0123456789' };

const post = (db, path, body, cookie = '', e = env) =>
  handleAuthApi(
    db,
    e,
    new Request(ORIGIN + '/api/' + path, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    }),
    path,
  );
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];
async function identityFor(db, cookie, extra = {}) {
  const req = await withTrustedIdentity(
    db,
    new Request(ORIGIN + '/api/identity', { headers: { Cookie: cookie, ...extra } }),
    'local',
  );
  const h = req.headers;
  return {
    id: h.get('oai-authenticated-user-id'),
    email: h.get('oai-authenticated-user-email'),
    name: decodeURIComponent(h.get('oai-authenticated-user-full-name') || ''),
    verified: h.get('x-vq-email-verified') !== '0',
  };
}

test('password hashing', async () => {
  const h = await hashPassword('palavra1234');
  assert.match(h, /^pbkdf2\$100000\$/);
  assert.equal(await verifyPassword('palavra1234', h), true);
  assert.equal(await verifyPassword('palavra1235', h), false);
  assert.notEqual(await hashPassword('palavra1234'), h); // random salt
});

test('register, session cookie, login, logout', async () => {
  const db = createD1();
  const weak = await post(db, 'auth/register', { email: 'a@b.pt', name: 'Ana', password: '123' });
  assert.equal(weak.status, 400);
  const r = await post(db, 'auth/register', {
    email: 'Ana@Example.com',
    name: 'Ana Silva',
    password: 'segredo12345',
  });
  assert.equal(r.status, 200);
  const set = r.headers.get('set-cookie');
  assert.match(set, /^__Host-vq_session=/);
  assert.match(set, /HttpOnly/);
  assert.match(set, /Secure/);
  assert.match(set, /SameSite=Lax/);
  assert.match(set, /Max-Age=7776000/);
  const stored = db.sql.prepare('SELECT * FROM auth_sessions').get();
  assert.notEqual(stored.id, cookieOf(r).split('=')[1]); // only the hash is stored
  const who = await identityFor(db, cookieOf(r));
  assert.match(who.id, /^local:/);
  assert.equal(who.email, 'ana@example.com');
  assert.equal(who.name, 'Ana Silva');
  assert.equal(who.verified, false);

  const dupe = await post(db, 'auth/register', {
    email: 'ana@example.com',
    name: 'X Y',
    password: 'segredo12345',
  });
  assert.equal(dupe.status, 409);
  const bad = await post(db, 'auth/login', { email: 'ana@example.com', password: 'errada12345' });
  assert.equal(bad.status, 401);
  const ok = await post(db, 'auth/login', { email: 'ANA@example.com', password: 'segredo12345' });
  assert.equal(ok.status, 200);
  const c2 = cookieOf(ok);
  assert.equal((await identityFor(db, c2)).id, who.id);
  const out = await post(db, 'auth/logout', {}, c2);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await identityFor(db, c2)).id, null);
});

test('forged identity headers are always stripped in local mode', async () => {
  const db = createD1();
  const who = await identityFor(db, '', {
    'oai-authenticated-user-id': 'attacker',
    'oai-authenticated-user-email': OWNER,
    'x-vq-email-verified': '1',
  });
  assert.equal(who.id, null);
  assert.equal(who.email, null);
});

test('cross-origin auth requests are refused', async () => {
  const db = createD1();
  const res = await handleAuthApi(
    db,
    env,
    new Request(ORIGIN + '/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}',
    }),
    'auth/login',
  );
  assert.equal(res.status, 403);
});

test('login rate limiting', async () => {
  const db = createD1();
  await post(db, 'auth/register', {
    email: 'b@example.com',
    name: 'Bea',
    password: 'segredo12345',
  });
  let last;
  for (let i = 0; i < 11; i++)
    last = await post(db, 'auth/login', { email: 'b@example.com', password: 'errada000000' });
  assert.equal(last.status, 429);
  const blocked = await post(db, 'auth/login', {
    email: 'b@example.com',
    password: 'segredo12345',
  });
  assert.equal(blocked.status, 429);
});

test('direction email is reserved: requires the setup token; unverified emails get no privileges', async () => {
  const db = createD1();
  const noToken = await post(db, 'auth/register', {
    email: OWNER,
    name: 'Impostora',
    password: 'segredo12345',
  });
  assert.equal(noToken.status, 403);
  const wrong = await post(db, 'auth/register', {
    email: OWNER,
    name: 'Impostora',
    password: 'segredo12345',
    setup_token: 'nope',
  });
  assert.equal(wrong.status, 403);
  // Without a configured token the owner email cannot be registered at all.
  const unset = await post(
    db,
    'auth/register',
    { email: OWNER, name: 'X Y', password: 'segredo12345', setup_token: '' },
    '',
    { VQ_OWNER_EMAIL: OWNER },
  );
  assert.equal(unset.status, 403);

  const real = await post(db, 'auth/register', {
    email: OWNER,
    name: 'Iliana',
    password: 'segredo12345',
    setup_token: env.VQ_OWNER_SETUP_TOKEN,
  });
  assert.equal(real.status, 200);
  const owner = await identityFor(db, cookieOf(real));
  assert.equal(owner.verified, true);
  const state = await service(db, owner, OWNER, 'state', 'GET', {});
  assert.equal(state.user.role, 'admin');

  // An unverified identity claiming the owner email (e.g. a misconfigured proxy) is not admin.
  const fake = { id: 'local:someone', email: OWNER, name: 'X', verified: false };
  await assert.rejects(service(db, fake, OWNER, 'state', 'GET', {}), /registo/);
});

test('password reset requires an email provider; tokens are single use', async () => {
  const db = createD1();
  await post(db, 'auth/register', {
    email: 'c@example.com',
    name: 'Cora',
    password: 'segredo12345',
  });
  const off = await post(db, 'auth/forgot', { email: 'c@example.com' });
  assert.equal(off.status, 503);
  const sent = [];
  const mailEnv = {
    ...env,
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'Viquissil <no-reply@viquissil.example>',
    EMAIL_FETCH: async (url, init) => {
      sent.push(JSON.parse(init.body));
      return new Response('{}', { status: 200 });
    },
  };
  const unknown = await post(db, 'auth/forgot', { email: 'nobody@example.com' }, '', mailEnv);
  assert.equal(unknown.status, 200); // no account enumeration
  assert.equal(sent.length, 0);
  await post(db, 'auth/forgot', { email: 'c@example.com' }, '', mailEnv);
  assert.equal(sent.length, 1);
  const token = decodeURIComponent(sent[0].html.match(/reset=([^"&]+)/)[1]);
  const reset = await post(db, 'auth/reset', { token, password: 'novasenha12345' }, '', mailEnv);
  assert.equal(reset.status, 200);
  const again = await post(db, 'auth/reset', { token, password: 'outrasenha12345' }, '', mailEnv);
  assert.equal(again.status, 400);
  assert.equal(
    (await post(db, 'auth/login', { email: 'c@example.com', password: 'novasenha12345' })).status,
    200,
  );
});

test('helpers', () => {
  assert.equal(safeReturnTo('//evil.example'), '/');
  assert.equal(safeReturnTo('https://evil.example'), '/');
  assert.equal(safeReturnTo('/?finalizar_reserva=1'), '/?finalizar_reserva=1');
  assert.equal(authMode({}), 'local');
  assert.equal(authMode({ AUTH_MODE: 'sites' }), 'sites');
});

test('existing ChatGPT Sites profiles are kept and linked to a verified local account', async () => {
  const db = createD1();
  const legacy = { id: 'oai-user-123', email: 'cliente@example.com', name: 'Cliente Antiga' };
  // Profile + booking created under the original host (public booking flow).
  const { guestService } = await import('../lib/guest-booking.mjs');
  const { readState } = await import('../lib/store.mjs');
  const date = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const receipt = await guestService(
    db,
    'public/bookings',
    'POST',
    {
      category_id: 4,
      locCount: 'under60',
      hairLength: 'shoulder',
      locStyle: 'maintenance',
      material: 'brand',
      date,
      time: '10:00',
      municipality: 'Moita',
      address: 'Rua 1',
      name: 'Cliente Antiga',
      age: 30,
      phone: '+351912345678',
      accept: true,
      request_id: crypto.randomUUID(),
    },
    'fp',
    legacy,
  );
  let { state } = await readState(db);
  const before = state.users.find((u) => u.identity_id === legacy.id);
  assert(before, 'legacy profile created');
  const unverified = { id: 'local:new', email: legacy.email, name: 'X', verified: false };
  await assert.rejects(service(db, unverified, OWNER, 'state', 'GET', {}));
  const verified = { ...unverified, verified: true };
  const s = await service(db, verified, OWNER, 'state', 'GET', {});
  assert.equal(s.user.id, before.id);
  ({ state } = await readState(db));
  const after = state.users.find((u) => u.id === before.id);
  assert.equal(after.identity_id, 'local:new');
  assert.equal(after.legacy_identity_id, legacy.id);
  assert(
    s.bookings.some((b) => b.id === receipt.id),
    'existing bookings remain visible',
  );
});

test('/admin: direction access with owner email + setup token, no account in the DB', async () => {
  const db = createD1();
  const { resolveAdmin, adminCookieValue } = await import('../lib/auth.mjs');
  const bad = await post(db, 'auth/admin', { email: OWNER, token: 'errado' });
  assert.equal(bad.status, 401);
  const wrongEmail = await post(db, 'auth/admin', {
    email: 'outra@x.pt',
    token: env.VQ_OWNER_SETUP_TOKEN,
  });
  assert.equal(wrongEmail.status, 401);
  const ok = await post(db, 'auth/admin', {
    email: OWNER.toUpperCase(),
    token: env.VQ_OWNER_SETUP_TOKEN,
  });
  assert.equal(ok.status, 200);
  const set = ok.headers.get('set-cookie');
  assert.match(set, /^__Host-vq_admin=/);
  assert.match(set, /HttpOnly/);
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM auth_users').get().n, 0); // nothing stored
  const cookie = set.split(';')[0];
  const req = await withTrustedIdentity(
    db,
    new Request(ORIGIN + '/api/state', { headers: { Cookie: cookie } }),
    'local',
    env,
  );
  const who = {
    id: req.headers.get('oai-authenticated-user-id'),
    email: req.headers.get('oai-authenticated-user-email'),
    name: 'Direção',
    verified: req.headers.get('x-vq-email-verified') === '1',
  };
  assert.equal(who.id, 'local:owner');
  const state = await service(db, who, OWNER, 'state', 'GET', {});
  assert.equal(state.user.role, 'admin');
  // Tampered or expired cookies, or a changed token, are rejected.
  const [payload, sig] = cookie.split('=')[1].split('.');
  const tampered = new Request(ORIGIN, {
    headers: { Cookie: `__Host-vq_admin=${payload}.x${sig.slice(1)}` },
  });
  assert.equal(await resolveAdmin(env, tampered), null);
  const rotated = { ...env, VQ_OWNER_SETUP_TOKEN: 'another-token-0123456789' };
  assert.equal(
    await resolveAdmin(rotated, new Request(ORIGIN, { headers: { Cookie: cookie } })),
    null,
  );
  const old = await adminCookieValue(env, Date.now() - 8 * 86400000);
  assert.equal(
    await resolveAdmin(env, new Request(ORIGIN, { headers: { Cookie: 'vq_admin=' + old } })),
    null,
  );
  // Without a configured token there is no admin access.
  const off = await post(db, 'auth/admin', { email: OWNER, token: '' }, '', {
    VQ_OWNER_EMAIL: OWNER,
  });
  assert.equal(off.status, 503);
  // Logout clears the admin cookie too.
  const out = await post(db, 'auth/logout', {}, cookie);
  assert.match(out.headers.get('set-cookie'), /vq_admin=; .*Max-Age=0/);
});

test('/admin: rate limited', async () => {
  const db = createD1();
  let last;
  for (let i = 0; i < 11; i++)
    last = await post(db, 'auth/admin', { email: OWNER, token: 'x' + i });
  assert.equal(last.status, 429);
});

test('direction profile can switch between a registered owner account and /admin access', async () => {
  const db = createD1();
  const reg = await post(db, 'auth/register', {
    email: OWNER,
    name: 'Iliana',
    password: 'segredo12345',
    setup_token: env.VQ_OWNER_SETUP_TOKEN,
  });
  const regWho = await identityFor(db, cookieOf(reg));
  assert.equal((await service(db, regWho, OWNER, 'state', 'GET', {})).user.role, 'admin');
  const adminWho = { id: 'local:owner', email: OWNER, name: 'Direção', verified: true };
  assert.equal((await service(db, adminWho, OWNER, 'state', 'GET', {})).user.role, 'admin');
  assert.equal((await service(db, regWho, OWNER, 'state', 'GET', {})).user.role, 'admin');
});

test('persistent customer session renews the cookie and database expiry, and never revives expired sessions', async () => {
  const db = createD1();
  const reg = await post(db, 'auth/register', {email:'persistent@example.com', name:'Cliente', password:'segredo12345'});
  const cookie = cookieOf(reg);
  const request = new Request(ORIGIN + '/api/auth/session', {headers:{Cookie:cookie}});
  const check = () => handleAuthApi(db, env, request, 'auth/session');
  assert.equal((await check()).headers.get('set-cookie'), null); // no unnecessary renewal
  const soon = new Date(Date.now() + 86400000).toISOString();
  db.sql.prepare('UPDATE auth_sessions SET expires_at = ?').run(soon);
  let refreshed = '';
  const trusted = await withTrustedIdentity(db, new Request(ORIGIN + '/api/identity', {headers:{Cookie:cookie}}), 'local', env, value => { refreshed = value; });
  assert.match(trusted.headers.get('oai-authenticated-user-id'), /^local:/);
  assert.match(refreshed, /Max-Age=7776000/);
  assert.equal(refreshed.split(';')[0], cookie);
  assert(Date.parse(db.sql.prepare('SELECT expires_at FROM auth_sessions').get().expires_at) > Date.now() + 89 * 86400000);
  assert.equal((await check()).headers.get('set-cookie'), null);
  db.sql.prepare('UPDATE auth_sessions SET expires_at = ?').run(soon);
  const renewed = await check();
  assert.equal((await renewed.json()).authenticated, true);
  assert.match(renewed.headers.get('set-cookie'), /Max-Age=7776000/);
  db.sql.prepare('UPDATE auth_sessions SET expires_at = ?').run(new Date(Date.now()-1000).toISOString());
  const expired = await check();
  assert.equal((await expired.json()).authenticated, false);
  assert.equal(expired.headers.get('set-cookie'), null);
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM auth_sessions').get().n, 0);
});
