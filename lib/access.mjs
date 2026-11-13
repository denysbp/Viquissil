import { M } from './materials.mjs';
const roles = ['professional', 'mentor', 'coordinator', 'staff'];
export function rolesFor(u) {
  return roles.filter(
    (r) =>
      r === u.role ||
      (r === 'professional' && u.professional_enabled === true) ||
      (r === 'mentor' && u.mentor_enabled === true) ||
      (r === 'coordinator' && u.coordinator_enabled === true) ||
      (r === 'staff' && u.marketing_enabled === true),
  );
}
export const hasRole = (u, r) => u?.role === 'admin' || rolesFor(u || {}).includes(r);
function applyRoles(db, target, chosen, d, by) {
  target.professional_enabled = chosen.includes('professional');
  target.mentor_enabled = chosen.includes('mentor');
  target.coordinator_enabled = chosen.includes('coordinator');
  target.marketing_enabled = chosen.includes('staff');
  target.role = roles.find((r) => chosen.includes(r)) || 'client';
  if (chosen.includes('professional')) {
    let p = db.professionals.find((p) => p.user_id === target.id);
    if (!p) {
      p = {
        id: target.id,
        user_id: target.id,
        active: 1,
        available: 1,
        zones: '["Lisboa","Margem Sul"]',
        skills: '[]',
        rating: 0,
      };
      db.professionals.push(p);
    }
    if (d.manualApproval) {
      if (!p.active) p.available = 1;
      p.active = 1;
    }
    if (d.skills !== undefined)
      p.skills = JSON.stringify([...new Set(d.skills.map(M.canonicalSkill))]);
    if (d.zones !== undefined) p.zones = JSON.stringify(d.zones);
    if (d.manualApproval) {
      p.direct_authorized_by = by;
      p.direct_authorized_at = new Date().toISOString();
    }
  } else {
    const p = db.professionals.find((p) => p.user_id === target.id);
    if (p) {
      p.active = 0;
      p.available = 0;
    }
  }
  target.access_updated_at = new Date().toISOString();
  target.access_updated_by = by;
}
export function accessAction(db, u, path, d) {
  const old = {
    'team-access': 'coordinator',
    'mentor-access': 'mentor',
    'marketing-access': 'staff',
  };
  if (path !== 'panel-access' && !old[path]) return null;
  if (u.role !== 'admin') throw Error('Só a direção pode atribuir acessos.');
  const email = String(d.email || '')
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === u.email?.toLowerCase())
    throw Error('Indique um e-mail válido de outra pessoa.');
  let target = db.users.find((x) => x.email?.toLowerCase() === email);
  if (target?._trash || target?.role === 'admin')
    throw Error('Esta conta não pode ser alterada aqui.');
  const selected =
    path === 'panel-access'
      ? d.roles
      : [
          ...new Set([
            ...(target ? rolesFor(target) : []).filter((r) => r !== old[path]),
            ...(d.grant === true ? [old[path]] : []),
          ]),
        ];
  if (
    !Array.isArray(selected) ||
    selected.some((r) => !roles.includes(r)) ||
    new Set(selected).size !== selected.length
  )
    throw Error('Escolha os painéis a autorizar.');
  if (
    d.skills !== undefined &&
    (!Array.isArray(d.skills) ||
      d.skills.some(
        (s) =>
          ![
            M.combined,
            'Unhas',
            'Cílios',
            'Locs',
            'Sobrancelhas',
            'Tissagem',
            'Penteado elaborado',
            'Tranças de homem',
            'Corridas / viradas com postiço',
          ].includes(M.canonicalSkill(s)),
      ))
  )
    throw Error('Especialidades inválidas.');
  if (
    d.zones !== undefined &&
    (!Array.isArray(d.zones) ||
      !d.zones.length ||
      d.zones.some((z) => !['Lisboa', 'Margem Sul'].includes(z)))
  )
    throw Error('Zonas inválidas.');
  if (!target) {
    if (!selected.length) throw Error('Escolha pelo menos um painel.');
    target = {
      id: Math.max(1, ...db.users.map((x) => x.id)) + 1,
      identity_id: null,
      email,
      name: email.split('@')[0],
      role: 'client',
      active: 1,
      invited: true,
      created: new Date().toISOString(),
      phone: '',
      city: '',
      address: '',
    };
    db.users.push(target);
  }
  applyRoles(db, target, selected, { ...d, manualApproval: path === 'panel-access' }, u.id);
  db.audit.push({
    id: Math.max(0, ...db.audit.map((x) => x.id)) + 1,
    user_id: u.id,
    action: 'panel-access',
    target_id: target.id,
    roles: selected,
    created: new Date().toISOString(),
  });
  return { ok: true, pending: !target.identity_id };
}
