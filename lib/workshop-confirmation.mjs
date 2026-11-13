import { VQWorkshop } from './rules.mjs';
// Try the participant's own preferences, without changing anything on failed attempts.
export async function confirmAvailableWorkshop(db, user, id, data, engineFor, at = new Date()) {
  if (user.role !== 'admin') throw Error('Só a direção pode confirmar workshops.');
  const application = db.workshops.find((a) => a.id === Number(id) && !a._trash);
  if (!application) throw Error('Inscrição não encontrada.');
  if (application.status === 'Confirmada' && application.session_id) {
    const session = db.workshop_sessions.find((s) => s.id === application.session_id);
    return {
      ok: true,
      already_confirmed: true,
      date: session?.date,
      start: '08:00',
      end: '18:00',
      session_id: session?.id,
    };
  }
  if (!['Recebida', 'Aceite · aguarda turma'].includes(application.status))
    throw Error('Esta inscrição não está disponível para confirmação.');
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  const candidates = [...new Set(application.dates || [])];
  if (application.days?.length)
    for (let i = 0; i < 90; i++) {
      const day = new Date(today + 'T12:00Z');
      day.setUTCDate(day.getUTCDate() + i);
      const date = day.toISOString().slice(0, 10);
      if (
        VQWorkshop.bookable(date) &&
        VQWorkshop.available(application, date) &&
        !candidates.includes(date)
      )
        candidates.push(date);
    }
  const errors = [];
  for (let i = 0; i < candidates.length; i++) {
    const date = candidates[i];
    if (!VQWorkshop.bookable(date) || date < today || (date === today && hour >= '08:00')) continue;
    const trial = structuredClone(db),
      engine = engineFor(trial);
    try {
      if (application.status === 'Recebida')
        await engine.api('workshops/' + id + '/accept', 'POST', { note: data.note || '' });
      await engine.api('workshops/' + id + '/assign', 'POST', { date });
      const saved = trial.workshops.find((a) => a.id === Number(id));
      saved.automatic_preference_confirmation = true;
      saved.confirmed_preference = i + 1;
      saved.decision_note = String(data.note || saved.decision_note || '').slice(0, 2000);
      Object.assign(db, trial);
      return {
        ok: true,
        date,
        start: '08:00',
        end: '18:00',
        preference_index: i + 1,
        session_id: saved.session_id,
      };
    } catch (error) {
      errors.push({ date, reason: error.message });
    }
  }
  const error = new Error(
    errors.length
      ? 'Não há vaga nas disponibilidades indicadas. A inscrição continua por confirmar. Peça outras datas à candidata.'
      : 'Não há datas futuras disponíveis indicadas pela candidata. Peça-lhe novas disponibilidades.',
  );
  error.status = 409;
  throw error;
}
