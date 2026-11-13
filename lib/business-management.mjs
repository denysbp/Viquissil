import { normalizePhone } from './validation.mjs';
import { ilianaBusy } from './catalogue.mjs';
const confirmed = (record) => !record._trash && ['confirmed', 'completed'].includes(record.status);
function clientKey(db, record) {
  const person = db.users.find((u) => u.id === (record.client_id ?? record.user_id));
  const phone = normalizePhone(record.vip_phone || record.phone || person?.phone || '');
  return phone ? 'phone:' + phone : person ? 'user:' + person.id : 'record:' + record.id;
}
export function businessSummary(db) {
  const bookings = (db.bookings || []).filter(confirmed);
  const regular = bookings.filter((b) => !b.vip && b.professional_id !== 1),
    iliana = bookings.filter((b) => b.vip || b.professional_id === 1);
  const workshops = (db.workshops || []).filter(
    (w) =>
      !w._trash &&
      ['Confirmada', 'Concluída'].includes(w.status) &&
      (db.workshop_sessions || []).some(
        (s) =>
          !s._trash &&
          ['Confirmada', 'Concluída'].includes(s.status) &&
          (s.id === w.session_id || (!w.session_id && (s.students || []).includes(w.id))),
      ),
  );
  const summarize = (rows, value) => ({
    count: rows.length,
    clients: new Set(rows.map((row) => clientKey(db, row))).size,
    total: rows.reduce((sum, row) => sum + Number(value(row) || 0), 0),
  });
  const commission = (row) =>
    row.commission ??
    Math.round(
      (Number(row.service_total ?? Number(row.total || 0) - Number(row.material_total || 0)) *
        Number(db.settings?.commission ?? 20)) /
        100,
    );
  const services = summarize(regular, commission),
    privateServices = summarize(iliana, (row) => row.total),
    training = summarize(
      workshops.filter((row) => Number(row.price) > 0),
      (row) => row.price,
    );
  const confirmedClients = new Set(bookings.map((b) => clientKey(db, b)));
  const clients = db.users
    .filter((u) => !u._trash && confirmedClients.has(clientKey(db, { client_id: u.id })))
    .map((u) => u.id);
  const clientZones = Object.fromEntries(
    ['Lisboa', 'Margem Sul'].map((zone) => [
      zone,
      new Set(
        bookings
          .filter((b) => b.city === zone || (zone === 'Margem Sul' && b.city === 'Setúbal'))
          .map((b) => clientKey(db, b)),
      ).size,
    ]),
  );
  const professionals = (db.professionals || []).filter(
    (p) =>
      !p._trash &&
      p.active &&
      db.users.some((u) => u.id === p.user_id && !u._trash && u.active !== 0),
  );
  return {
    clients: confirmedClients.size,
    client_ids: clients,
    client_zones: clientZones,
    professional_ids: professionals.map((p) => p.user_id),
    professionals: professionals.length,
    zones: 2,
    workshops: workshops.length,
    services,
    training,
    iliana: privateServices,
    refunds: (db.finance || [])
      .filter((r) => !r._trash)
      .reduce((sum, r) => sum + Number(r.outgoing || 0), 0),
    balance: services.total + training.total + privateServices.total,
  };
}
export function checkApprovalPermission(user, path, method) {
  if (method === 'GET' || user.role === 'admin') return;
  if (
    user.approve_bookings === false &&
    /^bookings\/\d+\/(accept|confirm_payment|confirm_booking|reject_payment|answer_time)$/.test(
      path,
    )
  )
    throw Error('A direção retirou a permissão para aprovar marcações.');
  if (
    user.approve_professionals === false &&
    (/^applications\/\d+$/.test(path) ||
      /^professionals\/\d+$/.test(path) ||
      path === 'workshops/professional' ||
      path === 'panel-access')
  )
    throw Error('A direção retirou a permissão para aprovar profissionais.');
}
export function businessAction(db, user, path, method, data) {
  if (!['approval-permissions', 'vip/custom-bookings'].includes(path)) return null;
  if (user.role !== 'admin' || method !== 'POST')
    throw Error('Só a direção pode fazer esta alteração.');
  const now = new Date().toISOString(),
    next = (table) =>
      Math.max(db._reservedIds?.[table] || 0, ...(db[table] || []).map((r) => r.id || 0)) + 1;
  if (path === 'approval-permissions') {
    const target = db.users.find(
      (u) => u.id === Number(data.user_id) && !u._trash && u.role !== 'admin',
    );
    if (!target || typeof data.bookings !== 'boolean' || typeof data.professionals !== 'boolean')
      throw Error('Escolha uma conta e permissões válidas.');
    target.approve_bookings = data.bookings;
    target.approve_professionals = data.professionals;
    db.audit.push({
      id: next('audit'),
      user_id: user.id,
      target_id: target.id,
      action: 'approval-permissions',
      bookings: data.bookings,
      professionals: data.professionals,
      created: now,
    });
    return { ok: true };
  }
  if (!/^[a-f0-9-]{36}$/.test(data.request_id || ''))
    throw Error('Reabra o formulário para continuar.');
  const existing = db.bookings.find((b) => b.manual_request_id === data.request_id);
  if (existing) {
    if (existing._trash) throw Error('Esta marcação já foi eliminada.');
    return { id: existing.id };
  }
  const name = String(data.name || '').trim(),
    phone = normalizePhone(data.phone),
    email = String(data.email || '')
      .trim()
      .toLowerCase(),
    title = String(data.service || '').trim(),
    total = Number(data.total),
    duration = Number(data.duration),
    date = String(data.date || ''),
    time = String(data.time || ''),
    address = String(data.address || '').trim(),
    city = String(data.city || '');
  if (
    name.length < 2 ||
    name.length > 200 ||
    !phone ||
    !title ||
    title.length > 200 ||
    !address ||
    address.length > 500 ||
    !city ||
    city.length > 100 ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    throw Error('Preencha o serviço, nome, telefone e local do atendimento.');
  if (
    !Number.isInteger(total) ||
    total < 0 ||
    total > 10000000 ||
    !Number.isInteger(duration) ||
    duration < 15 ||
    duration > 720
  )
    throw Error('Indique preço e duração válidos.');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date + 'T12:00Z')) ||
    new Date(date + 'T12:00Z').toISOString().slice(0, 10) !== date ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    Date.parse(date + 'T' + time + ':00Z') < Date.now() ||
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + duration > 1440
  )
    throw Error('Escolha data e hora futuras e um atendimento que termine no mesmo dia.');
  if (ilianaBusy(db, date, null, time, duration))
    throw Error('Já existe um compromisso da Iliana nesse horário.');
  const category_id = Number(data.category_id);
  if (!db.categories.some((c) => c.id === category_id)) throw Error('Escolha a área do serviço.');
  const client = email
    ? db.users.find((u) => !u._trash && u.role !== 'admin' && u.email?.toLowerCase() === email)
    : null;
  const row = {
    id: next('bookings'),
    manual_request_id: data.request_id,
    manual_custom: true,
    custom_service: title,
    client_id: client?.id || null,
    vip: true,
    vip_name: name,
    vip_phone: phone,
    vip_email: email,
    category_id,
    professional_id: 1,
    date,
    time,
    duration,
    address,
    city,
    total,
    service_total: total,
    material_total: 0,
    upfront_total: total,
    remaining_due: 0,
    commission: total,
    payment_policy: 'full',
    payment_recipient: 'Iliana',
    payment_status: 'pending',
    status: data.confirmed === true ? 'confirmed' : 'awaiting_payment',
    options: JSON.stringify([title, String(data.notes || '').slice(0, 2000)].filter(Boolean)),
    service_config: { manual_custom: true },
    created: now,
    confirmed_by: data.confirmed === true ? user.id : null,
    confirmed_at: data.confirmed === true ? now : null,
    expires: null,
  };
  db.bookings.push(row);
  db.audit.push({
    id: next('audit'),
    user_id: user.id,
    action: 'booking.custom',
    record_id: row.id,
    created: now,
  });
  return { id: row.id };
}
