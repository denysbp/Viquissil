import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { serviceGuides, guideVersion } from '../lib/care.mjs';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, name: 'Iliana', email: 'owner@test.invalid', role: 'admin' },
  { id: 2, name: 'Candidata', email: 'pro@test.invalid', role: 'professional', phone: '911111111' },
  { id: 3, name: 'Cliente', email: 'client@test.invalid', role: 'client', phone: '922222222' },
  { id: 4, name: 'Mentora', email: 'mentor@test.invalid', role: 'client', phone: '933333333' },
  { id: 5, name: 'Outra mentora', email: 'other@test.invalid', role: 'client' },
];
db.professionals = [
  { user_id: 2, active: 0, available: 1, skills: '["Tranças"]', zones: '["Lisboa"]' },
];
db.applications = [
  { id: 1, user_id: 2, status: 'Workshop recomendado', experience: 'Sem experiência' },
];
db.bookings = [
  {
    id: 1,
    client_id: 3,
    professional_id: 2,
    category_id: 1,
    status: 'confirmed',
    payment_status: 'confirmed',
    date: '2030-06-22',
    time: '10:00',
    total: 3000,
    commission: 600,
  },
  {
    id: 2,
    client_id: 2,
    professional_id: null,
    category_id: 1,
    status: 'awaiting_payment',
    payment_status: 'pending',
    date: '2030-06-23',
    time: '10:00',
    total: 3000,
    commission: 600,
  },
];
db.messages = [
  { id: 1, booking_id: 1, text: 'Contacto privado da cliente' },
  { id: 2, booking_id: 2, text: 'O meu pedido' },
];
db.notifications = [
  { id: 1, user_id: 2, booking_id: 1, kind: 'Pedido', message: 'Privado' },
  { id: 2, user_id: 2, booking_id: 2, kind: 'Pedido recebido', message: 'O meu' },
];
const call = (id, path, data = {}, method = 'POST') => createEngine(db, id).api(path, method, data);
let personal = await call(2, 'client-state', {}, 'GET');
assert.equal(personal.user.role, 'client');
assert.equal(personal.user.account_role, 'professional');
assert.equal(db.users[1].role, 'professional');
assert.deepEqual(
  personal.bookings.map((b) => b.id),
  [2],
);
assert.deepEqual(
  personal.messages.map((m) => m.id),
  [2],
);
assert.deepEqual(
  personal.notifications.map((n) => n.id),
  [2],
);
assert.equal(personal.application.status, 'Workshop recomendado');
assert(!personal.professional_pending);
assert(!personal.clients && !personal.finance && !personal.applications);
await assert.rejects(() => call(2, 'bookings/1/accept'));
await assert.rejects(() => call(2, 'messages', { id: 1, text: 'Sem autorização' }));
await call(2, 'messages', { id: 2, text: 'O meu pedido' }).catch(() => {});
assert.equal((await call(2, 'state', {}, 'GET')).professional_pending, true);
await assert.rejects(() => call(2, 'materials', { category_id: 1, items: [0] }));
await call(2, 'materials', { category_id: 1, items: serviceGuides[1].materials.map((_, i) => i) });
assert.equal(db.professionals[0].materials[1].version, guideVersion);
await assert.rejects(() => call(3, 'materials', { category_id: 1, items: [] }));
let base = VQPricing.quote({ category_id: 1, thickness: 0, length: 0, material: 'own' }),
  stretched = VQPricing.quote({
    category_id: 1,
    thickness: 0,
    length: 0,
    material: 'own',
    stretch: true,
  });
assert.equal(stretched.total - base.total, 500);
assert.equal(stretched.minutes - base.minutes, 30);
base = specialQuote({ category_id: 5, texture: 'liso', menLength: 'short', menStyle: 'twist' });
stretched = specialQuote({
  category_id: 5,
  texture: 'liso',
  menLength: 'short',
  menStyle: 'twist',
  stretch: true,
});
assert.equal(stretched.total - base.total, 500);
assert.equal(stretched.minutes - base.minutes, 30);
assert.throws(() =>
  specialQuote({
    category_id: 4,
    locCount: 'under60',
    hairLength: 'shoulder',
    locStyle: 'maintenance',
    stretch: true,
  }),
);
await assert.rejects(() => call(3, 'mentor-access', { email: 'mentor@test.invalid', grant: true }));
await call(1, 'mentor-access', { email: 'mentor@test.invalid', grant: true });
await call(1, 'mentor-access', { email: 'other@test.invalid', grant: true });
db.workshops = [
  {
    id: 1,
    user_id: 3,
    name: 'Aluna gratuita',
    phone: '922222222',
    course: 'Locs',
    price: 0,
    status: 'Confirmada',
    session_id: 1,
  },
  {
    id: 2,
    user_id: 2,
    name: 'Aluna paga',
    phone: '911111111',
    course: 'Locs',
    price: 20000,
    status: 'Confirmada',
    session_id: 2,
  },
];
db.workshop_sessions = [
  { id: 1, course: 'Locs', date: '2020-01-04', students: [1], status: 'Confirmada' },
  { id: 2, course: 'Locs', date: '2020-01-05', students: [2], status: 'Confirmada' },
];
await assert.rejects(() => call(1, 'workshop-sessions/1/mentor', { mentor_id: 4 }));
await assert.rejects(() => call(1, 'workshop-sessions/2/complete'));
await call(1, 'workshop-sessions/2/mentor', { mentor_id: 4 });
let mentor = await call(4, 'state', {}, 'GET');
assert.equal(mentor.workshop_sessions.length, 1);
assert.equal(mentor.workshops.length, 1);
for (const key of [
  'finance',
  'clients',
  'professionals',
  'applications',
  'settings',
  'team',
  'vip_accounts',
])
  assert(!mentor[key]);
assert.equal(mentor.bookings.length, 0);
await assert.rejects(() => call(5, 'workshop-sessions/2/attendance', { students: [2] }));
await assert.rejects(() => call(4, 'team-access', { email: 'mentor@test.invalid', grant: true }));
await call(4, 'workshop-sessions/2/attendance', { students: [2], note: 'Concluiu a técnica' });
await call(1, 'workshop-sessions/2/complete');
assert.equal(db.mentor_earnings[0].total, 4000);
assert.equal(db.mentor_earnings[0].status, 'Por pagar');
await assert.rejects(() => call(1, 'workshop-sessions/2/complete'));
assert.equal(db.mentor_earnings.length, 1);
await assert.rejects(() => call(4, 'mentor-earnings/1/paid', { verified: true }));
await call(1, 'mentor-earnings/1/paid', { verified: true });
assert.equal((await call(4, 'state', {}, 'GET')).mentor_earnings[0].status, 'Pago');
await call(1, 'workshop-sessions/1/complete');
assert.equal(db.mentor_earnings.length, 1);
await call(1, 'mentor-access', { email: 'mentor@test.invalid', grant: false });
await assert.rejects(() => call(4, 'workshop-sessions/2/attendance', { students: [2] }));
console.log(
  'OK: personal dashboard preserves identity and pending approval while isolating client records, materials require all items, stretch +5€/30min excludes locs, mentor only sees assigned paid classes, 40€ accrual once and owner-only payment records/revocation.',
);
