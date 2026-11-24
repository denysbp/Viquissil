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
assert.deepEqual(state.catalog.map(c => c.id), [1,4,5,7]);
for (const category_id of [2,3,6,8,9])
  await assert.rejects(call(2,'bookings',{...common,category_id}),/catálogo/);
const application = {
  skills: ['Locs'],
  name: 'Profissional Teste',
  age: 24,
  phone: '911111111',
  city: 'Lisboa',
  eligibility: true,
  about: 'Trabalho com locs',
  motivation: 'Integrar a equipa',
  experienced: true,
  portfolio: 'https://example.com/portfolio',
  materials_commitment: kit(['Locs']),
};
await assert.rejects(
  () => call(2, 'professional-application', { ...application, skills: ['Cílios'], experienced: false }),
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
await assert.rejects(call(3, 'professional-application', { ...application, portfolio: '' }), /portefólio/);
await assert.rejects(() => call(2, 'workshops', { course: 'Cílios', materials_commitment: {} }));
console.log(
  'Catálogo e candidaturas verificados.',
);
