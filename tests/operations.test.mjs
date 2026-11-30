import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
import { VQPricing } from '../lib/rules.mjs';
import { serviceAvailability, capacityFree } from '../lib/capacity.mjs';
import { slotFree } from '../lib/growth.mjs';
for (const hairTechnique of ['braids', 'twist'])
  for (let thickness = 0; thickness < 3; thickness++)
    for (let length = 0; length < 4; length++)
      for (const extras of [[], ['tipCurls'], ['curls'], ['curls', 'tipCurls']]) {
        const d = { category_id: 1, hairTechnique, thickness, length, extras },
          own = VQPricing.quote({ ...d, material: 'own' }),
          brand = VQPricing.quote({ ...d, material: 'brand' }),
          packets = [
            [2, 2, 2, 2],
            [2, 2, 3, 3],
            [2, 3, 3, 3],
          ][thickness][length];
        assert.equal(brand.material_total, packets * 300 + (extras.includes('curls') ? 600 : 0));
        assert.equal(brand.service_total, own.service_total);
        assert.equal(brand.service_deposit, Math.round(own.total * 0.1));
        assert.equal(brand.upfront_total, brand.service_deposit + brand.material_total);
        assert.equal(brand.total, brand.upfront_total + brand.remaining_due);
        assert.equal(own.minutes, 180 + thickness * 60 + length * 30 + extras.length * 30);
        assert.equal(
          own.total,
          3000 + thickness * 1000 + length * 500,
        );
        assert.match(brand.lines.join(' '), /pacotes × 3,00 €/);
        if (extras.includes('tipCurls') && !extras.includes('curls'))
          assert(!own.lines.join(' ').includes('e cachos soltos'));
      }
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', name: 'Iliana', email: 'owner@test.invalid' },
  {
    id: 2,
    role: 'client',
    name: 'Ana Cliente',
    email: 'ana@test.invalid',
    phone: '911111111',
    city: 'Lisboa',
  },
  { id: 3, role: 'professional', name: 'Bia Técnica', email: 'bia@test.invalid', city: 'Lisboa' },
  {
    id: 4,
    role: 'professional',
    name: 'Unhas Técnica',
    email: 'unhas@test.invalid',
    city: 'Margem Sul',
  },
  { id: 5, role: 'client', name: 'Marketing', email: 'marketing@test.invalid' },
  { id: 6, role: 'coordinator', name: 'Gestor', email: 'gestor@test.invalid' },
  { id: 7, role: 'client', name: 'Outra Cliente', phone: '922222222' },
];
for (const u of db.users)
  Object.assign(u, {
    active: 1,
    age: 28,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
db.professionals = [
  {
    user_id: 3,
    active: 1,
    available: 1,
    skills: '["Tranças com postiço"]',
    zones: '["Lisboa"]',
    rating: 0,
  },
  { user_id: 4, active: 1, available: 1, skills: '["Unhas"]', zones: '["Margem Sul"]', rating: 0 },
];
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
await call(1, 'state', {}, 'GET');
let availability = serviceAvailability(db);
for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9]) assert(availability[id]);
db.users[2].photo = '';
assert(serviceAvailability(db)[1]);
db.users[2].photo = '/api/uploads/3';
const draft = {
  category_id: 1,
  hairTechnique: 'braids',
  thickness: 2,
  length: 1,
  extras: ['curls'],
  material: 'brand',
  date: '2030-06-22',
  time: '08:00',
  city: 'Lisboa',
  address: 'Morada',
};
const id = (await call(2, 'bookings', draft)).id;
let b = db.bookings.find((x) => x.id === id);
assert.equal(b.material_total, 1500);
assert.equal(b.commission, 330);
assert.equal(b.upfront_total, 1830);
assert.equal(b.remaining_due, 2970);
await call(6, `bookings/${id}/confirm_payment`, { verified: true });
await call(3, `bookings/${id}/accept`);
assert.equal(b.status, 'confirmed');
assert.equal(
  db.finance.reduce((n, x) => n + x.incoming, 0),
  1830,
);
await assert.rejects(() => call(7, 'bookings', { ...draft, time: '15:00' }), /disponível/);
assert(!capacityFree(db, db.professionals[0], { ...b, id: 999, time: '17:00' }));
assert(!slotFree(db, db.professionals[0], { ...b, id: 999, time: '17:00' }));
await assert.rejects(
  () => call(4, `bookings/${id}/propose_time`, { date: '2030-06-23', time: '10:00' }),
  /acesso/,
);
// A proposal must be answered by the other party; it does not silently move the booking.
await call(3, `bookings/${id}/propose_time`, { date: '2030-06-23', time: '08:00' });
const proposal = b.time_proposal.id;
assert.equal(b.date, draft.date);
await assert.rejects(() =>
  call(3, `bookings/${id}/answer_time`, { proposal_id: proposal, accept: true }),
);
await call(2, `bookings/${id}/answer_time`, { proposal_id: proposal, accept: false });
assert.equal(b.date, draft.date);
await call(2, `bookings/${id}/propose_time`, { date: '2030-06-24', time: '08:00' });
await assert.rejects(() =>
  call(3, `bookings/${id}/answer_time`, { proposal_id: proposal, accept: true }),
);
await call(3, `bookings/${id}/answer_time`, { proposal_id: b.time_proposal.id, accept: true });
assert.equal(b.date, '2030-06-24');
assert.equal(b.time_proposal.status, 'accepted');
assert(db.notifications.some((n) => n.kind === 'Combinação perfeita'));
await assert.rejects(() => call(3, 'work-policy', { daily_limit: 2 }));
await call(1, 'work-policy', { daily_limit: 2 });
assert(!capacityFree(db, db.professionals[0], { ...b, id: 999, time: '15:00' }));
assert(!capacityFree(db, db.professionals[0], { ...b, id: 999, time: '15:59', duration: 60 }));
assert(capacityFree(db, db.professionals[0], { ...b, id: 999, time: '16:00', duration: 60 }));
await call(1, 'work-policy', { daily_limit: 1 });
// Independent coordinator powers do not approve the coordinator's own professional application.
await call(1, 'team-access', { email: 'bia@test.invalid', grant: true });
let ms = await call(3, 'management-state', {}, 'GET');
assert.equal(ms.user.role, 'coordinator');
assert.equal(ms.user.account_role, 'professional');
assert(ms.audience);
for (const k of ['finance', 'settings', 'audit', 'team', 'daily_marketing']) assert(!ms[k]);
await assert.rejects(() => call(4, 'management-state', {}, 'GET'));
assert.equal((await call(3, 'state', {}, 'GET')).user.role, 'professional');
await assert.rejects(() =>
  call(3, 'payment-details', { iban: 'PT50000201231234567890154', name: 'Test' }),
);
await assert.rejects(() =>
  call(3, 'catalogue-rule', { category_id: 1, match: {}, price: 1, minutes: 1 }),
);
await call(1, 'payment-details', {
  iban: 'PT50 0002 0123 1234 5678 9015 4',
  name: 'Titular Teste',
});
assert.equal((await call(2, 'state', {}, 'GET')).payment_iban, 'PT50000201231234567890154');
await assert.rejects(() =>
  call(1, 'payment-details', { iban: 'PT50000000000000000000000', name: 'Inválido' }),
);
const report = {
  date: '2026-10-28',
  network: 'Instagram',
  stories: 3,
  posts: 1,
  story_likes: 2,
  post_likes: 3,
  story_views: 10,
  post_views: 20,
  new_followers: 2,
  non_followers: 4,
  notes: 'Teste',
};
await call(1, 'marketing-access', { email: 'marketing@test.invalid', grant: true });
await call(5, 'daily-marketing', report);
await call(5, 'daily-marketing', { ...report, posts: 2 });
await call(5, 'daily-marketing', { ...report, network: 'TikTok' });
assert.equal(db.daily_marketing.length, 2);
assert.equal(db.daily_marketing[0].posts, 2);
await assert.rejects(() => call(6, 'daily-marketing', report));
await assert.rejects(() => call(5, 'marketing-access', { email: 'ana@test.invalid', grant: true }));
const mark = await call(5, 'state', {}, 'GET');
assert.equal(mark.daily_marketing.length, 2);
assert.equal(mark.bookings.length, 0);
assert(!mark.audience);
await call(1, 'marketing-access', { email: 'marketing@test.invalid', grant: false });
await assert.rejects(() => call(5, 'daily-marketing', report));
const rule = {
  category_id: 1,
  match: { hairTechnique: 'braids', thickness: 2, length: 1 },
  price: 6500,
  minutes: 360,
};
await call(1, 'catalogue-rule', rule);
const price = await call(2, 'service-quote', draft);
assert.equal(price.service_total, 3900);
assert.equal(price.minutes, 390);
assert.equal(price.material_total, 1500);
assert.equal(price.service_deposit, 390);
assert.equal(b.total, 4800);
await call(1, 'catalogue-rule', { category_id: 7, match: {}, price: 5000, minutes: 300 });
const fixed = await call(2, 'service-quote', {
  category_id: 7,
  hairLength: 'back',
  cornrowCount: '4-6',
  material: 'own',
});
assert.equal(fixed.total, 3000);
assert.equal(fixed.minutes, 300);
const state = await call(2, 'state', {}, 'GET');
assert.equal(state.bookings[0].professional_photo, '/api/uploads/3');
const ps = await call(3, 'state', {}, 'GET');
assert.equal(ps.bookings[0].client_photo, '/api/uploads/2');
assert(!(await call(4, 'state', {}, 'GET')).bookings.some((x) => x.id === id));
console.log(
  'OK: 96 materials/extras combinations, full material + service-only deposit, locked categories, mandatory complete professional profile, one client/day, two-hour booking gap, mutual proposals, scoped combined roles, IBAN checksum, daily report upserts and permissions, demographic privacy, editable prices and durations, counterpart photos.',
);

const otherBooking = await call(2, 'bookings', { ...draft, date: '2030-06-26' });
await call(3, 'bookings/' + otherBooking.id + '/confirm_payment', { verified: true });
assert.equal(db.bookings.find((x) => x.id === otherBooking.id).payment_status, 'confirmed');
await assert.rejects(() => call(3, 'professionals/3', { active: true }), /direção/);
await call(3, 'trash/delete', { kind: 'bookings', id: otherBooking.id });
assert(db.bookings.find((x) => x.id === otherBooking.id)._trash);
await assert.rejects(() => call(3, 'trash', {}, 'GET'));
console.log(
  'OK: combined manager/professional can verify another request and archive it, but cannot self-approve or view the owner-only trash history.',
);
