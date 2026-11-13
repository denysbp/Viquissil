import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { interviewAction, callSlots, PORTFOLIO_APPROVED, CALL_DONE } from '../lib/interviews.mjs';
import { ilianaBusy } from '../lib/catalogue.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana', email: 'owner@test.invalid' },
  ...[2, 3].map((id) => ({
    id,
    role: 'professional',
    name: 'Candidata ' + id,
    email: 'candidate' + id + '@test.invalid',
    age: 24,
    language: 'Português',
    phone: '91111111' + id,
    photo: '/api/uploads/' + id,
    face_confirmed: true,
  })),
];
db.professionals = [2, 3].map((id) => ({
  id,
  user_id: id,
  active: 0,
  available: 0,
  zones: '["Lisboa"]',
  skills: '["Locs"]',
  materials: { 4: { confirmed: true, version: 1 } },
}));
db.applications = [2, 3].map((id) => ({
  id,
  user_id: id,
  experience: 'Com experiência',
  status: 'Em análise',
  name: 'Candidata ' + id,
}));
const call = (id, path, data = {}, method = 'POST') => createEngine(db, id).api(path, method, data);
const now = new Date('2026-11-02T13:00:00Z'),
  book = { date: '2026-11-02', time: '17:00', commitment: true };
const action = (id, path, d = {}, time = now) =>
  interviewAction(
    db,
    db.users.find(
      (u) => u.id === (['interviews/slots', 'interviews/book'].includes(path) ? 1 : id),
    ),
    path,
    {
      ...d,
      ...(['interviews/slots', 'interviews/book'].includes(path) ? { application_id: id } : {}),
    },
    'POST',
    time,
  );
assert.throws(() => action(2, 'interviews/book', book), /aprovação/);
assert.throws(() => action(2, 'interviews/review', { application_id: 2 }), /permissão/);
action(1, 'interviews/review', { application_id: 2 });
action(1, 'interviews/review', { application_id: 3 });
assert.equal(db.applications[0].status, PORTFOLIO_APPROVED);
assert.equal(db.professionals[0].active, 0);
assert(!(await call(2, 'state', {}, 'GET')).team_welcome);
assert((await call(2, 'state', {}, 'GET')).interview_eligible);
assert.equal((await call(2, 'state', {}, 'GET')).bookings.length, 0);
assert.throws(() => action(2, 'interviews/slots', { date: '2026-11-07' }), /segunda a sexta/);
const slots = callSlots(db, book.date, 2, now);
assert.equal(slots.length, 8);
assert.equal(slots[0].time, '17:00');
assert.equal(slots.at(-1).time, '20:30');
for (const time of ['13:30', '17:15', '22:00'])
  assert.throws(() => action(2, 'interviews/book', { ...book, time }), /disponível/);
const r = action(2, 'interviews/book', book);
assert.throws(() => action(3, 'interviews/book', book), /disponível/);
const other = action(3, 'interviews/slots', { date: book.date }).slots;
assert.equal(other.find((s) => s.time === '17:00').available, false);
assert.equal(other.find((s) => s.time === '17:30').available, true);
assert.equal(ilianaBusy(db, book.date, null, '17:00', 30), true);
assert.equal(ilianaBusy(db, book.date, null, '17:30', 30), false);
assert.throws(() => action(3, 'interviews/cancel', { id: r.id }), /direção/);
await assert.rejects(
  () => call(1, 'applications/2', { status: 'Integrada' }, 'PATCH'),
  /videochamada/,
);
await assert.rejects(
  () =>
    call(1, 'panel-access', {
      email: 'candidate2@test.invalid',
      roles: ['professional'],
      skills: ['Locs'],
    }),
  /videochamada/,
);
assert.throws(() => action(1, 'interviews/complete', { id: r.id }), /depois/);
action(1, 'interviews/complete', { id: r.id }, new Date('2026-11-02T17:30:01Z'));
assert.equal(db.applications[0].status, CALL_DONE);
assert.equal(db.professionals[0].active, 0);
// The final approval still validates the material kit; it never follows automatically from the call.
const { guideVersion } = await import('../lib/care.mjs');
db.professionals[0].materials[4] = { confirmed: true, version: guideVersion };
await call(1, 'applications/2', { status: 'Integrada' }, 'PATCH');
assert.equal(db.professionals[0].active, 1);
assert((await call(2, 'state', {}, 'GET')).team_welcome);
const second = action(3, 'interviews/book', { ...book, time: '17:30' });
action(1, 'interviews/cancel', { id: second.id });
assert.equal(
  action(3, 'interviews/slots', { date: book.date }).slots.find((s) => s.time === '17:30')
    .available,
  true,
);
db.bookings.push({
  id: 20,
  vip: true,
  status: 'confirmed',
  date: book.date,
  time: '18:00',
  duration: 60,
});
assert.equal(
  action(3, 'interviews/slots', { date: book.date }).slots.find((s) => s.time === '18:30')
    .available,
  false,
);
assert.equal((await call(3, 'state', {}, 'GET')).interviews, undefined);
assert(!(await call(3, 'state', {}, 'GET')).interview?.phone?.includes('911111112'));
console.log(
  'OK: portfolio and professional approval separated; private weekday half-hour slots 17:00–20:30; commitment; exclusive bookings; VIP overlap; cancel; owner-only completion after end; final manual approval and welcome only afterwards.',
);
// Concurrent requests use the same persistent CAS transaction path as the live API.
const { DatabaseSync } = await import('node:sqlite');
const { readFileSync } = await import('node:fs');
const { service } = await import('../lib/service.mjs');
const { transact, readState } = await import('../lib/store.mjs');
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
persistent.interviews = [];
persistent.bookings = [];
for (const u of persistent.users) u.identity_id = 'identity-' + u.id;
for (const p of persistent.professionals) p.active = 0;
for (const a of persistent.applications) {
  a.status = PORTFOLIO_APPROVED;
  a.interview_required = true;
  delete a.interview_completed_at;
}
await transact(conn, (s) => Object.assign(s, persistent));
const results = await Promise.allSettled(
  [2, 3].map((id) =>
    service(
      conn,
      { id: 'identity-1', email: 'owner@test.invalid' },
      'owner@test.invalid',
      'interviews/book',
      'POST',
      { application_id: id, date: '2030-06-24', time: '17:00', commitment: true },
    ),
  ),
);
assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
const final = (await readState(conn)).state;
assert.equal(final.interviews.filter((r) => r.status === 'booked').length, 1);
const loser = results.findIndex((r) => r.status === 'rejected') + 2;
const privateState = await service(
  conn,
  { id: 'identity-' + loser, email: 'candidate' + loser + '@test.invalid' },
  'owner@test.invalid',
  'state',
  'GET',
  {},
);
assert.equal(privateState.interviews, undefined);
assert.equal(privateState.interview, null);
assert.equal(
  callSlots(
    { bookings: [], interviews: [], workshop_sessions: [] },
    '2027-07-05',
    2,
    new Date('2027-07-05T16:00Z'),
  )[0].available,
  false,
);
console.log(
  'OK: persistent simultaneous bookings produce exactly one reservation; no other candidate details leak; summer slots respect Lisbon daylight saving time.',
);
