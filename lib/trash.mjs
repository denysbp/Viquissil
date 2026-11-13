const tables = [
  'bookings',
  'applications',
  'workshops',
  'workshop_sessions',
  'professionals',
  'messages',
  'reviews',
  'notifications',
  'issues',
  'service_quotes',
  'finance',
  'mentor_earnings',
];
export function trashAction(db, u, path, method, d = {}) {
  if (!path.startsWith('trash')) return null;
  const fail = (m) => {
    throw Error(m);
  };
  const admin = u.role === 'admin',
    assistant = u.role === 'coordinator' || u.coordinator_enabled === true,
    mentor = u.role === 'mentor' || u.mentor_enabled === true;
  if (!admin && !assistant && !mentor) fail('Sem permissão para eliminar registos.');
  db.trash ||= [];
  if (path === 'trash' && method === 'GET') {
    if (!admin) fail('Só a direção pode consultar o histórico.');
    return { items: db.trash };
  }
  if (method !== 'POST') fail('Método inválido.');
  if (path === 'trash/restore') {
    if (!admin) fail('Só a direção pode restaurar.');
    const entry = db.trash.find((t) => t.id === Number(d.id) && !t.restored_at);
    if (!entry) fail('Registo indisponível.');
    // Restored appointments always return to management for a fresh availability check.
    for (const table of tables)
      for (const row of db[table] || [])
        if (row._trash === entry.id) {
          delete row._trash;
          if (table === 'bookings' && row.status === 'confirmed') {
            row.status = 'pending';
            row.professional_id = null;
            row.slot_professional_id = null;
            row.expires = null;
          }
          if (table === 'professionals') {
            row.active = 0;
            row.available = 0;
          }
          if (table === 'applications' && row.status === 'Integrada') row.status = 'Em análise';
        }
    for (const user of db.users)
      if (user._trash === entry.id) {
        delete user._trash;
        user.active = entry.user_active ?? 1;
      }
    entry.restored_at = new Date().toISOString();
    entry.restored_by = u.id;
    return { ok: true };
  }
  if (path !== 'trash/delete') fail('Operação inválida.');
  const kind = d.kind,
    id = Number(d.id),
    allowed = ['bookings', 'applications', 'workshops', 'workshop_sessions', 'users'];
  if (!allowed.includes(kind) || !Number.isInteger(id)) fail('Registo inválido.');
  const target = db[kind]?.find((r) => r.id === id && !r._trash);
  if (!target) fail('Registo não encontrado.');
  if (
    kind === 'users' &&
    (target.id === 1 ||
      target.role === 'admin' ||
      (!admin && !['client', 'professional'].includes(target.role)))
  )
    fail('Este acesso só pode ser gerido pela direção.');
  if (!admin && kind === 'bookings' && target.vip) fail('Marcação privada da direção.');
  if (mentor && !admin && !assistant) {
    const own = db.workshop_sessions.filter((s) => !s._trash && s.mentor_id === u.id);
    if (
      kind === 'workshop_sessions'
        ? !own.some((s) => s.id === id)
        : kind === 'workshops'
          ? !own.some((s) => s.students.includes(id))
          : true
    )
      fail('Só pode eliminar inscrições ou turmas atribuídas a si.');
  }
  const batch = Math.max(0, ...db.trash.map((t) => t.id)) + 1,
    stamp = new Date().toISOString();
  const entry = {
    id: batch,
    kind,
    record_id: id,
    label: target.name || target.course || 'Pedido #' + id,
    deleted_by: u.id,
    deleted_name: u.name,
    deleted_at: stamp,
  };
  db.trash.push(entry);
  const mark = (table, pred) => {
    for (const r of db[table] || []) if (!r._trash && pred(r)) r._trash = batch;
  };
  mark(kind, (r) => r.id === id);
  if (kind === 'users') {
    entry.user_active = target.active;
    target.active = 0;
    mark('professionals', (r) => r.user_id === id);
    mark('applications', (r) => r.user_id === id);
    mark('bookings', (r) => r.client_id === id || r.professional_id === id);
    mark('workshops', (r) => r.user_id === id);
    mark('service_quotes', (r) => r.user_id === id);
  }
  if (kind === 'applications') {
    mark('professionals', (r) => r.user_id === target.user_id);
    mark('bookings', (r) => r.professional_id === target.user_id);
  }
  if (kind === 'workshop_sessions') mark('workshops', (r) => target.students.includes(r.id));
  const bids = new Set((db.bookings || []).filter((r) => r._trash === batch).map((r) => r.id));
  for (const t of ['messages', 'reviews', 'notifications', 'issues', 'finance'])
    mark(t, (r) => bids.has(r.booking_id));
  return { ok: true };
}
// Keep tombstones in storage, but exclude them from all ordinary reads and operations.
export function hideTrashed(db) {
  const hidden = {},
    students = {};
  db._reservedIds = {};
  for (const t of tables) {
    if (!Array.isArray(db[t])) continue;
    db._reservedIds[t] = Math.max(0, ...db[t].map((r) => r.id || 0));
    hidden[t] = db[t].filter((r) => r._trash);
    db[t] = db[t].filter((r) => !r._trash);
  }
  const active = new Set((db.workshops || []).map((r) => r.id));
  for (const s of db.workshop_sessions || []) {
    students[s.id] = s.students.filter((id) => !active.has(id));
    s.students = s.students.filter((id) => active.has(id));
  }
  return () => {
    for (const s of db.workshop_sessions || [])
      s.students = [...new Set([...s.students, ...(students[s.id] || [])])];
    for (const t of tables) if (hidden[t]) db[t].push(...hidden[t]);
    delete db._reservedIds;
  };
}
