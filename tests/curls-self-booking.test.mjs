import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { servicePromotionActive } from '../lib/service-promotion.mjs';
import { service } from '../lib/service.mjs';
import { readState, transact } from '../lib/store.mjs';
const window = {};
runInNewContext(readFileSync('public/pricing.js', 'utf8'), { window });
for (const material of ['own', 'brand'])
  for (let thickness = 0; thickness < 3; thickness++)
    for (let length = 0; length < 4; length++) {
      const d = {
          category_id: 1,
          thickness,
          length,
          material,
          hairTechnique: 'braids',
          extras: [],
        },
        base = VQPricing.quote(d),
        extra = VQPricing.quote({ ...d, extras: ['curls', 'curls'] });
      assert.equal(extra.total - base.total, material === 'brand' ? 1200 : 500);
      assert.equal(extra.material_total, base.material_total + (material === 'brand' ? 700 : 0));
      assert.equal(extra.minutes - base.minutes, 30);
      assert.equal(window.VQPricing.quote({ ...d, extras: ['curls'] }).total, extra.total);
    }
for (const material of ['own', 'brand'])
  for (const cornrowCount of ['4-6', '8-10', '12-14', '16-20'])
    for (const hairLength of ['shoulder', 'back', 'waist', 'bottom']) {
      const d = { category_id: 7, material, cornrowCount, hairLength },
        base = specialQuote(d),
        extra = specialQuote({ ...d, extras: ['curls', 'curls'] });
      assert.equal(extra.total - base.total, material === 'brand' ? 1200 : 500);
      assert.equal(extra.material_total, base.material_total + (material === 'brand' ? 700 : 0));
      assert.equal(extra.minutes - base.minutes, 30);
    }
const sql = new DatabaseSync(':memory:');
for (const q of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(q);
const db = {
  prepare(q) {
    let args = [];
    return {
      bind(...v) {
        args = v;
        return this;
      },
      async first() {
        return sql.prepare(q).get(...args) || null;
      },
      async run() {
        return { meta: { changes: sql.prepare(q).run(...args).changes } };
      },
    };
  },
};
const owner = { id: 'owner', email: 'owner@test.invalid' };
await service(db, owner, owner.email, 'state', 'GET');
const roles = ['client', 'professional', 'mentor', 'coordinator', 'staff'];
const promotional = servicePromotionActive();
await transact(db, (s) => {
  for (let i = 0; i < roles.length; i++)
    s.users.push({
      id: 20 + i,
      identity_id: 'self-' + i,
      email: 'self' + i + '@test.invalid',
      name: 'Conta ' + i,
      role: roles[i],
      active: 1,
      age: 25,
      phone: '+35191' + String(i).padStart(7, '0'),
    });
  return null;
});
for (let i = 0; i < roles.length; i++) {
  const identity = { id: 'self-' + i, email: 'self' + i + '@test.invalid' },
    r = await guestService(
      db,
      'public/bookings',
      'POST',
      {
        request_id: crypto.randomUUID(),
        name: 'Pessoa falsa',
        age: 25,
        phone: '+35191' + String(i).padStart(7, '0'),
        municipality: 'Lisboa',
        address: 'Rua 1',
        date: '2030-06-22',
        time: '10:00',
        category_id: 1,
        hairTechnique: 'braids',
        thickness: 0,
        length: 0,
        material: 'brand',
        extras: ['curls'],
        accept: true,
        client_id: 999,
        professional_id: 1,
        role: 'admin',
        total: 1,
      },
      'ip' + i,
      identity,
    );
  const state = (await readState(db)).state,
    b = state.bookings.find((b) => b.id === r.id),
    u = state.users.find((u) => u.identity_id === identity.id);
  assert.equal(u.role, roles[i]);
  assert.equal(b.client_id, u.id);
  assert.equal(b.professional_id, null);
  assert.equal(b.total, promotional ? 4300 : 5200);
  assert.equal(b.material_total, 1700);
  assert.equal(b.service_total, promotional ? 2600 : 3500);
  assert.equal(b.commission, promotional ? 520 : 700);
  assert.equal(b.upfront_total, promotional ? 2220 : 2400);
  assert.equal(b.status, 'awaiting_payment');
  const view = await service(db, identity, owner.email, 'client-state', 'GET');
  assert.equal(view.user.role, 'client');
  assert(view.bookings.every((b) => b.client_id === u.id));
}
// The owner can also book personally through the same flow, without booking for someone else.
const receipt = await guestService(
  db,
  'public/bookings',
  'POST',
  {
    request_id: crypto.randomUUID(),
    name: 'Direção',
    age: 25,
    phone: '+351933333333',
    municipality: 'Lisboa',
    address: 'Rua 1',
    date: '2030-06-23',
    time: '10:00',
    category_id: 1,
    thickness: 0,
    length: 0,
    material: 'own',
    extras: [],
    accept: true,
  },
  'owner-ip',
  owner,
);
const final = (await readState(db)).state;
assert.equal(final.bookings.find((b) => b.id === receipt.id).client_id, 1);
assert.equal(final.users.find((u) => u.id === 1).role, 'admin');
console.log(
  'OK: curls application costs 5 EUR once, brand curls add a separate 7 EUR material charge; all roles can book only for their verified account, roles and management permissions preserved, own bookings private.',
);

// Extract the whole top-level function: from its signature to the closing brace in column 0.
const appCode = readFileSync('public/app.js', 'utf8'),
  at = appCode.indexOf('function cornrowMaterialAmount() {'),
  ctx = { draft: { cornrowCount: '4-6', extras: ['curls'] } };
assert.notEqual(at, -1);
runInNewContext(appCode.slice(at, appCode.indexOf('\n}\n', at) + 2), ctx);
assert.equal(ctx.cornrowMaterialAmount(), 1200);
