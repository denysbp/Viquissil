import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { onlineSlots, onlineAction, onlineView } from '../lib/online-workshops.mjs';
import { callSlots } from '../lib/interviews.mjs';
import { inPersonView } from '../lib/in-person.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana' },
  ...Array.from({ length: 6 }, (_, i) => ({
    id: i + 2,
    role: 'professional',
    name: 'Aluna ' + i,
    email: 'aluna' + i + '@test.invalid',
    identity_id: 'id-' + (i + 2),
  })),
];
db.applications = db.users
  .slice(1)
  .map((u) => ({
    id: u.id,
    user_id: u.id,
    status: 'Aguarda workshop online curto',
    skills: ['Locs'],
  }));
db.professionals = db.users
  .slice(1)
  .map((u) => ({ id: u.id, user_id: u.id, skills: '["Locs"]', active: 0 }));
const now = new Date('2030-06-01T12:00Z'),
  body = { date: '2030-06-24', time: '17:00', technique: 'Locs', commitment: true },
  action = (id, path, data) =>
    onlineAction(
      db,
      db.users.find((u) => u.id === (['slots', 'book'].includes(path) ? 1 : id)),
      'online-workshops/' + path,
      { ...data, ...(['slots', 'book'].includes(path) ? { application_id: id } : {}) },
      'POST',
      now,
    );
const slots = onlineSlots(db, body.date, 2, now);
assert.equal(slots.length, 8);
assert.equal(slots[0].time, '17:00');
assert.equal(slots.at(-1).time, '20:30');
assert.equal(slots.at(-1).end, '21:00');
assert(onlineSlots(db, '2030-06-22', 2, now).every((s) => !s.available));
for (const time of ['16:30', '21:00', '17:15'])
  assert.throws(() => action(2, 'book', { ...body, time }), /horário/);
assert.throws(() => action(2, 'book', { ...body, technique: 'Unhas' }), /técnica/);
for (let id = 2; id <= 6; id++) action(id, 'book', body);
assert.equal(db.online_workshop_sessions[0].participants.length, 5);
assert.throws(() => action(7, 'book', body), /horário/);
const privateView = onlineView(db, db.users[1]);
assert.equal(privateView.online_workshop_sessions[0].participants.length, 1);
assert.equal(privateView.online_workshop_sessions[0].participants[0].name, 'Aluna 0');
assert.equal(callSlots(db, body.date, 2, now).find((s) => s.time === '17:00').available, false);
const session = db.online_workshop_sessions[0];
assert.throws(
  () => action(2, 'link', { id: session.id, url: 'https://example.com/session' }),
  /direção/,
);
action(1, 'link', { id: session.id, url: 'https://example.com/session' });
assert.equal(
  onlineView(db, db.users[1]).online_workshop_sessions[0].meeting_url,
  'https://example.com/session',
);
assert.throws(() => action(1, 'complete', { id: session.id }), /fim/);
action(1, 'cancel', { id: session.id });
action(7, 'book', body);
assert.equal(
  db.online_workshop_sessions.filter((s) => s.status === 'Confirmada').at(-1).participants.length,
  1,
);
assert.equal(inPersonView(db, db.users[0]).in_person_agenda[0].kind, 'online');
// Production transactions must reserve at most five seats under concurrent submissions.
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
db.online_workshop_sessions = [];
await transact(conn, (s) => Object.assign(s, db));
const results = await Promise.allSettled(
  db.users
    .slice(1)
    .map((u) =>
      service(
        conn,
        { id: 'owner-identity', email: 'owner@test.invalid' },
        'owner@test.invalid',
        'online-workshops/book',
        'POST',
        { ...body, application_id: u.id },
      ),
    ),
);
assert.equal(results.filter((r) => r.status === 'fulfilled').length, 5);
assert.equal((await readState(conn)).state.online_workshop_sessions[0].participants.length, 5);
console.log(
  'OK: online weekdays 17:00–21:00, half-hour sessions, five seats under concurrent production transactions, technique validation, commitments, private participant views, meeting links and calendar integration.',
);
