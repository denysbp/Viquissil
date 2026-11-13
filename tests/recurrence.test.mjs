import assert from 'node:assert/strict';
import { occurs, validateRecurrence } from '../lib/recurrence.mjs';
import { agendaManagement, personalOverlap } from '../lib/agenda-management.mjs';
const db = { personal_events: [] },
  owner = { id: 1, role: 'admin' };
const save = (d) => agendaManagement(db, owner, 'agenda/personal', 'POST', d);
const base = {
  title: 'Aula de condução',
  category: 'driving',
  date: '2026-11-10',
  start: '14:00',
  end: '15:00',
};
await save({ ...base, recurrence: 'weekly', weekdays: [2, 4], repeat_until: '2026-11-24' });
let e = db.personal_events[0];
assert(occurs(e, '2026-11-10'));
assert(occurs(e, '2026-11-24'));
assert(!occurs(e, '2026-11-26'));
assert(!occurs(e, '2026-11-11'));
assert(personalOverlap(db, '2026-11-24', '14:30', '15:30'));
assert(!personalOverlap(db, '2026-11-26', '14:30', '15:30'));
await save({ ...base, recurrence: 'monthly', repeat_until: '2027-02-10' });
e = db.personal_events[1];
assert(occurs(e, '2026-12-10'));
assert(occurs(e, '2027-02-10'));
assert(!occurs(e, '2027-03-10'));
assert(!occurs(e, '2026-12-11'));
await save({ id: e.id, cancel: true, occurrence: '2026-12-10' });
assert(!occurs(e, '2026-12-10'));
assert(occurs(e, '2027-01-10'));
await save({ ...base, date: '2027-01-31', recurrence: 'monthly' });
e = db.personal_events[2];
assert(!occurs(e, '2027-02-28'));
assert(occurs(e, '2027-03-31'));
assert(!occurs(e, '2027-04-30'));
assert(occurs({ date: '2028-02-29', recurrence: 'monthly' }, '2028-03-29'));
assert(occurs({ ...base, weekdays: [2] }, '2026-11-17'));
assert(!occurs(base, '2026-11-17'));
assert.throws(() => validateRecurrence({ ...base, recurrence: 'weekly', weekdays: [] }), /dia/);
assert.throws(
  () => validateRecurrence({ ...base, recurrence: 'monthly', repeat_until: '2026-11-09' }),
  /fim/,
);
assert.throws(
  () => validateRecurrence({ ...base, recurrence: 'monthly', repeat_until: '2027-02-30' }),
  /fim/,
);
await assert.rejects(
  () => agendaManagement(db, { id: 2, role: 'client' }, 'agenda/personal', 'POST', base),
  /direção/,
);
await save({ ...base, id: 1, recurrence: 'none', repeat_until: '2027-01-01', weekdays: [2] });
assert.equal(db.personal_events[0].repeat_until, '');
assert.equal(db.personal_events[0].weekdays.length, 0);
assert(!occurs(db.personal_events[0], '2026-11-17'));
console.log(
  'OK: weekly and monthly recurrence, inclusive end date, legacy schedules, month-end and leap dates, single occurrence deletion, conflicts stop after end date, role authorization and switching off repetition.',
);
