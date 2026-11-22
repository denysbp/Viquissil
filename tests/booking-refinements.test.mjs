import assert from 'node:assert/strict';
import { VQPricing } from '../lib/rules.mjs';
import { M } from '../lib/materials.mjs';
import { specialQuote, vipQuote, ilianaBusy } from '../lib/catalogue.mjs';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const base = { category_id: 1, material: 'own', thickness: 0, length: 0, extras: [] };
assert.equal(VQPricing.quote({ ...base, extras: ['tipCurls'] }).service_total, 3000);
assert.equal(VQPricing.quote({ ...base, extras: ['tipCurls'] }).minutes, 210);
for (let n = 0; n < 4; n++)
  for (let l = 0; l < 4; l++)
    for (const curls of [false, true])
      for (const stretch of [false, true]) {
        const d = {
          category_id: 7,
          journey_version: 25,
          texture: 'crespo',
          stretch,
          cornrowCount: ['4-6', '8-10', '12-14', '16-20'][n],
          hairLength: ['shoulder', 'back', 'waist', 'bottom'][l],
          material: 'brand',
          materialColor: 'Preto',
          extras: curls ? ['curls', 'tipCurls'] : ['tipCurls'],
        };
        const q = specialQuote(d);
        assert.equal(q.minutes, 120 + n * 60 + l * 30 + (curls ? 60 : 30) + (stretch ? 30 : 0));
        assert.equal(
          q.service_total,
          2000 + n * 500 + l * 500 + (curls ? 500 : 0) + (stretch ? 500 : 0),
        );
        assert.equal(q.material_total, [1, 2, 2, 3][n] * 400 + (curls ? 600 : 0));
        assert.equal(q.curl_packages, curls ? 1 : 0);
        assert.doesNotMatch(q.lines.join(' '), /pacotes|×/);
        const vip = vipQuote(q, 'Fora da União Europeia');
        assert.equal(vip.total, ((q.minutes - 30) * 10000) / 60 + 20000 + q.material_total);
        assert.equal(vip.upfront_total, vip.total);
        assert.equal(vip.remaining_due, 0);
      }
assert.throws(() => specialQuote({ category_id: 7, journey_version: 25 }), /curvatura/);
const weave = {
  category_id: 9,
  weaveMaterial: 'brand',
  weaveSize: 'long',
  weaveTexture: 'straight',
  weaveColor: 'black',
  weavePart: 'side',
  weaveLeaveBack: 'no',
};
let q = specialQuote(weave);
assert.equal(q.minutes, 180);
assert.equal(q.total, 7000);
assert.equal(vipQuote(q, 'Lisboa').service, 30000);
assert.equal(vipQuote(q, 'Lisboa').upfront_total, 35500);
assert.equal(vipQuote(specialQuote({ ...weave, stretch: true }), 'Lisboa').service, 35000);
assert.equal(vipQuote(q, 'União Europeia (fora de Portugal)').travel, 10000);
const styling = specialQuote({
  category_id: 8,
  stylingLength: 'long',
  texture: 'cacheado',
  stretch: true,
  material: 'brand',
});
assert.equal(styling.total, 6500);
assert.equal(styling.minutes, 210);
assert.equal(vipQuote(styling, 'Lisboa').total, 40500);
assert(!M.lists.locs.includes('Isqueiro'));
assert(M.lists.locs.includes('Grampos de ferro'));
assert(M.lists.styling.includes('Esponja'));
assert(M.lists.braids.includes('2 escovas de baby hair'));
assert.equal(M.canonicalSkill('Penteados'), 'Penteado elaborado');
const db = structuredClone(initialState);
db.users = [{ id: 1, role: 'admin', name: 'Iliana', email: 'owner@test.invalid' }];
const call = (path, d = {}) => createEngine(db, 1).api(path, 'POST', d);
db.workshop_sessions = [
  { id: 1, date: '2030-06-22', status: 'Confirmada', students: [1], hours: 10 },
];
assert(ilianaBusy(db, '2030-06-22', null, '08:00', 180));
const d = {
  ...weave,
  guided: true,
  phone: '+351911111111',
  name: 'VIP Teste',
  city: 'Lisboa',
  address: 'Morada',
  date: '2030-06-22',
  time: '08:00',
};
await assert.rejects(() => call('vip/bookings', d), /workshop/);
let slots = await call('slots', { ...d, vip: true });
assert.equal(slots.slots.length, 0);
db.workshop_sessions = [];
slots = await call('slots', { ...d, vip: true });
assert.equal(slots.slots.length, 24);
assert(slots.slots.some((s) => s.time === '00:00'));
assert(slots.slots.some((s) => s.time === '23:00'));
const id = (await call('vip/bookings', d)).id;
let b = db.bookings.find((b) => b.id === id);
assert.equal(b.total, 35500);
assert.equal(b.commission, b.total);
await call('bookings/' + id + '/confirm_payment', { verified: true });
assert.equal(
  db.finance.reduce((n, r) => n + r.incoming, 0),
  35500,
);
await assert.rejects(() => call('vip/bookings', d), /atendimento/);
assert(ilianaBusy(db, d.date, null, '09:00', 60));
assert(!ilianaBusy(db, d.date, null, '15:00', 60));
db.workshops = [
  {
    id: 1,
    user_id: 2,
    course: M.combined,
    status: 'Aceite · aguarda turma',
    session_id: null,
    days: ['Sábado'],
    dates: [],
    price: 0,
  },
];
await assert.rejects(() => call('workshops/1/assign', { date: d.date }), /atendimento/);
db.bookings[0].time = '23:00';
assert(ilianaBusy(db, '2030-06-23', null, '00:00', 60));
console.log(
  'OK: free tip curls, 64 cornrow price/time/material combinations, full VIP payment and exact ledger, international travel, weave/styling durations, revised kits, 24 whole-hour VIP slots, workshop/VIP conflicts including midnight.',
);
const noTip = VQPricing.quote({
    ...base,
    material: 'brand',
    journey_version: 25,
    materialColor: 'Preto',
  }),
  tip = VQPricing.quote({
    ...base,
    material: 'brand',
    journey_version: 25,
    materialColor: 'Preto',
    extras: ['tipCurls'],
  });
assert.equal(vipQuote(noTip, 'Lisboa').total, vipQuote(tip, 'Lisboa').total);
assert.equal(vipQuote(tip, 'Lisboa').minutes, vipQuote(noTip, 'Lisboa').minutes + 30);
assert.equal(vipQuote(tip, 'Lisboa').billable_minutes, noTip.minutes);
assert.throws(
  () =>
    VQPricing.quote({
      ...base,
      material: 'brand',
      journey_version: 25,
      materialColor: 'Preto e castanho escuro',
    }),
  /cor/,
);
assert(M.lists.weave.includes('Cera em bastão'));
assert(M.lists.weave.includes('Gel'));
assert(M.lists.weave.includes('Ativador de cachos'));
await assert.rejects(
  () => call('vip/bookings', { ...d, date: '2030-06-24', time: '10:30' }),
  /hora certa/,
);
assert.equal(db.bookings[0].payment_recipient, 'Iliana');
console.log(
  'OK: VIP tip curls add 30 minutes without charge, removed mixed colour rejected, weave additions and Iliana payee, VIP half hours rejected.',
);
