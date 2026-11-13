import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.mjs';
import { initialState } from '../lib/initial-state.mjs';
const db = structuredClone(initialState);
Object.assign(db, {
  users: [
    { id: 1, role: 'admin', name: 'Direção' },
    { id: 2, role: 'client', name: 'Ana', phone: '911111111' },
    { id: 3, role: 'professional', name: 'Beatriz', phone: '922222222' },
    { id: 4, role: 'client', name: 'Carla' },
    { id: 5, role: 'professional', name: 'Diana', phone: '333' },
  ],
  professionals: [3, 5].map((id) => ({
    user_id: id,
    zones: '["Lisboa"]',
    skills: '["Tranças"]',
    active: 1,
    available: 1,
    rating: 0,
  })),
  bookings: [
    {
      id: 1,
      client_id: 2,
      professional_id: 3,
      category_id: 1,
      options: '[]',
      total: 3000,
      commission: 600,
      date: '2020-01-01',
      time: '10:00',
      city: 'Lisboa',
      address: 'Privada',
      status: 'completed',
      payment_status: 'confirmed',
      service_config: { category_id: 1, thickness: 0, length: 0 },
      created: '2020-01-01T09:00:00Z',
    },
    {
      id: 2,
      client_id: 4,
      professional_id: 3,
      category_id: 1,
      date: '2020-01-01',
      time: '14:00',
      status: 'completed',
      payment_status: 'confirmed',
      options: '[]',
      created: '2020-01-01T09:00:00Z',
    },
  ],
  reviews: [],
  declines: [],
  notifications: [],
  finance: [],
  audit: [],
  messages: [],
  addresses: [],
});
for (const u of db.users)
  Object.assign(u, {
    age: 25,
    language: 'Português',
    photo: '/api/uploads/' + u.id,
    face_confirmed: true,
  });
const call = (uid, path, d = {}, method = 'POST') => createEngine(db, uid).api(path, method, d);
const draft = {
  category_id: 1,
  thickness: 0,
  length: 0,
  date: '2030-06-22',
  time: '10:00',
  city: 'Lisboa',
  address: 'Morada',
  eligibility: true,
};
const anyClient = await call(2, 'bookings', { ...draft, eligibility: false });
assert(anyClient.id);
await assert.rejects(() => call(2, 'bookings', { ...draft, city: 'Porto' }));
await assert.rejects(() =>
  call(2, 'bookings', { ...draft, repeat_from: 2, same_professional: true }),
);
const repeat = await call(2, 'bookings', { ...draft, repeat_from: 1, same_professional: true });
let row = db.bookings.find((b) => b.id === repeat.id);
assert.equal(row.preferred_professional_id, 3);
assert.equal(row.status, 'awaiting_payment');
assert.equal(row.professional_id, null);
assert.equal(row.expires, null);
await call(1, `bookings/${repeat.id}/confirm_payment`, { verified: true });
assert.equal(db.finance.length, 1);
assert.equal((await call(5, 'state', {}, 'GET')).bookings.length, 0);
await assert.rejects(() => call(5, `bookings/${repeat.id}/accept`));
await call(3, `bookings/${repeat.id}/accept`);
assert.equal(row.status, 'confirmed');
assert.equal(row.professional_id, 3);
await assert.rejects(() => call(4, `bookings/1/review`, { rating: 5, service_rating: 5 }));
await assert.rejects(() =>
  call(2, `bookings/1/review`, { rating: 5, service_rating: 5, punctuality_rating: 6 }),
);
await call(2, 'bookings/1/review', {
  rating: 4,
  service_rating: 5,
  punctuality_rating: 3,
  liked: 'Sim',
  comment: 'Gostei',
  improvements: 'Chegar a horas',
});
await assert.rejects(() => call(2, 'bookings/1/review', { rating: 1, service_rating: 1 }));
assert.equal(db.reviews[0].punctuality_rating, 3);
assert.equal(db.reviews[0].improvements, 'Chegar a horas');
assert.equal(db.reviews[0].liked, 'Sim');
await call(4, 'bookings/2/review', { rating: 2, service_rating: 4, comment: 'Privado da Carla' });
let state = await call(2, 'state', {}, 'GET'),
  detail = state.bookings.find((b) => b.id === repeat.id);
assert.equal(detail.professional_completed, 2);
assert.equal(detail.professional_review_count, 2);
assert.equal(detail.professional_rating, 3);
assert.equal(detail.professional_phone, '922222222');
assert(!JSON.stringify(state).includes('Privado da Carla'));
assert(!state.bookings.some((b) => b.id === 2));
const another = await call(2, 'bookings', {
  ...draft,
  date: '2030-06-23',
  time: '10:00',
  repeat_from: 1,
  same_professional: true,
});
await call(1, `bookings/${another.id}/confirm_payment`, { verified: true });
await call(3, `bookings/${another.id}/decline`);
await assert.rejects(() => call(4, `bookings/${another.id}/other_professional`));
await call(2, `bookings/${another.id}/other_professional`);
await call(5, `bookings/${another.id}/accept`);
assert.equal(db.bookings.find((b) => b.id === another.id).professional_id, 5);
await assert.rejects(() => call(3, 'availability', { available: true, zones: ['Porto'] }));
console.log(
  'OK: age attestation, service areas, private professional aggregates, structured feedback, review ownership, same-professional repeat, payment approval and deliberate fallback after refusal.',
);

const different = await call(2, 'bookings', {
  ...draft,
  date: '2030-06-24',
  time: '10:00',
  repeat_from: 1,
  same_professional: false,
});
await call(1, `bookings/${different.id}/confirm_payment`, { verified: true });
await assert.rejects(() => call(3, `bookings/${different.id}/accept`));
await call(5, `bookings/${different.id}/accept`);
assert.equal(db.bookings.find((b) => b.id === different.id).professional_id, 5);
