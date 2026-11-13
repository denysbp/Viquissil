import { rolesFor } from './access.mjs';
export const isMentor = (u) => u?.role === 'mentor' || u?.mentor_enabled === true;
import { M } from './materials.mjs';
export const guideVersion = M.version;
const hygiene = [
  'Produtos de limpeza das mãos e da superfície de trabalho',
  'Materiais limpos e adequados ao serviço',
  'Toalha / proteção da cliente',
  'Saco para resíduos',
];
const list = (items) => [...hygiene, ...items];
export const serviceGuides = {
  1: {
    info: 'Trança ou twist com postiço, e combinações com corridas / viradas. A técnica, a espessura, o comprimento e os extras determinam o tempo e o preço. Combine previamente o postiço e a preparação do cabelo.',
    materials: list([
      'Pente de cauda e pente para desembaraçar',
      'Molas para separar o cabelo',
      'Postiço do tipo e cor combinados, quando incluído',
      'Escova para acabamento',
      'Produto de acabamento adequado ao cabelo',
      'Tesoura própria para o material',
    ]),
  },
  2: {
    info: 'Manicure ou pedicure, com ou sem alongamento, manutenção ou remoção. Confirme as condições das unhas e os detalhes escolhidos antes de começar.',
    materials: list([
      'Limas e buffers adequados',
      'Utensílios de preparação higienizados',
      'Produtos de preparação compatíveis com o sistema usado',
      'Base, gel e acabamento / cor escolhida',
      'Cabine compatível com os produtos',
      'Instrumentos e produtos de remoção adequados',
      'Formas ou tips, quando há alongamento',
      'Material para nail art, se solicitado',
    ]),
  },
  3: {
    info: 'Aplicação, manutenção ou remoção de cílios. Confirme a aplicação anterior e os cuidados e instruções do fabricante antes do serviço.',
    materials: list([
      'Pinças e escovas descartáveis',
      'Cílios do volume e comprimento combinados',
      'Adesivo dentro da validade e armazenado conforme o fabricante',
      'Proteções e material de isolamento',
      'Produtos de limpeza e remoção próprios para cílios',
      'Iluminação e apoio de trabalho adequados',
    ]),
  },
  4: {
    info: 'Manutenção de locs / rastas, com ou sem twist ou barrel. Confirme a quantidade e o comprimento. A opção de esticar o cabelo não se aplica a locs.',
    materials: list([
      'Pente e molas para divisão',
      'Ferramentas adequadas à técnica de manutenção combinada',
      'Produtos adequados às locs da cliente',
      'Elásticos / fixações adequados ao penteado',
      'Escova de acabamento',
    ]),
  },
  5: {
    info: 'Tranças e penteados de homem com cabelo natural. O tipo de cabelo, comprimento e número de corridas ajudam a planear a duração.',
    materials: list([
      'Pente de cauda e pente para desembaraçar',
      'Molas para divisão',
      'Escova de acabamento',
      'Produto de acabamento adequado ao cabelo',
      'Elásticos / fixações para o penteado',
    ]),
  },
  6: {
    info: 'Twist com postiço. Combine o tipo, cor, quantidade e comprimento do postiço. O preço é confirmado por orçamento.',
    materials: list([
      'Pente de cauda e pente para desembaraçar',
      'Molas para divisão',
      'Postiço combinado, quando incluído',
      'Produto de acabamento adequado',
      'Elásticos / fixações e tesoura própria para o material',
    ]),
  },
  7: {
    info: 'Corridas / viradas com postiço. Confirme o desenho e o número de tranças, o postiço e o comprimento antes de orçamentar.',
    materials: list([
      'Pente de cauda e pente para desembaraçar',
      'Molas para divisão',
      'Postiço combinado, quando incluído',
      'Escova e produto de acabamento adequados',
      'Elásticos / fixações',
    ]),
  },
  8: {
    info: 'Penteado simples. Combine previamente o resultado pretendido, os acessórios e a preparação do cabelo.',
    materials: list([
      'Pentes e escovas adequados ao penteado',
      'Molas de divisão, ganchos e elásticos',
      'Acessórios combinados com a cliente',
      'Produtos de acabamento adequados',
    ]),
  },
  9: {
    info: 'Aplicação de tissagem: 40 € com material da cliente. Com material Viquissil, acrescentam-se 30 € de material, pagos na totalidade com o sinal de 20% sobre a aplicação.',
    materials: list([
      'Pente de cauda e molas para divisão',
      'Tissagem do tipo e cor combinados',
      'Material específico do método de aplicação acordado',
      'Tesoura própria para o material',
      'Produtos e escova de acabamento adequados',
    ]),
  },
};
for (const id of [1, 6, 7]) serviceGuides[id].materials = M.lists.braids;
serviceGuides[2].materials = M.lists.nails;
serviceGuides[4].materials = M.lists.locs;
serviceGuides[5].materials = M.lists.men;
serviceGuides[8].materials = M.lists.styling;
serviceGuides[9].materials = M.lists.weave;
export function materialsReady(db, p) {
  const skills = JSON.parse(p.skills || '[]');
  const categories = db.categories.filter((c) => skills.includes(c.name) && serviceGuides[c.id]);
  return (
    categories.length > 0 &&
    categories.every(
      (c) => p.materials?.[c.id]?.version === guideVersion && p.materials[c.id].confirmed === true,
    )
  );
}
export function mentorView(db, u) {
  const sessions = db.workshop_sessions.filter((s) => s.mentor_id === u.id);
  const ids = sessions.flatMap((s) => s.students);
  return {
    user: { ...u, identity_id: undefined },
    panel_roles: rolesFor(u),
    material_rules: { version: M.version, lists: M.lists, titles: M.titles },
    service_guides: serviceGuides,
    demo: false,
    bookings: [],
    reviews: [],
    messages: [],
    notifications: db.notifications.filter((n) => n.user_id === u.id),
    catalog: db.categories,
    options: db.options,
    workshops: db.workshops
      .filter((a) => ids.includes(a.id))
      .map((a) => ({
        id: a.id,
        name: a.name,
        phone: a.phone,
        course: a.course,
        status: a.status,
        session_id: a.session_id,
      })),
    workshop_sessions: sessions,
    mentor_earnings: (db.mentor_earnings || []).filter((e) => e.mentor_id === u.id),
  };
}
export function careAction(db, u, path, d) {
  const fail = (m) => {
      throw Error(m);
    },
    admin = u.role === 'admin',
    now = () => new Date().toISOString();
  if (path === 'materials') {
    if (u.role !== 'professional') fail('Apenas a profissional pode confirmar o seu material.');
    const p = db.professionals.find((p) => p.user_id === u.id),
      c = db.categories.find((c) => c.id === Number(d.category_id)),
      g = serviceGuides[c?.id];
    if (!p || !g || !JSON.parse(p.skills || '[]').includes(c.name))
      fail('Escolha uma das suas especialidades.');
    if (
      !Array.isArray(d.items) ||
      g.materials.some((_, i) => !d.items.includes(i)) ||
      d.items.length !== g.materials.length ||
      new Set(d.items).size !== d.items.length
    )
      fail('Confirme todos os materiais básicos desta lista.');
    p.materials ||= {};
    p.materials[c.id] = { version: guideVersion, confirmed: true, confirmed_at: now() };
    return { ok: true };
  }
  if (path === 'mentor-access') {
    if (!admin) fail('Apenas a direção pode gerir a mentora.');
    const target = db.users.find(
      (x) =>
        x.email?.toLowerCase() ===
        String(d.email || '')
          .trim()
          .toLowerCase(),
    );
    if (
      !target ||
      target.id === 1 ||
      target._trash ||
      !['client', 'mentor', 'professional'].includes(target.role)
    )
      fail('Peça à mentora para criar primeiro uma conta de cliente com este e-mail.');
    target.mentor_enabled = d.grant === true;
    if (target.role === 'client' && d.grant === true) target.role = 'mentor';
    else if (target.role === 'mentor' && d.grant !== true)
      target.role = db.professionals.some((p) => p.user_id === target.id)
        ? 'professional'
        : 'client';
    return { ok: true };
  }
  if (/^workshop-sessions\/\d+\/mentor$/.test(path)) {
    if (!admin) fail('Apenas a direção pode atribuir a mentora.');
    const s = db.workshop_sessions.find((s) => s.id === Number(path.split('/')[1]));
    const mentor = db.users.find(
      (u) => u.id === Number(d.mentor_id) && isMentor(u) && !u._trash && u.active !== 0,
    );
    if (!s || s.status === 'Concluída' || !mentor)
      fail('Escolha uma turma em curso e uma mentora autorizada.');
    if (
      !s.students.length ||
      s.students.some((id) => (db.workshops.find((a) => a.id === id)?.price || 0) === 0)
    )
      fail('As turmas gratuitas ficam com Iliana. Separe as inscrições gratuitas das pagas.');
    if (
      db.bookings.some(
        (b) =>
          !b._trash &&
          b.professional_id === mentor.id &&
          b.date === s.date &&
          b.status === 'confirmed',
      )
    )
      fail('A formadora já tem atendimentos nesta data. Escolha outra data ou formadora.');
    s.mentor_id = mentor.id;
    s.trainer_mode = 'mentor';
    s.mentor_rate = 4000;
    return { ok: true };
  }
  if (/^workshop-sessions\/\d+\/attendance$/.test(path)) {
    const s = db.workshop_sessions.find((s) => s.id === Number(path.split('/')[1]));
    if (!s || s.status === 'Concluída' || (!admin && (!isMentor(u) || s.mentor_id !== u.id)))
      fail('Sem acesso a esta turma.');
    if (!Array.isArray(d.students) || d.students.some((id) => !s.students.includes(Number(id))))
      fail('Lista de presenças inválida.');
    s.attendance = [...new Set(d.students.map(Number))];
    s.attendance_recorded_at = now();
    s.training_note = String(d.note || '').slice(0, 2000);
    return { ok: true };
  }
  if (/^mentor-earnings\/\d+\/paid$/.test(path)) {
    if (!admin) fail('Apenas a direção pode registar o pagamento.');
    const e = db.mentor_earnings?.find((e) => e.id === Number(path.split('/')[1]));
    if (!e || e.status === 'Pago') fail('Registo indisponível ou já pago.');
    if (d.verified !== true) fail('Confirme que realizou o pagamento fora do site.');
    e.status = 'Pago';
    e.paid_at = now();
    db.finance.push({
      id: Math.max(db._reservedIds?.finance || 0, ...db.finance.map((f) => f.id)) + 1,
      category: 'Workshop · mentora',
      description: 'Remuneração da mentora · turma #' + e.session_id,
      incoming: 0,
      outgoing: e.total,
      method: 'Pagamento realizado fora do site',
      responsible: u.id,
      created: now(),
    });
    return { ok: true };
  }
  return null;
}
export function accrueMentor(db, s) {
  if (!s.mentor_id) return;
  db.mentor_earnings ||= [];
  if (db.mentor_earnings.some((e) => e.session_id === s.id)) return;
  const students = s.students.filter((id) => {
    const a = db.workshops.find((a) => a.id === id);
    return a?.price > 0 && (!s.attendance || s.attendance.includes(id));
  });
  db.mentor_earnings.push({
    id: Math.max(0, ...db.mentor_earnings.map((e) => e.id)) + 1,
    session_id: s.id,
    mentor_id: s.mentor_id,
    date: s.date,
    students: students.length,
    rate: 4000,
    total: students.length * 4000,
    status: 'Por pagar',
    created: new Date().toISOString(),
  });
}
