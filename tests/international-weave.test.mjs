import assert from 'node:assert/strict';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
import { validPhone, phoneE164, normalizePhone } from '../lib/phone.mjs';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import { prepareSMS } from '../lib/sms.mjs';
for (const n of [
  '+351911111111',
  '+447911123456',
  '+33123456789',
  '+244923456789',
  '+5511999999999',
])
  assert(validPhone(n));
for (const n of ['+351123', '+441234', '123', '1234567890', '+000000000000'])
  assert(!validPhone(n));
assert.equal(phoneE164('911111111'), '+351911111111');
assert.equal(phoneE164('+447911123456'), '+447911123456');
assert.equal(normalizePhone('+44 7911 123456'), '+447911123456');
const braid = VQPricing.quote({
    category_id: 1,
    hairTechnique: 'braids',
    thickness: 1,
    length: 2,
    material: 'own',
  }),
  twist = VQPricing.quote({
    category_id: 1,
    hairTechnique: 'twist',
    thickness: 1,
    length: 2,
    material: 'own',
  });
assert.equal(braid.total, twist.total);
assert.equal(braid.minutes, twist.minutes);
for (const technique of ['cornrowsTwist', 'cornrowsBraids'])
  for (let length = 0; length < 4; length++) {
    const q = VQPricing.quote({
      category_id: 1,
      hairTechnique: technique,
      length,
      material: 'own',
    });
    assert.equal(q.total, 5000 + 500 * length);
    assert.equal(q.minutes, 300 + 30 * length);
  }
const config = {
  category_id: 9,
  weaveMaterial: 'brand',
  weaveSize: 'medium',
  weaveTexture: 'curly',
  weaveColor: 'darkBrown',
  weavePart: 'middle',
  weaveLeaveBack: 'yes',
};
let q = specialQuote(config);
assert.equal(q.total, 7000);
assert.equal(q.service_total, 4000);
assert.equal(q.material_total, 3000);
assert.equal(q.service_deposit, 400);
assert.equal(q.upfront_total, 3400);
assert.equal(q.remaining_due, 3600);
q = specialQuote({ category_id: 9, weaveMaterial: 'own' });
assert.equal(q.total, 4000);
assert.equal(q.upfront_total, 400);
assert.equal(q.remaining_due, 3600);
q = specialQuote({ ...config, stretch: true });
assert.equal(q.total, 7000);
assert.equal(q.service_total, 4000);
assert.equal(q.upfront_total, 3400);
assert.equal(q.remaining_due, 3600);
await assert.rejects(async () => specialQuote({ ...config, weaveColor: 'pink' }));
const db = structuredClone(initialState);
db.users = [
  { id: 1, name: 'Iliana', email: 'owner@test.invalid', role: 'admin' },
  {
    id: 2,
    name: 'Cliente UK',
    email: 'client@test.invalid',
    role: 'client',
    phone: '+447911123456',
  },
];
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
await assert.rejects(
  () =>
    call(2, 'bookings', {
      ...config,
      date: '2030-06-22',
      time: '10:00',
      city: 'Lisboa',
      address: 'Morada',
    }),
  /bloqueado/,
);
const result = await call(1, 'bookings', {
  ...config,
  date: '2030-06-22',
  time: '10:00',
  city: 'Lisboa',
  address: 'Morada',
  phone: '+44 7911 123456',
  total: 1,
  commission: 1,
  material_total: 1,
  sms_consent: true,
});
const b = db.bookings[0];
assert.equal(b.total, 5400);
assert.equal(b.commission, 240);
assert.equal(b.material_total, 3000);
assert.equal(b.upfront_total, 3240);
assert.equal(db.users[0].phone, '+447911123456');
await call(1, `bookings/${result.id}/confirm_payment`, { verified: true });
assert.equal(db.finance.length, 2);
assert.equal(
  db.finance.reduce((n, x) => n + x.incoming, 0),
  3240,
);
await assert.rejects(() => call(1, `bookings/${result.id}/confirm_payment`, { verified: true }));
assert.equal(db.finance.length, 2);
b.status = 'confirmed';
b.professional_id = 1;
assert.equal(prepareSMS(db, new Date('2030-06-21T09:00:00Z')), 1);
assert.equal(db.sms_outbox[0].to, '+447911123456');
console.log(
  'OK: international contacts preserve country codes, braid/twist share prices, mixed styles 5h–6h30, weave material paid in full plus service-only 10%, 32,40€ ledger split and correct UK SMS recipient.',
);
