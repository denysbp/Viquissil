import { occurs, validateRecurrence } from './recurrence.mjs';
import { VQWorkshop as W } from './rules.mjs';
import { M } from './materials.mjs';
import { accessAction, rolesFor } from './access.mjs';
export const personalOverlap = (db, date, start, end) =>
  (db.personal_events || []).some((e) => occurs(e, date) && e.start < end && start < e.end);
export async function agendaManagement(db, u, path, method, d, engineFor) {
  if (
    ![
      'agenda/view',
      'agenda/personal',
      'workshops/manage',
      'workshops/cancel',
      'workshops/professional',
      'workshops/panel',
    ].includes(path)
  )
    return null;
  if (u.role !== 'admin' || method !== 'POST')
    throw Error('Só a direção pode gerir a agenda e os workshops.');
  const now = new Date().toISOString(),
    next = (t) => Math.max(0, ...(db[t] || []).map((x) => x.id)) + 1;
  if (path === 'agenda/view') {
    const valid = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
    if (
      !valid(d.start) ||
      !valid(d.end) ||
      d.start >= d.end ||
      ![15, 30, 60, 120].includes(Number(d.interval))
    )
      throw Error('Escolha início, fim e intervalo válidos.');
    db.settings ||= {};
    db.settings.ceo_calendar = { start: d.start, end: d.end, interval: Number(d.interval) };
    return { ok: true };
  }
  if (path === 'agenda/personal') {
    db.personal_events ||= [];
    let old = d.id ? db.personal_events.find((e) => e.id === Number(d.id) && !e._trash) : null;
    if (d.id && !old) throw Error('Compromisso não encontrado.');
    if (d.cancel) {
      if (!old) throw Error('Compromisso não encontrado.');
      if (d.occurrence) {
        const date = String(d.occurrence);
        if (!occurs(old, date)) throw Error('Escolha uma ocorrência válida.');
        old.excluded_dates = [...new Set([...(old.excluded_dates || []), date])];
      } else old._trash = true;
      old.updated = now;
      return { ok: true };
    }
    const title = String(d.title || '').trim(),
      date = String(d.date || ''),
      start = String(d.start || ''),
      end = String(d.end || '');
    if (
      !title ||
      title.length > 120 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date + 'T12:00Z')) ||
      new Date(date + 'T12:00Z').toISOString().slice(0, 10) !== date ||
      ![start, end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
      start >= end
    )
      throw Error('Indique título, data e hora de início e fim válidos.');
    const weekdays = d.weekdays ?? [];
    if (
      !Array.isArray(weekdays) ||
      weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
    )
      throw Error('Escolha dias da semana válidos.');
    const category = d.category ?? 'personal';
    if (!['personal', 'school', 'driving'].includes(category))
      throw Error('Escolha uma categoria válida.');
    const repetition = validateRecurrence({ ...d, weekdays });
    const event = {
      category,
      ...repetition,
      id: old?.id || next('personal_events'),
      title,
      date,
      start,
      end,
      notes: String(d.notes || '').slice(0, 2000),
      created: old?.created || now,
      updated: now,
    };
    if (old) Object.assign(old, event);
    else db.personal_events.push(event);
    return { ok: true, id: event.id };
  }
  const a = db.workshops.find((a) => a.id === Number(d.id) && !a._trash);
  if (!a) throw Error('Inscrição não encontrada.');
  if (path === 'workshops/cancel') {
    if (!['cancel', 'unassign'].includes(d.mode)) throw Error('Escolha cancelar ou desmarcar.');
    if (['Concluída', 'Não compareceu', 'Recusada'].includes(a.status))
      throw Error('Este workshop já foi concluído ou arquivado.');
    const status = d.mode === 'cancel' ? 'Cancelada' : 'Aceite · aguarda turma';
    if (!a.session_id && a.status === status) return { ok: true };
    const note = String(d.note || '')
      .trim()
      .slice(0, 2000);
    a.history ||= [];
    a.history.push({
      action: d.mode,
      session_id: a.session_id,
      status: a.status,
      reason: note,
      changed_by: u.id,
      changed_at: now,
    });
    for (const session of db.workshop_sessions || []) {
      if (session.id !== a.session_id && !(session.students || []).includes(a.id)) continue;
      session.students = (session.students || []).filter((id) => id !== a.id);
      session.courses = [
        ...new Set(
          session.students
            .map((id) => db.workshops.find((row) => row.id === id)?.course)
            .filter(Boolean),
        ),
      ];
      session.course =
        session.courses.length > 1 ? 'Várias técnicas' : session.courses[0] || session.course;
      if (!session.students.length) session.status = 'Cancelada';
    }
    a.session_id = null;
    a.status = status;
    a.cancellation_note = note;
    a.cancellation_action = d.mode;
    a.updated = now;
    db.notifications ||= [];
    db.notifications.push({
      id: next('notifications'),
      user_id: a.user_id,
      kind: 'Workshop atualizado',
      message:
        (d.mode === 'cancel'
          ? 'O teu workshop foi cancelado.'
          : 'A data do teu workshop foi desmarcada. Aguarda uma nova confirmação da direção.') +
        (note ? ' Motivo: ' + note : ''),
      read: 0,
      created: now,
    });
    db.audit ||= [];
    db.audit.push({
      id: next('audit'),
      user_id: u.id,
      action: 'workshop.' + d.mode,
      record_id: a.id,
      reason: note,
      created: now,
    });
    return { ok: true };
  }
  if (path === 'workshops/panel') {
    const person = db.users.find((x) => x.id === a.user_id && !x._trash),
      email = String(d.email || a.email || person?.email || '')
        .trim()
        .toLowerCase();
    if (!person || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw Error('Indique o e-mail da conta da formanda.');
    if (db.users.some((x) => x.id !== person.id && x.email?.toLowerCase() === email && !x._trash))
      throw Error(
        'Este e-mail pertence a outra conta. Confirme a identidade antes de associar a inscrição.',
      );
    if (person.identity_id && person.email?.toLowerCase() !== email)
      throw Error('A inscrição já está ligada a outra conta.');
    person.email = email;
    person.workshop_student = true;
    person.guest = false;
    if (!person.identity_id) person.invited = true;
    a.email = email;
    return { ok: true, pending: !person.identity_id };
  }
  if (path === 'workshops/professional') {
    const session = (db.workshop_sessions || []).find(
      (s) => !s._trash && (s.id === a.session_id || (s.students || []).includes(a.id)),
    );
    const localNow = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date())
      .replace(' ', 'T');
    if (
      a.status !== 'Concluída' &&
      !(
        a.status === 'Confirmada' &&
        session &&
        session.date + 'T' + (session.end || '18:00') <= localNow
      )
    )
      throw Error('Pode aceitar a formanda como profissional depois do workshop.');
    const person = db.users.find((x) => x.id === a.user_id && !x._trash);
    if (!person?.email) throw Error('A formanda precisa de uma conta com e-mail.');
    if (!person.identity_id) person.invited = true;
    const result = accessAction(db, u, 'panel-access', {
      email: person.email,
      roles: [...new Set([...rolesFor(person), 'professional'])],
      skills: [
        ...new Set([
          ...JSON.parse(db.professionals.find((p) => p.user_id === person.id)?.skills || '[]'),
          M.canonicalSkill(a.course),
        ]),
      ],
      zones: ['Lisboa', 'Margem Sul'],
    });
    db.notifications.push({
      id: next('notifications'),
      user_id: person.id,
      kind: 'Acesso profissional',
      message:
        'A direção aprovou o teu acesso profissional em ' +
        a.course +
        '. Entra na mesma conta para abrir o painel profissional. Completa o perfil antes de receber clientes.',
      read: 0,
      created: now,
    });
    return result;
  }
  const course = M.canonicalCourse(d.course || a.course),
    date = d.date;
  if (
    !W.courses.includes(course) ||
    !W.bookable(date) ||
    date < new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date())
  )
    throw Error(
      'Escolha uma técnica disponível e um sábado ou domingo futuro de novembro de 2026.',
    );
  if (['Concluída', 'Não compareceu', 'Recusada', 'Cancelada'].includes(a.status))
    throw Error('Esta inscrição já foi concluída ou arquivada.');
  const trial = structuredClone(db),
    row = trial.workshops.find((w) => w.id === a.id),
    old = trial.workshop_sessions.find((s) => s.id === row.session_id);
  if (old) {
    old.students = (old.students || []).filter((id) => id !== row.id);
    old.courses = [
      ...new Set(
        old.students.map((id) => trial.workshops.find((w) => w.id === id)?.course).filter(Boolean),
      ),
    ];
    old.course = old.courses.length > 1 ? 'Várias técnicas' : old.courses[0] || old.course;
    if (!old.students.length) old.status = 'Cancelada';
  }
  row.history ||= [];
  row.history.push({
    course: row.course,
    session_id: row.session_id,
    date: old?.date,
    changed_by: u.id,
    changed_at: now,
  });
  row.course = course;
  row.session_id = null;
  row.status = 'Aceite · aguarda turma';
  row.dates = [...new Set([date, ...(row.dates || [])])];
  const vacant = trial.workshop_sessions.find(
    (s) => s.date === date && s.status === 'Cancelada' && !s.students.length,
  );
  if (vacant) vacant.status = 'Confirmada';
  await engineFor(trial).api('workshops/' + row.id + '/assign', 'POST', { date });
  const notice = trial.notifications
    .filter((n) => n.user_id === row.user_id && n.kind === 'Workshop confirmado')
    .at(-1);
  if (notice) notice.kind = 'Workshop atualizado';
  Object.assign(db, trial);
  return { ok: true, date, course };
}
