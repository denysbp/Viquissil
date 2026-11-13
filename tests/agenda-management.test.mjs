import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid' },
  {
    id: 2,
    role: 'client',
    name: 'Aluna',
    email: 'student@test.invalid',
    identity_id: 'student',
    workshop_student: true,
  },
  { id: 3, role: 'client', email: 'other@test.invalid' },
];
db.workshops = [
  {
    id: 1,
    user_id: 2,
    name: 'Aluna',
    email: 'student@test.invalid',
    course: 'Locs',
    status: 'Confirmada',
    session_id: 1,
    price: 0,
    dates: ['2026-12-19'],
    days: [],
  },
];
db.workshop_sessions = [
  { id: 1, date: '2026-12-19', course: 'Locs', status: 'Confirmada', students: [1] },
];
const owner = createEngine(db, 1);
await assert.rejects(
  createEngine(db, 2).api('agenda/personal', 'POST', { title: 'X' }),
  /Só a direção/,
);
await owner.api('agenda/personal', 'POST', {
  title: 'Dentista',
  date: '2026-11-07',
  start: '08:00',
  end: '10:00',
});
assert(
  (await owner.api('state')).in_person_agenda.some(
    (e) => e.kind === 'personal' && e.title === 'Dentista',
  ),
);
const student = await createEngine(db, 2).api('state');
assert(!student.personal_events);
assert(!student.in_person_agenda);
let before = JSON.stringify(db.workshops);
await assert.rejects(
  owner.api('workshops/manage', 'POST', { id: 1, date: '2026-11-07', course: 'Unhas' }),
  /pessoal/,
);
assert.equal(JSON.stringify(db.workshops), before);
await assert.rejects(
  owner.api('workshops/manage', 'POST', { id: 1, date: '2026-12-12', course: 'Unhas' }),
  /novembro/,
);
await owner.api('workshops/manage', 'POST', { id: 1, date: '2026-11-14', course: 'Unhas' });
assert.equal(db.workshops[0].course, 'Unhas');
assert.equal(db.workshop_sessions[0].students.length, 0);
assert.equal(db.workshop_sessions[0].status, 'Cancelada');
const view = await createEngine(db, 2).api('state');
assert.equal(view.workshop_confirmations[0].date, '2026-11-14');
assert.match(view.workshop_confirmations[0].message, /Andreia/);
assert(db.notifications.some((n) => n.user_id === 2 && n.kind === 'Workshop atualizado'));
await assert.rejects(
  createEngine(db, 2).api('workshops/professional', 'POST', { id: 1 }),
  /Só a direção/,
);
await assert.rejects(owner.api('workshops/professional', 'POST', { id: 1 }), /depois do workshop/);
db.workshops[0].status = 'Concluída';
await owner.api('workshops/professional', 'POST', { id: 1 });
assert.equal(db.users[1].role, 'professional');
assert.equal(db.users[1].identity_id, 'student');
assert(db.professionals.find((p) => p.user_id === 2).active);
await owner.api('agenda/personal', 'POST', { id: 1, cancel: true });
assert.equal((await owner.api('state')).personal_events.length, 0);
console.log(
  'OK: private personal agenda, role enforcement, conflict protection, atomic reschedule from December, technique change, updated student information and same-account professional access.',
);

await assert.rejects(
  createEngine(db, 3).api('agenda/view', 'POST', { start: '09:00', end: '17:00', interval: 30 }),
  /Só a direção/,
);
await assert.rejects(
  owner.api('agenda/view', 'POST', { start: '18:00', end: '08:00', interval: 30 }),
  /válidos/,
);
await owner.api('agenda/view', 'POST', { start: '09:00', end: '17:00', interval: 30 });
assert.deepEqual((await owner.api('state')).ceo_calendar, {
  start: '09:00',
  end: '17:00',
  interval: 30,
});
assert(!('ceo_calendar' in (await createEngine(db, 3).api('state'))));
console.log('OK: calendar view preferences persist and remain private to the owner.');
