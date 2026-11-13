import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { slotFree, validateSchedule } from '../lib/growth.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Direção', active: 1 },
  {
    id: 2,
    role: 'professional',
    name: 'Formadora Profissional',
    email: 'dual@test.invalid',
    active: 1,
  },
  { id: 3, role: 'client', name: 'Aluna', active: 1 },
  {
    id: 4,
    role: 'mentor',
    name: 'Formadora sem aprovação',
    email: 'mentor@test.invalid',
    active: 1,
  },
];
const schedule = validateSchedule({
  instant: true,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start: '08:00',
  end: '22:00',
  daysOff: [],
});
db.professionals = [
  { user_id: 2, active: 1, available: 1, skills: '["Unhas"]', zones: '["Lisboa"]', schedule },
];
db.bookings = [
  {
    id: 1,
    client_id: 3,
    professional_id: null,
    category_id: 2,
    status: 'pending',
    payment_status: 'confirmed',
    date: '2030-06-22',
    time: '10:00',
    city: 'Lisboa',
    duration: 120,
    total: 1500,
    commission: 300,
  },
  {
    id: 2,
    client_id: 3,
    professional_id: null,
    category_id: 3,
    status: 'pending',
    payment_status: 'confirmed',
    date: '2030-06-22',
    time: '10:00',
    city: 'Lisboa',
    duration: 120,
    total: 2000,
    commission: 400,
  },
];
db.workshops = [
  {
    id: 1,
    user_id: 3,
    name: 'Aluna',
    phone: '911111111',
    course: 'Unhas',
    price: 20000,
    status: 'Confirmada',
  },
];
db.workshop_sessions = [
  { id: 1, students: [1], course: 'Unhas', date: '2030-06-23', status: 'Confirmada' },
  { id: 2, students: [1], course: 'Locs', date: '2030-06-24', status: 'Confirmada', mentor_id: 4 },
];
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
await call(1, 'mentor-access', { email: 'dual@test.invalid', grant: true });
assert.equal(db.users[1].role, 'professional');
assert(db.users[1].mentor_enabled);
await call(1, 'workshop-sessions/1/mentor', { mentor_id: 2 });
let state = await call(2, 'state', {}, 'GET');
assert.equal(state.user.role, 'professional');
assert.equal(state.mentoring.workshop_sessions.length, 1);
assert.equal(state.mentoring.workshops.length, 1);
assert.deepEqual(
  state.bookings.map((b) => b.id),
  [1],
);
for (const k of ['finance', 'clients', 'team', 'settings', 'mentors']) assert(!state[k]);
await assert.rejects(() => call(2, 'bookings/2/accept'));
await assert.rejects(() => call(2, 'workshop-sessions/2/attendance', { students: [1] }));
await call(2, 'workshop-sessions/1/attendance', { students: [1], note: 'Presente' });
assert.equal(db.workshop_sessions[0].training_note, 'Presente');
assert(!slotFree(db, db.professionals[0], { ...db.bookings[0], date: '2030-06-23' }));
await call(2, 'bookings/1/accept');
assert.equal(db.bookings[0].professional_id, 2);
db.workshop_sessions.push({
  id: 3,
  students: [1],
  course: 'Unhas',
  date: '2030-06-22',
  status: 'Confirmada',
});
await assert.rejects(() => call(1, 'workshop-sessions/3/mentor', { mentor_id: 2 }));
// Revoke only teaching: professional jobs remain approved.
await call(1, 'mentor-access', { email: 'dual@test.invalid', grant: false });
assert.equal(db.professionals[0].active, 1);
state = await call(2, 'state', {}, 'GET');
assert(!state.mentoring);
await assert.rejects(() => call(2, 'workshop-sessions/1/attendance', { students: [1] }));
// Revoke only professional service approval: own teaching remains operational.
await call(1, 'mentor-access', { email: 'dual@test.invalid', grant: true });
db.professionals[0].active = 0;
state = await call(2, 'state', {}, 'GET');
assert(state.professional_pending);
assert.equal(state.bookings.length, 0);
assert(state.mentoring.workshop_sessions.length);
await call(2, 'workshop-sessions/1/attendance', { students: [1] });
await assert.rejects(() => call(2, 'bookings/1/complete'));
await assert.rejects(() => call(2, 'trash/delete', { kind: 'bookings', id: 1 }));
await call(2, 'trash/delete', { kind: 'workshops', id: 1 });
await assert.rejects(() => call(2, 'trash', {}, 'GET'));
await call(1, 'trash/restore', { id: 1 });
// Legacy mentor accounts with a professional profile retain both capabilities.
db.users[1].role = 'mentor';
delete db.users[1].mentor_enabled;
state = await call(2, 'state', {}, 'GET');
assert.equal(db.users[1].role, 'professional');
assert(state.user.mentor_enabled);
assert(state.mentoring);
console.log(
  'OK: unified professional/mentor state, independent approvals and revocations, specialty isolation, assigned teaching only, no finance escalation, scoped trash, workshop/service date conflicts blocked.',
);
