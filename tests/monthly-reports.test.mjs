import assert from 'node:assert/strict';
import { monthlyReports, lisbonMonth } from '../lib/monthly-reports.mjs';
import { monthlyWorkbook } from '../public/monthly-export.js';
import { initialState } from '../lib/initial-state.mjs';
import { createEngine } from '../lib/engine.mjs';
const db = structuredClone(initialState);
db.users = [
  { id: 1, role: 'admin', email: 'owner@test.invalid' },
  { id: 2, role: 'client', email: 'client@test.invalid', phone: '+351911111111' },
  { id: 3, role: 'professional', email: 'pro@test.invalid' },
];
db.professionals = [{ user_id: 3, active: 1, welcome_approved_at: '2026-11-02T10:00:00Z' }];
db.bookings = [
  {
    id: 1,
    client_id: 2,
    professional_id: 3,
    category_id: 1,
    date: '2026-11-30',
    created: '2026-10-01',
    status: 'confirmed',
    total: 10000,
    commission: 2000,
  },
  {
    id: 2,
    client_id: 2,
    professional_id: 1,
    vip: true,
    category_id: 1,
    date: '2026-11-02',
    status: 'completed',
    total: 15000,
  },
  {
    id: 3,
    client_id: 2,
    professional_id: 3,
    category_id: 1,
    date: '2026-12-01',
    status: 'confirmed',
    total: 5000,
    commission: 1000,
  },
  { id: 4, client_id: 2, date: '2026-11-03', status: 'cancelled', total: 100000 },
  { id: 5, client_id: 2, date: '2026-11-03', status: 'confirmed', total: 100000, _trash: true },
];
for (const b of db.bookings) {
  b.time = '08:00';
  b.duration = 60;
}
db.workshops = [
  { id: 1, user_id: 2, price: 0, session_id: 1, status: 'Confirmada' },
  { id: 2, user_id: 3, price: 25000, session_id: 1, status: 'Confirmada' },
  { id: 3, user_id: 2, price: 30000, session_id: 1, status: 'Cancelada' },
];
db.workshop_sessions = [{ id: 1, date: '2026-11-14', status: 'Confirmada', students: [1, 2, 3] }];
db.finance = [
  { id: 1, created: '2026-10-31T23:30:00Z', incoming: 2000, outgoing: 0 },
  { id: 2, created: '2026-11-01T00:00:00Z', incoming: 0, outgoing: 500 },
  { id: 3, created: '2026-11-02', incoming: 99999, _trash: true },
];
let report = monthlyReports(db, new Date('2026-11-07')),
  nov = report.months.find((m) => m.month === '2026-11'),
  dec = report.months.find((m) => m.month === '2026-12');
assert.equal(nov.clients, 1);
assert.equal(nov.appointments, 2);
assert.equal(nov.total, 42000);
assert.equal(nov.services.total, 2000);
assert.equal(nov.iliana.total, 15000);
assert.equal(nov.workshops, 2);
assert.equal(nov.free_workshops, 1);
assert.equal(nov.training.count, 1);
assert.equal(nov.new_professionals, 1);
assert.equal(nov.working_professionals, 1);
assert.equal(nov.incoming, 0);
assert.equal(nov.outgoing, 500);
assert.equal(nov.categories[0].total, 17000);
assert.equal(dec.services.total, 1000);
assert.equal(dec.workshops, 0);
assert.equal(lisbonMonth('2026-06-30T23:30:00Z'), '2026-07');
assert.equal(lisbonMonth('not-a-date'), null);
db.workshops[1].status = 'Cancelada';
nov = monthlyReports(db).months.find((m) => m.month === '2026-11');
assert.equal(nov.total, 17000);
assert.equal(nov.training.count, 0);
assert.equal(nov.workshops, 1);
assert((await createEngine(db, 1).api('state')).monthly_reports);
assert.equal((await createEngine(db, 2).api('state')).monthly_reports, undefined);
const workbook = monthlyWorkbook([
  {
    name: 'Resumo',
    rows: [
      ['Valor', 'Clientes'],
      [{ cents: 12345 }, 2],
      ['=HYPERLINK("unsafe")', 'A&B<>'],
    ],
  },
]);
assert(workbook.includes('ss:Type="Number">123.45'));
assert(workbook.includes('ss:Type="Number">2'));
assert(workbook.includes('ss:Type="String">=HYPERLINK'));
assert(!workbook.includes('ss:Formula'));
assert(workbook.includes('A&amp;B&lt;&gt;'));
console.log(
  'OK: monthly date boundaries, unique clients, commission/full Iliana amounts, paid/free workshops, cancellations, ledger dates, approval dates, admin-only state and numeric Excel export.',
);
const { readFileSync } = await import('node:fs');
const { runInNewContext } = await import('node:vm');
const ui = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
  .split('// Monthly management reports, restricted to the direction panel.')[1]
  .split('// A reservation document')[0];
const context = {
  S: { user: { role: 'admin' }, monthly_reports: report },
  navItems: () => [['finance', 'wallet', 'Financeiro']],
  content: () => '',
  document: { addEventListener() {} },
  head: (a, b) => a + b,
  esc: (v) => String(v),
  icon: () => '',
  euro: (c) => (c / 100).toFixed(2) + ' €',
};
runInNewContext(ui, context);
assert(context.navItems().some((n) => n[0] === 'excel'));
assert(context.excelPanel78().includes('Descarregar mês'));
assert(context.excelPanel78().includes('420.00 €'));
context.S.user.role = 'client';
assert(!context.navItems().some((n) => n[0] === 'excel'));
console.log(
  'OK: Excel menu is direction-only and monthly panel renders numeric summaries and exports.',
);
