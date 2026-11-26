import { bookingCategoryIds } from './service-focus.mjs';
import { withinWeeklySchedule } from './work-profile.mjs';
import { reservedCallOverlap } from './interviews.mjs';
import { materialsReady } from './care.mjs';
const bookingGapMinutes = 120;
export const openCategories = bookingCategoryIds;
export const defaultSchedule = () => ({
  instant: true,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start: '08:00',
  end: '20:00',
  daysOff: [],
  breakStart: '',
  breakEnd: '',
  fallbackMinutes: 120,
});
export function capacityFree(db, p, b) {
  if (!withinWeeklySchedule(p, b)) return false;
  if (p.user_id === 1 && reservedCallOverlap(db, b.date, b.time, b.duration || 60)) return false;
  const jobs = db.bookings.filter(
    (x) =>
      !x._trash &&
      x.id !== b.id &&
      x.professional_id === p.user_id &&
      JSON.parse(p.skills || '[]').includes(
        db.categories.find((c) => c.id === x.category_id)?.name,
      ) &&
      x.date === b.date &&
      ['confirmed', 'awaiting_payment', 'completed'].includes(x.status),
  );
  const limit = Number(db.settings?.daily_limit || 1);
  if (jobs.length >= limit) return false;
  const minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const start = minute(b.time),
    end = start + (b.duration || 0);
  return !jobs.some(
    (x) =>
      !x.duration ||
      !b.duration ||
      (start < minute(x.time) + x.duration + bookingGapMinutes && end + bookingGapMinutes > minute(x.time)),
  );
}
export function hasServiceProfessionals(db, id) {
  const c = db.categories.find((c) => c.id === Number(id));
  return (
    !!c &&
    db.professionals.some(
      (p) =>
        !p._trash &&
        p.active &&
        p.available !== 0 &&
        (!p.direct_authorized_by || materialsReady(db, p)) &&
        JSON.parse(p.skills || '[]').includes(c.name) &&
        db.users.some(
          (u) =>
            u.id === p.user_id &&
            !u._trash &&
            u.active !== 0 &&
            u.photo &&
            u.face_confirmed === true &&
            Number(u.age) > 0 &&
            u.language,
        ),
    )
  );
}
export function serviceAvailability(db) {
  return Object.fromEntries(db.categories.map((c) => [c.id, openCategories.includes(c.id)]));
}
