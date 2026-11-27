import { normalizePhone } from './validation.mjs';
const confirmed = (record) => !record._trash && ['confirmed', 'completed'].includes(record.status);
function clientKey(db, record) {
  const person = db.users.find((u) => u.id === (record.client_id ?? record.user_id));
  const phone = normalizePhone(record.vip_phone || record.phone || person?.phone || '');
  return phone ? 'phone:' + phone : person ? 'user:' + person.id : 'record:' + record.id;
}
export function contactVersion(db, b) {
  const pro = db.professionals.find(p => p.user_id === b.professional_id);
  const person = db.users.find(u => u.id === b.professional_id);
  const client = db.users.find(u => u.id === b.client_id);
  return JSON.stringify([b.date, b.time, b.professional_id, person?.phone, client?.phone, b.location_type || b.service_config?.location_type, b.address, pro?.studio_address, b.remaining_due, b.total]);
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
        Number(db.settings?.commission ?? 10)) /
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
    community_turnover: summarize(regular.filter(b => b.status === 'completed'), b => b.total).total,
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
    (path === 'interviews/review' || path === 'practical/recommend' || /^applications\/\d+$/.test(path) ||
      /^professionals\/\d+$/.test(path) ||
      path === 'workshops/professional' ||
      path === 'panel-access')
  )
    throw Error('Só a direção pode aprovar profissionais.');
}
export function businessAction(db, user, path, method, data) {
  if (path === 'professional/studio-address') {
    const professional = db.professionals.find(p => p.user_id === (user.role === 'admin' ? Number(data.professional_id) : user.id) && p.active && !p._trash);
    if (method !== 'POST' || !professional || typeof data.address !== 'string' || data.address.trim().length > 500)
      throw Error('Morada de atendimento inválida.');
    professional.studio_address = data.address.trim();
    return { ok: true };
  }
  const contact = /^bookings\/(\d+)\/client-contact$/.exec(path);
  if (contact) {
    if (user.role !== 'admin' || method !== 'POST') throw Error('Só a direção pode registar envios.');
    const b = db.bookings.find(row => row.id === Number(contact[1]) && !row._trash);
    if (!b || b.status !== 'confirmed' || !b.professional_id || !['confirmation', 'reminder'].includes(data.kind) || typeof data.sent !== 'boolean')
      throw Error('Confirme os dados da marcação.');
    const key = contactVersion(db, b);
    if (key !== data.version) throw Error('A marcação mudou. Reabra a mensagem.');
    b.client_contact ||= {};
    if (data.sent) b.client_contact[data.kind] = key;
    else delete b.client_contact[data.kind];
    return { ok: true };
  }
  if (['vip/custom-bookings', 'vip/bookings', 'vip/invitations'].includes(path))
    throw Error('Os atendimentos particulares da Iliana estão encerrados.');
  if (path !== 'approval-permissions') return null;
  if (user.role !== 'admin' || method !== 'POST')
    throw Error('Só a direção pode fazer esta alteração.');
  const now = new Date().toISOString(),
    next = (table) =>
      Math.max(db._reservedIds?.[table] || 0, ...(db[table] || []).map((r) => r.id || 0)) + 1;
  const target = db.users.find(
    (u) => u.id === Number(data.user_id) && !u._trash && u.role !== 'admin',
  );
  if (!target || typeof data.bookings !== 'boolean' || typeof data.professionals !== 'boolean')
    throw Error('Escolha uma conta e permissões válidas.');
  target.approve_bookings = data.bookings;
  target.approve_professionals = false;
  db.audit.push({
    id: next('audit'),
    user_id: user.id,
    target_id: target.id,
    action: 'approval-permissions',
    bookings: data.bookings,
    professionals: false,
    created: now,
  });
  return { ok: true };
}
