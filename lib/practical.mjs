import { attendanceLocation, chosenTechniques } from './in-person.mjs';
export const TEST_INVITED = 'Teste presencial · escolher data',
  TEST_BOOKED = 'Teste presencial marcado',
  TEST_DONE = 'Teste presencial avaliado';
export const practicalInfo =
  'Teste presencial / simulação de atendimento e aperfeiçoamento. Queremos observar de perto como trabalha, esclarecer o que as fotografias não mostram e dar críticas construtivas e pequenas dicas. Executará 100% do serviço numa modelo, segundo a técnica proposta pela direção. A aprovação profissional depende da avaliação e da decisão final da direção.';
const wall = (date, time) => Date.parse(date + 'T' + time + ':00Z');
const live = (db, r) =>
  (db.applications || []).filter((a) => a.user_id === r.user_id && !a._trash).at(-1)?.id ===
    r.application_id &&
  !r._trash &&
  r.status === 'booked' &&
  db.applications.some(
    (a) => a.id === r.application_id && !a._trash && !['Recusada', 'Suspensa'].includes(a.status),
  ) &&
  db.users.some((u) => u.id === r.user_id && !u._trash);
export function practicalOverlap(db, date, time, duration = 30, exclude) {
  const start = wall(date, time),
    end = start + duration * 60000;
  return (db.practical_tests || []).some(
    (r) =>
      r.id !== exclude &&
      live(db, r) &&
      wall(r.date, r.time) < end &&
      start < wall(r.date, r.time) + r.duration * 60000,
  );
}
const latest = (db, id) => db.applications.filter((a) => a.user_id === id && !a._trash).at(-1);
const nowLocal = (now) =>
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
const notice = (db, user_id, kind, message) => {
  db.notifications.push({
    id: Math.max(0, ...db.notifications.map((n) => n.id)) + 1,
    user_id,
    kind,
    message,
    read: 0,
    created: new Date().toISOString(),
  });
};
export function practicalSlot(
  db,
  date,
  userId,
  now = new Date(),
  chosenTime = '08:00',
  chosenDuration = 600,
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
    !Number.isFinite(wall(date, '14:00')) ||
    new Date(date + 'T12:00Z').toISOString().slice(0, 10) !== date
  )
    throw Error('Escolha uma data válida.');
  if (chosenTime !== '08:00' || chosenDuration !== 600)
    throw Error('O teste presencial decorre das 08h às 18h, durante 10 horas.');
  const weekend = [0, 6].includes(new Date(date + 'T12:00Z').getUTCDay()),
    time = '08:00',
    duration = 600,
    start = wall(date, time),
    end = start + duration * 60000;
  const own = (db.practical_tests || []).find((r) => r.user_id === userId && live(db, r));
  const overlap = (d, t, n) => wall(d, t) < end && start < wall(d, t) + n * 60000;
  const count = (db.practical_tests || []).filter(
    (r) => r.id !== own?.id && r.date === date && live(db, r),
  ).length;
  const busy =
    (db.workshop_sessions || []).some(
      (s) =>
        !s._trash &&
        s.status === 'Confirmada' &&
        (!s.mentor_id || s.mentor_id === 1) &&
        overlap(s.date, s.start || '08:00', 600),
    ) ||
    (db.interviews || []).some(
      (r) =>
        r.status === 'booked' &&
        db.applications.some(
          (a) =>
            a.id === r.application_id && !a._trash && !['Recusada', 'Suspensa'].includes(a.status),
        ) &&
        overlap(r.date, r.time, 30),
    ) ||
    db.bookings.some(
      (b) =>
        !b._trash &&
        (b.vip || b.professional_id === 1) &&
        ['confirmed', 'completed'].includes(b.status) &&
        overlap(b.date, b.time, b.duration || 60),
    );
  const past = date + 'T' + time <= nowLocal(now);
  return {
    date,
    time,
    duration,
    capacity: 5,
    count,
    remaining: Math.max(0, 5 - count),
    available: weekend && !past && !busy && count < 5,
    reason: !weekend
      ? 'Presenciais apenas ao sábado e domingo'
      : past
        ? 'Passado'
        : busy
          ? 'Ocupado'
          : count >= 5
            ? 'Lotado · 5 candidatas'
            : '',
  };
}
export function practicalAction(db, u, path, d, method, now = new Date()) {
  if (!path.startsWith('practical/')) return null;
  if (method !== 'POST') throw Error('Use POST.');
  const admin = u.role === 'admin',
    manager = admin || u.role === 'coordinator' || u.coordinator_enabled;
  if (['practical/slot', 'practical/book', 'practical/cancel'].includes(path) && !admin)
    throw Error('Só a direção pode marcar ou alterar o teste presencial.');
  if (path === 'practical/recommend') {
    if (!manager) throw Error('Sem permissão para analisar candidaturas.');
    const a = db.applications.find((a) => a.id === Number(d.application_id) && !a._trash),
      p = db.professionals.find((p) => p.user_id === a?.user_id);
    if (
      !a ||
      latest(db, a.user_id)?.id !== a.id ||
      !p ||
      p.active ||
      (a.user_id === u.id && !admin)
    )
      throw Error('Escolha uma candidatura pendente.');
    if (
      !/experi|conhec/i.test(a.experience || a.level || '') ||
      /^Sem/i.test(a.experience || a.level || '')
    )
      throw Error('O teste destina-se às candidatas com experiência.');
    if (a.practical_required && [TEST_INVITED, TEST_BOOKED, TEST_DONE].includes(a.status))
      return { ok: true };
    for (const r of db.interviews || [])
      if (r.application_id === a.id && r.status === 'booked') {
        r.status = 'cancelled';
        r.cancelled_at = now.toISOString();
      }
    Object.assign(a, {
      practical_required: true,
      status: TEST_INVITED,
      practical_recommended_at: now.toISOString(),
      practical_recommended_by: u.id,
      practical_note: String(d.note || '').slice(0, 2000),
    });
    delete a.practical_passed_at;
    delete a.practical_result;
    notice(db, a.user_id, 'Teste presencial recomendado', practicalInfo);
    return { ok: true };
  }
  const subject = ['practical/slot', 'practical/book'].includes(path)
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
    own = (db.practical_tests || []).find(
      (r) => r.user_id === subject.id && r.application_id === a?.id && live(db, r),
    );
  if (['practical/slot', 'practical/book'].includes(path)) {
    if (a?.id !== Number(d.application_id))
      throw Error('Escolha a candidatura mais recente da participante.');
    if (!a?.practical_required || ![TEST_INVITED, TEST_BOOKED].includes(a.status))
      throw Error('Aguarde a recomendação do teste presencial.');
    const slot = practicalSlot(
      db,
      d.date,
      subject.id,
      now,
      d.time || '08:00',
      Number(d.duration ?? 600),
    );
    if (path === 'practical/slot') return slot;
    if (!slot.available) throw Error('Este horário está indisponível. Escolha outro dia.');
    db.practical_tests ||= [];
    let r = own;
    if (!r) {
      r = {
        id: crypto.randomUUID(),
        user_id: subject.id,
        application_id: a.id,
        status: 'booked',
        created: now.toISOString(),
        history: [],
      };
      db.practical_tests.push(r);
    } else if (r.date !== d.date || r.time !== slot.time)
      r.history.push({ date: r.date, time: r.time, changed_at: now.toISOString() });
    Object.assign(r, {
      date: slot.date,
      time: slot.time,
      duration: slot.duration,
      commitment: false,
      scheduled_by: u.id,
      scheduled_at: now.toISOString(),
      updated: now.toISOString(),
    });
    delete r.end;
    a.status = TEST_BOOKED;
    notice(db, 1, 'Teste presencial marcado', subject.name + ' · ' + r.date + ' · ' + r.time);
    notice(
      db,
      subject.id,
      'Teste presencial marcado',
      r.date +
        ' · ' +
        r.time +
        '. Local: ' +
        attendanceLocation.address +
        ', ' +
        attendanceLocation.postal_code +
        ' ' +
        attendanceLocation.locality +
        '. Telefone: ' +
        attendanceLocation.phone +
        '. Combine a modelo com a direção.',
    );
    return { ok: true, id: r.id };
  }
  const r = (db.practical_tests || []).find((r) => r.id === d.id && !r._trash),
    app = db.applications.find((a) => a.id === r?.application_id && !a._trash);
  if (!r || !app || (!admin && r.user_id !== u.id)) throw Error('Teste indisponível.');
  if (path === 'practical/cancel') {
    if (!live(db, r)) throw Error('Este teste não está marcado ou a candidatura está encerrada.');
    r.status = 'cancelled';
    r.cancelled_at = now.toISOString();
    app.status = TEST_INVITED;
    notice(db, r.user_id, 'Teste cancelado', 'A direção vai indicar uma nova data.');
    return { ok: true };
  }
  if (path === 'practical/evaluate') {
    if (!admin) throw Error('Só a direção pode avaliar o teste presencial.');
    if (
      !live(db, r) ||
      latest(db, r.user_id)?.id !== app.id ||
      r.date + 'T' + r.time > nowLocal(now)
    )
      throw Error('Registe a avaliação após a realização do teste presencial.');
    if (
      !['passed', 'workshop', 'repeat'].includes(d.result) ||
      !String(d.note || '').trim() ||
      String(d.note).length > 2000
    )
      throw Error('Escolha o resultado e escreva a avaliação.');
    Object.assign(r, {
      status: 'evaluated',
      result: d.result,
      note: String(d.note).trim(),
      evaluated_at: now.toISOString(),
      evaluated_by: u.id,
    });
    Object.assign(app, {
      practical_result: d.result,
      practical_evaluated_at: r.evaluated_at,
      practical_feedback: r.note,
      status:
        d.result === 'workshop'
          ? 'Workshop recomendado'
          : d.result === 'repeat'
            ? TEST_INVITED
            : TEST_DONE,
    });
    if (d.result === 'passed') app.practical_passed_at = r.evaluated_at;
    else delete app.practical_passed_at;
    notice(
      db,
      r.user_id,
      'Teste presencial avaliado',
      (d.result === 'passed'
        ? 'Teste aprovado. Aguarde a decisão final de acesso.'
        : d.result === 'workshop'
          ? 'Recomendamos o workshop presencial.'
          : 'A direção vai marcar uma nova data para repetir o teste.') +
        ' ' +
        r.note,
    );
    return { ok: true };
  }
  throw Error('Operação de teste inválida.');
}
export function practicalView(db, u) {
  const a = latest(db, u.id),
    rows = (db.practical_tests || []).filter(
      (r) => !r._trash && (u.role === 'admin' || r.user_id === u.id),
    );
  return {
    practical_eligible:
      !!a?.practical_required && [TEST_INVITED, TEST_BOOKED, TEST_DONE].includes(a.status),
    practical:
      rows.filter((r) => r.application_id === a?.id && r.status !== 'cancelled').at(-1) || null,
    practical_info: practicalInfo,
    practical_note: a?.practical_note || '',
    ...(u.role === 'admin'
      ? {
          practical_tests: rows.map((r) => ({
            ...r,
            techniques: chosenTechniques(
              db.applications.find((a) => a.id === r.application_id),
              db.professionals.find((p) => p.user_id === r.user_id),
            ),
            name: db.users.find((u) => u.id === r.user_id)?.name,
            phone: db.users.find((u) => u.id === r.user_id)?.phone,
          })),
        }
      : {}),
  };
}
