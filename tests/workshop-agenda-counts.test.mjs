import assert from 'node:assert/strict';
import { inPersonView } from '../lib/in-person.mjs';
const db = {
  users: [{ id: 1, name: 'Iliana' }],
  professionals: [],
  applications: [],
  workshops: [],
  workshop_sessions: [],
};
for (let i = 1; i <= 20; i++)
  db.workshops.push({
    id: i,
    name: 'Aluna ' + i,
    course: 'Locs',
    status: i <= 18 ? 'Confirmada' : 'Aceite · aguarda turma',
    session_id: i <= 18 ? Math.ceil(i / 2) : null,
  });
for (let i = 1; i <= 9; i++)
  db.workshop_sessions.push({
    id: i,
    date: '2026-11-' + String(i + 6).padStart(2, '0'),
    status: 'Confirmada',
    students: [i * 2 - 1],
  });
// Second member is linked through session_id only: do not lose her from the agenda.
let view = inPersonView(db, { id: 1, role: 'admin' });
assert.equal(view.in_person_agenda.length, 9);
assert.equal(
  view.in_person_agenda.reduce((n, s) => n + s.participants.length, 0),
  18,
);
assert.equal(view.workshop_schedule.filter((r) => r.date).length, 18);
assert.equal(view.in_person_waiting.length, 2);
assert.equal(view.in_person_agenda[0].participants.length, 2);
// Missing session, cancelled sessions, rejected and trashed students must not masquerade as scheduled.
db.workshops[0].session_id = 999;
db.workshops[1].status = 'Recusada';
db.workshops[2]._trash = true;
db.workshop_sessions[2].status = 'Cancelada';
view = inPersonView(db, { id: 1, role: 'admin' });
assert.equal(view.workshop_schedule.filter((r) => r.date).length, 13);
assert(view.in_person_waiting.some((r) => r.id === 1));
assert(
  !view.in_person_agenda.some((s) =>
    s.participants.some((p) => p.id === 1 || p.id === 2 || p.id === 3),
  ),
);
assert(!('workshop_schedule' in inPersonView(db, { id: 2, role: 'client' })));
console.log(
  'OK: counts distinguish registrations and cohorts, recover linked members, expose unscheduled accepted registrations, respect archive and privacy.',
);
