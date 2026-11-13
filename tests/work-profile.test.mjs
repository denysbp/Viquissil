import assert from 'node:assert/strict';
import {
  employmentOptions,
  validateEmployment,
  validatePeriods,
  weeklySchedule,
} from '../lib/work-profile.mjs';
import { validateSchedule, slotFree, availableSlots } from '../lib/growth.mjs';
import { capacityFree } from '../lib/capacity.mjs';
import { audience } from '../lib/operations.mjs';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const periods = [
  { day: 1, start: '08:00', end: '12:00' },
  { day: 1, start: '14:00', end: '18:00' },
  { day: 2, start: '14:00', end: '19:00' },
  { day: 4, start: '08:00', end: '11:00' },
];
assert.equal(validateEmployment('Full-time'), 'Full-time');
assert.equal(validateEmployment('Part-time'), 'Part-time');
for (const v of ['Meio período', 'Autônomo', 'Aposentado', '', null])
  assert.throws(() => validateEmployment(v));
for (const p of [
  [],
  [{ day: 7, start: '08:00', end: '09:00' }],
  [{ day: 1, start: '12:00', end: '08:00' }],
  [{ day: 1, start: '08:00', end: '08:00' }],
  [{ day: 1, start: 'bad', end: '12:00' }],
  [...periods, { day: 1, start: '11:00', end: '13:00' }],
])
  assert.throws(() => validatePeriods(p));
assert.equal(validatePeriods([...periods].reverse())[0].start, '08:00');
const db = structuredClone(initialState);
db.users = [
  { id: 1, name: 'Direção', role: 'admin' },
  { id: 2, name: 'Cliente', role: 'client', employment_status: 'Estudante' },
  { id: 3, name: 'Ana Teste', role: 'professional', employment_status: 'Part-time' },
  { id: 4, role: 'client', employment_status: 'Full-time', _trash: true },
];
db.categories = [{ id: 1, name: 'Tranças' }];
db.bookings = [];
db.professionals = [
  {
    user_id: 3,
    active: 1,
    available: 1,
    zones: '["Lisboa"]',
    skills: '["Tranças"]',
    schedule: weeklySchedule(periods),
  },
];
const b = { date: '2030-06-24', time: '08:00', duration: 240, city: 'Lisboa', category_id: 1 },
  at = new Date('2030-06-01T00:00:00Z'),
  p = db.professionals[0];
assert(slotFree(db, p, b, at));
assert(!slotFree(db, p, { ...b, time: '09:00' }, at));
assert(!capacityFree(db, p, { ...b, time: '12:00', duration: 30 }));
assert(slotFree(db, p, { ...b, time: '14:00' }, at));
assert(!slotFree(db, p, { ...b, date: '2030-06-25' }, at));
assert(slotFree(db, p, { ...b, date: '2030-06-25', time: '14:00' }, at));
assert(!slotFree(db, p, { ...b, date: '2030-06-26' }, at));
assert.deepEqual(
  availableSlots(db, b, at).map((s) => s.time),
  ['08:00', '14:00'],
);
const call = (id, path, d, method = 'PATCH') => createEngine(db, id).api(path, method, d);
await call(3, 'availability', {
  available: true,
  zones: ['Lisboa'],
  schedule: { periods, instant: true, daysOff: ['2030-06-24'], fallbackMinutes: 120 },
});
assert(!slotFree(db, p, b, at));
assert.deepEqual(p.schedule.periods, validatePeriods(periods));
await assert.rejects(() =>
  call(2, 'availability', {
    available: true,
    zones: ['Lisboa'],
    schedule: { periods, instant: true },
  }),
);
await call(2, 'profile', { employment_status: 'Trabalhador independente' });
assert.equal(db.users[1].employment_status, 'Trabalhador independente');
await assert.rejects(() => call(2, 'profile', { employment_status: 'fake' }));
assert.equal(db.users[1].employment_status, 'Trabalhador independente');
const stats = audience(db);
assert.equal(stats.clients.total, 1);
assert.equal(stats.clients.employment['Trabalhador independente'], 1);
assert.equal(stats.professionals.employment['Part-time'], 1);
assert.equal((await call(2, 'state', {}, 'GET')).audience, undefined);
assert.equal(
  (await call(1, 'management-state', {}, 'GET')).audience.professionals.employment['Part-time'],
  1,
);
console.log(
  'OK: PT-PT employment validation, private audience aggregates, own profile updates, independent weekday periods, split days, overlap validation, full service fit, days off and authorization.',
);
// The authenticated persistence path keeps the questionnaire and candidature snapshot.
const { DatabaseSync } = await import('node:sqlite'),
  { readFileSync } = await import('node:fs'),
  { service } = await import('../lib/service.mjs'),
  { readState, transact } = await import('../lib/store.mjs'),
  { kit } = await import('./fixtures/kit.mjs');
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
const identity = { id: 'new-applicant', email: 'applicant@test.invalid' },
  photo = crypto.randomUUID();
sql
  .prepare('INSERT INTO uploads VALUES (?,?,?,?)')
  .run(photo, identity.id, 'image/jpeg', '2026-10-31');
const owner = 'owner@test.invalid',
  request = {
    role: 'professional',
    name: 'Ana Teste',
    phone: '+351911111111',
    age: 24,
    language: 'Português',
    photo: '/api/uploads/' + photo,
    face_confirmed: true,
    city: 'Lisboa',
    skills: ['Locs'],
    eligibility: true,
    about: 'Trabalho na área',
    motivation: 'Integrar a equipa',
    experienced: true,
    portfolio: 'https://example.com/portfolio',
    materials_commitment: kit(['Locs']),
    employment_status: 'Part-time',
    work_profile_version: 1,
    weekly_availability: periods,
  };
await assert.rejects(() =>
  service(conn, identity, owner, 'register', 'POST', { ...request, weekly_availability: [] }),
);
await service(conn, identity, owner, 'register', 'POST', request);
let stored = (await readState(conn)).state,
  u = stored.users.find((u) => u.email === identity.email),
  pro = stored.professionals.find((p) => p.user_id === u.id),
  application = stored.applications.find((a) => a.user_id === u.id);
assert.equal(u.employment_status, 'Part-time');
assert.deepEqual(pro.schedule.periods, validatePeriods(periods));
assert.deepEqual(application.weekly_availability, validatePeriods(periods));
assert.equal(application.employment_status, 'Part-time');
assert.equal(pro.active, 0);
await service(conn, identity, owner, 'profile', 'PATCH', { employment_status: 'Estudante' });
assert.equal(
  (await readState(conn)).state.users.find((u) => u.id === u.id && u.email === identity.email)
    .employment_status,
  'Estudante',
);
await assert.rejects(() =>
  service(conn, identity, owner, 'profile', 'PATCH', { employment_status: 'invalid' }),
);
await transact(conn, (s) => {
  s.applications.find((a) => a.user_id === u.id).status = 'Recusada';
});
const updated = [{ day: 5, start: '09:00', end: '15:00' }];
await service(conn, identity, owner, 'professional-application', 'POST', {
  ...request,
  employment_status: 'Trabalhador independente',
  weekly_availability: updated,
});
stored = (await readState(conn)).state;
assert.deepEqual(stored.professionals.find((p) => p.user_id === u.id).schedule.periods, updated);
assert.equal(
  stored.applications.filter((a) => a.user_id === u.id).at(-1).employment_status,
  'Trabalhador independente',
);
assert.equal(stored.professionals.find((p) => p.user_id === u.id).active, 0);
assert.deepEqual(
  stored.applications.filter((a) => a.user_id === u.id).at(-1).weekly_availability,
  updated,
);
console.log(
  'OK: authenticated registration, profile updates and candidacy resubmission persist employment and per-day availability without approving professional access.',
);
