import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { specialQuote, vipPrice } from '../lib/catalogue.mjs';
import { prepareSMS, smsConfigured, runSMS } from '../lib/sms.mjs';
for (const [count, fine] of [
  ['under60', false],
  ['under120', false],
  ['under200', true],
  ['200plus', true],
])
  for (const [length, long] of [
    ['shoulder', false],
    ['back', false],
    ['pastBack', true],
  ])
    for (const style of ['maintenance', 'twist', 'barrel', 'frontBarrelTwist']) {
      const q = specialQuote({
        category_id: 4,
        locCount: count,
        hairLength: length,
        locStyle: style,
      });
      assert.equal(
        q.total,
        (style === 'maintenance' ? 2000 : 3000) + (fine ? 500 : 0) + (long ? 500 : 0),
      );
      assert.equal(q.minutes, style === 'maintenance' ? 60 : 180);
      assert(!q.lines.join(' ').includes('+5'));
    }
for (const texture of ['cacheado', 'crespo', 'liso'])
  for (const menStyle of [
    'twist',
    'braids',
    'barrel',
    'barrelTwist',
    'cornrowsTwist',
    'cornrowsBraids',
  ]) {
    const q = specialQuote({ category_id: 5, texture, menStyle, menLength: 'long' });
    assert.equal(q.total, 4000);
    assert.equal(q.minutes, 180);
  }
for (const [count, hours] of [
  ['4-6', 3],
  ['8-10', 3],
  ['12-16', 3],
]) {
  const q = specialQuote({
    category_id: 5,
    texture: 'crespo',
    menStyle: 'cornrows',
    cornrowCount: count,
    menLength: 'short',
  });
  assert.equal(q.total, count === '12-16' ? 3500 : 3000);
  assert.equal(q.minutes, hours * 60);
}
assert.throws(() =>
  specialQuote({
    category_id: 4,
    locCount: 'free',
    hairLength: 'shoulder',
    locStyle: 'maintenance',
  }),
);
assert.equal(vipPrice(180, 'Lisboa').total, 32500);
assert.equal(vipPrice(120, 'Portugal continental').total, 25000);
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana', email: 'iliana@test.invalid' },
  { id: 2, role: 'client', name: 'Cliente VIP', email: 'vip@test.invalid', phone: '911111111' },
  { id: 3, role: 'client', name: 'Outra', email: 'other@test.invalid', phone: '922222222' },
  { id: 4, role: 'coordinator', name: 'Apoio', email: 'apoio@test.invalid' },
];
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (uid, path, data = {}, method = 'POST') =>
  createEngine(db, uid).api(path, method, data);
let state = await call(2, 'state', {}, 'GET');
assert.equal(state.catalog.length, 4);
assert.equal(state.vip_access, false);
assert(!state.vip_payment);
assert((await call(1, 'state', {}, 'GET')).vip_payment.iban === 'PT50003502780002268810048');
await assert.rejects(() => call(2, 'vip/access', { email: 'vip@test.invalid', grant: true }));
await call(1, 'vip/access', { email: 'vip@test.invalid', grant: true });
assert.equal((await call(2, 'state', {}, 'GET')).vip_access, true);
assert.equal((await call(2, 'state', {}, 'GET')).vip_payment.mbway, '935101209');
const config = {
  category_id: 4,
  locCount: 'under60',
  hairLength: 'shoulder',
  locStyle: 'maintenance',
  city: 'Lisboa',
  address: 'Morada',
  date: '2030-06-22',
  time: '10:00',
  minutes: 1,
  total: 1,
  sms_consent: true,
};
await assert.rejects(() => call(3, 'vip/bookings', config));
const b = await call(2, 'vip/bookings', config);
assert.equal(db.bookings[0].duration, 60);
assert.equal(db.bookings[0].total, 12500);
assert.equal(db.bookings[0].vip, true);
for (const uid of [3, 4]) {
  const view = await call(uid, 'state', {}, 'GET');
  assert.equal(view.bookings.length, 0);
  assert(!view.vip_accounts);
  assert(!view.vip_payment);
  await assert.rejects(() => call(uid, `bookings/${b.id}/confirm_payment`, { verified: true }));
}
await call(1, `bookings/${b.id}/confirm_payment`, { verified: true });
assert.equal(db.bookings[0].professional_id, 1);
assert.equal(db.bookings[0].status, 'confirmed');
await call(1, 'vip/access', { email: 'vip@test.invalid', grant: false });
await assert.rejects(() => call(2, 'vip/bookings', config));
const guest = await call(1, 'vip/bookings', {
  ...config,
  name: 'Cliente sem conta',
  phone: '933333333',
  email: 'guest@test.invalid',
  minutes: 180,
  time: '14:00',
});
assert.equal(db.bookings.at(-1).total, 32500);
assert.equal(db.bookings.at(-1).client_id, null);
assert.equal(db.bookings.at(-1).vip_name, 'Cliente sem conta');
await call(1, `bookings/${guest.id}/confirm_payment`, { verified: true });
assert.equal(db.bookings.at(-1).status, 'confirmed');
db.users.push({
  id: 5,
  role: 'professional',
  name: 'Locs',
  age: 25,
  language: 'Português',
  photo: '/api/uploads/5',
  face_confirmed: true,
});
db.professionals.push({
  user_id: 5,
  active: 1,
  available: 1,
  skills: '["Locs","Corridas / viradas com postiço"]',
  zones: '["Lisboa"]',
});
const regular = await call(3, 'bookings', { ...config, phone: '922222222' });
assert.equal(db.bookings.at(-1).total, 2000);
assert(!db.bookings.at(-1).vip);
const quote = await call(3, 'service-quotes', { category_id: 7, notes: 'Corridas com postiço' });
await assert.rejects(() =>
  call(2, `service-quotes/${quote.id}/price`, { total: 5000, duration: 120 }),
);
await call(1, `service-quotes/${quote.id}/price`, { total: 5000, duration: 120 });
await assert.rejects(() => call(2, 'bookings', { ...config, category_id: 7, quote_id: quote.id }));
const quoted = await call(3, 'bookings', {
  ...config,
  category_id: 7,
  quote_id: quote.id,
  phone: '922222222',
  total: 1,
});
assert.equal(db.bookings.at(-1).total, 5000);
assert.equal(db.service_quotes[0].status, 'Aceite');
assert.equal(prepareSMS(db, new Date('2030-06-21T08:00:00Z')), 2);
assert.equal(prepareSMS(db, new Date('2030-06-21T09:00:00Z')), 0);
assert(db.sms_outbox.every((x) => x.to.startsWith('+351')));
assert.equal(smsConfigured({}), false);
console.log(
  'OK: all locs and men price combinations, hourly VIP pricing, email-bound VIP grants, guest booking, no assistant access, no forged price/duration, private quotes and SMS consent/deduplication.',
);
// Provider acceptance is distinct from delivery; no retry after ambiguous network failure.
const { DatabaseSync } = await import('node:sqlite');
const { readFileSync } = await import('node:fs');
const { transact, readState } = await import('../lib/store.mjs');
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const conn = {
  prepare(query) {
    let args = [];
    return {
      bind(...v) {
        args = v;
        return this;
      },
      async first() {
        return sql.prepare(query).get(...args) || null;
      },
      async run() {
        const r = sql.prepare(query).run(...args);
        return { meta: { changes: r.changes } };
      },
    };
  },
};
await transact(conn, (s) => Object.assign(s, structuredClone(db)));
const env = {
  TWILIO_ACCOUNT_SID: 'ACtest',
  TWILIO_API_KEY: 'SKtest',
  TWILIO_API_SECRET: 'test',
  TWILIO_FROM: 'Viquissil',
};
let attempts = 0;
const send = async () => {
  attempts++;
  return new Response(JSON.stringify({ sid: 'SMtest' + attempts, status: 'queued' }), {
    status: 201,
  });
};
let result = await runSMS(conn, env, send, new Date('2030-06-21T08:00:00Z'));
assert.equal(result.sent, 2);
assert.equal(attempts, 2);
result = await runSMS(conn, env, send, new Date('2030-06-21T09:00:00Z'));
assert.equal(result.sent, 0);
assert.equal(attempts, 2);
assert(
  (await readState(conn)).state.sms_outbox.every(
    (x) => x.status === 'accepted' && x.provider_status === 'queued',
  ),
);
await transact(conn, (s) => {
  s.sms_outbox[0].status = 'pending';
});
await runSMS(
  conn,
  env,
  async () => {
    throw Error('timeout');
  },
  new Date('2030-06-21T10:00:00Z'),
);
assert.equal((await readState(conn)).state.sms_outbox[0].status, 'unknown');
await runSMS(conn, env, send, new Date('2030-06-21T11:00:00Z'));
assert.equal(attempts, 2);
console.log(
  'OK: SMS provider mocked, persistent single send, accepted is not delivered, timeout retained for manual review without duplicate sending.',
);

for (const [city, travel] of [
  ['Lisboa', 2500],
  ['Portugal continental', 5000],
  ['União Europeia (fora de Portugal)', 10000],
  ['Fora da União Europeia', 20000],
]) {
  const q = vipPrice(150, city);
  assert.equal(q.service, 25000);
  assert.equal(q.travel, travel);
  assert.equal(q.total, 25000 + travel);
}
