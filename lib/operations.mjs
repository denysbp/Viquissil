import { canReschedule } from '../public/reschedule-window.mjs';
import { hasRole } from './access.mjs';
import { slotFree, requestTimes } from './growth.mjs';
import { serviceAvailability } from './capacity.mjs';
export const isManager = (u) =>
  u.role === 'admin' || u.role === 'coordinator' || u.coordinator_enabled === true;
export const languages = ['Português', 'Inglês', 'Espanhol', 'Francês', 'Outro'];
export function profileReady(u) {
  return (
    !!u?.photo &&
    u.face_confirmed === true &&
    Number.isInteger(Number(u.age)) &&
    Number(u.age) >= 1 &&
    Number(u.age) <= 120 &&
    languages.includes(u.language)
  );
}
export function audience(db) {
  const users = db.users.filter((u) => !u._trash && u.active !== 0),
    groups = {
      clients: users.filter((u) => u.role === 'client'),
      professionals: users.filter((u) =>
        db.professionals.some((p) => !p._trash && p.user_id === u.id),
      ),
    };
  const count = (rows, key) =>
    rows.reduce((out, u) => {
      const k = key(u);
      out[k] = (out[k] || 0) + 1;
      return out;
    }, {});
  return Object.fromEntries(
    Object.entries(groups).map(([key, rows]) => [
      key,
      {
        total: rows.length,
        ages: count(rows, (u) =>
          !u.age
            ? 'Por indicar'
            : u.age < 18
              ? '<18'
              : u.age < 25
                ? '18–24'
                : u.age < 35
                  ? '25–34'
                  : u.age < 45
                    ? '35–44'
                    : u.age < 55
                      ? '45–54'
                      : '55+',
        ),
        zones: count(rows, (u) => u.city || 'Por indicar'),
        languages: count(rows, (u) => u.language || 'Por indicar'),
        employment: count(rows, (u) => u.employment_status || 'Por indicar'),
      },
    ]),
  );
}
const safeInt = (v) => Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1000000000;
export function operationsAction(db, u, path, d) {
  const notice = (user_id, kind, b) => {
    db.notifications.push({
      id: Math.max(0, ...db.notifications.map((n) => n.id)) + 1,
      user_id,
      kind,
      message: 'Pedido #' + b.id + ' · consulte a proposta de horário.',
      booking_id: b.id,
      read: 0,
      created: new Date().toISOString(),
    });
  };
  const fail = (m) => {
      throw Error(m);
    },
    admin = u.role === 'admin',
    manager = isManager(u);
  if (path === 'payment-details') {
    if (!admin) fail('Só a direção pode editar os dados bancários.');
    const iban = String(d.iban || '')
      .replace(/\s/g, '')
      .toUpperCase();
    if (iban) {
      if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) fail('IBAN inválido.');
      let n = 0;
      for (const ch of iban.slice(4) + iban.slice(0, 4)) {
        for (const digit of /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch)
          n = (n * 10 + Number(digit)) % 97;
      }
      if (n !== 1) fail('Verifique os dígitos do IBAN.');
    }
    db.settings.payment_iban = iban;
    db.settings.payment_name = String(d.name || '')
      .trim()
      .slice(0, 150);
    return { ok: true };
  }
  if (path === 'work-policy') {
    if (!admin || ![1, 2].includes(Number(d.daily_limit)))
      fail('Só a direção pode definir uma ou duas clientes por dia.');
    db.settings.daily_limit = Number(d.daily_limit);
    return { ok: true };
  }
  if (path === 'catalogue-rule') {
    if (!admin) fail('Só a direção pode editar o catálogo.');
    const category_id = Number(d.category_id);
    if (!db.categories.some((c) => c.id === category_id)) fail('Serviço inválido.');
    const match = d.match || {};
    if (
      typeof match !== 'object' ||
      Array.isArray(match) ||
      Object.keys(match).some(
        (k) =>
          ![
            'hairTechnique',
            'thickness',
            'length',
            'kind',
            'action',
            'volume',
            'locStyle',
            'menStyle',
            'cornrowCount',
            'weaveMaterial',
            'nailLength',
          ].includes(k),
      )
    )
      fail('Variante inválida.');
    const price = d.price === '' || d.price === null ? null : Number(d.price),
      minutes = d.minutes === '' || d.minutes === null ? null : Number(d.minutes);
    if (
      (price !== null && (!Number.isInteger(price) || price < 0 || price > 1000000)) ||
      (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440))
    )
      fail('Verifique o preço e a duração.');
    db.pricing_rules ||= [];
    let r = db.pricing_rules.find(
      (r) => r.category_id === category_id && JSON.stringify(r.match) === JSON.stringify(match),
    );
    if (!r) {
      r = { id: Math.max(0, ...db.pricing_rules.map((r) => r.id)) + 1, category_id, match };
      db.pricing_rules.push(r);
    }
    Object.assign(r, { price, minutes, updated: new Date().toISOString(), by: u.id });
    return { ok: true };
  }
  if (path === 'marketing-access') {
    if (!admin) fail('Só a direção pode dar acesso ao marketing.');
    const target = db.users.find(
      (x) =>
        !x._trash &&
        x.email?.toLowerCase() ===
          String(d.email || '')
            .trim()
            .toLowerCase(),
    );
    if (!target || target.id === 1 || !['client', 'staff'].includes(target.role))
      fail('Use uma conta registada como cliente ou marketing.');
    target.role = d.grant === true ? 'staff' : 'client';
    return { ok: true };
  }
  if (path === 'daily-marketing') {
    const account = d.account || 'viquissil';
    if (!['viquissil', 'iliana'].includes(account) || (account === 'iliana' && u.role !== 'admin'))
      fail('Sem acesso a este relatório.');
    if (!hasRole(u, 'staff')) fail('Sem acesso ao marketing.');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
      !Number.isFinite(Date.parse(d.date)) ||
      d.date > new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date()) ||
      !['Instagram', 'TikTok'].includes(d.network)
    )
      fail('Escolha uma data até hoje e uma rede.');
    const keys = [
      'stories',
      'posts',
      'story_likes',
      'post_likes',
      'story_views',
      'post_views',
      'new_followers',
      'non_followers',
    ];
    if (keys.some((k) => !safeInt(d[k]))) fail('Use números inteiros positivos ou zero.');
    db.daily_marketing ||= [];
    let r = db.daily_marketing.find(
      (r) => r.date === d.date && r.network === d.network && (r.account || 'viquissil') === account,
    );
    if (!r) {
      r = {
        id: Math.max(0, ...db.daily_marketing.map((r) => r.id)) + 1,
        date: d.date,
        network: d.network,
        account,
      };
      db.daily_marketing.push(r);
    }
    Object.assign(r, Object.fromEntries(keys.map((k) => [k, Number(d[k])])), {
      notes: String(d.notes || '').slice(0, 2000),
      by: u.id,
      updated: new Date().toISOString(),
    });
    return { ok: true };
  }
  const m = path.match(/^bookings\/(\d+)\/(propose_time|answer_time)$/);
  if (m) {
    const b = db.bookings.find((b) => b.id === Number(m[1]));
    if (!b || b.vip) fail('Pedido indisponível.');
    const client = b.client_id === u.id,
      pro = db.professionals.find((p) => p.user_id === u.id && p.active),
      candidate =
        pro &&
        serviceAvailability(db)[b.category_id] &&
        JSON.parse(pro.skills).includes(db.categories.find((c) => c.id === b.category_id)?.name) &&
        (!b.professional_id || b.professional_id === u.id);
    if (!client && !candidate) fail('Sem acesso ao pedido.');
    if (!['awaiting_payment', 'pending', 'confirmed'].includes(b.status))
      fail('Este pedido já terminou.');
    if (m[2] === 'propose_time') {
      if (b.service_config?.public_promotion && !requestTimes(d.date,b.duration).includes(d.time)) fail('O serviço tem de terminar até às 22h.');
      if (!canReschedule(b) || !canReschedule(d)) fail('Só pode remarcar com pelo menos 48 horas de antecedência.');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || '') ||
        new Date(d.date + 'T' + d.time + 'Z') <= new Date()
      )
        fail('Escolha uma data e hora futuras.');
      const professional_id = client ? b.professional_id || b.time_proposal?.professional_id : u.id;
      if (!professional_id) fail('Aguarde uma proposta de uma profissional.');
      const p = db.professionals.find((p) => p.user_id === professional_id);
      if (!p || !slotFree(db, p, { ...b, date: d.date, time: d.time }))
        fail('A profissional não tem disponibilidade neste horário.');
      b.time_proposal = {
        id: crypto.randomUUID(),
        date: d.date,
        time: d.time,
        professional_id,
        by: u.id,
        status: 'pending',
        created: new Date().toISOString(),
      };
      notice(client ? professional_id : b.client_id, 'Proposta de horário', b);
      return { ok: true };
    }
    const p = b.time_proposal;
    if (
      !p ||
      p.status !== 'pending' ||
      p.id !== d.proposal_id ||
      p.by === u.id ||
      (!client && p.professional_id !== u.id)
    )
      fail('Proposta indisponível ou já respondida.');
    if (d.accept !== true) {
      p.status = 'rejected';
      p.answered_by = u.id;
      notice(p.by, 'Horário recusado', b);
      return { ok: true };
    }
    if (!canReschedule(b) || !canReschedule(p)) fail('Só pode remarcar com pelo menos 48 horas de antecedência.');
    const professional = db.professionals.find((x) => x.user_id === p.professional_id);
    if (!professional || !slotFree(db, professional, { ...b, date: p.date, time: p.time }))
      fail('O horário deixou de estar disponível. Proponha outro.');
    p.status = 'accepted';
    p.answered_by = u.id;
    Object.assign(b, {
      date: p.date,
      time: p.time,
      preferred_professional_id: p.professional_id,
      professional_id: b.payment_status === 'confirmed' ? p.professional_id : null,
      status: b.payment_status === 'confirmed' ? 'confirmed' : 'awaiting_payment',
      slot_professional_id: b.payment_status === 'confirmed' ? null : p.professional_id,
      matched_at: new Date().toISOString(),
    });
    notice(p.by, 'Combinação perfeita', b);
    return { ok: true, matched: true };
  }
  return null;
}

