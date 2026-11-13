import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { practicalAction, practicalSlot, practicalOverlap, TEST_DONE } from '../lib/practical.mjs';
import { callSlots } from '../lib/interviews.mjs';
import { ilianaBusy } from '../lib/catalogue.mjs';
import { guideVersion } from '../lib/care.mjs';
import { kit } from './fixtures/kit.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, name: 'Iliana', role: 'admin', email: 'owner@test.invalid' },
  ...[2, 3].map((id) => ({
    id,
    name: 'Candidata ' + id,
    email: 'candidate' + id + '@test.invalid',
    role: 'professional',
    age: 24,
    photo: '/api/uploads/' + id,
    language: 'Português',
    face_confirmed: true,
    phone: '+35191111111' + id,
  })),
];
db.professionals = [2, 3].map((id) => ({
  id,
  user_id: id,
  active: 0,
  available: 0,
  zones: '["Lisboa"]',
  skills: '["Locs"]',
  materials: { 4: { version: guideVersion, confirmed: true } },
}));
db.applications = [2, 3].map((id) => ({
  id,
  user_id: id,
  name: 'Candidata ' + id,
  experience: 'Com experiência',
  status: 'Em análise',
}));
const at = new Date('2030-06-01T12:00Z'),
  action = (uid, path, d = {}, now = at) =>
    practicalAction(
      db,
      db.users.find(
        (u) => u.id === (['practical/slot', 'practical/book'].includes(path) ? 1 : uid),
      ),
      path,
      {
        ...d,
        ...(['practical/slot', 'practical/book'].includes(path) ? { application_id: uid } : {}),
      },
      'POST',
      now,
    ),
  call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
assert.throws(() => action(2, 'practical/recommend', { application_id: 2 }), /permissão/);
action(1, 'practical/recommend', { application_id: 2 });
action(1, 'practical/recommend', { application_id: 3 });
assert.equal(practicalSlot(db, '2030-06-24', 2, at).available, false);
assert.equal(practicalSlot(db, '2030-06-22', 2, at).time, '08:00');
assert.throws(() => practicalSlot(db, '2030-06-31', 2, at), /válida/);
assert.equal(practicalSlot(db, '2020-01-01', 2, at).available, false);
assert.throws(() => action(2, 'practical/book', { date: '2030-06-24' }), /indisponível/);
const result = action(2, 'practical/book', { date: '2030-06-22', commitment: true });
action(3, 'practical/book', { date: '2030-06-22', commitment: true });
assert(practicalOverlap(db, '2030-06-22', '17:30', 30));
assert(!practicalOverlap(db, '2030-06-22', '18:00', 30));
assert(ilianaBusy(db, '2030-06-22', null, '15:00', 60));
assert.throws(() => callSlots(db, '2030-06-22', 3, at), /segunda a sexta/);
await assert.rejects(
  () => call(1, 'applications/2', { status: 'Integrada' }, 'PATCH'),
  /teste presencial/,
);
await assert.rejects(
  () =>
    call(1, 'panel-access', {
      email: 'candidate2@test.invalid',
      roles: ['professional'],
      skills: ['Locs'],
    }),
  /teste presencial/,
);
assert.throws(
  () => action(1, 'practical/evaluate', { id: result.id, result: 'passed', note: 'Muito bom' }),
  /realização/,
);
assert.throws(() => action(3, 'practical/cancel', { id: result.id }), /direção/);
assert.throws(
  () =>
    action(
      2,
      'practical/evaluate',
      { id: result.id, result: 'passed', note: 'Muito bom' },
      new Date('2030-06-22T18:01Z'),
    ),
  /direção/,
);
action(
  1,
  'practical/evaluate',
  { id: result.id, result: 'passed', note: 'Execução e acabamento alinhados.' },
  new Date('2030-06-22T18:01Z'),
);
assert.equal(db.applications[0].status, TEST_DONE);
assert.equal(db.professionals[0].active, 0);
assert(!(await call(2, 'state', {}, 'GET')).team_welcome);
await call(1, 'applications/2', { status: 'Integrada' }, 'PATCH');
assert.equal(db.professionals[0].active, 1);
assert((await call(2, 'state', {}, 'GET')).team_welcome);
assert.equal((await call(3, 'state', {}, 'GET')).practical_tests, undefined);
assert.equal((await call(3, 'state', {}, 'GET')).practical.user_id, 3);
db.workshop_sessions = [
  {
    id: 1,
    date: '2030-06-22',
    start: '08:00',
    end: '18:00',
    hours: 10,
    status: 'Confirmada',
    students: [],
  },
];
assert(!practicalSlot(db, '2030-06-22', 3, at).available);
db.bookings.push({
  id: 1,
  vip: true,
  date: '2030-06-22',
  time: '17:00',
  duration: 120,
  status: 'confirmed',
});
assert(!practicalSlot(db, '2030-06-22', 3, at).available);
db.bookings = [];
db.workshop_sessions = [];
const r = action(3, 'practical/book', { date: '2030-06-22', commitment: true });
action(1, 'practical/cancel', { id: r.id });
assert(practicalSlot(db, '2030-06-22', 3, at).available);
// Mixed techniques share one cohort, with a global capacity of five.
const mix = structuredClone(initialState);
mix.users = [
  { id: 1, role: 'admin', name: 'Iliana' },
  ...Array.from({ length: 6 }, (_, i) => ({
    id: i + 2,
    role: 'client',
    name: 'Aluna ' + i,
    email: 'student' + i + '@test.invalid',
  })),
];
const courses = [
  'Locs',
  'Unhas',
  'Tranças e Twist soltas com postiço',
  'Locs',
  'Unhas',
  'Tranças e Twist soltas com postiço',
];
for (let i = 0; i < 6; i++) {
  const body = {
    course: courses[i],
    name: 'Aluna ' + i,
    email: 'student' + i + '@test.invalid',
    age: 24,
    phone: '+35191111111' + i,
    days: ['Sábado'],
    dates: [],
    fullDay: true,
    intent: 'workshop',
    materials_commitment: kit([courses[i]]),
  };
  const a = await createEngine(mix, i + 2).api('workshops', 'POST', body);
  await createEngine(mix, 1).api('workshops/' + a.id + '/accept', 'POST', {});
  if (i < 5)
    await createEngine(mix, 1).api('workshops/' + a.id + '/assign', 'POST', { date: '2030-06-22' });
  else
    await assert.rejects(
      () =>
        createEngine(mix, 1).api('workshops/' + a.id + '/assign', 'POST', { date: '2030-06-22' }),
      /cinco/,
    );
}
assert.equal(mix.workshop_sessions.length, 1);
assert.equal(mix.workshop_sessions[0].students.length, 5);
assert.equal(mix.workshop_sessions[0].courses.length, 3);
assert.equal(mix.workshop_sessions[0].start, '08:00');
const student = await createEngine(mix, 2).api('state');
assert.equal(student.workshops.length, 1);
assert.equal(student.workshop_sessions[0].students.length, 1);
assert.equal(student.workshop_sessions[0].count, 5);
await assert.rejects(() =>
  createEngine(mix, 7).api('workshops', 'POST', { course: 'Cílios', materials_commitment: {} }),
);
console.log(
  'OK: separate assessment recommendation, weekend-only slots, commitment, collision prevention, owner-only evaluation after the scheduled start, explicit final approval, private views, mixed workshop techniques with five students total, blocked lashes workshop.',
);
// Both concurrent requests pass through the production CAS transaction path.
const { DatabaseSync } = await import('node:sqlite'),
  { readFileSync } = await import('node:fs'),
  { service } = await import('../lib/service.mjs'),
  { transact, readState } = await import('../lib/store.mjs');
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const conn = {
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
const persistent = structuredClone(db);
persistent.practical_tests = [];
persistent.interviews = [];
persistent.workshop_sessions = [];
for (const u of persistent.users) u.identity_id = 'identity-' + u.id;
for (const p of persistent.professionals) p.active = 0;
for (let id = 4; id <= 7; id++) {
  persistent.users.push({
    id,
    identity_id: 'identity-' + id,
    email: 'candidate' + id + '@test.invalid',
    role: 'professional',
    name: 'Candidata ' + id,
  });
  persistent.professionals.push({ user_id: id, active: 0 });
  persistent.applications.push({ id, user_id: id, experience: 'Com experiência' });
}
for (const a of persistent.applications) {
  a.status = 'Teste presencial · escolher data';
  a.practical_required = true;
  delete a.practical_passed_at;
}
await transact(conn, (s) => Object.assign(s, persistent));
const results = await Promise.allSettled(
  [2, 3, 4, 5, 6, 7].map((id) =>
    service(
      conn,
      { id: 'identity-1', email: 'owner@test.invalid' },
      'owner@test.invalid',
      'practical/book',
      'POST',
      { application_id: id, date: '2030-06-22', commitment: true },
    ),
  ),
);
assert.equal(results.filter((r) => r.status === 'fulfilled').length, 5);
assert.equal(
  (await readState(conn)).state.practical_tests.filter((r) => r.status === 'booked').length,
  5,
);
// Lashes applicants remain eligible for portfolio review, while training is blocked.
const lashes = { id: 'lashes-identity', email: 'lashes@test.invalid' },
  photo = crypto.randomUUID();
sql
  .prepare('INSERT INTO uploads VALUES (?,?,?,?)')
  .run(photo, lashes.id, 'image/jpeg', '2026-11-01');
await service(conn, lashes, 'owner@test.invalid', 'register', 'POST', {
  role: 'professional',
  name: 'Candidata Cílios',
  age: 24,
  phone: '+351911111119',
  city: 'Lisboa',
  language: 'Português',
  photo: '/api/uploads/' + photo,
  face_confirmed: true,
  skills: ['Cílios'],
  eligibility: true,
  about: 'Experiência em cílios',
  motivation: 'Integrar a equipa',
  experienced: true,
  portfolio: 'https://example.com/portfolio',
  materials_commitment: kit(['Cílios']),
});
const saved = (await readState(conn)).state,
  person = saved.users.find((u) => u.email === lashes.email);
assert.equal(saved.applications.find((a) => a.user_id === person.id).skills[0], 'Cílios');
assert(saved.professionals.find((p) => p.user_id === person.id).materials[3].confirmed);
assert.equal(saved.professionals.find((p) => p.user_id === person.id).active, 0);
console.log(
  'OK: six concurrent test bookings reserve exactly five seats; experienced lashes applicants can submit a portfolio without enrolling in the blocked workshop.',
);

// An existing physical workshop reserves the full time; another activity cannot overlap it.
mix.users.push({ id: 20, role: 'professional', name: 'Candidata 20' });
mix.professionals.push({ user_id: 20, active: 0 });
mix.applications.push({ id: 20, user_id: 20, experience: 'Com experiência', status: 'Em análise' });
await createEngine(mix, 1).api('practical/recommend', 'POST', { application_id: 20 });
await assert.rejects(
  () =>
    createEngine(mix, 1).api('practical/book', 'POST', { application_id: 20, date: '2030-06-22' }),
  /indisponível/,
);
const reverse = structuredClone(mix);
reverse.workshop_sessions = [];
for (const w of reverse.workshops) {
  w.status = 'Aceite · aguarda turma';
  w.session_id = null;
}
await createEngine(reverse, 1).api('practical/book', 'POST', {
  application_id: 20,
  date: '2030-06-22',
});
await assert.rejects(
  () =>
    createEngine(reverse, 1).api('workshops/' + reverse.workshops[0].id + '/assign', 'POST', {
      date: '2030-06-22',
    }),
  /teste presencial/,
);
console.log(
  'OK: full 08–18 physical interval blocks another workshop/test activity, while the existing cohort retains its five-seat limit.',
);
