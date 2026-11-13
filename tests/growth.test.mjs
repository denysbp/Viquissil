import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import {
  availableSlots,
  slotFree,
  enqueueReminders,
  validateSchedule,
  growthAction,
} from '../lib/growth.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Direção' },
  { id: 2, role: 'client', name: 'Cliente', phone: '911111111' },
  { id: 3, role: 'professional', name: 'Profissional' },
  { id: 4, role: 'client', name: 'Outra', phone: '922222222' },
  { id: 5, role: 'coordinator', name: 'Apoio' },
];
const schedule = validateSchedule({
  instant: true,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start: '08:00',
  end: '20:00',
  breakStart: '13:00',
  breakEnd: '14:00',
  daysOff: [],
});
db.professionals = [
  { user_id: 3, active: 1, available: 1, zones: '["Lisboa"]', skills: '["Tranças"]', schedule },
];
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (id, path, data = {}, method = 'POST') => createEngine(db, id).api(path, method, data);
const draft = {
  category_id: 1,
  thickness: 0,
  length: 0,
  date: '2030-06-22',
  time: '08:00',
  address: 'Morada',
  city: 'Lisboa',
  phone: '911111111',
  slot_professional_id: 3,
};
let r = await call(2, 'slots', draft);
assert(r.slots.some((s) => s.time === '08:00'));
assert(!r.slots.some((s) => s.time === '11:00'));
assert(r.slots.every((s) => Object.keys(s).sort().join(',') === 'name,professional_id,time'));
assert(!JSON.stringify(r).includes('phone'));
const a = await call(2, 'bookings', draft),
  b = await call(4, 'bookings', { ...draft, phone: '922222222' });
assert.equal(db.bookings[0].professional_id, null);
assert.equal(db.bookings[0].status, 'awaiting_payment');
await assert.rejects(() => call(2, `bookings/${a.id}/confirm_payment`, { verified: true }));
await assert.rejects(() => call(1, `bookings/${a.id}/confirm_payment`, {}));
await call(5, `bookings/${a.id}/confirm_payment`, { verified: true });
assert.equal(db.bookings[0].status, 'confirmed');
assert.equal(db.bookings[0].professional_id, 3);
assert.equal(db.finance.length, 1);
await call(1, `bookings/${b.id}/confirm_payment`, { verified: true });
assert.equal(db.bookings[1].status, 'pending');
assert.equal(db.bookings[1].professional_id, null);
assert.equal(db.bookings[1].payment_status, 'confirmed');
assert.equal(db.bookings[1].slot_unavailable, true);
assert.equal(db.finance.length, 2);
r = await call(2, 'slots', draft);
assert(!r.slots.some((s) => s.time === '08:00'));
await assert.rejects(() => call(2, 'bookings', draft));
assert.equal(
  slotFree(db, { ...db.professionals[0], active: 0 }, { ...db.bookings[0], id: 999 }),
  false,
);
assert.equal(
  slotFree(
    db,
    { ...db.professionals[0], schedule: { ...schedule, daysOff: [draft.date] } },
    { ...db.bookings[0], time: '15:00' },
  ),
  false,
);
assert.throws(() => validateSchedule({ ...schedule, end: '07:00' }));
assert.throws(() => validateSchedule({ ...schedule, breakEnd: '21:00' }));
let reminder = enqueueReminders(db, new Date('2030-06-21T08:00:00Z'));
assert.equal(reminder.created, 1);
assert.equal(reminder.external_delivery, false);
assert.equal(enqueueReminders(db, new Date('2030-06-21T10:00:00Z')).created, 0);
assert.equal(db.notifications.filter((n) => n.kind === 'Lembrete · amanhã').length, 2);
const stock = { ...db };
assert.throws(() => growthAction(stock, db.users[4], 'inventory/item', {}));
growthAction(stock, db.users[0], 'inventory/item', {
  name: 'Luvas',
  unit: 'pares',
  minimum: 2,
  cost: 50,
});
growthAction(stock, db.users[0], 'inventory/movement', {
  id: 1,
  kind: 'in',
  quantity: 10,
  reason: 'Compra',
});
growthAction(stock, db.users[0], 'inventory/movement', {
  id: 1,
  kind: 'out',
  quantity: 3,
  reason: 'Atendimento',
});
assert.equal(stock.inventory[0].quantity, 7);
assert.throws(() =>
  growthAction(stock, db.users[0], 'inventory/movement', {
    id: 1,
    kind: 'out',
    quantity: 8,
    reason: 'Excesso',
  }),
);
assert.equal(stock.stock_movements.length, 2);
const campaign = {
  title: 'Regresso',
  text: 'Marque o seu próximo serviço',
  date: '2030-06-22',
  channel: 'Instagram',
  segment: 'Clientes habituais',
};
growthAction(stock, db.users[0], 'campaigns', campaign);
assert.equal(stock.campaigns[0].status, 'Rascunho');
assert.throws(() => growthAction(stock, db.users[1], 'campaigns', campaign));
const privateState = await call(5, 'state', {}, 'GET');
for (const key of ['inventory', 'stock_movements', 'finance', 'campaigns', 'reminder_runs'])
  assert(!Object.hasOwn(privateState, key));
console.log(
  'OK: live slots, schedule breaks and absences, no unpaid hold, verified 20% signal triggers instant confirmation, second payment cannot double-book, private stock/campaigns, idempotent prior-day panel reminders.',
);
// Exercise the same race through persistent compare-and-swap, not only in memory.
const { DatabaseSync } = await import('node:sqlite');
const { readFileSync } = await import('node:fs');
const { transact, readState } = await import('../lib/store.mjs');
const { service } = await import('../lib/service.mjs');
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const connection = {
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
const seeded = structuredClone(db);
seeded.bookings = [];
seeded.finance = [];
seeded.notifications = [];
for (const u of seeded.users) {
  u.identity_id = 'identity-' + u.id;
  u.email = u.id + '@test.invalid';
}
await transact(connection, (s) => {
  Object.assign(s, seeded);
});
const identity = (id) => ({ id: 'identity-' + id, email: id + '@test.invalid' }),
  request = (id, path, d) => service(connection, identity(id), '1@test.invalid', path, 'POST', d);
const first = await request(2, 'bookings', draft),
  second = await request(4, 'bookings', { ...draft, phone: '922222222' });
await Promise.all([
  request(1, `bookings/${first.id}/confirm_payment`, { verified: true }),
  request(5, `bookings/${second.id}/confirm_payment`, { verified: true }),
]);
const persisted = (await readState(connection)).state;
assert.equal(persisted.bookings.filter((b) => b.status === 'confirmed').length, 1);
assert.equal(
  persisted.bookings.filter((b) => b.status === 'pending' && b.slot_unavailable).length,
  1,
);
assert.equal(persisted.finance.length, 2);
console.log(
  'OK: two concurrent signal confirmations persist without double-booking or lost receipts.',
);
