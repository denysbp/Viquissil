import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { businessSummary } from '../lib/business-management.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid' },
  { id: 2, role: 'client', name: 'Cliente', email: 'client@test.invalid', phone: '+351911111111' },
  { id: 3, role: 'professional', email: 'pro@test.invalid', active: 1 },
  { id: 4, role: 'professional', email: 'pending@test.invalid', active: 1 },
  { id: 5, role: 'coordinator', email: 'support@test.invalid', active: 1 },
];
db.professionals = [
  { id: 3, user_id: 3, active: 1, available: 1, skills: '["Locs"]', zones: '["Lisboa"]' },
  { id: 4, user_id: 4, active: 0, skills: '[]', zones: '[]' },
];
db.bookings = [
  {
    id: 1,
    client_id: 2,
    professional_id: 3,
    category_id: 4,
    status: 'completed',
    total: 5000,
    date: '2026-11-01',
    time: '08:00',
    city: 'Lisboa',
  },
  {
    id: 2,
    client_id: 2,
    professional_id: 3,
    category_id: 4,
    status: 'confirmed',
    total: 3000,
    date: '2026-11-08',
    time: '08:00',
    city: 'Lisboa',
  },
  { id: 3, client_id: 2, status: 'cancelled', total: 99999, date: '2026-11-01', time: '08:00' },
  {
    id: 4,
    client_id: 2,
    vip: true,
    professional_id: 1,
    category_id: 4,
    status: 'confirmed',
    total: 20000,
    date: '2026-11-09',
    time: '08:00',
    city: 'Lisboa',
  },
];
db.workshops = [
  { id: 1, user_id: 2, status: 'Confirmada', session_id: 1, price: 25000 },
  { id: 2, user_id: 2, status: 'Cancelada', session_id: 1, price: 25000 },
];
db.workshop_sessions = [{ id: 1, status: 'Confirmada', date: '2026-11-14', students: [1, 2] }];
db.finance = [{ id: 1, outgoing: 200, incoming: 0 }];
let m = businessSummary(db);
assert.equal(m.clients, 1);
assert.equal(m.professionals, 1);
assert.equal(m.workshops, 1);
assert.equal(m.services.clients, 1);
assert.equal(m.services.total, 1600);
assert.equal(m.iliana.total, 20000);
assert.equal(m.training.total, 25000);
assert.equal(m.balance, 46600);
assert.equal(m.refunds, 200);
db.workshops[0].status = 'Cancelada';
m = businessSummary(db);
assert.equal(m.workshops, 0);
assert.equal(m.balance, 21600);
db.workshops.push({ id: 3, user_id: 3, status: 'Confirmada', session_id: 1, price: 0 });
db.workshop_sessions[0].students.push(3);
db.bookings.push({
  id: 5,
  client_id: 4,
  professional_id: 3,
  category_id: 4,
  status: 'confirmed',
  total: 10000,
  commission: 750,
  date: '2026-11-08',
  time: '12:00',
  city: 'Margem Sul',
});
m = businessSummary(db);
assert.equal(m.clients, 2);
assert.equal(m.client_zones['Margem Sul'], 1);
assert.equal(m.workshops, 1);
assert.equal(m.training.count, 0);
assert.equal(m.training.clients, 0);
assert.equal(m.services.total, 2350);
assert.equal(m.balance, 22350);
db.workshops[0].status = 'Confirmada';
m = businessSummary(db);
assert.equal(m.workshops, 2);
assert.equal(m.training.count, 1);
assert.equal(m.training.clients, 1);
assert.equal(m.training.total, 25000);
db.workshops[0].status = 'Cancelada';
const owner = createEngine(db, 1);
await owner.api('approval-permissions', 'POST', {
  user_id: 5,
  bookings: false,
  professionals: false,
});
const support = createEngine(db, 5);
await assert.rejects(
  support.api('bookings/2/confirm_payment', 'POST', { verified: true }),
  /permissão/,
);
await assert.rejects(support.api('applications/1', 'PATCH', { status: 'Integrada' }), /permissão/);
await assert.rejects(
  support.api('approval-permissions', 'POST', { user_id: 5, bookings: true, professionals: true }),
  /Só a direção/,
);
assert.equal((await support.api('state')).approval_permissions.bookings, false);
const data = {
  request_id: crypto.randomUUID(),
  service: 'Penteado combinado',
  name: 'Cliente manual',
  phone: '+351922222222',
  category_id: 4,
  total: 12345,
  duration: 90,
  date: '2030-06-22',
  time: '10:30',
  address: 'Morada',
  city: 'Lisboa',
  confirmed: true,
};
await assert.rejects(createEngine(db, 2).api('vip/custom-bookings', 'POST', data), /Só a direção/);
const result = await owner.api('vip/custom-bookings', 'POST', data);
const same = await owner.api('vip/custom-bookings', 'POST', data);
assert.equal(result.id, same.id);
const row = db.bookings.find((b) => b.id === result.id);
assert.equal(row.total, 12345);
assert.equal(row.payment_status, 'pending');
assert.equal(row.status, 'confirmed');
assert.equal(row.custom_service, 'Penteado combinado');
assert.equal(db.finance.length, 1);
const view = await owner.api('state');
assert.equal(view.bookings.find((b) => b.id === result.id).category, 'Penteado combinado');
assert(view.in_person_agenda.some((e) => e.booking_id === result.id));
await owner.api('bookings/' + result.id + '/confirm_payment', 'POST', { verified: true });
assert.equal(db.finance.at(-1).incoming, 12345);
console.log(
  'OK: unique completed clients and approved professionals; confirmed totals exclude cancellations; custom appointment preserves chosen price, agenda and payment verification; permission revocation is enforced server-side.',
);
