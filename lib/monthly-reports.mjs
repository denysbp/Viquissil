import { businessSummary } from './business-management.mjs';
// Appointments belong to their scheduled month; cash belongs to its posting month.
export function lisbonMonth(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value).slice(0, 7);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  return (
    parts.find((p) => p.type === 'year').value + '-' + parts.find((p) => p.type === 'month').value
  );
}
export function monthlyReports(db, now = new Date()) {
  const current = lisbonMonth(now),
    months = new Set(
      Array.from(
        { length: 12 },
        (_, i) => current.slice(0, 4) + '-' + String(i + 1).padStart(2, '0'),
      ),
    );
  const approvalDate = (p) =>
    p.welcome_approved_at ||
    p.approved_at ||
    (db.applications || []).find((a) => a.user_id === p.user_id && a.status === 'Integrada')
      ?.integrated;
  const sessionFor = (w) =>
    (db.workshop_sessions || []).find(
      (s) => s.id === w.session_id || (!w.session_id && (s.students || []).includes(w.id)),
    );
  const dates = [
    ...(db.bookings || []).filter((b) => !b._trash).map((b) => b.date),
    ...(db.workshop_sessions || []).filter((s) => !s._trash).map((s) => s.date),
    ...(db.finance || []).filter((f) => !f._trash).map((f) => f.created),
    ...(db.professionals || []).filter((p) => !p._trash).map(approvalDate),
  ];
  for (const date of dates) {
    const month = lisbonMonth(date);
    if (month) months.add(month);
  }
  for (const year of new Set([...months].map((m) => m.slice(0, 4))))
    for (let i = 1; i <= 12; i++) months.add(year + '-' + String(i).padStart(2, '0'));
  const all = businessSummary(db);
  return {
    current_month: current,
    active_professionals: all.professionals,
    undated_professionals: (db.professionals || []).filter(
      (p) => all.professional_ids.includes(p.user_id) && !lisbonMonth(approvalDate(p)),
    ).length,
    months: [...months].sort().map((month) => {
      const bookings = (db.bookings || []).filter((b) => lisbonMonth(b.date) === month);
      const workshops = (db.workshops || []).filter(
        (w) => lisbonMonth(sessionFor(w)?.date) === month,
      );
      const finance = (db.finance || []).filter(
        (f) => !f._trash && lisbonMonth(f.created) === month,
      );
      const scoped = { ...db, bookings, workshops, finance },
        m = businessSummary(scoped);
      const incoming = finance.reduce((sum, f) => sum + Number(f.incoming || 0), 0),
        outgoing = finance.reduce((sum, f) => sum + Number(f.outgoing || 0), 0);
      const categories = (db.categories || [])
        .map((c) => {
          const metric = businessSummary({
            ...scoped,
            bookings: bookings.filter((b) => b.category_id === c.id),
            workshops: [],
            finance: [],
          });
          return {
            name: c.name,
            appointments: metric.services.count + metric.iliana.count,
            clients: metric.clients,
            viquissil: metric.services.total,
            iliana: metric.iliana.total,
            total: metric.services.total + metric.iliana.total,
          };
        })
        .filter((c) => c.appointments);
      return {
        month,
        clients: m.clients,
        appointments: m.services.count + m.iliana.count,
        services: m.services,
        iliana: m.iliana,
        training: m.training,
        workshops: m.workshops,
        free_workshops: m.workshops - m.training.count,
        new_professionals: (db.professionals || []).filter(
          (p) => all.professional_ids.includes(p.user_id) && lisbonMonth(approvalDate(p)) === month,
        ).length,
        working_professionals: new Set(
          bookings
            .filter(
              (b) =>
                !b._trash &&
                ['confirmed', 'completed'].includes(b.status) &&
                b.professional_id &&
                b.professional_id !== 1,
            )
            .map((b) => b.professional_id),
        ).size,
        total: m.balance,
        incoming,
        outgoing,
        cash_balance: incoming - outgoing,
        categories,
      };
    }),
  };
}
