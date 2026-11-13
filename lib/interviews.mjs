import { practicalOverlap } from './practical.mjs';
// The portfolio decision never grants access to customer records.
export const PORTFOLIO_APPROVED = 'Portefólio aprovado · agendar videochamada';
export const CALL_BOOKED = 'Videochamada marcada';
export const CALL_DONE = 'Videochamada concluída · aguarda aprovação';
export const experienced = (a) =>
  !!a &&
  /experi|conhec/i.test(a.experience || a.level || '') &&
  !/^Sem/i.test(a.experience || a.level || '');
const latest = (db, id) =>
  (db.applications || []).filter((a) => a.user_id === id && !a._trash).at(-1);
const minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const wall = (date, time) => Date.parse(date + 'T' + time + ':00Z');
const active = (db, r) =>
  r.status === 'booked' &&
  (db.applications || []).some(
    (a) => a.id === r.application_id && !a._trash && !['Recusada', 'Suspensa'].includes(a.status),
  ) &&
  (db.users || []).some((u) => u.id === r.user_id && !u._trash);
export function reservedCallOverlap(db, date, time, duration = 30) {
  const start = wall(date, time),
    end = start + duration * 60000;
  return (
    practicalOverlap(db, date, time, duration) ||
    (db.interviews || []).some(
      (r) => active(db, r) && wall(r.date, r.time) < end && start < wall(r.date, r.time) + 1800000,
    )
  );
}
export function callOccupied(db, date, time, exclude) {
  const start = wall(date, time),
    end = start + 1800000;
  return (
    (db.online_workshop_sessions || []).some(
      (s) => !s._trash && s.status === 'Confirmada' && s.date === date && s.time === time,
    ) ||
    practicalOverlap(db, date, time, 30) ||
    (db.interviews || []).some(
      (r) =>
        r.id !== exclude &&
        active(db, r) &&
        wall(r.date, r.time) < end &&
        start < wall(r.date, r.time) + 1800000,
    ) ||
    (db.workshop_sessions || []).some(
      (s) =>
        !s._trash &&
        s.date === date &&
        (!s.mentor_id || s.mentor_id === 1) &&
        ['Confirmada', 'Proposta', 'Concluída'].includes(s.status),
    ) ||
    (db.bookings || []).some(
      (b) =>
        !b._trash &&
        (b.vip || b.professional_id === 1) &&
        ['confirmed', 'completed'].includes(b.status) &&
        wall(b.date, b.time) < end &&
        start < wall(b.date, b.time) + (b.duration || 60) * 60000,
    )
  );
}
function localNow(now) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function callSlots(db, date, userId, now = new Date()) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
    !Number.isFinite(wall(date, '14:00')) ||
    new Date(date + 'T12:00Z').toISOString().slice(0, 10) !== date
  )
    throw Error('Escolha uma data válida.');
  if ([0, 6].includes(new Date(date + 'T12:00Z').getUTCDay()))
    throw Error('As videochamadas são de segunda a sexta.');
  const own = (db.interviews || []).find((r) => r.user_id === userId && active(db, r));
  return Array.from({ length: 8 }, (_, i) => {
    const n = 1020 + i * 30,
      time = String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
    const past = date + 'T' + time <= localNow(now);
    return {
      time,
      available: !past && !callOccupied(db, date, time, own?.id),
      reason: past ? 'Passado' : callOccupied(db, date, time, own?.id) ? 'Ocupado' : '',
    };
  });
}
function notice(db, userId, kind, message) {
  db.notifications ||= [];
  db.notifications.push({
    id: Math.max(0, ...db.notifications.map((n) => n.id)) + 1,
    user_id: userId,
    kind,
    message,
    read: 0,
    created: new Date().toISOString(),
  });
}
export function interviewAction(db, u, path, d, method, now = new Date()) {
  if (!path.startsWith('interviews/')) return null;
  if (method !== 'POST') throw Error('Use POST.');
  const admin = u.role === 'admin';
  if (['interviews/slots', 'interviews/book', 'interviews/cancel'].includes(path) && !admin)
    throw Error('Só a direção pode marcar ou alterar a videochamada.');
  if (path === 'interviews/review') {
    if (!admin && !u.coordinator_enabled && u.role !== 'coordinator')
      throw Error('Sem permissão para analisar candidaturas.');
    const a = db.applications.find((a) => a.id === Number(d.application_id) && !a._trash);
    if (!a || !experienced(a) || latest(db, a.user_id)?.id !== a.id)
      throw Error('Escolha uma candidatura com experiência.');
    const p = db.professionals.find((p) => p.user_id === a.user_id);
    if (a.practical_required && !a.practical_passed_at)
      throw Error('Conclua primeiro o teste presencial recomendado.');
    if (!p || p.active) throw Error('A profissional já tem acesso ou o perfil não existe.');
    if (a.user_id === u.id && !admin) throw Error('A direção deve analisar a sua candidatura.');
    if (![PORTFOLIO_APPROVED, CALL_BOOKED, CALL_DONE].includes(a.status)) {
      a.status = PORTFOLIO_APPROVED;
      a.interview_required = true;
      a.portfolio_approved_at = now.toISOString();
      a.portfolio_approved_by = u.id;
      delete a.interview_completed_at;
      notice(
        db,
        a.user_id,
        'Portefólio aprovado',
        'Parabéns pelo seu trabalho! A direção vai marcar uma videochamada de 30 minutos pelo WhatsApp com Iliana. O acesso profissional continua em análise.',
      );
    }
    return { ok: true };
  }
  const subject = ['interviews/slots', 'interviews/book'].includes(path)
    ? db.users.find(
        (p) =>
          !p._trash &&
          db.applications.some(
            (a) => a.id === Number(d.application_id) && a.user_id === p.id && !a._trash,
          ),
      )
    : u;
  if (!subject) throw Error('Escolha uma candidatura válida.');
  const a = latest(db, subject.id),
    own = (db.interviews || []).find(
      (r) => r.user_id === subject.id && r.application_id === a?.id && r.status === 'booked',
    );
  if (['interviews/slots', 'interviews/book'].includes(path)) {
    if (a?.id !== Number(d.application_id))
      throw Error('Escolha a candidatura mais recente da participante.');
    if (!a?.interview_required || ![PORTFOLIO_APPROVED, CALL_BOOKED].includes(a.status))
      throw Error('Aguarde a aprovação do portefólio para marcar a chamada.');
    const slots = callSlots(db, d.date, subject.id, now);
    if (path === 'interviews/slots') return { date: d.date, slots };
    if (!slots.some((s) => s.time === d.time && s.available))
      throw Error('Este horário já não está disponível. Escolha outro.');
    if (own && own.date === d.date && own.time === d.time) return { ok: true, id: own.id };
    db.interviews ||= [];
    let r = own;
    if (!r) {
      r = {
        id: crypto.randomUUID(),
        user_id: subject.id,
        application_id: a.id,
        created: now.toISOString(),
        status: 'booked',
        history: [],
      };
      db.interviews.push(r);
    } else if (r.date !== d.date || r.time !== d.time)
      r.history.push({ date: r.date, time: r.time, changed_at: now.toISOString() });
    Object.assign(r, {
      date: d.date,
      time: d.time,
      duration: 30,
      channel: 'WhatsApp',
      commitment: false,
      scheduled_by: u.id,
      scheduled_at: now.toISOString(),
      phone: subject.phone,
      updated: now.toISOString(),
    });
    a.status = CALL_BOOKED;
    notice(
      db,
      subject.id,
      'Videochamada marcada pela direção',
      r.date + ' às ' + r.time + ' · 30 minutos · WhatsApp. Consulte a marcação no painel.',
    );
    notice(
      db,
      1,
      'Videochamada marcada',
      subject.name + ' · ' + r.date + ' às ' + r.time + ' · 30 min · WhatsApp',
    );
    return { ok: true, id: r.id };
  }
  const r = (db.interviews || []).find((r) => r.id === d.id);
  if (!r || (!admin && r.user_id !== u.id)) throw Error('Videochamada indisponível.');
  const application = db.applications.find((a) => a.id === r.application_id && !a._trash);
  if (!application) throw Error('Candidatura indisponível.');
  if (path === 'interviews/cancel') {
    if (r.status !== 'booked') throw Error('Esta chamada não está marcada.');
    r.status = 'cancelled';
    r.cancelled_at = now.toISOString();
    application.status = PORTFOLIO_APPROVED;
    notice(db, r.user_id, 'Videochamada cancelada', 'A direção vai indicar um novo horário.');
    return { ok: true };
  }
  if (path === 'interviews/complete') {
    if (!admin) throw Error('Só Iliana pode registar a realização da chamada.');
    if (
      r.status !== 'booked' ||
      r.date +
        'T' +
        String(Math.floor((minute(r.time) + 30) / 60)).padStart(2, '0') +
        ':' +
        String((minute(r.time) + 30) % 60).padStart(2, '0') >
        localNow(now)
    )
      throw Error('Registe a realização apenas depois do fim da videochamada.');
    r.status = 'completed';
    r.completed_at = now.toISOString();
    r.completed_by = u.id;
    application.interview_completed_at = r.completed_at;
    application.interview_completed_by = u.id;
    application.status = CALL_DONE;
    notice(
      db,
      r.user_id,
      'Videochamada concluída',
      'Aguarde a decisão final da direção sobre o acesso profissional.',
    );
    return { ok: true };
  }
  throw Error('Operação de videochamada inválida.');
}
export function interviewView(db, u) {
  const a = latest(db, u.id);
  const eligible =
    a?.interview_required && [PORTFOLIO_APPROVED, CALL_BOOKED, CALL_DONE].includes(a.status);
  const rows = (db.interviews || []).filter(
    (r) => !r._trash && (u.role === 'admin' || r.user_id === u.id),
  );
  return {
    interview_eligible: !!eligible,
    interview:
      rows.filter((r) => r.application_id === a?.id && r.status !== 'cancelled').at(-1) || null,
    ...(u.role === 'admin'
      ? {
          interviews: rows.map((r) => ({
            ...r,
            name: db.users.find((u) => u.id === r.user_id)?.name,
            phone: db.users.find((u) => u.id === r.user_id)?.phone,
          })),
        }
      : {}),
  };
}
