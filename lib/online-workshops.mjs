import { chosenTechniques } from './in-person.mjs';
const localNow = (now) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(now)
    .replace(' ', 'T');
const minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const current = (db, id) =>
  (db.applications || []).filter((a) => a.user_id === id && !a._trash).at(-1);
const eligible = (db, id) => current(db, id)?.status === 'Aguarda workshop online curto';
const active = (db, s) => !s._trash && s.status === 'Confirmada';
function dateCheck(date) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
    !Number.isFinite(Date.parse(date + 'T12:00Z')) ||
    new Date(date + 'T12:00Z').toISOString().slice(0, 10) !== date
  )
    throw Error('Escolha uma data válida.');
}
function busy(db, date, time) {
  const start = minute(time),
    over = (d, t, n) => d === date && minute(t) < start + 30 && start < minute(t) + n;
  return (
    (db.interviews || []).some(
      (r) => !r._trash && r.status === 'booked' && over(r.date, r.time, 30),
    ) ||
    (db.practical_tests || []).some(
      (r) => !r._trash && r.status === 'booked' && over(r.date, r.time, r.duration || 60),
    ) ||
    (db.workshop_sessions || []).some(
      (s) => !s._trash && !s.mentor_id && s.date === date && s.status === 'Confirmada',
    ) ||
    (db.bookings || []).some(
      (b) =>
        !b._trash &&
        (b.vip || b.professional_id === 1) &&
        ['confirmed', 'completed'].includes(b.status) &&
        over(b.date, b.time, b.duration || 60),
    )
  );
}
export function onlineSlots(db, date, uid, now = new Date()) {
  dateCheck(date);
  const weekend = [0, 6].includes(new Date(date + 'T12:00Z').getUTCDay());
  return Array.from({ length: 8 }, (_, i) => {
    const n = 1020 + i * 30,
      time = String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'),
      s = (db.online_workshop_sessions || []).find(
        (s) => active(db, s) && s.date === date && s.time === time,
      ),
      count = (s?.participants || []).filter((p) => p.user_id !== uid).length,
      past = date + 'T' + time <= localNow(now),
      occupied = busy(db, date, time);
    return {
      time,
      end:
        String(Math.floor((n + 30) / 60)).padStart(2, '0') +
        ':' +
        String((n + 30) % 60).padStart(2, '0'),
      count,
      remaining: Math.max(0, 5 - count),
      available: !weekend && !past && !occupied && count < 5,
      reason: weekend
        ? 'Apenas de segunda a sexta'
        : past
          ? 'Passado'
          : occupied
            ? 'Ocupado'
            : count >= 5
              ? 'Lotado'
              : '',
    };
  });
}
function notice(db, id, kind, message) {
  db.notifications.push({
    id: Math.max(0, ...db.notifications.map((n) => n.id)) + 1,
    user_id: id,
    kind,
    message,
    read: 0,
    created: new Date().toISOString(),
  });
}
export function onlineAction(db, u, path, d, method, now = new Date()) {
  if (!path.startsWith('online-workshops/')) return null;
  if (method !== 'POST') throw Error('Use POST.');
  const admin = u.role === 'admin';
  db.online_workshop_sessions ||= [];
  if (
    ['online-workshops/slots', 'online-workshops/book', 'online-workshops/cancel'].includes(path) &&
    !admin
  )
    throw Error('Só a direção pode marcar ou alterar o workshop online.');
  const subject = ['online-workshops/slots', 'online-workshops/book'].includes(path)
    ? db.users.find(
        (p) =>
          !p._trash &&
          db.applications.some(
            (a) => a.id === Number(d.application_id) && a.user_id === p.id && !a._trash,
          ),
      )
    : u;
  if (!subject) throw Error('Escolha uma candidatura válida.');
  if (['online-workshops/slots', 'online-workshops/book'].includes(path)) {
    if (current(db, subject.id)?.id !== Number(d.application_id))
      throw Error('Escolha a candidatura mais recente da participante.');
    if (!eligible(db, subject.id))
      throw Error('Aguarde a recomendação do workshop online pela direção.');
    const slots = onlineSlots(db, d.date, subject.id, now);
    if (path.endsWith('/slots')) return { slots };
    const slot = slots.find((s) => s.time === d.time && s.available);
    if (!slot)
      throw Error(
        'Escolha um horário disponível de segunda a sexta, entre as 17h e as 20h30. A sessão termina até às 21h.',
      );
    const a = current(db, subject.id),
      techniques = chosenTechniques(
        a,
        db.professionals.find((p) => p.user_id === subject.id),
      );
    if (!techniques.includes(d.technique)) throw Error('Escolha uma técnica da sua candidatura.');
    for (const s of db.online_workshop_sessions)
      if (active(db, s)) {
        s.participants = s.participants.filter((p) => p.user_id !== subject.id);
        if (!s.participants.length) {
          s.status = 'Cancelada';
          s.cancelled_at = now.toISOString();
        }
      }
    let s = db.online_workshop_sessions.find(
      (s) => active(db, s) && s.date === d.date && s.time === d.time,
    );
    if (!s) {
      s = {
        id: crypto.randomUUID(),
        date: d.date,
        time: d.time,
        end: slot.end,
        duration: 30,
        status: 'Confirmada',
        participants: [],
        meeting_url: '',
        created: now.toISOString(),
      };
      db.online_workshop_sessions.push(s);
    }
    s.participants.push({
      user_id: subject.id,
      application_id: a.id,
      technique: d.technique,
      scheduled_by: u.id,
      scheduled_at: now.toISOString(),
    });
    notice(
      db,
      subject.id,
      'Workshop online marcado',
      d.technique +
        ' · ' +
        d.date +
        ' · ' +
        d.time +
        '–' +
        s.end +
        '. O link da sessão aparece no seu painel quando a direção o adicionar.',
    );
    notice(
      db,
      1,
      'Workshop online marcado',
      subject.name + ' · ' + d.technique + ' · ' + d.date + ' às ' + d.time,
    );
    return { ok: true, id: s.id };
  }
  const s = db.online_workshop_sessions.find((s) => s.id === d.id && !s._trash);
  if (!s) throw Error('Sessão não encontrada.');
  if (path === 'online-workshops/cancel') {
    if (!admin && !s.participants.some((p) => p.user_id === u.id))
      throw Error('Sem acesso à sessão.');
    const removed = s.participants.filter((p) => admin || p.user_id === u.id);
    s.participants = s.participants.filter((p) => !removed.includes(p));
    if (!s.participants.length) s.status = 'Cancelada';
    for (const p of removed)
      notice(db, p.user_id, 'Workshop online cancelado', 'A direção vai indicar um novo horário.');
    return { ok: true };
  }
  if (!admin) throw Error('Só a direção pode gerir a sessão online.');
  if (path === 'online-workshops/link') {
    const url = String(d.url || '').trim();
    if (url && !/^https:\/\//.test(url)) throw Error('Use uma ligação https://.');
    if (url.length > 1500) throw Error('Ligação demasiado longa.');
    s.meeting_url = url;
    for (const p of s.participants)
      notice(
        db,
        p.user_id,
        'Ligação do workshop online',
        'O link da sessão está disponível no seu painel.',
      );
    return { ok: true };
  }
  if (path === 'online-workshops/complete') {
    if (s.status !== 'Confirmada' || s.date + 'T' + s.end > localNow(now))
      throw Error('Registe a conclusão apenas após o fim da sessão.');
    s.status = 'Concluída';
    s.completed_at = now.toISOString();
    for (const p of s.participants) {
      const a = db.applications.find((a) => a.id === p.application_id);
      if (a) {
        a.training_completed_at = s.completed_at;
        a.training_completed_by = u.id;
      }
      notice(
        db,
        p.user_id,
        'Workshop online concluído',
        'Aguarde a decisão final da direção sobre a sua candidatura.',
      );
    }
    return { ok: true };
  }
  throw Error('Operação online inválida.');
}
export function onlineView(db, u) {
  const admin = u.role === 'admin';
  return {
    online_workshop_eligible: eligible(db, u.id),
    online_workshop_sessions: (db.online_workshop_sessions || [])
      .filter(
        (s) =>
          !s._trash &&
          s.status !== 'Cancelada' &&
          (admin || s.participants.some((p) => p.user_id === u.id)),
      )
      .map((s) => ({
        ...s,
        participants: s.participants
          .filter((p) => admin || p.user_id === u.id)
          .map((p) => ({
            ...p,
            name: db.users.find((u) => u.id === p.user_id)?.name || 'Participante',
            phone: db.users.find((u) => u.id === p.user_id)?.phone || '',
            techniques: [p.technique],
          })),
      })),
  };
}
