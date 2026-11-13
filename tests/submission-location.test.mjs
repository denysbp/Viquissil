import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { kit } from './fixtures/kit.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid', name: 'Direção' },
  {
    id: 2,
    role: 'professional',
    email: 'pro@test.invalid',
    name: 'Ana Fernandes',
    city: 'Margem Sul',
    age: 24,
    phone: '+351911111111',
    language: 'Português',
    photo: '/api/uploads/photo',
    face_confirmed: true,
  },
];
db.professionals = [
  { id: 2, user_id: 2, active: 1, available: 1, zones: '["Margem Sul"]', skills: '["Locs"]' },
];
const call = (id, path, d = {}, method = 'POST') => createEngine(db, id).api(path, method, d);
const location = { location_version: 2, municipality: 'Moita', locality: '' };
await assert.rejects(
  () => call(2, 'profile', { ...location, municipality: 'Baixa da Banheira' }),
  /município/,
);
await call(2, 'profile', location);
let view = await call(2, 'state', {}, 'GET');
assert.equal(view.user.municipality, 'Moita');
assert.equal(view.user.locality, '');
const start = Date.now();
const workshop = {
  ...location,
  course: 'Locs',
  age: 24,
  phone: '911111111',
  name: 'Ana Fernandes',
  email: 'pro@test.invalid',
  days: ['Sábado'],
  dates: [],
  fullDay: true,
  intent: 'workshop',
  materials_commitment: kit(['Locs']),
  created: '1990-01-01T00:00:00Z',
};
const saved = await call(2, 'workshops', workshop);
const row = db.workshops.find((w) => w.id === saved.id);
assert(row);
assert(Date.parse(row.created) >= start);
assert.equal(row.municipality, 'Moita');
assert.equal(row.locality, '');
assert.equal(row.price, 0);
const sent = row.created;
await call(2, 'profile', { ...location, municipality: 'Barreiro' });
assert.equal(row.created, sent);
assert.equal(row.locality, '');
view = await call(1, 'state', {}, 'GET');
assert.equal(view.workshops[0].created, sent);
assert.equal(view.professionals[0].municipality, 'Barreiro');
console.log(
  'OK: location validation and persistence, precise manager view, active professional workshop enrollment, server timestamp overrides forged creation time, original submission/location preserved after profile edits.',
);
