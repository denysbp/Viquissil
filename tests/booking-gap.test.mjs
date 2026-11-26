import assert from 'node:assert/strict';
import { capacityFree } from '../lib/capacity.mjs';

const professional = { user_id: 7, skills: '["Tranças"]' };
const booking = {
  id: 1, professional_id: 7, category_id: 1, status: 'confirmed',
  date: '2030-06-24', time: '12:00', duration: 60,
};
const db = {
  settings: { daily_limit: 2 },
  categories: [{ id: 1, name: 'Tranças' }],
  bookings: [booking],
};
const canBook = (time) => capacityFree(db, professional, { ...booking, id: 2, time });

assert.equal(canBook('09:00'), true);
assert.equal(canBook('09:01'), false);
assert.equal(canBook('14:59'), false);
assert.equal(canBook('15:00'), true);
