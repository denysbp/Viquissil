import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { workshopDayCount } from '../lib/workshop-capacity.mjs';
import { mock as clockMock } from 'node:test';
// Workshops are bookable on weekends of November 2026 only: freeze the clock for this test.
clockMock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-14T10:00:00Z') });
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid' },
  { id: 2, role: 'client', name: 'A', email: 'a@test.invalid', identity_id: 'a' },
  { id: 3, role: 'client', name: 'B', email: 'b@test.invalid', identity_id: 'b' },
];
db.workshops = [
  {
    id: 1,
    user_id: 2,
    name: 'A',
    email: 'a@test.invalid',
    course: 'Locs',
    status: 'Aceite · aguarda turma',
    price: 0,
    dates: ['2026-11-14'],
  },
  {
    id: 2,
    user_id: 3,
    name: 'B',
    email: 'b@test.invalid',
    course: 'Unhas',
    status: 'Confirmada',
    price: 0,
    session_id: 10,
  },
];
db.workshop_sessions = [
  {
    id: 10,
    date: '2026-11-14',
    start: '08:00',
    end: '18:00',
    status: 'Confirmada',
    course: 'Unhas',
    students: [2],
  },
];
db.bookings = [];
db.practical_tests = [];
db.online_workshop_sessions = [];
db.interviews = [];
db.personal_events = [
  { id: 1, title: 'Privado', date: '2026-11-13', start: '09:00', end: '10:00' },
];
const owner = createEngine(db, 1);
await owner.api('workshops/1/assign', 'POST', { date: '2026-11-14' });
assert.equal(db.users[1].workshop_student, true);
const student = createEngine(db, 2);
let view = await student.api('state');
assert.equal(view.workshop_confirmations.length, 1);
assert.equal(view.participant_agenda.length, 1);
assert.equal(view.participant_agenda[0].application_id, 1);
assert.equal(view.personal_events, undefined);
assert(!JSON.stringify(view.participant_agenda).includes('Privado'));
assert(!JSON.stringify(view.participant_agenda).includes('b@test.invalid'));
await assert.rejects(
  student.api('workshops/cancel', 'POST', { id: 2, mode: 'cancel' }),
  /Só a direção/,
);
assert.equal(workshopDayCount(db, '2026-11-14'), 2);
await owner.api('workshops/cancel', 'POST', { id: 1, mode: 'unassign', note: 'Não atendeu' });
assert.equal(workshopDayCount(db, '2026-11-14'), 1);
assert.deepEqual(db.workshop_sessions[0].students, [2]);
view = await student.api('state');
assert.equal(view.workshop_confirmations.length, 0);
assert.equal(view.participant_agenda.length, 0);
assert.equal(view.workshops[0].cancellation_note, 'Não atendeu');
assert(view.notifications.some((n) => n.message.includes('Não atendeu')));
assert.equal((await createEngine(db, 3).api('state')).participant_agenda.length, 1);
await owner.api('workshops/1/assign', 'POST', { date: '2026-11-14' });
await owner.api('workshops/cancel', 'POST', { id: 1, mode: 'cancel' });
assert.equal(db.workshops[0].status, 'Cancelada');
assert.equal((await student.api('state')).participant_agenda.length, 0);
const notices = db.notifications.length;
await owner.api('workshops/cancel', 'POST', { id: 1, mode: 'cancel' });
assert.equal(db.notifications.length, notices);
console.log(
  'OK: confirmation grants workshop access; own read-only agenda excludes other users and personal entries; unassign/cancel release one seat and notify only its student; retries are idempotent.',
);
