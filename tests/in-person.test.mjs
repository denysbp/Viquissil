import assert from 'node:assert/strict';
import { inPersonView, attendanceLocation, chosenTechniques } from '../lib/in-person.mjs';
const db = {
  users: [
    { id: 1, role: 'admin', name: 'Iliana' },
    { id: 2, role: 'professional', name: 'Ana', phone: '911111111' },
    { id: 3, role: 'client', name: 'Bia' },
    { id: 4, role: 'client', name: 'Carla' },
  ],
  professionals: [{ user_id: 2, skills: '["Locs"]' }],
  applications: [
    {
      id: 10,
      user_id: 2,
      practical_required: true,
      status: 'Teste presencial marcado',
      skills: ['Locs'],
    },
  ],
  workshops: [
    { id: 20, user_id: 3, name: 'Bia', course: 'Tissagem', status: 'Confirmada', session_id: 30 },
    { id: 21, user_id: 4, name: 'Carla', course: 'Unhas', status: 'Recebida' },
    { id: 22, user_id: 3, name: 'Bia', course: 'Locs', status: 'Aceite · aguarda turma' },
  ],
  workshop_sessions: [
    {
      id: 30,
      date: '2030-06-22',
      status: 'Confirmada',
      students: [20],
      start: '08:00',
      end: '18:00',
    },
  ],
  practical_tests: [
    {
      id: 'p1',
      user_id: 2,
      application_id: 10,
      date: '2030-06-24',
      time: '14:00',
      status: 'booked',
    },
    {
      id: 'p2',
      user_id: 2,
      application_id: 10,
      date: '2030-06-25',
      time: '14:00',
      status: 'cancelled',
    },
  ],
};
assert.deepEqual(chosenTechniques({ skills: '["Locs","Locs"]' }), ['Locs']);
const admin = inPersonView(db, db.users[0]);
assert.equal(admin.in_person_agenda.length, 2);
assert.equal(admin.in_person_agenda[0].kind, 'workshop');
assert.equal(admin.in_person_agenda[0].participants[0].name, 'Bia');
assert.deepEqual(admin.in_person_agenda[0].participants[0].techniques, ['Tissagem']);
assert.deepEqual(admin.in_person_agenda[1].participants[0].techniques, ['Locs']);
assert.equal(admin.in_person_waiting[0].name, 'Bia');
for (const id of [2, 3]) {
  const state = inPersonView(
    db,
    db.users.find((u) => u.id === id),
  );
  assert.deepEqual(state.attendance_location, attendanceLocation);
  assert.equal(state.in_person_agenda, undefined);
  assert.equal(state.in_person_waiting, undefined);
}
assert.equal(inPersonView(db, db.users[3]).attendance_location, undefined);
db.workshop_sessions[0]._trash = true;
assert.equal(inPersonView(db, db.users[0]).in_person_agenda.length, 1);
console.log(
  'OK: sorted workshop/test agenda with participant names and techniques, waiting list, cancelled/deleted sessions excluded, attendance address restricted to direction and accepted participants.',
);
