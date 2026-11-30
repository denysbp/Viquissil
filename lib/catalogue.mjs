import { createVipInvitation } from './vip-invitations.mjs';
import { practicalOverlap } from './practical.mjs';
export const ilianaPayment = {
  name: 'Iliana Vitória Quissanga Da Silva',
  iban: 'PT50003502780002268810048',
  mbway: '935101209',
};
import { M } from './materials.mjs';
import { VQPricing } from './rules.mjs';
import { validPhone } from './phone.mjs';
// Pricing rules stay on the server. Clients receive only the final quote.
export const extraCategories = [
  {
    id: 4,
    name: 'Locs',
    description: 'Manutenção desde 20 €. Penteados de locs desde 30 € · cerca de 3h.',
    base_price: 2000,
  },
  {
    id: 5,
    name: 'Tranças de homem',
    description: 'Twist, tranças, barrel e corridas · desde 30 € · cerca de 3h.',
    base_price: 3000,
  },
  { id: 6, name: 'Twist', description: 'Twist com postiço, por orçamento.', base_price: null },
  {
    id: 7,
    name: 'Corridas / viradas com postiço',
    description: 'Corridas e viradas com postiço, desde 20 €.',
    base_price: 2000,
  },
  {
    id: 8,
    name: 'Penteado elaborado',
    description: 'Penteado elaborado personalizado com referências.',
    base_price: 3000,
  },
  {
    id: 9,
    name: 'Tissagem',
    description: 'Aplicação de tissagem com o seu material ou com o nosso.',
    base_price: 4000,
  },
];
export function ensureCatalogue(db) {
  const braid = db.categories.find((c) => c.id === 1);
  if (braid) braid.name = M.combined;
  for (const p of db.professionals) {
    const skills = JSON.parse(p.skills || '[]');
    for (const [oldName, newName] of [
      ['Tranças', 'Tranças com postiço'],
      ['Corridas / viradas', 'Corridas / viradas com postiço'],
    ])
      if (skills.includes(oldName) && !skills.includes(newName)) skills.push(newName);
    p.skills = JSON.stringify([...new Set(skills.map(M.canonicalSkill))]);
  }
  for (const c of extraCategories)
    if (!db.categories.some((x) => x.id === c.id)) db.categories.push({ ...c });
  for (const row of [...(db.workshops || []), ...(db.workshop_sessions || [])])
    if (row.course) row.course = M.canonicalCourse(row.course);
  for (const row of db.applications || [])
    if (Array.isArray(row.skills)) row.skills = [...new Set(row.skills.map(M.canonicalSkill))];
  for (const c of db.categories) {
    if (c.id === 4) {
      c.base_price = 2000;
      c.description = 'Manutenção desde 20 €. Penteados de locs desde 30 € · cerca de 3h.';
    }
    if (c.id === 5) {
      c.base_price = 3000;
      c.description = 'Twist, tranças, barrel e corridas · desde 30 € · cerca de 3h.';
    }
    if (c.id === 8) {
      c.name = 'Penteado elaborado';
      c.description = 'Penteado elaborado personalizado.';
    }
    if (c.id === 7) {
      c.name = 'Corridas / viradas com postiço';
      c.base_price = 2000;
    }
    if (c.id === 9) {
      c.description = 'Aplicação de tissagem com o seu material ou com o nosso.';
      c.base_price = 4000;
    }
  }
}
const one = (v, values, message) => {
  if (!values.includes(v)) throw Error(message);
  return v;
};
function rawSpecialQuote(d) {
  const id = Number(d.category_id);
  if (id < 4) return null;
  if (id === 4) {
    one(
      d.locCount,
      ['under60', 'under120', 'under200', '200plus'],
      'Indique quantas locs / rastas tem.',
    );
    one(d.hairLength, ['shoulder', 'back', 'pastBack'], 'Indique o comprimento.');
    one(
      d.locStyle,
      ['maintenance', 'twist', 'barrel', 'frontBarrelTwist'],
      'Escolha o serviço de locs.',
    );
    const fine = ['under200', '200plus'].includes(d.locCount),
      long = d.hairLength === 'pastBack',
      styled = d.locStyle !== 'maintenance';
    const minutes = styled ? 180 : 60,
      total = (styled ? 3000 : 2000) + (fine ? 500 : 0) + (long ? 500 : 0);
    const count = {
        under60: 'Menos de 60',
        under120: '60 a 119',
        under200: '120 a 199',
        '200plus': '200 ou mais',
      }[d.locCount],
      length = {
        shoulder: 'Não passa do ombro',
        back: 'Passa do ombro, não passa das costas',
        pastBack: 'Passa das costas',
      }[d.hairLength],
      style = {
        maintenance: 'Só manutenção',
        twist: 'Manutenção + twist',
        barrel: 'Manutenção + barrel twist',
        frontBarrelTwist: 'Manutenção + barrel à frente e twist atrás',
      }[d.locStyle];
    return { total, minutes, lines: [style + ' · ' + count + ' locs · ' + length] };
  }
  if (id === 5) {
    if (!d.hair_type_optional)
      one(d.texture, ['cacheado', 'crespo', 'liso'], 'Escolha o tipo de cabelo.');
    one(d.menLength, ['short', 'long'], 'Escolha o comprimento.');
    one(
      d.menStyle,
      ['twist', 'braids', 'barrel', 'barrelTwist', 'cornrowsTwist', 'cornrowsBraids', 'cornrows'],
      'Escolha um penteado.',
    );
    let hours = 3;
    if (d.menStyle === 'cornrows') {
      one(d.cornrowCount, ['4-6', '8-10', '12-16'], 'Escolha o número de corridas.');
      hours = 3;
    }
    const style = {
      twist: 'Twist',
      braids: 'Tranças',
      barrel: 'Barrel twist',
      barrelTwist: 'Barrel + twist',
      cornrowsTwist: 'Corridas / viradas + twist',
      cornrowsBraids: 'Corridas / viradas + trança',
      cornrows: 'Corridas / viradas · ' + d.cornrowCount,
    }[d.menStyle];
    return {
      total:
        (d.menStyle === 'cornrows' && d.cornrowCount !== '12-16' ? 3000 : 3500) +
        (d.menLength === 'long' ? 500 : 0),
      minutes: hours * 60,
      lines: [
        style +
          (d.texture ? ' · cabelo ' + d.texture : '') +
          ' · ' +
          (d.menLength === 'long' ? 'Passa do ombro' : 'Não passa do ombro'),
      ],
    };
  }
  if (id === 6)
    return VQPricing.quote({
      ...d,
      category_id: 1,
      hairTechnique: 'twist',
      stretch: false,
      material: d.material || 'own',
    });
  if (id === 9) {
    one(d.weaveMaterial, ['own', 'brand'], 'Escolha de quem é o material.');
    const own = d.weaveMaterial === 'own';
    if (!own) {
      one(d.weaveSize, ['short', 'medium', 'long'], 'Escolha o tamanho da tissagem.');
      one(d.weaveTexture, ['curly', 'straight'], 'Escolha cacheado ou liso.');
      one(d.weaveColor, ['black', 'darkBrown', 'darkRed', 'caramel'], 'Escolha a cor.');
      one(d.weavePart, ['middle', 'side'], 'Escolha o risco.');
      one(d.weaveLeaveBack, ['yes', 'no'], 'Indique se quer deixar cabelo atrás.');
    }
    const material = own ? 0 : 3000;
    return {
      total: 4000 + material,
      service_total: 4000,
      material_total: material,
      service_deposit: VQPricing.serviceDeposit(4000),
      upfront_total: VQPricing.serviceDeposit(4000) + material,
      remaining_due: 4000 - VQPricing.serviceDeposit(4000),
      minutes: 180,
      lines: [
        'Aplicação de tissagem · 40,00 €',
        own ? 'Material da cliente' : 'Material Viquissil · 30,00 €',
        ...(!own
          ? [
              'Tamanho: ' + { short: 'Curto', medium: 'Médio', long: 'Comprido' }[d.weaveSize],
              d.weaveTexture === 'curly' ? 'Cacheado' : 'Liso',
              'Cor: ' +
                {
                  black: 'Preto',
                  darkBrown: 'Castanho escuro',
                  darkRed: 'Vermelho escuro',
                  caramel: 'Caramelo',
                }[d.weaveColor],
              'Risco: ' + (d.weavePart === 'middle' ? 'No meio' : 'De lado'),
              'Deixar cabelo atrás: ' + (d.weaveLeaveBack === 'yes' ? 'Sim' : 'Não'),
            ]
          : []),
      ],
    };
  }
  if (id === 7) {
    const counts = ['4-6', '8-10', '12-14', '16-20'],
      lengths = ['shoulder', 'back', 'waist', 'bottom'];
    one(d.cornrowCount, counts, 'Escolha a quantidade de tranças.');
    one(d.hairLength, lengths, 'Escolha o comprimento.');
    const n = counts.indexOf(d.cornrowCount),
      l = lengths.indexOf(d.hairLength);
    let total = 2000 + n * 500 + l * 500,
      minutes = 120 + n * 60 + l * 30;
    const lines = [
      'Corridas / viradas com postiço · ' +
        d.cornrowCount +
        ' · ' +
        ['Até ao ombro', 'Até às costas', 'Até à cintura', 'Até ao rabo'][l],
    ];
    for (const x of [...new Set(d.extras || [])]) {
      if (!VQPricing.names.extra[x]) throw Error('Extra inválido.');
      // Aplicação de todos os extras é gratuita. Material de cachos continua separado.
      minutes += 30;
      lines.push(VQPricing.names.extra[x] + ' · GRÁTIS · 0 €');
    }
    one(d.material, ['own', 'brand'], 'Escolha o material.');
    const packages = [1, 2, 2, 3][n],
      curl_packages = (d.extras || []).includes('curls') ? 1 : 0,
      material = d.material === 'brand' ? packages * 300 + curl_packages * 600 : 0;
    if (d.material === 'brand') {
      if ([25,26].includes(d.journey_version))
        one(
          d.materialColor,
          d.journey_version === 26 ? ['Castanho escuro','Caramelo','Vermelho escuro'] : ['Preto', 'Castanho escuro', 'Caramelo', 'Loiro'],
          'Escolha a cor do postiço.',
        );
      lines.push('Postiço Viquissil · ' + packages + ' pacotes × 3,00 € = ' + ((packages * 300) / 100).toFixed(2) + ' €');
      if (curl_packages) lines.push('Material de cachos soltos · 1 pacote × 6,00 €');
      lines.push('Total do material Viquissil · ' + (material / 100).toFixed(2) + ' €');
      if (d.materialColor) lines.push('Cor do postiço: ' + d.materialColor);
    } else lines.push('Material da cliente');
    return {
      total: total + material,
      service_total: total,
      material_total: material,
      service_deposit: VQPricing.serviceDeposit(total),
      upfront_total: VQPricing.serviceDeposit(total) + material,
      remaining_due: total - VQPricing.serviceDeposit(total),
      minutes,
      lines,
      free_minutes: (d.extras || []).includes('tipCurls') ? 30 : 0,
      packages,
      curl_packages,
    };
  }
  if (id === 8) {
    one(d.stylingLength, ['short', 'long'], 'Escolha o tamanho do cabelo.');
    if (!d.hair_type_optional)
      one(d.texture, ['liso', 'crespo', 'cacheado'], 'Escolha a curvatura.');
    one(d.material, ['own', 'brand'], 'Escolha o material.');
    const material = d.material === 'brand' ? 3000 : 0;
    return {
      total: 3000 + material,
      service_total: 3000,
      material_total: material,
      service_deposit: VQPricing.serviceDeposit(3000),
      upfront_total: VQPricing.serviceDeposit(3000) + material,
      remaining_due: 3000 - VQPricing.serviceDeposit(3000),
      minutes: 180,
      lines: [
        'Penteado elaborado' +
          (d.texture ? ' · cabelo ' + d.texture : '') +
          ' · ' +
          (d.stylingLength === 'short' ? 'Não passa do ombro' : 'Passa do ombro'),
        d.material === 'brand' ? 'Material Viquissil · 30,00 €' : 'Material da cliente',
      ],
    };
  }
  throw Error('Serviço indisponível.');
}
export function specialQuote(d) {
  if (d.journey_version === 25 && [1, 5, 7, 8, 9].includes(Number(d.category_id))) {
    if (!d.hair_type_optional)
      one(d.texture, ['liso', 'crespo', 'cacheado'], 'Escolha a curvatura natural.');
    if (typeof d.stretch !== 'boolean') throw Error('Indique se quer esticar o cabelo.');
  }
  const q = rawSpecialQuote(d);
  if (Number(d.category_id) === 4 && d.stretch === true)
    throw Error('Esticar o cabelo não se aplica ao serviço de locs.');
  if (q && [5, 6, 7, 8, 9].includes(Number(d.category_id)) && d.stretch === true) {
    if (q.total !== null) {
      q.total += 0;
      if (q.minutes) q.minutes += 30;
      if (q.service_total !== undefined) {
        q.service_total += 0;
        q.service_deposit = VQPricing.serviceDeposit(q.service_total);
        q.upfront_total = q.service_deposit + q.material_total;
        q.remaining_due = q.total - q.upfront_total;
      }
    }
    q.lines.push('Preparação · esticar cabelo · GRÁTIS · 0 €');
  }
  return q;
}
export const travelFee = (city) =>
  city === 'Fora da União Europeia'
    ? 20000
    : city === 'União Europeia (fora de Portugal)'
      ? 10000
      : ['Lisboa', 'Setúbal', 'Margem Sul'].includes(city)
        ? 2500
        : city === 'Portugal continental'
          ? 5000
          : (() => {
              throw Error('Escolha Lisboa, Setúbal ou Portugal continental.');
            })();
export const vipPrice = (minutes, city) => {
  if (!Number.isInteger(Number(minutes)) || Number(minutes) < 15 || Number(minutes) > 720)
    throw Error('Indique uma duração entre 15 minutos e 12 horas.');
  return {
    minutes: Number(minutes),
    service: Math.round((Number(minutes) * 10000) / 60),
    travel: travelFee(city),
    total: Math.round((Number(minutes) * 10000) / 60) + travelFee(city),
  };
};
export function vipQuote(q, city, overrideMinutes) {
  const minutes = overrideMinutes ?? q.minutes;
  if (!minutes) return { ...q, total: null, minutes: null, needsQuote: true, vip: true };
  const billable = Number(minutes) - (q.free_minutes || 0),
    base = vipPrice(billable, city),
    material = q.material_total || 0,
    service = base.total,
    deposit = service;
  return {
    ...q,
    ...base,
    minutes: Number(minutes),
    billable_minutes: billable,
    total: service + material,
    service_total: service,
    material_total: material,
    service_deposit: deposit,
    upfront_total: deposit + material,
    remaining_due: 0,
    payment_policy: 'full',
    vip: true,
    lines: [
      ...(q.lines || []).map((l) => l.replace(/ · [\d.,]+ ?€(?: · [\dhmin ]+)?/g, '')),
      'Iliana · ' + billable / 60 + 'h × 100 €/h · ' + (base.service / 100).toFixed(2) + ' €',
      ...(q.free_minutes ? ['Cachos na ponta · GRÁTIS · 30 min'] : []),
      'Deslocação · ' + (base.travel / 100).toFixed(2) + ' €',
      ...(material ? ['Material pago na totalidade · ' + (material / 100).toFixed(2) + ' €'] : []),
    ],
  };
}
export function ilianaBusy(db, date, excludeId, time, duration) {
  const start = Date.parse(date + 'T' + (time || '00:00') + ':00Z'),
    end = start + (duration || 1440) * 60000;
  const touched = (day) => {
    const dayStart = Date.parse(day + 'T00:00:00Z');
    return start < dayStart + 86400000 && end > dayStart;
  };
  return (
    (db.online_workshop_sessions || []).some(
      (s) =>
        !s._trash &&
        s.status === 'Confirmada' &&
        Date.parse(s.date + 'T' + s.time + ':00Z') < end &&
        start < Date.parse(s.date + 'T' + s.time + ':00Z') + 1800000,
    ) ||
    practicalOverlap(db, date, time || '00:00', duration || 1440) ||
    (db.interviews || []).some(
      (r) =>
        r.status === 'booked' &&
        (db.applications || []).some(
          (a) =>
            a.id === r.application_id && !a._trash && !['Recusada', 'Suspensa'].includes(a.status),
        ) &&
        Date.parse(r.date + 'T' + r.time + ':00Z') < end &&
        start < Date.parse(r.date + 'T' + r.time + ':00Z') + 1800000,
    ) ||
    (db.workshop_sessions || []).some(
      (s) =>
        !s._trash &&
        touched(s.date) &&
        ['Confirmada', 'Proposta', 'Concluída'].includes(s.status) &&
        (!s.mentor_id || s.mentor_id === 1),
    ) ||
    db.bookings.some((b) => {
      if (
        b._trash ||
        b.id === excludeId ||
        !(b.vip || b.professional_id === 1) ||
        !['confirmed', 'completed'].includes(b.status)
      )
        return false;
      const bs = Date.parse(b.date + 'T' + b.time + ':00Z'),
        be = bs + (b.duration || 60) * 60000;
      return start < be && end > bs;
    })
  );
}
export function vipAndQuotes(db, u, path, d, quote) {
  const admin = u.role === 'admin',
    uid = u.id,
    fail = (m) => {
      throw Error(m);
    },
    now = () => new Date().toISOString(),
    next = (table) =>
      Math.max(db._reservedIds?.[table] || 0, ...(db[table] || []).map((x) => x.id)) + 1;
  const hasVIP = () =>
    db.vip_access?.some((a) => a.email.toLowerCase() === u.email.toLowerCase() && a.active);
  if (path === 'vip/invitations') return createVipInvitation(db, u, d.booking_id);
  if (path === 'vip/access') {
    if (!admin) fail('Apenas Iliana pode gerir acessos VIP.');
    const email = String(d.email || '')
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Indique um e-mail válido.');
    db.vip_access ||= [];
    let access = db.vip_access.find((a) => a.email === email);
    if (!access) {
      access = { id: next('vip_access'), email };
      db.vip_access.push(access);
    }
    access.active = d.grant === true;
    access.created = now();
    return { ok: true };
  }
  if (path === 'service-quotes') {
    if (!['admin', 'client'].includes(u.role)) fail('Sem permissão.');
    if (d.vip === true && !admin && !hasVIP()) fail('Este espaço VIP exige autorização de Iliana.');
    const c = db.categories.find((c) => c.id === Number(d.category_id));
    if (!c) fail('Escolha um serviço.');
    if (!String(d.notes || '').trim() || String(d.notes).length > 2000)
      fail('Descreva o serviço pretendido.');
    db.service_quotes ||= [];
    const row = {
      id: next('service_quotes'),
      user_id: uid,
      category_id: c.id,
      name: u.name,
      phone: u.phone,
      email: u.email,
      notes: d.notes,
      status: 'Recebido',
      vip: d.vip === true,
      stretch: d.stretch === true && [1, 5, 6, 7, 8, 9].includes(c.id),
      created: now(),
    };
    db.service_quotes.push(row);
    return { id: row.id };
  }
  if (/^service-quotes\/\d+\/price$/.test(path)) {
    if (!admin) fail('Apenas a direção pode definir o orçamento.');
    const row = db.service_quotes?.find(
      (q) => q.id === Number(path.split('/')[1]) && q.status !== 'Aceite',
    );
    if (!row) fail('Orçamento indisponível.');
    const duration = Number(d.duration),
      price = Number(d.total);
    if (
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 720 ||
      (!row.vip && (!Number.isInteger(price) || price <= 0 || price > 1000000))
    )
      fail('Indique um preço e duração válidos.');
    row.duration = duration + (row.stretch ? 30 : 0);
    row.total = row.vip ? vipPrice(row.duration, d.city).total : price;
    row.city = d.city;
    row.status = 'Orçamento enviado';
    return { ok: true };
  }
  if (path === 'vip/bookings') {
    if (!admin && !hasVIP()) fail('O acesso VIP é reservado a clientes autorizados.');
    if (!/^([01]\d|2[0-3]):00$/.test(d.time || ''))
      fail('Escolha uma hora certa, sem meias horas.');
    const c = db.categories.find((c) => c.id === Number(d.category_id));
    if (!c) fail('Escolha um serviço.');
    const client = admin
      ? db.users.find(
          (c) =>
            !c._trash &&
            c.id !== 1 &&
            (d.client_id
              ? c.id === Number(d.client_id)
              : !!String(d.email || '').trim() &&
                c.email?.toLowerCase() ===
                  String(d.email || '')
                    .trim()
                    .toLowerCase()),
        )
      : u;
    const name = client?.name || String(d.name || '').trim(),
      phone = client?.phone || String(d.phone || ''),
      email = client?.email || String(d.email || '').trim();
    if (
      !name ||
      name.length > 200 ||
      !validPhone(phone) ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    )
      fail('Preencha o nome e um telemóvel válido com indicativo.');
    let minutes,
      details = null;
    if (d.guided === true || !admin) {
      details = quote(d);
      minutes = admin && d.vip_minutes ? Number(d.vip_minutes) : details.minutes;
      if (!minutes) fail('Confirme a duração deste serviço antes de marcar.');
    } else if (admin) minutes = Number(d.minutes);
    else {
      const q = quote(d);
      if (!q.minutes) fail('Peça um orçamento a Iliana para este serviço.');
      minutes = q.minutes;
    }
    if (d.quote_id) {
      const q = db.service_quotes?.find(
        (q) =>
          q.id === Number(d.quote_id) &&
          q.user_id === uid &&
          q.vip &&
          q.status === 'Orçamento enviado',
      );
      if (!q) fail('Orçamento VIP indisponível.');
      q.status = 'Aceite';
    }
    const price = details
      ? vipQuote(details, d.city, minutes)
      : vipQuote({ minutes, material_total: 0, lines: [] }, d.city);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || '') ||
      Date.parse(d.date + 'T' + d.time + 'Z') <= Date.now() ||
      !String(d.address || '').trim()
    )
      fail('Indique data e hora futuras e a morada.');
    if (ilianaBusy(db, d.date, null, d.time, minutes))
      fail('Iliana tem um atendimento ou workshop nesta data. Escolha outro dia.');
    db.bookings.push({
      id: next('bookings'),
      client_id: client?.id || null,
      professional_id: null,
      vip: true,
      vip_name: name,
      vip_phone: phone,
      vip_email: email,
      category_id: c.id,
      options: JSON.stringify(
        details
          ? price.lines
          : [
              'Atendimento com Iliana · ' +
                minutes +
                ' min · ' +
                String(d.notes || '').slice(0, 1000),
              'Serviço: ' +
                (price.service / 100).toFixed(2) +
                ' € · deslocação: ' +
                (price.travel / 100).toFixed(2) +
                ' €',
            ],
      ),
      service_config: { ...d, category_id: c.id },
      duration: minutes,
      total: price.total,
      commission: price.upfront_total,
      payment_recipient: 'Iliana',
      billable_duration: price.billable_minutes,
      payment_policy: 'full',
      referenceFiles: d.referenceFiles || [],
      service_total: price.service_total,
      material_total: price.material_total,
      upfront_total: price.upfront_total,
      remaining_due: price.remaining_due,
      vip_service: price.service,
      vip_travel: price.travel,
      status: 'awaiting_payment',
      payment_status: 'pending',
      date: d.date,
      time: d.time,
      address: String(d.address).slice(0, 500),
      city: d.city,
      created: now(),
      expires: null,
      sms_consent: d.sms_consent === true,
    });
    return { id: db.bookings.at(-1).id };
  }
  if (/^vip\/bookings\/\d+\/confirm$/.test(path)) {
    if (!admin) fail('Apenas Iliana pode gerir estas marcações.');
    const b = db.bookings.find((b) => b.id === Number(path.split('/')[2]) && b.vip);
    if (!b || b.status !== 'pending' || b.payment_status !== 'confirmed')
      fail('O sinal deve estar confirmado.');
    if (ilianaBusy(db, b.date, b.id, b.time, b.duration))
      fail('Iliana tem um atendimento ou workshop nesta data.');
    const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    if (
      db.bookings.some(
        (x) =>
          x.id !== b.id &&
          x.vip &&
          x.status === 'confirmed' &&
          x.date === b.date &&
          m(x.time) < m(b.time) + b.duration &&
          m(b.time) < m(x.time) + x.duration,
      )
    )
      fail('Já tem uma marcação neste horário. Combine outra hora.');
    b.professional_id = 1;
    b.status = 'confirmed';
    b.slot_unavailable = false;
    return { ok: true };
  }
  if (/^vip\/bookings\/\d+\/complete$/.test(path)) {
    if (!admin) fail('Apenas Iliana pode gerir estas marcações.');
    const b = db.bookings.find((b) => b.id === Number(path.split('/')[2]) && b.vip);
    if (!b || b.status !== 'confirmed' || b.date > now().slice(0, 10))
      fail('Só pode concluir uma marcação confirmada após a data do serviço.');
    b.status = 'completed';
    return { ok: true };
  }
  return null;
}
