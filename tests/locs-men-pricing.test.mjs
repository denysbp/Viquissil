import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { specialQuote, ensureCatalogue } from '../lib/catalogue.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
// Extract the whole top-level function: from its signature to the closing brace in column 0.
const ui = readFileSync('public/app.js', 'utf8'),
  estimatorStart = ui.indexOf('function estimate31() {'),
  estimator = ui.slice(estimatorStart, ui.indexOf('\n}\n', estimatorStart) + 2);
assert.notEqual(estimatorStart, -1);
function estimate(d) {
  const ctx = { draft: d, vipMode: false };
  runInNewContext(estimator, ctx);
  return ctx.estimate31();
}
for (const locCount of ['under60', 'under120', 'under200', '200plus'])
  for (const hairLength of ['shoulder', 'back', 'pastBack'])
    for (const locStyle of ['maintenance', 'twist', 'barrel', 'frontBarrelTwist']) {
      const d = { category_id: 4, locCount, hairLength, locStyle },
        q = specialQuote(d),
        surcharge =
          (['under200', '200plus'].includes(locCount) ? 500 : 0) +
          (hairLength === 'pastBack' ? 500 : 0);
      assert.equal(q.total, (locStyle === 'maintenance' ? 2000 : 3000) + surcharge);
      assert.equal(q.minutes, locStyle === 'maintenance' ? 60 : 180);
      assert.equal(estimate(d).total, q.total);
      assert.equal(estimate(d).minutes, q.minutes);
    }
for (const menStyle of [
  'twist',
  'braids',
  'barrel',
  'barrelTwist',
  'cornrowsTwist',
  'cornrowsBraids',
  'cornrows',
])
  for (const menLength of ['short', 'long'])
    for (const stretch of [false, true]) {
      const d = {
          category_id: 5,
          menStyle,
          menLength,
          cornrowCount: '4-6',
          hair_type_optional: true,
          stretch,
        },
        q = specialQuote(d);
      assert.equal(
        q.total,
        (menStyle === 'cornrows' ? 3000 : 3500) +
          (menLength === 'long' ? 500 : 0) +
          (stretch ? 500 : 0),
      );
      assert.equal(q.minutes, 180 + (stretch ? 30 : 0));
      assert.equal(estimate(d).total, q.total);
      assert.equal(estimate(d).minutes, q.minutes);
    }
for (const [cornrowCount, price] of [
  ['4-6', 3000],
  ['8-10', 3000],
  ['12-16', 3500],
]) {
  const d = {
    category_id: 5,
    menStyle: 'cornrows',
    menLength: 'short',
    cornrowCount,
    hair_type_optional: true,
  };
  assert.equal(specialQuote(d).total, price);
  assert.equal(estimate(d).total, price);
}
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid' },
  {
    id: 2,
    role: 'client',
    customer_account: true,
    name: 'Cliente',
    email: 'client@test.invalid',
    phone: '+351911111111',
  },
];
db.bookings = [
  {
    id: 1,
    client_id: 2,
    category_id: 4,
    status: 'completed',
    total: 1500,
    duration: 60,
    date: '2026-10-01',
    time: '08:00',
    options: '[]',
  },
];
ensureCatalogue(db);
assert.equal(db.categories.find((c) => c.id === 4).base_price, 2000);
assert.equal(db.categories.find((c) => c.id === 5).base_price, 3000);
const engine = createEngine(db, 2),
  d = {
    category_id: 4,
    locCount: 'under60',
    hairLength: 'shoulder',
    locStyle: 'twist',
    date: '2030-06-22',
    time: '08:00',
    city: 'Lisboa',
    address: 'Rua Teste',
  };
const q = await engine.api('service-quote', 'POST', d);
assert.equal(q.total, 3000);
assert.equal(q.minutes, 180);
const receipt = await engine.api('bookings', 'POST', { ...d, total: 1, duration: 1 });
const saved = db.bookings.find((b) => b.id === receipt.id);
assert.equal(saved.total, 3000);
assert.equal(saved.duration, 180);
assert.equal(saved.commission, 600);
assert.equal(saved.upfront_total, 600);
assert.equal(db.bookings[0].total, 1500);
assert.equal(db.bookings[0].duration, 60);
console.log(
  'OK: locs 30 EUR/3h and maintenance 20 EUR/1h; men cornrows 30/35 EUR and other styles 35 EUR, 3h; quantity, length and straightening adjustments preserved; estimates match server; deposits and old bookings correct.',
);
