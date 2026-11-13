import { VQWorkshop as W } from './rules.mjs';
export function workshopDayCount(db, date) {
  const sessions = (db.workshop_sessions || []).filter(
    (s) =>
      !s._trash && s.date === date && ['Confirmada', 'Proposta', 'Concluída'].includes(s.status),
  );
  const ids = new Set(sessions.flatMap((s) => s.students || []).map(String));
  for (const a of db.workshops || [])
    if (
      !a._trash &&
      !['Recusada', 'Cancelada', 'Suspensa'].includes(a.status) &&
      sessions.some((s) => String(s.id) === String(a.session_id))
    )
      ids.add(String(a.id));
  for (const a of db.workshops || [])
    if (a._trash || ['Recusada', 'Cancelada', 'Suspensa'].includes(a.status))
      ids.delete(String(a.id));
  return ids.size;
}
export function workshopAvailability(db) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date()),
    out = [];
  for (
    let d = new Date(W.bookingStart + 'T12:00Z');
    d.toISOString().slice(0, 10) <= W.bookingEnd;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const date = d.toISOString().slice(0, 10);
    if (!W.bookable(date) || date < today) continue;
    const remaining = Math.max(0, W.capacity - workshopDayCount(db, date));
    out.push({ date, remaining, full: remaining === 0 });
  }
  return out;
}

export function workshopParticipantCount(db, session, { attended = false } = {}) {
  const ids =
    attended && Array.isArray(session.attendance) ? session.attendance : session.students || [];
  return new Set(
    ids
      .map((id) =>
        (db.workshops || []).find(
          (a) => a.id === Number(id) && !a._trash && ['Confirmada', 'Concluída'].includes(a.status),
        ),
      )
      .filter(Boolean)
      .map((a) => a.user_id ?? 'registration:' + a.id),
  ).size;
}
