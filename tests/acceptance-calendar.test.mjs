import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { kit } from './fixtures/kit.mjs';
import { practicalSlot } from '../lib/practical.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana' },
  {
    id: 2,
    role: 'client',
    name: 'Ana Teste',
    email: 'ana@test.invalid',
    phone: '911111111',
    age: 24,
    language: 'Português',
    photo: '/api/uploads/photo',
    face_confirmed: true,
  },
];
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
await call(2, 'professional-application', {
  name: 'Ana Teste',
  age: 24,
  phone: '911111111',
  city: 'Lisboa',
  eligibility: true,
  experienced: true,
  skills: ['Locs'],
  about: 'Experiência em locs',
  motivation: 'Integrar a equipa',
  portfolio: 'https://example.com/portfolio',
  materials_commitment: kit(['Locs']),
});
const a = db.applications.at(-1);
await call(1, 'applications/' + a.id, { status: 'Integrada', portfolio_reviewed: true }, 'PATCH');
assert.equal(a.acceptance_label, 'Aceite na equipa');
assert(a.team_accepted_at);
assert(a.portfolio_reviewed_at);
assert.equal(db.professionals[0].active, 1);
assert.equal((await call(2, 'state', {}, 'GET')).team_acceptance, 'Aceite na equipa');
assert((await call(2, 'state', {}, 'GET')).own_materials_commitment.groups.locs.length > 0);
assert.equal(db.interviews?.length || 0, 0);
assert.equal(db.online_workshop_sessions?.length || 0, 0);
const slot = practicalSlot(db, '2030-06-22', 2, new Date('2030-06-01T12:00Z'));
assert.equal(slot.time, '08:00');
assert.equal(slot.duration, 600);
assert.throws(
  () => practicalSlot(db, '2030-06-22', 2, new Date('2030-06-01T12:00Z'), '10:00', 300),
  /08h às 18h/,
);
console.log(
  'OK: direction accepts a reviewed portfolio into the team with materials confirmed, visible acceptance label, no online appointment prerequisite, fixed 08:00–18:00 ten-hour practical test.',
);
// A mistaken training/test recommendation must not hide or block the owner's decision.
for (const status of [
  'Aguarda workshop online curto',
  'Workshop recomendado',
  'Teste presencial marcado',
]) {
  a.status = status;
  a.experience = 'Sem experiência';
  a.portfolio = '';
  a.practical_required = true;
  delete a.practical_passed_at;
  db.professionals[0].active = 0;
  await assert.rejects(
    call(1, 'applications/' + a.id, { status: 'Integrada' }, 'PATCH'),
    /teste presencial/,
  );
  await call(1, 'applications/' + a.id, { status: 'Integrada', direction_approval: true }, 'PATCH');
  assert.equal(a.status, 'Integrada');
  assert.equal(db.professionals[0].active, 1);
  assert.equal(a.direction_approved_by, 1);
}
db.users.push({ id: 3, role: 'coordinator', name: 'Coordenação' });
a.practical_required = true;
delete a.practical_passed_at;
db.professionals[0].active = 0;
await assert.rejects(
  call(3, 'applications/' + a.id, { status: 'Integrada', direction_approval: true }, 'PATCH'),
  /teste presencial/,
);
console.log(
  'OK: only the owner can explicitly accept after a mistaken workshop/test recommendation.',
);
