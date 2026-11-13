import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, name: 'Iliana', role: 'admin' },
  ...[2, 3, 4].map((id) => ({
    id,
    name: 'Candidata ' + id,
    role: 'professional',
    email: 'candidate' + id + '@test.invalid',
    phone: '91111111' + id,
    age: 24,
    language: 'Português',
    photo: '/api/uploads/' + id,
    face_confirmed: true,
  })),
];
db.professionals = [2, 3, 4].map((id) => ({ id, user_id: id, active: 0, skills: '["Locs"]' }));
db.applications = [2, 3, 4].map((id) => ({
  id,
  user_id: id,
  name: 'Candidata ' + id,
  skills: ['Locs'],
  experience: 'Com experiência',
  status: id === 2 ? 'Aguarda workshop online curto' : 'Em análise',
}));
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
for (const path of [
  'practical/slot',
  'practical/book',
  'practical/cancel',
  'interviews/slots',
  'interviews/book',
  'interviews/cancel',
  'online-workshops/slots',
  'online-workshops/book',
  'online-workshops/cancel',
])
  await assert.rejects(
    () => call(2, path, { application_id: 2, date: '2030-06-22', time: '08:00', commitment: true }),
    /direção/,
  );
await call(1, 'practical/recommend', { application_id: 4 });
const test = await call(1, 'practical/book', {
  application_id: 4,
  date: '2030-06-22',
  time: '08:00',
  duration: 600,
});
assert.equal(db.practical_tests[0].user_id, 4);
assert.equal(db.practical_tests[0].time, '08:00');
assert.equal(db.practical_tests[0].duration, 600);
assert.equal(db.practical_tests[0].scheduled_by, 1);
assert.equal(db.practical_tests[0].commitment, false);
await call(1, 'practical/book', {
  application_id: 4,
  date: '2030-06-23',
  time: '08:00',
  duration: 600,
});
assert.equal(db.practical_tests.length, 1);
assert.equal(db.practical_tests[0].history.length, 1);
await assert.rejects(
  () =>
    call(1, 'practical/book', {
      application_id: 4,
      date: '2030-06-24',
      time: '08:00',
      duration: 600,
    }),
  /indisponível/,
);
await call(1, 'interviews/review', { application_id: 3 });
await call(1, 'interviews/book', { application_id: 3, date: '2030-06-24', time: '18:00' });
assert.equal(db.interviews[0].user_id, 3);
assert.equal(db.interviews[0].scheduled_by, 1);
assert.equal(db.interviews[0].commitment, false);
await call(1, 'online-workshops/book', {
  application_id: 2,
  date: '2030-06-24',
  time: '17:00',
  technique: 'Locs',
});
assert.equal(db.online_workshop_sessions[0].participants[0].user_id, 2);
assert.equal(db.online_workshop_sessions[0].participants[0].scheduled_by, 1);
assert.equal((await call(2, 'state', {}, 'GET')).online_workshop_sessions[0].time, '17:00');
assert.equal((await call(2, 'state', {}, 'GET')).interviews, undefined);
assert(db.professionals.every((p) => !p.active));
assert(
  db.notifications.some((n) => n.user_id === 3 && n.kind === 'Videochamada marcada pela direção'),
);
console.log(
  'OK: only the direction schedules/cancels all three appointment types, explicit target application, custom weekend test time/duration, rescheduling history, participant views and notices, no forged participant commitment or automatic approval.',
);
