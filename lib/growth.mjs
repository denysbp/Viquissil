import { weeklySchedule } from './work-profile.mjs';
import { capacityFree, defaultSchedule } from './capacity.mjs';
export const localDate = (date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
export const minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const timeOK = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
// Public requests stay open even when a professional still needs to be assigned.
export function requestTimes(date, duration, at = new Date()) {
  if (!Number.isFinite(duration) || duration <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const day = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return [];
  const today = localDate(at);
  if (date < today) return [];
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(at);
  const times = [];
  for (let start = 8 * 60; start + duration <= 22 * 60; start += 30) {
    const time = String(Math.floor(start / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0');
    if (date !== today || time > clock) times.push(time);
  }
  return times;
}
export function validateSchedule(d) {
  if (d.periods !== undefined) {
    const schedule = weeklySchedule(d.periods, d);
    const daysOff = d.daysOff || [];
    if (
      !Array.isArray(daysOff) ||
      daysOff.length > 100 ||
      daysOff.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x) || !Number.isFinite(Date.parse(x)))
    )
      throw Error('Verifique os dias de ausência.');
    const fallbackMinutes = Number(d.fallbackMinutes ?? 120);
    if (!Number.isInteger(fallbackMinutes) || fallbackMinutes < 0 || fallbackMinutes > 720)
      throw Error('Indique uma duração entre 0 e 720 minutos.');
    return { ...schedule, daysOff, instant: d.instant === true, fallbackMinutes };
  }
  if (
    !Array.isArray(d.weekdays) ||
    d.weekdays.some((x) => !Number.isInteger(x) || x < 0 || x > 6) ||
    !d.weekdays.length
  )
    throw Error('Escolha pelo menos um dia da semana.');
  if (!timeOK(d.start) || !timeOK(d.end) || minute(d.start) >= minute(d.end))
    throw Error('Indique um horário de início e fim válido.');
  if (d.breakStart || d.breakEnd)
    if (
      !timeOK(d.breakStart) ||
      !timeOK(d.breakEnd) ||
      minute(d.breakStart) >= minute(d.breakEnd) ||
      minute(d.breakStart) < minute(d.start) ||
      minute(d.breakEnd) > minute(d.end)
    )
      throw Error('A pausa tem de estar dentro do horário de trabalho.');
  const daysOff = Array.isArray(d.daysOff) ? d.daysOff : [];
  if (
    daysOff.length > 100 ||
    daysOff.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x) || !Number.isFinite(Date.parse(x)))
  )
    throw Error('Verifique os dias de ausência.');
  const fallbackMinutes = Number(d.fallbackMinutes || 0);
  if (!Number.isInteger(fallbackMinutes) || fallbackMinutes < 0 || fallbackMinutes > 720)
    throw Error('Indique uma duração entre 0 e 720 minutos.');
  return {
    fallbackMinutes,
    instant: d.instant === true,
    weekdays: [...new Set(d.weekdays)],
    start: d.start,
    end: d.end,
    breakStart: d.breakStart || '',
    breakEnd: d.breakEnd || '',
    daysOff,
  };
}
export function slotFree(db, p, b, at = new Date()) {
  if (
    db.workshop_sessions?.some(
      (s) =>
        !s._trash &&
        s.mentor_id === p.user_id &&
        s.date === b.date &&
        ['Confirmada', 'Proposta'].includes(s.status),
    )
  )
    return false;
  const a = p.schedule || defaultSchedule();
  if (
    !capacityFree(db, p, b) ||
    !p.active ||
    p.available === 0 ||
    a.instant === false ||
    !Number.isFinite(b.duration) ||
    b.duration <= 0 ||
    !timeOK(b.time) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(b.date)
  )
    return false;
  if (
    b.date < localDate(at) ||
    (b.date === localDate(at) &&
      b.time <=
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/Lisbon',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(at))
  )
    return false;
  const start = minute(b.time),
    end = start + b.duration,
    day = new Date(b.date + 'T12:00:00Z').getUTCDay();
  if (
    !a.weekdays.includes(day) ||
    a.daysOff.includes(b.date) ||
    start < minute(a.start) ||
    end > minute(a.end)
  )
    return false;
  if (a.breakStart && start < minute(a.breakEnd) && end > minute(a.breakStart)) return false;
  if (
    (b.preferred_professional_id && b.preferred_professional_id !== p.user_id) ||
    b.excluded_professional_id === p.user_id
  )
    return false;
  const zones = JSON.parse(p.zones || '[]');
  if (
    !zones.includes(b.city) &&
    !zones.includes('Todo o Portugal') &&
    !(b.city === 'Margem Sul' && zones.includes('Setúbal'))
  )
    return false;
  const category = db.categories.find((c) => c.id === b.category_id)?.name;
  if (!JSON.parse(p.skills || '[]').includes(category)) return false;
  return !db.bookings.some(
    (x) =>
      x.id !== b.id &&
      x.professional_id === p.user_id &&
      x.date === b.date &&
      ['confirmed', 'awaiting_payment'].includes(x.status) &&
      (!x.duration || (start < minute(x.time) + x.duration && end > minute(x.time))),
  );
}
export function availableSlots(db, b, at = new Date()) {
  const slots = [];
  for (const p of db.professionals.filter(
    (p) => p.active && p.available !== 0 && p.schedule?.instant !== false,
  ))
    for (
      let n = minute((p.schedule || defaultSchedule()).start);
      n + (b.duration || (p.schedule || defaultSchedule()).fallbackMinutes || 1441) <=
      minute((p.schedule || defaultSchedule()).end);
      n += 30
    ) {
      const time =
        String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
      if (
        slotFree(
          db,
          p,
          { ...b, time, duration: b.duration || (p.schedule || defaultSchedule()).fallbackMinutes },
          at,
        )
      )
        slots.push({
          professional_id: p.user_id,
          name: db.users.find((u) => u.id === p.user_id)?.name || 'Profissional',
          time,
        });
    }
  return slots.sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name));
}
export function enqueueReminders(db, at = new Date()) {
  db.reminder_runs ||= [];
  const today = localDate(at),
    tomorrow = localDate(new Date(Date.parse(today + 'T12:00:00Z') + 86400000));
  let count = 0;
  for (const b of db.bookings.filter(
    (b) =>
      !b._trash &&
      b.status === 'confirmed' &&
      b.payment_status === 'confirmed' &&
      b.date === tomorrow,
  )) {
    const key = [b.id, b.date, b.time, b.professional_id].join(':');
    if (db.reminder_runs.some((x) => x.key === key)) continue;
    const message =
      'A sua marcação é amanhã, ' +
      b.date +
      ' às ' +
      b.time +
      '. Consulte os detalhes no seu painel Viquissil.';
    for (const user_id of new Set([b.client_id, b.professional_id].filter(Boolean)))
      db.notifications.push({
        id: Math.max(0, ...db.notifications.map((n) => n.id)) + 1,
        user_id,
        kind: 'Lembrete · amanhã',
        message,
        booking_id: b.id,
        read: 0,
        created: at.toISOString(),
      });
    db.reminder_runs.push({ key, booking_id: b.id, created: at.toISOString(), channel: 'painel' });
    count++;
  }
  return { created: count, date: today, channel: 'painel', external_delivery: false };
}
export function growthAction(db, u, path, d) {
  const admin = u.role === 'admin',
    marketer = admin || u.role === 'staff';
  const fail = (m) => {
    throw Error(m);
  };
  if (path === 'inventory/item') {
    if (!admin) fail('Apenas a direção pode gerir o inventário.');
    db.inventory ||= [];
    db.stock_movements ||= [];
    const name = String(d.name || '').trim(),
      unit = String(d.unit || 'unidades').trim();
    if (
      !name ||
      name.length > 150 ||
      !unit ||
      unit.length > 30 ||
      !Number.isFinite(Number(d.minimum)) ||
      Number(d.minimum) < 0 ||
      !Number.isInteger(Number(d.cost)) ||
      Number(d.cost) < 0
    )
      fail('Verifique o nome, unidade, stock mínimo e custo.');
    let item = d.id ? db.inventory.find((x) => x.id === Number(d.id)) : null;
    if (d.id && !item) fail('Produto não encontrado.');
    if (!item) {
      item = { id: Math.max(0, ...db.inventory.map((x) => x.id)) + 1, quantity: 0 };
      db.inventory.push(item);
    }
    Object.assign(item, { name, unit, minimum: Number(d.minimum), cost: Number(d.cost) });
    return { ok: true, id: item.id };
  }
  if (path === 'inventory/movement') {
    if (!admin) fail('Apenas a direção pode gerir o inventário.');
    const item = db.inventory?.find((x) => x.id === Number(d.id)),
      quantity = Number(d.quantity),
      reason = String(d.reason || '').trim();
    if (
      !item ||
      !['in', 'out', 'adjust'].includes(d.kind) ||
      !Number.isFinite(quantity) ||
      quantity < 0 ||
      (d.kind !== 'adjust' && quantity === 0) ||
      quantity > 1000000 ||
      !reason ||
      reason.length > 300
    )
      fail('Indique um produto, quantidade e motivo válidos.');
    const next =
      d.kind === 'adjust' ? quantity : item.quantity + (d.kind === 'in' ? quantity : -quantity);
    if (next < 0) fail('Não existe stock suficiente.');
    const delta = next - item.quantity;
    item.quantity = Math.round(next * 1000) / 1000;
    db.stock_movements ||= [];
    db.stock_movements.push({
      id: Math.max(0, ...db.stock_movements.map((x) => x.id)) + 1,
      item_id: item.id,
      kind: d.kind,
      quantity,
      delta,
      reason,
      user_id: u.id,
      created: new Date().toISOString(),
    });
    return { ok: true };
  }
  if (path === 'campaigns') {
    if (!marketer) fail('Sem acesso ao marketing.');
    db.campaigns ||= [];
    const title = String(d.title || '').trim(),
      text = String(d.text || '').trim();
    if (
      !title ||
      title.length > 150 ||
      !text ||
      text.length > 3000 ||
      !['Todas', 'Novas clientes', 'Clientes habituais', 'Sem visita há 60 dias'].includes(
        d.segment,
      ) ||
      !['Instagram', 'TikTok', 'Facebook', 'YouTube'].includes(d.channel) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
      !Number.isFinite(Date.parse(d.date))
    )
      fail('Preencha a campanha, público, canal e data.');
    db.campaigns.push({
      id: Math.max(0, ...db.campaigns.map((x) => x.id)) + 1,
      title,
      text,
      segment: d.segment,
      channel: d.channel,
      date: d.date,
      status: 'Rascunho',
      user_id: u.id,
      created: new Date().toISOString(),
    });
    return { ok: true };
  }
  if (/^campaigns\/\d+$/.test(path)) {
    if (!marketer) fail('Sem acesso ao marketing.');
    const c = db.campaigns?.find((c) => c.id === Number(path.split('/')[1]));
    if (!c || !['Rascunho', 'Publicada', 'Arquivada'].includes(d.status))
      fail('Campanha inválida.');
    c.status = d.status;
    return { ok: true };
  }
  return null;
}

