import { bookingCategory, requireBookingCategory } from './service-focus.mjs';
import { workshopAvailability } from './workshop-capacity.mjs';
import { readState, transact, HttpError } from './store.mjs';
import { createEngine } from './engine.mjs';
import { ensureCatalogue } from './catalogue.mjs';
import { municipalities } from './municipalities.mjs';
import { continentalDistricts, bookingZoneForDistrict, normalizedInstagram } from './districts.mjs';
import { normalizePhone, phoneE164, validAge } from './validation.mjs';
import { VQWorkshop } from './rules.mjs';
import {
  SERVICE_PROMOTION,
  servicePromotionActive,
  discountedCataloguePrice,
} from './service-promotion.mjs';
import { M } from './materials.mjs';
import { CONSENT_TEXT, CONSENT_VERSION } from './whatsapp.mjs';
export const instagram = 'https://www.instagram.com/viquissil?srtk=ZzR1bDExMmN6ZWl2&utm_source=qr';
export const cancellation =
  'Pode alterar a data ou a hora até 48 horas antes do atendimento. Para cancelar, contacte pelo Instagram com pelo menos 24 horas de antecedência. Com menos de 24 horas, o sinal não é devolvido.';
const fail = (m) => {
  throw new HttpError(400, m);
};
// How the service happens: "Com deslocação" (home, grátis/0 €) or
// "Sem deslocação" (the client goes to the professional). The client's address and municipality
// are required only for home visits. Studio matching uses the district.
export function applyLocation(d) {
  if (d.location_type === undefined) return d;
  if (!['home', 'studio'].includes(d.location_type)) fail('Escolha como pretende o atendimento.');
  return d.location_type === 'studio' ? { ...d, address: '' } : d;
}
const locationLine = (d) =>
  d.location_type === 'studio'
    ? 'Atendimento sem deslocação (a cliente vai até à profissional)'
    : null;
const zone = (m) =>
  [
    'Alenquer',
    'Amadora',
    'Arruda dos Vinhos',
    'Azambuja',
    'Cadaval',
    'Cascais',
    'Lisboa',
    'Loures',
    'Lourinhã',
    'Mafra',
    'Odivelas',
    'Oeiras',
    'Sintra',
    'Sobral de Monte Agraço',
    'Torres Vedras',
    'Vila Franca de Xira',
  ].includes(m)
    ? 'Lisboa'
    : 'Margem Sul';
function referral(state, id, category) {
  if (!id) return null;
  const p = state.professionals.find((p) => p.user_id === Number(id) && p.active && !p._trash);
  const u = state.users.find((u) => u.id === p?.user_id && !u._trash && u.active !== 0);
  if (!p || !u)
    fail('Este link profissional já não está disponível. Entre pelo início da Viquissil.');
  if (
    category &&
    !JSON.parse(p.skills || '[]').includes(
      state.categories.find((c) => c.id === Number(category))?.name,
    )
  )
    fail('Escolha um serviço desta profissional.');
  return { id: u.id, name: u.name, skills: JSON.parse(p.skills || '[]') };
}
function clean(d) {
  const allowed = [
    'category_id',
    'journey_version',
    'action',
    'kind',
    'nailLength',
    'thickness',
    'length',
    'volume',
    'art',
    'art3d',
    'shape',
    'finish',
    'color',
    'extras',
    'material',
    'materialColor',
    'hairTechnique',
    'stretch',
    'texture',
    'locCount',
    'hairLength',
    'locStyle',
    'menLength',
    'menStyle',
    'cornrowCount',
    'stylingLength',
    'weaveMaterial',
    'weaveSize',
    'weaveTexture',
    'weaveColor',
    'weavePart',
    'weaveLeaveBack',
    'date',
    'time',
    'municipality',
    'district',
    'address',
    'phone',
    'notes',
    'slot_professional_id',
    'location_type',
  ];
  requireBookingCategory(d.category_id);
  const out = Object.fromEntries(allowed.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
  delete out.texture;
  out.hair_type_optional = true;
  if (out.district) {
    if (!continentalDistricts.includes(out.district)) fail('Escolha um distrito de Portugal continental.');
    out.city = bookingZoneForDistrict(out.district);
    out.location_version = 3;
    delete out.municipality;
  } else if (out.municipality) {
    // Compatibilidade com pedidos anteriores.
    if (!municipalities.includes(out.municipality)) fail('Escolha o seu município.');
    out.city = zone(out.municipality);
    out.location_version = 2;
  }
  return out;
}
function contact(state, d) {
  const name = String(d.name || '').trim(),
    phone = normalizePhone(d.phone);
  if (name.length < 2 || name.length > 200 || !phone || !validAge(d.age))
    fail('Preencha o nome, a idade e um telemóvel válido com indicativo.');
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) fail('E-mail inválido.');
  const handle = normalizedInstagram(d.client_instagram);
  if (handle === null) fail('Indique um Instagram válido ou deixe o campo vazio.');
  const user = {
    id: Math.max(1, ...state.users.map((u) => u.id)) + 1,
    role: 'client',
    guest: true,
    active: 1,
    name,
    phone,
    age: Number(d.age),
    email: String(d.email || '').slice(0, 200),
    city: d.district ? bookingZoneForDistrict(d.district) : zone(d.municipality),
    district: d.district || null,
    municipality: d.district ? null : d.municipality,
    client_instagram: handle,
    address: String(d.address || '').slice(0, 500),
    created: new Date().toISOString(),
  };
  state.users.push(user);
  return user;
}
function transient(state) {
  const user = {
    id: Math.max(1, ...state.users.map((u) => u.id)) + 1,
    role: 'client',
    guest: true,
    active: 1,
    email: '',
  };
  state.users.push(user);
  return user;
}
function receipt(state, kind, row) {
  const u = state.users.find((u) => u.id === (kind === 'workshop' ? row.user_id : row.client_id));
  const materials = kind === 'workshop' ? (M.lists[M.groupFor(row.course)] || []).slice() : [];
  return {
    materials,
    materials_version: kind === 'workshop' ? M.version : undefined,
    materials_url:
      kind === 'workshop' ? '/?materiais=' + encodeURIComponent(row.course) : undefined,
    id: row.id,
    reference: (kind === 'workshop' ? 'WS-' : 'VQ-') + row.id,
    kind,
    name: u.name,
    phone: u.phone,
    course: row.course,
    category: state.categories.find((c) => c.id === row.category_id)?.name,
    date: row.date || null,
    time: row.time || null,
    dates: row.dates || [],
    municipality: row.district ? null : row.municipality || u.municipality,
    district: row.district || u.district || null,
    client_instagram: kind === 'booking' ? (row.client_instagram || '') : undefined,
    address: row.address || '',
    status: row.status,
    total: kind === 'workshop' ? row.price : row.total,
    upfront_total: kind === 'workshop' ? row.price : row.upfront_total,
    remaining_due: row.remaining_due || 0,
    lines:
      kind === 'workshop' ? [row.course + ' · 10h · 08h–18h'] : JSON.parse(row.options || '[]'),
    instagram,
    cancellation,
    iban: state.settings.payment_iban || '',
    payment_name: state.settings.payment_name || '',
  };
}
/**
 * @param {{ id?: string | null, email?: string | null, name?: string, verified?: boolean } | null} [identity]
 */
export async function guestService(db, path, method, d = {}, fingerprint = '', identity = null) {
  if (path === 'public/catalogue' && method === 'GET') {
    const { state } = await readState(db);
    ensureCatalogue(state);
    const pro = referral(state, d.professional);
    return {
      catalog: state.categories
        .filter((c) => bookingCategory(c.id) && (!pro || pro.skills.includes(c.name)))
        .map((c) => {
          const original = c.id === 1 ? 3000 : c.id === 2 ? 1500 : c.id === 3 ? 2000 : c.base_price;
          return {
            id: c.id,
            name: ({1: 'Tranças', 5: 'Cabelo natural'})[c.id] || c.name,
            description: c.description,
            base_price: discountedCataloguePrice(original),
            base_price_original: original,
          };
        }),
      promotion: {
        active: servicePromotionActive(),
        rate: SERVICE_PROMOTION.rate,
        ends: SERVICE_PROMOTION.ends,
        applies_to: '40% no serviço; adicionais, preparação e deslocação gratuitos; material fornecido cobrado à parte',
      },
      professional: pro,
      municipalities,
      districts: continentalDistricts,
      workshop_availability: workshopAvailability(state),
      workshops: VQWorkshop.courses,
      workshop_price: VQWorkshop.fee(),
      workshop_list_price: VQWorkshop.price,
      cutoff: VQWorkshop.cutoff,
      instagram,
      cancellation,
    };
  }
  if (['public/workshops', 'public/bookings'].includes(path) && (!identity?.id || !identity.email))
    throw new HttpError(
      401,
      'Entre ou crie a sua conta para finalizar o pedido e acompanhar a marcação.',
    );
  if (
    method !== 'POST' ||
    !['public/quote', 'public/slots', 'public/bookings', 'public/workshops'].includes(path)
  )
    throw new HttpError(404, 'Página não encontrada.');
  if (JSON.stringify(d).length > 30000) throw new HttpError(413, 'Pedido demasiado grande.');
  if (path !== 'public/workshops') d = applyLocation(d);
  if (['public/quote', 'public/slots'].includes(path)) {
    const { state } = await readState(db);
    ensureCatalogue(state);
    const pro = referral(state, d.professional, d.category_id),
      data = { ...clean(d), public_promotion: true, referral_professional_id:pro?.id || null },
      u = transient(state),
      engine = createEngine(state, u.id);
    if (path === 'public/quote') {
      const q = await engine.api('service-quote', 'POST', data);
      const place = locationLine(d);
      if (place) q.lines = [...(q.lines || []), place];
      if (q.total === null) return q;
      const material = q.material_total || 0,
        service = q.service_total ?? q.total - material,
        deposit = q.service_deposit ?? VQPricing.serviceDeposit(service),
        upfront = q.upfront_total ?? deposit + material;
      return {
        ...q,
        service_total: service,
        material_total: material,
        service_deposit: deposit,
        upfront_total: upfront,
        remaining_due: q.remaining_due ?? q.total - upfront,
      };
    }
    const result = await engine.api('slots', 'POST', data);
    return {
      ...result,
      slots: result.slots
        .filter((s) => !pro || !s.professional_id || s.professional_id === pro.id)
        .filter((s, i, rows) => rows.findIndex((x) => x.time === s.time) === i)
        .map((s) => ({ time: s.time, professional_id: s.professional_id })),
    };
  }
  if (d.accept !== true) fail('Aceite a política de cancelamento de 24 horas.');
  if (!/^[a-f0-9-]{36}$/.test(d.request_id || '')) fail('Reinicie a reserva para continuar.');
  if ((path === 'public/bookings' && d.district !== undefined) || d.district) {
    if (!continentalDistricts.includes(d.district)) fail('Escolha um distrito de Portugal continental.');
  } else if (!municipalities.includes(d.municipality)) fail('Escolha o seu município.');
  return transact(db, async (state) => {
    ensureCatalogue(state);
    state.guest_requests ||= [];
    const previous = state.guest_requests.find((r) => r.key === d.request_id);
    if (previous) {
      if (previous.fingerprint !== fingerprint || previous.account_identity !== identity.id)
        throw new HttpError(409, 'Pedido já enviado.');
      return previous.receipt;
    }
    const hour = Date.now() - 3600000;
    if (
      state.guest_requests.filter(
        (r) => r.fingerprint === fingerprint && Date.parse(r.created) > hour,
      ).length >= 12
    )
      throw new HttpError(
        429,
        'Demasiados pedidos. Tente mais tarde ou contacte-nos pelo Instagram.',
      );
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
      !Number.isFinite(Date.parse(d.date + 'T12:00Z')) ||
      new Date(d.date + 'T12:00Z').toISOString().slice(0, 10) !== d.date
    )
      fail('Escolha uma data válida.');
    let user, form;
    if (['public/workshops', 'public/bookings'].includes(path)) {
      const contactData = contact(state, d),
        account = state.users.find((u) => u.identity_id === identity.id && !u._trash);
      // The registration always uses what was typed in the form, whatever the account type.
      form = {
        name: contactData.name,
        age: contactData.age,
        phone: contactData.phone,
        city: contactData.city,
      };
      if (account) {
        state.users = state.users.filter((u) => u.id !== contactData.id);
        if (account.active === 0) throw new HttpError(403, 'Conta indisponível.');
        user = account;
        user.phone = contactData.phone;
        if (user.role === 'client') {
          if (path === 'public/workshops') user.workshop_student = true;
          else user.customer_account = true;
          user.name = contactData.name;
          user.age = contactData.age;
          user.municipality = contactData.municipality;
          user.district = contactData.district;
          user.client_instagram = contactData.client_instagram;
          user.city = contactData.city;
        }
      } else {
        user = contactData;
        user.guest = false;
        user.identity_id = identity.id;
        user.email = identity.email;
        if (path === 'public/workshops') user.workshop_student = true;
        else user.customer_account = true;
      }
    } else user = contact(state, d);
    const engine = createEngine(state, user.id);
    let row, kind;
    if (path === 'public/bookings') {
      kind = 'booking';
      const data = { ...clean(d), public_promotion: true, referenceFiles: d.referenceFiles || [] },
        pro = referral(state, d.professional, data.category_id);
      if (data.location_type !== 'studio' && (!data.address?.trim() || data.address.length > 500)) fail('Indique a morada completa.');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(data.date || '') ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time || '')
      )
        fail('Escolha a data e a hora.');
      if (pro) data.referral_professional_id = pro.id;
      // The public booking flow is always a personal booking for this verified identity.
      const accountRole = user.role;
      user.customer_account = true;
      user.role = 'client';
      let result;
      try {
        result = await engine.api('bookings', 'POST', data);
      } finally {
        user.role = accountRole;
      }
      row = state.bookings.find((b) => b.id === result.id);
      row.guest = false;
      row.municipality = d.district ? null : d.municipality;
      row.district = d.district || null;
      row.client_instagram = normalizedInstagram(d.client_instagram) || '';
      row.location_type = d.location_type === 'studio' ? 'studio' : 'home';
      const place = locationLine(d);
      if (place) {
        let lines = [];
        try {
          lines = JSON.parse(row.options || '[]');
        } catch {}
        row.options = JSON.stringify([...lines, place]);
      }
      row.cancellation_policy = cancellation;
      row.cancellation_accepted_at = new Date().toISOString();
      if (pro) {
        row.referral_professional_id = pro.id;
        row.preferred_professional_id = pro.id;
        row.referral_commission_rate = 10;
      }
    } else {
      kind = 'workshop';
      const course = M.canonicalCourse(d.course);
      if (!VQWorkshop.courses.includes(course)) fail('Este workshop está indisponível.');
      if (
        state.workshops.some(
          (w) =>
            !w._trash &&
            phoneE164(w.phone) === phoneE164(user.phone) &&
            w.course === course &&
            !['Recusada', 'Concluída', 'Cancelada'].includes(w.status),
        )
      )
        fail(
          'Já existe uma inscrição para esta técnica e telemóvel. Contacte a Viquissil pelo Instagram.',
        );
      const data = {
        name: form?.name || user.name,
        phone: form?.phone || user.phone,
        email: user.email,
        age: form?.age ?? user.age,
        course,
        intent: 'workshop',
        city: form?.city || user.city,
        municipality: d.district ? null : d.municipality,
        district: d.district || null,
        location_version: d.district ? 3 : 2,
        days: [],
        dates: [...new Set([d.date, d.date2, d.date3].filter(Boolean))],
        fullDay: true,
        materials_commitment: d.materials_commitment,
        notes: String(d.notes || '').slice(0, 2000),
      };
      row = await engine.api('workshops', 'POST', data);
      row = state.workshops.find((w) => w.id === row.id);
      row.guest = false;
      row.district = d.district || null;
      row.municipality = d.district ? null : d.municipality;
      row.cancellation_policy = cancellation;
      row.cancellation_accepted_at = new Date().toISOString();
    }
    // WhatsApp transactional notifications: explicit opt-in (unticked by default) with proof.
    row.whatsapp_consent =
      d.whatsapp_consent === true
        ? {
            granted: true,
            at: new Date().toISOString(),
            version: CONSENT_VERSION,
            text: CONSENT_TEXT,
            phone: phoneE164(user.phone || d.phone) || null,
            identity: identity?.id || null,
            source: 'checkout',
            request_hash: fingerprint || null,
          }
        : { granted: false, at: new Date().toISOString(), version: CONSENT_VERSION };
    const out = receipt(state, kind, row);
    state.guest_requests.push({
      key: d.request_id,
      fingerprint,
      account_identity: identity.id,
      kind,
      id: row.id,
      receipt: out,
      created: new Date().toISOString(),
    });
    // Only short-lived retry receipts are retained; the actual booking remains in its normal table.
    state.guest_requests = state.guest_requests.filter(
      (r) => Date.parse(r.created) > Date.now() - 86400000,
    );
    return out;
  });
}
