import { kit } from './fixtures/kit.mjs';
import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { VQWorkshop as W, VQPricing as P } from '../lib/rules.mjs';
assert.equal(W.capacity, 5);
assert.equal(W.price, 20000);
assert.equal(W.courses.length, 3);
assert(W.courses.includes('Locs'));
assert.equal(W.fee(new Date('2026-11-10T23:59:59Z')), 0);
assert.equal(W.fee(new Date('2026-11-11T00:00:00Z')), 20000);
assert.equal(P.duration(300), '5h');
assert.equal(P.duration(90), '1h30');
assert.equal(P.duration(30), '30 min');
assert.match(
  P.quote({ category_id: 1, thickness: 2, length: 0, extras: ['curls'] }).lines.join(' '),
  /5h.*30 min/,
);
const db = structuredClone(initialState);
Object.assign(db, {
  users: [
    { id: 1, role: 'admin', name: 'Direção' },
    ...Array.from({ length: 6 }, (_, i) => ({
      id: i + 2,
      name: 'Aluna ' + i,
      email: `aluna${i}@test.invalid`,
      role: 'client',
    })),
  ],
  bookings: [],
  workshops: [],
  workshop_sessions: [],
  notifications: [],
  audit: [],
});
const call = (uid, path, d = {}, method = 'POST') =>
  createEngine(db, uid).api(
    path,
    method,
    path === 'workshops' ? { ...d, materials_commitment: kit([d.course]) } : d,
  );
const base = {
  age: 20,
  course: 'Locs',
  phone: '955000000',
  email: 'test@test.invalid',
  name: 'Aluna',
  days: ['Sábado'],
  dates: [],
  fullDay: true,
};
const first = await call(2, 'workshops', { ...base, intent: 'workshop' });
assert.equal(first.price, 0);
assert.equal(first.eligibility, false);
assert.equal(first.intent, 'workshop');
assert.equal(first.email, 'aluna0@test.invalid');
await assert.rejects(() => call(2, 'workshops', { ...base, course: 'Twist' }));
await assert.rejects(() => call(3, 'workshops', { ...base, course: 'Twist' })); // One free technique, also across repeated contact details.
await assert.rejects(() => call(3, 'workshops', { ...base, phone: '955000001', intent: 'team' }));
let ids = [first.id];
for (let i = 1; i < 6; i++) {
  const a = await call(i + 2, 'workshops', {
    ...base,
    phone: '95500000' + i,
    intent: i === 1 ? 'team' : 'workshop',
    eligibility: i === 1,
    about: 'Sobre mim',
    motivation: 'Quero trabalhar',
  });
  ids.push(a.id);
}
for (const id of ids) await call(1, `workshops/${id}/accept`);
await call(1, `workshops/${ids[0]}/assign`, { date: '2030-06-22' });
assert.equal(db.workshop_sessions[0].status, 'Confirmada');
assert.equal(db.workshop_sessions[0].students.length, 1);
for (const id of ids.slice(1, 5)) await call(1, `workshops/${id}/assign`, { date: '2030-06-22' });
await assert.rejects(() => call(1, `workshops/${ids[5]}/assign`, { date: '2030-06-22' }));
assert.equal(db.workshop_sessions[0].students.length, 5);
await assert.rejects(() => call(2, `workshops/${ids[5]}/accept`));
let student = await call(2, 'state', {}, 'GET');
assert.equal(student.workshops.length, 1);
assert.equal(student.workshop_sessions[0].students.length, 1);
assert.equal(student.workshop_sessions[0].count, 5);
await assert.rejects(() => call(1, 'workshop-sessions/1/complete'));
db.workshop_sessions[0].date = '2020-01-01';
await call(1, 'workshop-sessions/1/complete');
assert(db.workshops.slice(0, 5).every((a) => a.status === 'Concluída'));
assert.equal(W.metrics(db.workshops, db.workshop_sessions).learned, 5);
console.log(
  'OK: three available techniques, server pricing deadline, one free technique, no age gate for standalone training, team application gate, future dates after campaign, capacity five and no minimum, private student records.',
);
