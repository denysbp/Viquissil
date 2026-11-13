import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { workshopParticipantCount } from '../lib/workshop-capacity.mjs';
import { VQWorkshop as W } from '../lib/rules.mjs';
const fixture = () => {
  const db = structuredClone(initialState);
  db.users = [
    { id: 1, role: 'admin', email: 'owner@test.invalid' },
    { id: 2, role: 'client', email: 'a@test.invalid' },
    { id: 3, role: 'client', email: 'b@test.invalid' },
  ];
  db.workshops = [
    { id: 1, user_id: 2, course: 'Locs', price: 0, status: 'Confirmada', session_id: 1 },
    { id: 2, user_id: 3, course: 'Locs', price: 0, status: 'Confirmada', session_id: 1 },
  ];
  db.workshop_sessions = [{ id: 1, date: '2020-01-01', students: [1], status: 'Confirmada' }];
  return db;
};
assert.equal(W.minimum, 2);
assert.equal(W.capacity, 5);
let db = fixture();
const complete = () => createEngine(db, 1).api('workshop-sessions/1/complete', 'POST', {});
await assert.rejects(complete(), /pelo menos duas/);
assert.equal(db.workshop_sessions[0].status, 'Confirmada');
db.workshop_sessions[0].students.push(2);
db.workshops[1].status = 'Cancelada';
await assert.rejects(complete(), /pelo menos duas/);
db.workshops[1].status = 'Confirmada';
db.workshops[1]._trash = 1;
assert.equal(workshopParticipantCount(db, db.workshop_sessions[0]), 1);
delete db.workshops[1]._trash;
db.workshop_sessions[0].attendance = [1];
await assert.rejects(complete(), /pelo menos duas/);
db.workshop_sessions[0].attendance = [1, 2];
await complete();
assert.equal(db.workshop_sessions[0].status, 'Concluída');
assert(db.workshops.every((a) => a.status === 'Concluída'));
db = fixture();
db.workshops[1].user_id = 2;
db.workshop_sessions[0].students = [1, 2];
assert.equal(workshopParticipantCount(db, db.workshop_sessions[0]), 1);
console.log(
  'OK: minimum two distinct active/present students before completion; cancelled, trashed, absent or duplicate participants do not satisfy minimum; maximum five retained.',
);
