import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { guestService } from '../lib/guest-booking.mjs';
import { service } from '../lib/service.mjs';
import { readState, transact } from '../lib/store.mjs';
import { createEngine } from '../lib/engine.mjs';
import { VQWorkshop as W } from '../lib/rules.mjs';
import { kit } from './fixtures/kit.mjs';
import { mock as clockMock } from 'node:test';
// Workshops are bookable on weekends of November 2026 only: freeze the clock for this test.
clockMock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-14T10:00:00Z') });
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
        return { meta: { changes: sql.prepare(query).run(...args).changes } };
      },
    };
  },
};
const owner = { id: 'owner', email: 'owner@test.invalid' };
await service(db, owner, owner.email, 'state', 'GET');
const catalogue = await guestService(db, 'public/catalogue', 'GET');
assert.deepEqual(
  catalogue.catalog.map((c) => c.id),
  [1, 4, 5, 7],
);
assert.equal(catalogue.workshop_price, 20000);
for (const name of ['Unhas', 'Cílios', 'Tissagem', 'Penteado elaborado'])
  assert(catalogue.workshops.includes(name));
for (const id of [2, 3, 8, 9, 6]) {
  for (const path of ['public/quote', 'public/slots'])
    await assert.rejects(
      guestService(db, path, 'POST', { category_id: id, date: '2026-11-29', time: '10:00' }),
      /já não está disponível/,
    );
  for (const path of [
    'bookings',
    'service-quote',
    'slots',
    'vip/bookings',
    'service-quotes',
    'vip/custom-bookings',
  ])
    await assert.rejects(
      service(db, owner, owner.email, path, 'POST', {
        category_id: id,
        date: '2026-11-29',
        time: '10:00',
      }),
      /já não está disponível/,
    );
}
const quote = await guestService(db, 'public/quote', 'POST', {
  category_id: 1,
  hairTechnique: 'braids',
  thickness: 0,
  length: 0,
  material: 'own',
  extras: [],
});
assert.equal(quote.service_total, 3000);
for (let i = 0; i < W.courses.length; i++) {
  const course = W.courses[i],
    identity = { id: 'student-' + i, email: 'student' + i + '@test.invalid' };
  const receipt = await guestService(
    db,
    'public/workshops',
    'POST',
    {
      request_id: crypto.randomUUID(),
      name: 'Aluna Teste',
      age: 25,
      phone: '+35191' + String(i).padStart(7, '0'),
      municipality: 'Moita',
      course,
      date: '2026-11-29',
      accept: true,
      price: 0,
      promotion: true,
      materials_commitment: kit([course]),
    },
    'test-' + i,
    identity,
  );
  assert.equal(receipt.total, 20000);
  assert.equal(receipt.course, course);
  assert(receipt.materials.length);
}
let state = (await readState(db)).state;
assert(state.workshops.every((w) => w.price === 20000 && !w.promotion));
await transact(db, (s) => {
  s.workshops[0].price = 0;
  s.workshops[0].promotion = true;
  s.bookings.push({
    id: 100,
    client_id: s.workshops[0].user_id,
    category_id: 2,
    date: '2026-11-01',
    time: '10:00',
    duration: 60,
    status: 'completed',
    total: 1500,
    options: '[]',
  });
  return null;
});
const view = await service(db, owner, owner.email, 'state', 'GET');
assert.deepEqual(
  view.catalog.map((c) => c.id),
  [1, 4, 5, 7],
);
assert.equal(view.bookings.find((b) => b.id === 100).category, 'Unhas');
assert.equal(view.workshops[0].price, 0);
assert.equal(view.service_availability[2], false);
assert.equal(view.service_availability[4], true);
await service(
  db,
  owner,
  owner.email,
  'workshops/' + view.workshops[0].id + '/confirm-available',
  'POST',
  {},
);
state = (await readState(db)).state;
assert.equal(state.workshops[0].price, 0);
assert.equal(state.workshops[0].status, 'Confirmada');
const clientWindow = {};
runInNewContext(readFileSync('public/workshop-rules.js', 'utf8'), {
  window: clientWindow,
  Date,
  Intl,
});
assert.deepEqual([...clientWindow.VQWorkshop.courses], W.courses);
assert.equal(clientWindow.VQWorkshop.fee(new Date('2026-11-07')), 20000);
assert.equal(W.fee(new Date('2026-11-07')), 20000);
assert.equal(W.promotion(), false);
console.log(
  'OK: only braid/loc services offered; retired services blocked in public, signed-in and VIP APIs; all workshop techniques paid server-side; materials present; historical free registrations and retired-service bookings preserved.',
);
