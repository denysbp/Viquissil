import { mock } from 'node:test';
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-06T12:00:00Z') });
import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const dates = ['2026-11-07', '2026-11-08', '2026-11-14'];
function fixture() {
  const db = structuredClone(initialState);
  db.users = [
    { id: 1, role: 'admin', email: 'owner@test.invalid' },
    ...Array.from({ length: 20 }, (_, i) => ({
      id: i + 2,
      role: 'client',
      name: 'Aluna ' + i,
      email: 'a' + i + '@test.invalid',
    })),
  ];
  db.workshops = [
    {
      id: 1,
      user_id: 2,
      name: 'Candidata',
      course: 'Locs',
      price: 0,
      status: 'Recebida',
      dates: [...dates],
      days: [],
      fullDay: true,
    },
  ];
  return db;
}
function full(db, date) {
  const session = {
    id: db.workshop_sessions.length + 1,
    date,
    course: 'Locs',
    students: [],
    status: 'Confirmada',
    start: '08:00',
    end: '18:00',
    hours: 10,
  };
  for (let i = 0; i < 5; i++) {
    const id = Math.max(...db.workshops.map((w) => w.id)) + 1;
    db.workshops.push({
      id,
      user_id: id + 2,
      name: 'Aluna ' + id,
      course: 'Locs',
      price: 0,
      status: 'Confirmada',
      session_id: session.id,
    });
    session.students.push(id);
  }
  db.workshop_sessions.push(session);
}
const confirm = (db, uid = 1) =>
  createEngine(db, uid).api('workshops/1/confirm-available', 'POST', {
    note: 'Confirmado pela direção',
  });
let db = fixture();
let result = await confirm(db);
assert.equal(result.date, dates[0]);
assert.equal(result.preference_index, 1);
assert.equal(db.workshops[0].status, 'Confirmada');
assert.equal(db.workshops[0].decision_note, 'Confirmado pela direção');
const count = db.notifications.length;
await confirm(db);
assert.equal(db.workshop_sessions[0].students.length, 1);
assert.equal(db.notifications.length, count);
db = fixture();
full(db, dates[0]);
result = await confirm(db);
assert.equal(result.date, dates[1]);
assert.equal(result.preference_index, 2);
assert.equal(db.workshop_sessions[0].students.length, 5);
db = fixture();
full(db, dates[0]);
full(db, dates[1]);
result = await confirm(db);
assert.equal(result.date, dates[2]);
assert.equal(result.preference_index, 3);
db = fixture();
for (const date of dates) full(db, date);
await createEngine(db, 1).api('state', 'GET');
let snapshot = JSON.stringify(db);
await assert.rejects(confirm(db), /Não há vaga/);
assert.equal(JSON.stringify(db), snapshot);
db = fixture();
await assert.rejects(confirm(db, 2), /direção/);
assert.equal(db.workshops[0].status, 'Recebida');
db = fixture();
db.workshops[0].dates = [dates[2], dates[0]];
result = await confirm(db);
assert.equal(
  result.date,
  dates[2],
  'Keep the participant preference order, rather than sorting dates.',
);
db = fixture();
db.workshops[0].dates = [];
db.workshops[0].days = ['Sábado'];
result = await confirm(db);
assert.equal(new Date(result.date + 'T12:00Z').getUTCDay(), 6);
db = fixture();
db.workshops[0].dates = ['2020-01-01'];
await assert.rejects(confirm(db), /novas disponibilidades/);
assert.equal(db.workshops[0].status, 'Recebida');
console.log(
  'OK: owner confirms first, second or third available preference atomically; full dates skipped; no out-of-availability booking; recurring legacy availability; no duplicate confirmation or notifications; no candidate privilege.',
);

// Confirmation message is private, complete, persistent and uses the current material list.
db = fixture();
db.workshops[0].course = 'Unhas';
await confirm(db);
const notice = db.notifications.find((n) => n.user_id === 2 && n.kind === 'Workshop confirmado');
assert(notice);
for (const text of [
  '08:00–18:00',
  'Praceta Carlos Vilhena 17',
  '2835-123',
  'Baixa da Banheira',
  '935101209',
  'Primer da marca Andreia',
  'Base coat da marca Andreia',
  'Top coat da marca Andreia',
  'Gel branco e rosa leitoso de alta viscosidade da marca Andreia',
])
  assert(notice.message.includes(text), text);
const student = await createEngine(db, 2).api('state', 'GET');
assert.equal(student.workshop_confirmations.length, 1);
assert.equal(student.workshop_confirmations[0].message, notice.message);
const stranger = await createEngine(db, 3).api('state', 'GET');
assert.equal(stranger.workshop_confirmations.length, 0);
assert(!stranger.notifications.some((n) => n.kind === 'Workshop confirmado'));
const before = db.notifications.length;
await confirm(db);
assert.equal(db.notifications.length, before);
console.log(
  'OK: complete workshop message and current Andreia materials visible only to its student; repeat confirmation does not duplicate notifications.',
);
