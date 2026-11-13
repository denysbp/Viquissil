import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana' },
  { id: 2, role: 'client', name: 'Aluna' },
  { id: 3, role: 'coordinator', name: 'Apoio' },
];
db.workshops = [{ id: 7, user_id: 2, name: 'Aluna', course: 'Locs', status: 'Recebida' }];
db.applications = [{ id: 8, user_id: 2, name: 'Aluna', skills: ['Locs'], status: 'Em análise' }];
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
for (const uid of [2, 3])
  await assert.rejects(
    () => call(uid, 'applications/read', { kind: 'workshop', id: 7 }),
    /direção/,
  );
await assert.rejects(() => call(1, 'applications/read', { kind: 'invalid', id: 7 }), /inválida/);
await assert.rejects(
  () => call(1, 'applications/read', { kind: 'workshop', id: 99 }),
  /encontrada/,
);
const workshop = await call(1, 'applications/read', { kind: 'workshop', id: 7 });
assert(workshop.read_at);
assert.equal(db.workshops[0].review_read_by, 1);
assert.equal(db.workshops[0].status, 'Recebida');
const again = await call(1, 'applications/read', { kind: 'workshop', id: 7 });
assert.equal(again.read_at, workshop.read_at);
await call(1, 'applications/read', { kind: 'professional', id: 8 });
assert.equal(db.applications[0].status, 'Em análise');
assert.equal(db.applications[0].review_read_by, 1);
const reloaded = await call(1, 'state', {}, 'GET');
assert.equal(reloaded.workshops[0].review_read_at, workshop.read_at);
assert(reloaded.applications[0].review_read_at);
assert.equal(db.professionals.length, 0);
assert.equal(db.workshop_sessions.length, 0);
console.log(
  'OK: owner-only persistent idempotent read marks, separate workshop/team records, reading never accepts, schedules, or grants professional access.',
);
