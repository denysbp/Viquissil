import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { kit } from './fixtures/kit.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana', email: 'owner@test.invalid' },
  {
    id: 2,
    role: 'client',
    name: 'Cliente Teste',
    age: 24,
    language: 'Português',
    photo: '/api/uploads/photo',
    face_confirmed: true,
    phone: '911111111',
    email: 'client@test.invalid',
  },
];
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
const state = await call(2, 'state', {}, 'GET');
for (const c of state.catalog) assert.equal(state.service_availability[c.id], true);
const common = {
  date: '2030-06-22',
  time: '08:00',
  city: 'Lisboa',
  address: 'Morada',
  material: 'own',
  texture: 'crespo',
  stretch: false,
};
for (const config of [
  { category_id: 8, stylingLength: 'short' },
  { category_id: 9, weaveMaterial: 'own' },
  { category_id: 3, action: 'new', volume: 0, material: 'brand' },
]) {
  const slots = await call(2, 'slots', { ...common, ...config });
  assert(slots.manual_confirmation);
  assert(slots.slots.some((s) => s.time === '08:00'));
  const result = await call(2, 'bookings', { ...common, ...config });
  const row = db.bookings.find((b) => b.id === result.id);
  assert(row.manual_confirmation_required);
  assert.equal(row.professional_id, null);
  assert.notEqual(row.status, 'confirmed');
}
const application = {
  skills: ['Cílios'],
  name: 'Profissional Teste',
  age: 24,
  phone: '911111111',
  city: 'Lisboa',
  eligibility: true,
  about: 'Trabalho com cílios',
  motivation: 'Integrar a equipa',
  experienced: true,
  portfolio: 'https://example.com/portfolio',
  materials_commitment: kit(['Cílios']),
};
await assert.rejects(
  () => call(2, 'professional-application', { ...application, experienced: false }),
  /experiência/,
);
await call(2, 'professional-application', application);
const a = db.applications.at(-1);
await assert.rejects(
  () => call(1, 'applications/' + a.id, { status: 'Integrada' }, 'PATCH'),
  /videochamada/,
);
await call(1, 'applications/' + a.id, { status: 'Integrada', portfolio_reviewed: true }, 'PATCH');
assert.equal(db.professionals.find((p) => p.user_id === 2).active, 1);
db.users.push({ ...db.users[1], id: 3, role: 'client', email: 'test3@test.invalid' });
await call(3, 'professional-application', { ...application, portfolio: '' });
assert.equal(db.applications.at(-1).practical_requested, true);
assert.equal(db.professionals.find((p) => p.user_id === 3).active, 0);
await assert.rejects(() => call(2, 'workshops', { course: 'Cílios', materials_commitment: {} }));
console.log(
  'OK: all customer services unlocked, unassigned requests await manual confirmation, styling/weave/lashes bookings accepted, lashes training blocked, experience required and owner portfolio decision supported.',
);
