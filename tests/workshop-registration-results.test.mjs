import { mock } from 'node:test';
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-06T12:00:00Z') });
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { guestService } from '../lib/guest-booking.mjs';
import { service } from '../lib/service.mjs';
import { transact, readState } from '../lib/store.mjs';
import { VQWorkshop as W } from '../lib/rules.mjs';
import { kit } from './fixtures/kit.mjs';
const sql = new DatabaseSync(':memory:');
for (const part of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(part);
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
        return { meta: { changes: sql.prepare(query).run(...args).changes } };
      },
    };
  },
};
const owner = { id: 'owner', email: 'owner@test.invalid' },
  student = { id: 'student', email: 'student@test.invalid' },
  pro = { id: 'pro', email: 'pro@test.invalid' },
  other = { id: 'other', email: 'other@test.invalid' };
await service(db, owner, owner.email, 'state', 'GET');
const data = {
  request_id: crypto.randomUUID(),
  name: 'Aluna Teste',
  phone: '+351911111111',
  age: 24,
  email: 'spoofed@test.invalid',
  municipality: 'Moita',
  course: 'Locs',
  date: '2026-11-07',
  date2: '2026-11-28',
  accept: true,
  materials_commitment: kit(['Locs']),
};
await assert.rejects(
  guestService(db, 'public/workshops', 'POST', data, 'ip'),
  (e) => e.status === 401,
);
const result = await guestService(db, 'public/workshops', 'POST', data, 'ip', student);
assert.equal(result.total, 20000);
assert.equal(result.kind, 'workshop');
let state = (await readState(db)).state,
  u = state.users.find((u) => u.identity_id === student.id);
assert(u.workshop_student);
assert.equal(u.guest, false);
assert.equal(u.email, student.email);
assert.equal(state.workshops[0].user_id, u.id);
assert.equal(state.workshops[0].guest, false);
assert.equal((await service(db, student, owner.email, 'identity', 'GET')).registered, true);
assert.equal((await service(db, student, owner.email, 'state', 'GET')).workshops.length, 1);
for (const date of ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-02']) {
  await assert.rejects(
    guestService(
      db,
      'public/workshops',
      'POST',
      { ...data, phone: '+351933333333', request_id: crypto.randomUUID(), date, date2: '' },
      'ip',
      other,
    ),
    /dezembro|novembro|semana/i,
  );
}
assert(W.bookable('2026-11-07'));
assert(!W.bookable('2026-12-27'));
assert(W.bookable('2026-11-29'));
assert(!W.bookable('2026-12-24'));
assert(!W.bookable('2026-12-25'));
assert(!W.bookable('2026-12-31'));
assert.equal(W.fee(new Date('2026-11-10T23:59:59Z')), 20000);
assert.equal(W.fee(new Date('2026-11-11T00:00:00Z')), 20000);
await service(db, owner, owner.email, 'workshops/' + result.id + '/confirm-available', 'POST', {});
state = (await readState(db)).state;
assert.equal(state.workshops[0].price, 20000);
await transact(db, (s) => {
  s.users.push(
    {
      id: 20,
      identity_id: pro.id,
      email: pro.email,
      role: 'professional',
      name: 'Profissional Teste',
      active: 1,
      age: 24,
      language: 'Português',
      photo: '/api/uploads/face',
      face_confirmed: true,
    },
    {
      id: 21,
      identity_id: other.id,
      email: other.email,
      role: 'professional',
      name: 'Outra Profissional',
      active: 1,
    },
  );
  s.professionals.push(
    {
      id: 20,
      user_id: 20,
      active: 1,
      available: 1,
      skills: JSON.stringify(['Locs']),
      zones: JSON.stringify(['Margem Sul']),
    },
    {
      id: 21,
      user_id: 21,
      active: 1,
      available: 1,
      skills: JSON.stringify(['Locs']),
      zones: JSON.stringify(['Margem Sul']),
    },
  );
  s.bookings.push({
    id: 200,
    client_id: u.id,
    professional_id: 20,
    category_id: 4,
    status: 'completed',
    date: '2026-11-01',
    time: '08:00',
    total: 1500,
    options: '[]',
  });
  return null;
});
const own = crypto.randomUUID(),
  foreign = crypto.randomUUID(),
  pdf = crypto.randomUUID();
for (const [id, ownerId, type] of [
  [own, pro.id, 'image/jpeg'],
  [foreign, other.id, 'image/jpeg'],
  [pdf, pro.id, 'application/pdf'],
])
  sql
    .prepare('INSERT INTO uploads (id,owner_identity,content_type,created_at) VALUES (?,?,?,?)')
    .run(id, ownerId, type, new Date().toISOString());
const send = (who, urls) =>
  service(db, who, owner.email, 'bookings/200/result-photos', 'POST', {
    resultPhotos: urls.map((id) => '/api/uploads/' + id),
  });
await assert.rejects(send(pro, [foreign]), /sua conta/);
await assert.rejects(send(pro, [pdf]), /fotografia/);
await assert.rejects(send(other, [foreign]), /profissional atribuída/);
await send(pro, [own]);
await send(pro, [own]);
state = (await readState(db)).state;
assert.equal(state.bookings.find((b) => b.id === 200).result_photos.length, 1);
assert.equal(state.notifications.filter((n) => n.kind === 'Fotografias do resultado').length, 1);
const admin = await service(db, owner, owner.email, 'state', 'GET');
assert.equal(admin.bookings.find((b) => b.id === 200).result_photos[0].url, '/api/uploads/' + own);
const learner = await service(db, student, owner.email, 'state', 'GET');
assert(!learner.bookings.find((b) => b.id === 200).result_photos);
await transact(db, (s) => {
  s.bookings.find((b) => b.id === 200).status = 'confirmed';
  return null;
});
await assert.rejects(send(pro, [own]), /concluído/);
console.log(
  'OK: mandatory workshop identity, durable student account and private workshop panel; deadline/holiday rules; paid signup price retained; only the assigned active professional sends owned images after completion; direction-only results, no duplicate notices.',
);

const clientIdentity = { id: 'booking-client63', email: 'client63@test.invalid' };
const booking63 = {
  category_id: 4,
  locCount: 'under60',
  hairLength: 'shoulder',
  locStyle: 'maintenance',
  material: 'brand',
  date: '2026-11-21',
  time: '10:00',
  municipality: 'Moita',
  address: 'Rua Teste 1',
  name: 'Cliente Final',
  age: 25,
  phone: '+351944444444',
  accept: true,
  request_id: crypto.randomUUID(),
};
await assert.rejects(
  guestService(db, 'public/bookings', 'POST', booking63, 'client63'),
  (e) => e.status === 401,
);
const receipt63 = await guestService(
  db,
  'public/bookings',
  'POST',
  booking63,
  'client63',
  clientIdentity,
);
const state63 = (await readState(db)).state,
  client63 = state63.users.find((u) => u.identity_id === clientIdentity.id);
assert.equal(client63.role, 'client');
assert(client63.customer_account);
assert.equal(client63.guest, false);
assert.equal(state63.bookings.find((b) => b.id === receipt63.id).client_id, client63.id);
const private63 = await service(db, clientIdentity, owner.email, 'state', 'GET');
assert(private63.bookings.some((b) => b.id === receipt63.id));
await assert.rejects(
  guestService(db, 'public/bookings', 'POST', booking63, 'client63', other),
  /já enviado/,
);
assert.equal(
  (await guestService(db, 'public/bookings', 'POST', booking63, 'client63', clientIdentity)).id,
  receipt63.id,
);
console.log(
  'OK: customer identity required only at booking POST; durable account, private tracking, no retry disclosure or duplicates.',
);
