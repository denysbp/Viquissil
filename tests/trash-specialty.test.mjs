import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { slotFree, validateSchedule, enqueueReminders } from '../lib/growth.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Direção', active: 1 },
  { id: 2, role: 'client', name: 'Cliente', phone: '911111111', active: 1 },
  { id: 3, role: 'professional', name: 'Trancista', active: 1 },
  { id: 4, role: 'professional', name: 'Unhas', active: 1 },
  { id: 5, role: 'coordinator', name: 'Assistente', active: 1 },
  { id: 6, role: 'mentor', name: 'Mentora', active: 1 },
];
const schedule = validateSchedule({
  instant: true,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start: '08:00',
  end: '22:00',
  daysOff: [],
});
db.professionals = [
  {
    user_id: 3,
    active: 1,
    available: 1,
    zones: '["Lisboa"]',
    skills: '["Tranças com postiço"]',
    schedule,
  },
  { user_id: 4, active: 1, available: 1, zones: '["Lisboa"]', skills: '["Unhas"]', schedule },
];
db.bookings = [
  {
    id: 1,
    client_id: 2,
    professional_id: null,
    category_id: 1,
    city: 'Lisboa',
    status: 'pending',
    payment_status: 'confirmed',
    date: '2030-06-22',
    time: '08:00',
    duration: 300,
    total: 5000,
    commission: 1000,
  },
  {
    id: 2,
    client_id: 2,
    professional_id: null,
    category_id: 3,
    city: 'Lisboa',
    status: 'pending',
    payment_status: 'confirmed',
    date: '2030-06-22',
    time: '08:00',
    duration: 120,
    total: 2000,
    commission: 400,
  },
];
db.finance = [{ id: 1, booking_id: 1, incoming: 1000 }];
db.messages = [{ id: 1, booking_id: 1, text: 'Privado' }];
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
assert.deepEqual(
  (await call(3, 'state', {}, 'GET')).bookings.map((b) => b.id),
  [1],
);
assert.equal((await call(4, 'state', {}, 'GET')).bookings.length, 0);
await assert.rejects(() => call(4, 'bookings/1/accept'));
await assert.rejects(() =>
  call(1, 'bookings/2/confirm_booking', { professional_id: 3, verified: true }),
);
assert(!slotFree(db, db.professionals[0], db.bookings[1]));
// Even an old incorrectly assigned record cannot expose another specialty's client.
db.bookings[1].professional_id = 3;
db.bookings[1].status = 'confirmed';
assert.deepEqual(
  (await call(3, 'state', {}, 'GET')).bookings.map((b) => b.id),
  [1],
);
db.bookings[1].professional_id = null;
await assert.rejects(() => call(3, 'trash/delete', { kind: 'bookings', id: 1 }));
await assert.rejects(() => call(6, 'trash/delete', { kind: 'bookings', id: 1 }));
await call(5, 'trash/delete', { kind: 'bookings', id: 1 });
assert.equal(db.bookings.length, 2);
assert(db.bookings[0]._trash || db.bookings[1]._trash);
assert(!(await call(2, 'state', {}, 'GET')).bookings.some((b) => b.id === 1));
assert(!(await call(1, 'state', {}, 'GET')).finance.some((b) => b.booking_id === 1));
assert.equal((await call(3, 'state', {}, 'GET')).messages.length, 0);
await assert.rejects(() => call(5, 'trash', {}, 'GET'));
await assert.rejects(() => call(5, 'trash/restore', { id: 1 }));
await assert.rejects(() => call(2, 'bookings/1/review', { rating: 5 }));
await call(1, 'trash/restore', { id: 1 });
assert((await call(1, 'state', {}, 'GET')).finance.some((b) => b.booking_id === 1));
assert.equal(db.finance.length, 1);
assert(db.trash[0].restored_at);
await call(5, 'trash/delete', { kind: 'users', id: 2 });
await assert.rejects(() => call(2, 'state', {}, 'GET'));
assert(!(await call(1, 'state', {}, 'GET')).clients.some((u) => u.id === 2));
await call(1, 'trash/restore', { id: 2 });
assert.equal((await call(2, 'state', {}, 'GET')).user.id, 2);
await assert.rejects(() => call(5, 'trash/delete', { kind: 'users', id: 1 }));
await assert.rejects(() => call(5, 'trash/delete', { kind: 'users', id: 6 }));
db.workshops = [
  { id: 1, user_id: 2, name: 'Aluna', course: 'Locs', status: 'Confirmada', session_id: 1 },
  { id: 2, user_id: 3, name: 'Outra', course: 'Locs', status: 'Confirmada', session_id: 2 },
];
db.workshop_sessions = [
  { id: 1, mentor_id: 6, students: [1], course: 'Locs' },
  { id: 2, mentor_id: 99, students: [2], course: 'Locs' },
];
await assert.rejects(() => call(6, 'trash/delete', { kind: 'workshops', id: 2 }));
await call(6, 'trash/delete', { kind: 'workshops', id: 1 });
assert.equal((await call(6, 'state', {}, 'GET')).workshops.length, 0);
await call(1, 'trash/restore', { id: 3 });
assert.equal((await call(6, 'state', {}, 'GET')).workshops.length, 1);
console.log(
  'OK: owner-only history/restoration, assistant/mentor scoped trash, professional denial, archived records private, ledger restored once, specialty visibility/acceptance/assignment/slots enforced.',
);
