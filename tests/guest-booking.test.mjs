import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { guestService } from '../lib/guest-booking.mjs';
import { servicePromotionActive } from '../lib/service-promotion.mjs';
import { readState, transact } from '../lib/store.mjs';
import { service } from '../lib/service.mjs';
import { kit } from './fixtures/kit.mjs';
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const db = {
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
const call = (path, data = {}, method = 'POST', ip = 'client-hash') =>
  guestService(
    db,
    'public/' + path,
    method,
    path === 'workshops'
      ? {
          ...data,
          date:
            data.date === '2030-06-24'
              ? '2026-11-09'
              : data.date === '2030-06-22'
                ? '2026-11-07'
                : data.date,
          date2: data.date2 === '2030-06-23' ? '2026-11-08' : data.date2,
          date3: data.date3 === '2030-06-29' ? '2026-11-14' : data.date3,
        }
      : data,
    ip,
    path === 'workshops'
      ? { id: 'workshop-' + (data.phone || 'default'), email: 'student@test.invalid' }
      : null,
  );
const catalogue = await call('catalogue', {}, 'GET');
assert.equal(catalogue.municipalities.length, 29);
assert.equal(catalogue.workshops.length, 3);
assert(!catalogue.catalog.some((c) => c.id === 6));
assert(!JSON.stringify(catalogue).includes('identity_id'));
assert(!catalogue.workshops.includes('Aplicação de tissagem'));
const choice = {
  category_id: 4,
  locCount: 'under60',
  hairLength: 'shoulder',
  locStyle: 'maintenance',
  material: 'brand',
};
const promotional = servicePromotionActive();
const servicePrice = promotional ? 1050 : 1500;
const deposit = Math.round(servicePrice * 0.2);
const price = await call('quote', choice);
assert.equal(price.total, servicePrice);
assert.equal(price.upfront_total, deposit);
assert.equal(price.remaining_due, servicePrice - deposit);
const slots = await call('slots', { ...choice, date: '2030-06-22', municipality: 'Moita' });
assert(slots.slots.length);
assert(slots.slots.every((s) => !s.name));
const data = {
  ...choice,
  date: '2030-06-22',
  time: '10:00',
  municipality: 'Moita',
  address: 'Rua Teste 1',
  name: 'Cliente Visitante',
  age: 25,
  phone: '+351911111111',
  accept: true,
  request_id: crypto.randomUUID(),
  status: 'confirmed',
  total: 1,
  role: 'admin',
};
const result = await call('bookings', data);
assert.equal(result.total, servicePrice);
assert.equal(result.upfront_total, deposit);
assert.equal(result.status, 'awaiting_payment');
assert.equal(result.remaining_due, servicePrice - deposit);
assert(result.cancellation.includes('24 horas'));
assert.equal((await call('bookings', data)).id, result.id);
await assert.rejects(call('bookings', data, 'POST', 'other-ip'), /já enviado/);
let { state } = await readState(db);
assert.equal(state.bookings.length, 1);
assert.equal(state.users.filter((u) => u.guest).length, 1);
assert(!state.users.find((u) => u.guest).identity_id);
assert.equal(state.bookings[0].city, 'Margem Sul');
assert(state.bookings[0].cancellation_accepted_at);
await assert.rejects(
  call('bookings', { ...data, request_id: crypto.randomUUID(), accept: false }),
  /política/,
);
await assert.rejects(
  call('bookings', { ...data, request_id: crypto.randomUUID(), municipality: 'Unknown' }),
  /município/,
);
await assert.rejects(
  call('workshops', { ...data, request_id: crypto.randomUUID(), course: 'Aplicação de tissagem' }),
  /indisponível/,
);
const workshop = await call('workshops', {
  ...data,
  request_id: crypto.randomUUID(),
  phone: '+351922222222',
  date2: '2030-06-23',
  date3: '2030-06-29',
  course: 'Locs',
  materials_commitment: kit(['Locs']),
});
assert.deepEqual(workshop.dates, ['2026-11-07', '2026-11-08', '2026-11-14']);
assert.equal(workshop.kind, 'workshop');
assert.equal(workshop.materials.length, 10);
assert(workshop.materials.includes('4 ceras próprias para locs'));
assert.equal(workshop.materials_url, '/?materiais=Locs');
assert(workshop.materials_version);
assert.equal(workshop.status, 'Recebida');
assert.equal(workshop.total, 0);
await assert.rejects(
  call('workshops', {
    ...data,
    request_id: crypto.randomUUID(),
    phone: '+351933333333',
    course: 'Unhas',
    materials_commitment: kit(['Unhas']),
    date: '2030-06-24',
  }),
  /sábados ou domingos/,
);
await assert.rejects(
  call('workshops', {
    ...data,
    request_id: crypto.randomUUID(),
    phone: '+351933333333',
    course: 'Unhas',
  }),
  /materiais/,
);
await assert.rejects(
  service(db, null, 'owner@test.invalid', 'state', 'GET'),
  (e) => e.status === 401,
);
await assert.rejects(
  service(
    db,
    { id: 'new-client', email: 'client@test.invalid' },
    'owner@test.invalid',
    'register',
    'POST',
    { role: 'client' },
  ),
  /registo é apenas/,
);
// Professional referrals are bound to a real active professional and cannot change commission or assigned target.
await transact(db, (s) => {
  s.users.push({
    id: 20,
    role: 'professional',
    name: 'Profissional Locs',
    email: 'pro@test.invalid',
    phone: '+351944444444',
    age: 25,
    language: 'Português',
    photo: '/api/uploads/photo',
    face_confirmed: true,
    active: 1,
  });
  s.professionals.push({
    id: 20,
    user_id: 20,
    active: 1,
    available: 1,
    skills: JSON.stringify(['Locs']),
    zones: JSON.stringify(['Lisboa', 'Margem Sul']),
  });
  return null;
});
const referral = await call('catalogue', { professional: 20 }, 'GET');
assert.equal(referral.catalog.length, 1);
assert.equal(referral.professional.name, 'Profissional Locs');
assert(!JSON.stringify(referral).includes('pro@test.invalid'));
await transact(db, (s) => {
  s.users.push({
    ...s.users.find((u) => u.id === 20),
    id: 21,
    name: 'Outra profissional',
    email: 'otherpro@test.invalid',
  });
  s.professionals.push({ ...s.professionals.find((p) => p.user_id === 20), id: 21, user_id: 21 });
  return null;
});
const generalSlots = await call('slots', { ...choice, date: '2030-06-22', municipality: 'Moita' });
assert.equal(new Set(generalSlots.slots.map((s) => s.time)).size, generalSlots.slots.length);
const proSlots = await call('slots', {
  ...choice,
  professional: 20,
  date: '2030-06-22',
  municipality: 'Moita',
});
assert(proSlots.slots.length);
assert(proSlots.slots.every((s) => s.professional_id === 20));
const direct = await call('bookings', {
  ...data,
  time: proSlots.slots[0].time,
  professional: 20,
  request_id: crypto.randomUUID(),
  commission: 0,
  referral_commission_rate: 0,
});
({ state } = await readState(db));
const booking = state.bookings.find((b) => b.id === direct.id);
assert.equal(booking.preferred_professional_id, 20);
assert.equal(booking.referral_professional_id, 20);
assert.equal(booking.referral_commission_rate, 20);
assert.equal(booking.commission, deposit);
await assert.rejects(call('quote', { ...choice, professional: 999 }), /link profissional/);
await assert.rejects(
  call('quote', { ...choice, category_id: 2, professional: 20 }),
  /serviço desta profissional/,
);
await assert.rejects(
  call('bookings', { ...data, time: '00:00', professional: 20, request_id: crypto.randomUUID() }),
  /horário/,
);
console.log(
  'OK: anonymous quote, slots, booking and workshop; no customer account; private state guarded; authoritative prices, 24h consent, idempotency, materials, restricted courses and 10% professional referral.',
);

for (const config of [
  { category_id: 1, thickness: 0, length: 0, hairTechnique: 'braids', material: 'own' },
  { category_id: 5, menLength: 'short', menStyle: 'braids', material: 'own' },
  { category_id: 7, cornrowCount: '4-6', hairLength: 'shoulder', material: 'own' },
  { category_id: 8, stylingLength: 'short', material: 'own' },
  { category_id: 9, weaveMaterial: 'own', material: 'own' },
]) {
  const q = await call('quote', { ...config, journey_version: 25, stretch: false });
  assert(q.total > 0);
  assert(!q.lines.some((line) => /cabelo (crespo|cacheado|liso)|Cabelo natural:/.test(line)));
}
await assert.rejects(call('quote', { category_id: 6 }), /catálogo/);
console.log(
  'OK: no standalone Twist; every public hair service quotes without collecting a natural hair type.',
);
