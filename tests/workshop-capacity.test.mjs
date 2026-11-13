import { mock } from 'node:test';
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-06T12:00:00Z') });
import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { workshopDayCount, workshopAvailability } from '../lib/workshop-capacity.mjs';
import { kit } from './fixtures/kit.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin' },
  ...Array.from({ length: 8 }, (_, i) => ({
    id: i + 2,
    role: 'client',
    name: 'Aluna ' + i,
    email: 'aluna' + i + '@test.invalid',
  })),
];
db.workshops = Array.from({ length: 5 }, (_, i) => ({
  id: i + 1,
  user_id: i + 2,
  course: i % 2 ? 'Locs' : 'Unhas',
  status: 'Confirmada',
  session_id: 1,
}));
db.workshop_sessions = [
  { id: 1, date: '2026-11-07', status: 'Confirmada', students: [1, 2, 3, 4] },
];
assert.equal(
  workshopDayCount(db, '2026-11-07'),
  5,
  'include linked students absent from session roster',
);
const day = workshopAvailability(db).find((r) => r.date === '2026-11-07');
assert.deepEqual(day, { date: '2026-11-07', remaining: 0, full: true });
assert(!JSON.stringify(workshopAvailability(db)).includes('Aluna'));
const request = {
  course: 'Locs',
  name: 'Nova Aluna',
  phone: '+351911111111',
  email: 'new@test.invalid',
  age: 23,
  fullDay: true,
  dates: ['2026-11-07'],
  days: [],
  materials_commitment: kit(['Locs']),
};
await assert.rejects(createEngine(db, 8).api('workshops', 'POST', request), /Dia lotado/);
assert.equal(db.workshops.length, 5);
await assert.rejects(
  createEngine(db, 8).api('workshops', 'POST', { ...request, dates: ['2026-11-08', '2026-11-07'] }),
  /Dia lotado/,
);
await createEngine(db, 8).api('workshops', 'POST', { ...request, dates: ['2026-11-08'] });
assert.equal(db.workshops.length, 6);
db.workshops[0].status = 'Cancelada';
assert.equal(workshopDayCount(db, '2026-11-07'), 4);
assert.equal(workshopAvailability(db).find((r) => r.date === '2026-11-07').remaining, 1);
console.log(
  'OK: shared daily capacity across techniques, safe public counts, full primary/alternate dates rejected at submission, available date accepted and cancelled seat released.',
);
