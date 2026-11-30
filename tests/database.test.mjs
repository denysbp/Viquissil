import { kit } from './fixtures/kit.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { service } from '../lib/service.mjs';
import { readState, transact } from '../lib/store.mjs';
import { mock as clockMock } from 'node:test';
// Business rules depend on the calendar (workshops: weekends of November 2026 only).
// Freeze the clock so these tests do not fail just because the date has passed.
clockMock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-14T10:00:00Z') });
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
function connect() {
  return {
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
}
const db = connect(),
  owner = { id: 'owner-site-stable', email: 'owner@test.invalid' },
  client = { id: 'client-one', email: 'client@test.invalid' },
  other = { id: 'client-two', email: 'other@test.invalid' },
  pro = { id: 'professional', email: 'pro@test.invalid' },
  ownerEmail = owner.email;
sql.exec(
  'CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY,owner_identity TEXT,content_type TEXT,created_at TEXT)',
);
const call = (who, path, method = 'GET', data = {}) => {
  if (
    path === 'workshops' ||
    path === 'professional-application' ||
    (path === 'register' && data.role === 'professional')
  )
    data = {
      ...data,
      materials_commitment: kit(path === 'workshops' ? [data.course] : data.skills || []),
    };
  if (path === 'register') {
    const photoId = crypto.randomUUID();
    sql
      .prepare('INSERT OR IGNORE INTO uploads VALUES (?,?,?,?)')
      .run(photoId, who.id, 'image/jpeg', '2026-10-29');
    data = {
      age: 25,
      language: 'Português',
      photo: '/api/uploads/' + photoId,
      face_confirmed: true,
      ...data,
    };
  }
  return service(connect(), who, ownerEmail, path, method, data);
};
// Existing customer accounts remain valid; new customers now use guest reservations.
async function seedLegacyClient(who, data) {
  const photo = crypto.randomUUID();
  sql
    .prepare('INSERT INTO uploads VALUES (?,?,?,?)')
    .run(photo, who.id, 'image/jpeg', '2026-10-29');
  await transact(connect(), (state) => {
    state.users.push({
      id: Math.max(1, ...state.users.map((u) => u.id)) + 1,
      identity_id: who.id,
      email: who.email,
      role: 'client',
      name: data.name,
      phone: data.phone,
      city: data.city || 'Lisboa',
      address: '',
      age: 25,
      language: 'Português',
      photo: '/api/uploads/' + photo,
      face_confirmed: true,
      active: 1,
      created: new Date().toISOString(),
    });
    return null;
  });
}
await assert.rejects(
  () => service(db, null, ownerEmail, 'state', 'GET'),
  (e) => e.status === 401,
);
let s = await call(owner, 'state');
assert.equal(s.user.role, 'admin');
assert.equal(s.user.id, 1);
assert.equal(s.clients.length, 0);
assert.equal(s.bookings.length, 0);
assert(!JSON.stringify(s).includes(owner.id));
await assert.rejects(() => call(client, 'register', 'POST', { name: 'Bad', role: 'admin' }));
await seedLegacyClient(client, {
  name: 'Cliente Real',
  phone: '911111111',
  eligibility: true,
  city: 'Lisboa',
  role: 'client',
  password: 'NeverStoreMe',
});
await seedLegacyClient(other, {
  name: 'Outra Cliente',
  phone: '922222222',
  eligibility: true,
  city: 'Margem Sul',
  role: 'client',
});
await call(pro, 'register', 'POST', {
  name: 'Profissional Teste',
  phone: '933333333',
  age: 20,
  about: 'Trancista',
  motivation: 'Trabalhar com a equipa',
  eligibility: true,
  city: 'Lisboa',
  role: 'professional',
  skills: ['Tranças'],
});
await call(pro, 'materials', 'POST', {
  category_id: 1,
  items: (await call(pro, 'state')).service_guides[1].materials.map((_, i) => i),
});
s = await call(client, 'state');
assert.equal(s.user.email, client.email);
assert(!s.finance);
assert(!s.clients);
const firstId = s.user.id;
assert.equal(s.user.role, 'client');
await call(client, 'login', 'POST', { email: owner.email, password: 'Viquissil2026!' });
assert.equal((await call(client, 'state')).user.role, 'client');
await assert.rejects(() => call(client, 'settings', 'PATCH', { commission: 1 }));
await assert.rejects(() => call(client, 'profile', 'PATCH', { role: 'admin' }));
await call(client, 'profile', 'PATCH', { name: 'Persistente entre dispositivos' });
s = await service(connect(), client, ownerEmail, 'state', 'GET');
assert.equal(s.user.name, 'Persistente entre dispositivos');
const data = {
  course: 'Locs',
  age: 20,
  name: 'Cliente Real',
  phone: '911111111',
  email: client.email,
  experience: 'Sem experiência',
  source: 'Instagram',
  days: ['Sábado'],
  dates: [],
  fullDay: true,
};
const a = await call(client, 'workshops', 'POST', data);
s = await call(owner, 'state');
assert.equal(s.workshops[0].id, a.id);
assert.equal((await call(other, 'state')).workshops.length, 0);
await assert.rejects(() => call(other, `workshops/${a.id}/accept`, 'POST', {}));
await call(owner, `workshops/${a.id}/accept`, 'POST', { note: 'Recebida, entro em contacto.' });
assert.equal((await call(client, 'state')).workshops[0].status, 'Aceite · aguarda turma');
// Two distinct writes racing on one revision must both survive.
await Promise.all([
  call(client, 'profile', 'PATCH', { phone: '999999999' }),
  call(other, 'profile', 'PATCH', { phone: '888888888' }),
]);
assert.equal((await call(client, 'state')).user.phone, '999999999');
assert.equal((await call(other, 'state')).user.phone, '888888888');
await call(owner, 'marketing', 'POST', {
  stories: 1,
  posts: 2,
  likes: 3,
  views: 4,
  clicks: 5,
  sales: 0,
  date: '2026-10-22',
  network: 'Instagram',
});
assert.equal((await call(owner, 'state')).marketing.length, 1);
assert.equal((await call(client, 'state')).marketing.length, 0);
// All service categories now accept requests pending manual confirmation.
let p = await call(owner, 'state');
const pu = p.professionals[0];
const firstApplication = p.applications.find((a) => a.user_id === pu.user_id);
await assert.rejects(() => call(owner, `professionals/${pu.user_id}`, 'PATCH', { active: true }));
await assert.rejects(() =>
  call(owner, `applications/${firstApplication.id}`, 'PATCH', { status: 'Integrada' }),
);
await transact(connect(), (s) => {
  s.workshops.push({ id: 999, user_id: pu.user_id, course: 'Locs', status: 'Concluída' });
  return null;
});
await call(owner, `applications/${firstApplication.id}`, 'PATCH', { status: 'Integrada' });
await call(owner, `professionals/${pu.user_id}`, 'PATCH', { active: true });
await call(pro, 'availability', 'PATCH', { available: true, zones: ['Lisboa', 'Margem Sul'] });
p = await call(pro, 'state');
assert.equal(p.bookings.length, 0);
const book = await call(client, 'bookings', 'POST', {
  eligibility: true,
  category_id: 1,
  thickness: 0,
  length: 0,
  date: '2030-06-22',
  time: '10:00',
  address: 'Morada privada',
  city: 'Lisboa',
});
await assert.rejects(() =>
  call(client, `bookings/${book.id}/confirm_payment`, 'POST', { verified: true }),
);
await assert.rejects(() => call(pro, `bookings/${book.id}/accept`, 'POST', {}));
await assert.rejects(() => call(client, `bookings/${book.id}/pay`, 'POST', {}));
assert.equal((await call(owner, 'state')).finance.length, 0);
await transact(connect(), (s) => {
  s.bookings[0].expires = '2000-01-01T00:00:00.000Z';
  return null;
});
assert.equal((await call(client, 'state')).bookings[0].status, 'awaiting_payment');
await call(owner, `bookings/${book.id}/confirm_payment`, 'POST', { verified: true });
await assert.rejects(() =>
  call(owner, `bookings/${book.id}/confirm_payment`, 'POST', { verified: true }),
);
assert.equal((await call(owner, 'state')).finance.length, 1);
p = await call(pro, 'state');
assert.equal(p.bookings[0].address, null);
assert(!p.bookings[0].service_config);
await call(pro, `bookings/${book.id}/accept`, 'POST', {});
await call(client, 'messages', 'POST', { id: book.id, text: 'Olá!' });
assert.equal((await call(pro, 'state')).messages[0].text, 'Olá!');
assert.equal((await call(other, 'state')).messages.length, 0);
await assert.rejects(() => call(other, 'messages', 'POST', { id: book.id, text: 'intruso' }));
const state = await readState(db);
assert(!JSON.stringify(state.state).includes('NeverStoreMe'));
assert.equal(state.state.users.find((u) => u.id === firstId).identity_id, client.id);
assert(state.revision > 0);
console.log(
  'OK: SQLite real, escrita partilhada, identidades e permissões, sem passwords guardadas, decisões sincronizadas, concorrência CAS, mensagens e privacidade entre contas.',
);
const anonymous = await service(connect(), null, ownerEmail, 'identity', 'GET');
assert.deepEqual(anonymous, {
  authenticated: false,
  registered: false,
  signIn: '/entrar?return_to=/',
});
assert(!('email' in anonymous));
for (const [path, method, data] of [
  ['state', 'GET', {}],
  ['workshops', 'POST', {}],
  ['profile', 'PATCH', {}],
  ['settings', 'PATCH', { commission: 1 }],
  ['messages', 'POST', { id: book.id, text: 'intruso' }],
])
  await assert.rejects(
    () => service(connect(), null, ownerEmail, path, method, data),
    (e) => e.status === 401,
  );
const rev = (await readState(db)).revision;
await service(connect(), null, ownerEmail, 'identity', 'GET');
assert.equal((await readState(db)).revision, rev);
await assert.rejects(() => call(other, `professionals/${pu.user_id}`, 'PATCH', { active: true }));
await assert.rejects(() => call(pro, `workshops/${a.id}/reject`, 'POST', {}));
console.log(
  'OK: descoberta pública sem dados pessoais, API privada sem sessão bloqueada e privilégios da direção protegidos.',
);

const unpaid = await call(other, 'bookings', 'POST', {
  eligibility: true,
  category_id: 1,
  thickness: 0,
  length: 0,
  date: '2030-06-24',
  time: '10:00',
  address: 'Porto',
  city: 'Margem Sul',
});
await assert.rejects(() =>
  call(client, `bookings/${unpaid.id}/reject_payment`, 'POST', { note: 'No' }),
);
await assert.rejects(() => call(owner, `bookings/${unpaid.id}/reject_payment`, 'POST', {}));
await call(owner, `bookings/${unpaid.id}/reject_payment`, 'POST', {
  note: 'Ainda não recebi o sinal. Contacte-me pelo Instagram.',
});
let refused = (await call(other, 'state')).bookings.find((b) => b.id === unpaid.id);
assert.equal(refused.status, 'rejected');
assert.match(refused.decision_note, /não recebi/);
assert.equal((await call(owner, 'state')).finance.length, 1);
await assert.rejects(() =>
  call(owner, `bookings/${unpaid.id}/confirm_payment`, 'POST', { verified: true }),
);
await call(owner, 'settings', 'PATCH', { instagram_handle: '@viquissil_test' });
assert.equal((await call(client, 'state')).payment_contact, 'viquissil_test');
console.log(
  'OK: manual approval only by direction, no auto-expiry, no online payment, one ledger entry on receipt, rejection history and private payment queue.',
);
// Delegated access is scoped on the server, not merely hidden in the interface.
const helper = { id: 'helper-identity', email: 'helper@test.invalid' };
await seedLegacyClient(helper, { name: 'Assistente', phone: '955555555', role: 'client' });
await assert.rejects(() =>
  call(client, 'team-access', 'POST', { email: helper.email, grant: true }),
);
await call(owner, 'team-access', 'POST', { email: helper.email, grant: true });
let hs = await call(helper, 'state');
assert.equal(hs.user.role, 'coordinator');
for (const k of ['finance', 'settings', 'audit', 'team']) assert(!Object.hasOwn(hs, k));
assert.deepEqual(hs.marketing, []);
assert(hs.clients.some((c) => c.phone === '999999999'));
for (const [path, data] of [
  ['settings', { commission: 1 }],
  ['team-access', { email: client.email, grant: true }],
  ['marketing', { stories: 0 }],
])
  await assert.rejects(() => call(helper, path, 'POST', data));
await call(owner, `professionals/${pu.user_id}`, 'PATCH', { active: false });
let ps = await call(pro, 'state');
assert.equal(ps.professional_pending, true);
assert.equal(ps.bookings.length, 0);
assert.equal(ps.messages.length, 0);
await assert.rejects(() => call(pro, 'messages', 'POST', { id: book.id, text: 'Sem acesso' }));
const application = (await call(helper, 'state')).applications.find(
  (a) => a.user_id === pu.user_id,
);
await call(helper, `applications/${application.id}`, 'PATCH', { status: 'Integrada' });
assert.equal((await call(pro, 'state')).professional.active, 1);
const nextBooking = await call(client, 'bookings', 'POST', {
  category_id: 1,
  thickness: 0,
  length: 0,
  date: '2030-06-23',
  time: '10:00',
  address: 'Morada privada',
  city: 'Lisboa',
});
await call(helper, `bookings/${nextBooking.id}/confirm_payment`, 'POST', { verified: true });
await assert.rejects(() =>
  call(client, `bookings/${nextBooking.id}/confirm_booking`, 'POST', {
    professional_id: pu.user_id,
    verified: true,
  }),
);
await assert.rejects(() =>
  call(helper, `bookings/${nextBooking.id}/confirm_booking`, 'POST', {
    professional_id: pu.user_id,
  }),
);
await call(helper, `bookings/${nextBooking.id}/confirm_booking`, 'POST', {
  professional_id: pu.user_id,
  verified: true,
});
assert.equal(
  (await call(client, 'state')).bookings.find((b) => b.id === nextBooking.id).status,
  'confirmed',
);
await call(owner, 'team-access', 'POST', { email: helper.email, grant: false });
await assert.rejects(() => call(helper, `professionals/${pu.user_id}`, 'PATCH', { active: false }));
await call(owner, `professionals/${pu.user_id}`, 'PATCH', { active: false });
await assert.rejects(() => call(pro, `bookings/${nextBooking.id}/complete`, 'POST', {}));
console.log(
  'OK: professional approval/revocation blocks customer data, delegated coordinator excludes finances and escalation, manual assignment with receipt and availability checks, revocation immediate.',
);
await call(helper, 'state'); // Access previously revoked remains a client profile.
await call(owner, `applications/${application.id}`, 'PATCH', {
  status: 'Workshop recomendado',
  note: 'Alinhar a técnica.',
});
assert.equal((await call(pro, 'state')).application.status, 'Workshop recomendado');
assert.equal((await call(pro, 'state')).bookings.length, 0);
await call(owner, `applications/${application.id}`, 'PATCH', {
  status: 'Aguarda workshop online curto',
});
await assert.rejects(() =>
  call(owner, `applications/${application.id}`, 'PATCH', { status: 'Integrada' }),
);
await assert.rejects(() => call(owner, `professionals/${pu.user_id}`, 'PATCH', { active: true }));
await call(owner, `applications/${application.id}`, 'PATCH', {
  status: 'Integrada',
  training_completed: true,
});
assert.equal((await call(pro, 'state')).professional.active, 1);
assert(
  (await call(owner, 'state')).applications.find((a) => a.id === application.id)
    .training_completed_at,
);
console.log(
  'OK: portfolio review routes, recommended workshop, short online training completion required before customer access.',
);
const newcomer = { id: 'new-validation', email: 'new-validation@test.invalid' };
for (const phone of ['12345678', '1234567890', '911 11111', '+35191111111'])
  await assert.rejects(
    () => call(newcomer, 'register', 'POST', { name: 'Nova Cliente', phone, role: 'client' }),
    /indicativo/,
  );
await seedLegacyClient(newcomer, { name: 'Nova Cliente', phone: '988888888', role: 'client' });
await assert.rejects(() => call(newcomer, 'profile', 'PATCH', { phone: '123' }), /indicativo/);
await assert.rejects(
  () =>
    call(newcomer, 'bookings', 'POST', {
      category_id: 1,
      date: '2030-06-23',
      time: '10:00',
      city: 'Lisboa',
      address: 'Morada',
      phone: '123',
    }),
  /indicativo/,
);
const applicationData = {
  name: 'Apoio Teste',
  age: 20,
  phone: '955555555',
  city: 'Lisboa',
  about: 'A minha experiência',
  motivation: 'Quero trabalhar',
  experienced: true,
  eligibility: true,
  portfolio: 'https://example.org/portfolio',
  skills: ['Locs'],
};
await assert.rejects(
  () => call(helper, 'professional-application', 'POST', { ...applicationData, age: 15 }),
  /16 anos/,
);
await assert.rejects(
  () => call(helper, 'professional-application', 'POST', { ...applicationData, name: 'Apoio' }),
  /nome completo/,
);
await assert.rejects(
  () =>
    call(helper, 'professional-application', 'POST', { ...applicationData, skills: ['Cabelo'] }),
  /especialidades/,
);
await call(helper, 'professional-application', 'POST', applicationData);
const applicant = await call(helper, 'state');
assert.equal(applicant.application.age, 20);
assert.deepEqual(applicant.application.skills, ['Locs']);
assert.equal(applicant.professional_pending, true);
const younger = {
  course: 'Unhas',
  name: 'Nova Cliente',
  phone: '988888888',
  email: newcomer.email,
  age: 13,
  days: ['Sábado'],
  dates: [],
  fullDay: true,
};
await assert.rejects(() =>
  call(newcomer, 'workshops', 'POST', {
    ...younger,
    intent: 'team',
    eligibility: true,
    about: 'Olá',
    motivation: 'Equipa',
  }),
);
const personal = await call(newcomer, 'workshops', 'POST', { ...younger, intent: 'workshop' });
assert.equal(personal.age, 13);
console.log(
  'OK: international phone structure enforced on register/profile/bookings, full professional name and age, Locs accepted and removed specialties rejected, personal workshop keeps no minimum age.',
);

const fresh = { id: 'missing-profile-test', email: 'missing-profile@test.invalid' };
await assert.rejects(
  () =>
    service(connect(), fresh, ownerEmail, 'register', 'POST', {
      name: 'Sem Foto',
      phone: '933333333',
      role: 'client',
      city: 'Lisboa',
      age: 30,
      language: 'Português',
      face_confirmed: true,
    }),
  /registo é apenas/,
);
const ownedPhoto = (await call(client, 'state')).user.photo;
await assert.rejects(
  () =>
    service(connect(), fresh, ownerEmail, 'register', 'POST', {
      name: 'Foto Alheia',
      phone: '933333333',
      role: 'client',
      city: 'Lisboa',
      age: 30,
      language: 'Português',
      photo: ownedPhoto,
      face_confirmed: true,
    }),
  /sua conta/,
);
await assert.rejects(
  () => service(connect(), pro, ownerEmail, 'profile', 'PATCH', { role: 'admin' }),
  /Campos/,
);
const mark = { id: 'marketer-identity', email: 'marketer@test.invalid' };
await seedLegacyClient(mark, {
  name: 'Marketing Teste',
  phone: '933333333',
  city: 'Lisboa',
  role: 'client',
});
await call(owner, 'marketing-access', 'POST', { email: mark.email, grant: true });
await call(mark, 'daily-marketing', 'POST', {
  date: '2026-10-28',
  network: 'TikTok',
  stories: 0,
  posts: 1,
  story_likes: 0,
  post_likes: 2,
  story_views: 0,
  post_views: 12,
  new_followers: 1,
  non_followers: 4,
});
assert.equal((await call(mark, 'state')).daily_marketing.length, 1);
await assert.rejects(() => call(mark, 'payment-details', 'POST', {}), /permissão/);
console.log(
  'OK: persistent service rejects missing or foreign face uploads and role escalation; delegated marketing saves only daily reports.',
);
