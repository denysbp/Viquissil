import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { service } from '../lib/service.mjs';
import { readState, transact } from '../lib/store.mjs';
import { M } from '../lib/materials.mjs';
import { VQWorkshop } from '../lib/rules.mjs';
import { kit } from './fixtures/kit.mjs';
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const db = {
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
const owner = { id: 'owner', email: 'owner@test.invalid', name: 'Iliana' },
  invited = { id: 'invite-identity', email: 'dual@test.invalid', name: 'Duas Funções' },
  outsider = { id: 'outsider', email: 'outsider@test.invalid' };
const call = (who, path, d = {}, method = 'POST') => service(db, who, owner.email, path, method, d);
await call(owner, 'state', {}, 'GET');
await call(owner, 'panel-access', {
  email: invited.email,
  roles: ['professional', 'mentor', 'coordinator', 'staff'],
  skills: [M.combined],
  zones: ['Lisboa'],
});
assert.equal((await call(invited, 'identity', {}, 'GET')).registered, true);
let state = (await readState(db)).state;
const account = state.users.find((u) => u.email === invited.email);
assert.equal(account.identity_id, invited.id);
assert.equal(account.role, 'professional');
assert(account.mentor_enabled && account.coordinator_enabled && account.marketing_enabled);
assert(!account.invited);
for (const [path, role] of [
  ['professional-state', 'professional'],
  ['mentor-state', 'mentor'],
  ['management-state', 'coordinator'],
  ['marketing-state', 'staff'],
]) {
  const view = await call(invited, path, {}, 'GET');
  assert.equal(view.user.role, role);
  assert.equal(view.panel_roles.length, 4);
  assert(!view.finance);
  assert(!view.panel_access);
}
assert.equal((await call(outsider, 'identity', {}, 'GET')).registered, false);
await assert.rejects(() => call(outsider, 'state', {}, 'GET'));
await assert.rejects(() =>
  call(invited, 'panel-access', { email: outsider.email, roles: ['coordinator'] }),
);
await assert.rejects(() =>
  call(owner, 'panel-access', { email: outsider.email, roles: ['admin'] }),
);
await call(owner, 'panel-access', { email: invited.email, roles: ['mentor', 'staff'] });
await assert.rejects(() => call(invited, 'professional-state', {}, 'GET'));
await assert.rejects(() => call(invited, 'management-state', {}, 'GET'));
assert.equal((await call(invited, 'mentor-state', {}, 'GET')).user.role, 'mentor');
assert.equal((await call(invited, 'marketing-state', {}, 'GET')).user.role, 'staff');
// Legacy entry points also accept new e-mails without replacing other granted roles.
await call(owner, 'team-access', { email: 'new@test.invalid', grant: true });
await call(owner, 'mentor-access', { email: 'new@test.invalid', grant: true });
const fresh = { id: 'fresh', email: 'new@test.invalid' };
await call(fresh, 'identity', {}, 'GET');
assert.deepEqual((await call(fresh, 'state', {}, 'GET')).panel_roles.sort(), [
  'coordinator',
  'mentor',
]);
assert.equal((await call(fresh, 'management-state', {}, 'GET')).user.role, 'coordinator');
assert.equal((await call(fresh, 'client-state', {}, 'GET')).user.role, 'client');
const applicant = { id: 'applicant', email: 'applicant@test.invalid', name: 'Candidata Teste' };
const photo = crypto.randomUUID();
sql
  .prepare('INSERT INTO uploads VALUES (?,?,?,?)')
  .run(photo, applicant.id, 'image/jpeg', '2026-10-30');
const imageUrls = [];
for (let i = 0; i < 3; i++) {
  const id = crypto.randomUUID();
  sql
    .prepare('INSERT INTO uploads VALUES (?,?,?,?)')
    .run(id, applicant.id, i === 2 ? 'application/pdf' : 'image/jpeg', '2026-10-30');
  imageUrls.push('/api/uploads/' + id);
}
const registration = {
  role: 'professional',
  name: 'Candidata Teste',
  age: 25,
  phone: '911111111',
  city: 'Lisboa',
  language: 'Português',
  photo: '/api/uploads/' + photo,
  face_confirmed: true,
  skills: [M.combined],
  eligibility: true,
  about: 'Trabalho nesta área',
  motivation: 'Equipa',
  experienced: true,
  portfolio: 'https://www.instagram.com/portfolio',
  portfolioPhotos: imageUrls,
  portfolioFiles: imageUrls.map((url, i) => ({ url, name: 'Trabalho ' + i, type: 'image/jpeg' })),
};
await assert.rejects(() => call(applicant, 'register', registration), /materiais/);
const incomplete = kit([M.combined]);
incomplete.groups.braids.pop();
await assert.rejects(
  () => call(applicant, 'register', { ...registration, materials_commitment: incomplete }),
  /materiais/,
);
await call(applicant, 'register', { ...registration, materials_commitment: kit([M.combined]) });
state = (await readState(db)).state;
const application = state.applications.find((a) => a.email === applicant.email);
assert.equal(application.portfolioPhotos.length, 3);
assert.equal(application.portfolioFiles[2].type, 'application/pdf');
assert(application.materials_commitment.committed);
const pro = state.professionals.find((p) => p.user_id === application.user_id);
assert(pro.materials[1].confirmed);
assert.equal(pro.active, 0);
const workshop = {
  course: 'Twist',
  name: 'Candidata Teste',
  age: 25,
  phone: '911111111',
  email: applicant.email,
  days: ['Sábado'],
  dates: [],
  fullDay: true,
  intent: 'workshop',
};
await assert.rejects(() => call(applicant, 'workshops', workshop), /materiais/);
const w = await call(applicant, 'workshops', { ...workshop, materials_commitment: kit(['Twist']) });
assert.equal(w.course, M.combined);
assert(w.materials_commitment.groups.braids.length === 14);
assert.equal(VQWorkshop.courses.length, 3);
assert(!VQWorkshop.courses.includes('Twist'));
assert(VQWorkshop.courses.includes(M.combined));
// Every nail item is required, including quantities supplied by Iliana.
assert(M.lists.nails.includes('3 limas'));
assert(M.lists.nails.includes('2 colas de unhas'));
assert.equal(M.lists.nails.length, 21);
assert.throws(() => M.validate(['Unhas'], { ...kit(['Unhas']), committed: false }));
assert(M.lists.locs.includes('4 ceras próprias para locs'));
const vip = {
  category_id: 1,
  guided: true,
  name: 'Cliente VIP',
  phone: '922222222',
  email: 'guest@test.invalid',
  hairTechnique: 'twist',
  thickness: 2,
  length: 1,
  extras: ['curls'],
  material: 'brand',
  date: '2030-06-22',
  time: '08:00',
  city: 'Lisboa',
  address: 'Morada',
  minutes: 1,
  total: 1,
};
const quote = await call(owner, 'service-quote', { ...vip, vip: true });
assert.equal(quote.minutes, 360);
assert.equal(quote.service, 60000);
assert.equal(quote.travel, 2500);
assert.equal(quote.material_total, 2200);
assert.equal(quote.total, 64700);
assert.equal(quote.upfront_total, 64700);
const booked = await call(owner, 'vip/bookings', vip);
state = (await readState(db)).state;
const b = state.bookings.find((b) => b.id === booked.id);
assert.equal(b.duration, 360);
assert.equal(b.total, 64700);
assert.equal(b.material_total, 2200);
assert.equal(b.upfront_total, 64700);
assert(b.options.includes('Twist com postiço'));
assert.equal(b.service_config.hairTechnique, 'twist');
await assert.rejects(() => call(invited, 'vip/bookings', vip));
console.log(
  'OK: pre-registration email invitations, identity binding, arbitrary role combinations, isolated panels and revocations, legacy grants preserve roles, material item/commitment enforcement, multiple images/PDF plus Instagram, merged course aliases, VIP full-service quote and material accounting, owner-only price overrides.',
);
