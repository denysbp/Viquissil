import { canReschedule } from '../public/reschedule-window.mjs';
import { bookingCategory, requireBookingCategory } from './service-focus.mjs';
import { monthlyReports } from './monthly-reports.mjs';
import {
  businessSummary,
  businessAction,
  contactVersion,
  checkApprovalPermission,
} from './business-management.mjs';
import {
  workshopDayCount,
  workshopAvailability,
  workshopParticipantCount,
} from './workshop-capacity.mjs';
import { agendaManagement, personalOverlap } from './agenda-management.mjs';
import { workshopInformation } from './workshop-information.mjs';
import { confirmAvailableWorkshop } from './workshop-confirmation.mjs';
import { onlineAction, onlineView } from './online-workshops.mjs';
import { inPersonView, attendanceLocation } from './in-person.mjs';
import { municipalities } from './municipalities.mjs';
import { continentalDistricts, bookingZoneForDistrict } from './districts.mjs';
import {
  practicalAction,
  practicalView,
  practicalOverlap,
  TEST_INVITED,
  TEST_BOOKED,
  TEST_DONE,
} from './practical.mjs';
import { validateEmployment, validatePeriods, weeklySchedule } from './work-profile.mjs';
import { interviewAction, interviewView, experienced } from './interviews.mjs';
import { accessAction, rolesFor, hasRole } from './access.mjs';
import { M } from './materials.mjs';
import { operationsAction, isManager, audience, profileReady } from './operations.mjs';
import {
  serviceAvailability,
  hasServiceProfessionals,
  capacityFree,
  openCategories,
} from './capacity.mjs';
import { trashAction, hideTrashed } from './trash.mjs';
import {
  serviceGuides,
  guideVersion,
  careAction,
  mentorView,
  materialsReady,
  accrueMentor,
  isMentor,
} from './care.mjs';
import {
  ensureCatalogue,
  specialQuote,
  vipAndQuotes,
  vipPrice,
  vipQuote,
  ilianaBusy,
  ilianaPayment,
} from './catalogue.mjs';
import {
  validateSchedule,
  slotFree,
  availableSlots,
  requestTimes,
  growthAction,
  enqueueReminders,
} from './growth.mjs';
import {
  specialties,
  phone9,
  normalizePhone,
  phoneE164,
  validAge,
  fullName,
} from './validation.mjs';
import { VQPricing, VQWorkshop } from './rules.mjs';
import { applyServicePromotion } from './service-promotion.mjs';
import { STRIPE_CONFIRMATION } from './payment-system.mjs';
export const HOME_TRAVEL_FEE = 0; // Deslocação GRÁTIS, valor parametrizável no futuro.
import { workshopPayable, confirmWorkshopPayment } from './workshop-payment.mjs';
const canAcceptByDirection = (u, d) => u.role === 'admin' && d.direction_approval === true;
const canAcceptPortfolio = (u, a, d) =>
  u.role === 'admin' &&
  d.portfolio_reviewed === true &&
  experienced(a) &&
  !!(a?.portfolio || a?.portfolioPhotos?.length || a?.portfolioFiles?.length);
function activeEngine(db, uid) {
  ensureCatalogue(db);
  if (db.settings.payment_iban_version !== '2026-11-01') {
    db.settings.payment_iban = 'PT50356000019001578758961';
    db.settings.payment_iban_version = '2026-11-01';
  }
  const priceFor = (d) => {
    if (d.quote_id) {
      const q = db.service_quotes?.find(
        (q) =>
          q.id === Number(d.quote_id) &&
          q.user_id === uid &&
          q.category_id === Number(d.category_id) &&
          q.status === 'Orçamento enviado',
      );
      if (!q) throw Error('Orçamento indisponível.');
      return VQPricing.discountQuote({
        total: q.total,
        minutes: q.duration,
        lines: ['Orçamento #' + q.id + ' · ' + q.notes],
      }, d);
    }
    const baseQuote = VQPricing.applyRules(
      specialQuote(d) || VQPricing.quote(d, db.bookings, uid),
      d,
      db.pricing_rules || [],
    );
    // O mesmo desconto para novas reservas normais, públicas ou no painel.
    // VIP e orçamentos personalizados mantêm as respetivas condições.
    const q = applyServicePromotion(baseQuote, d);
    if (d.texture && [1, 7, 9].includes(Number(d.category_id)))
      q.lines.push('Cabelo natural: ' + d.texture);
    if (d.stretch === false && [1, 5, 7, 8, 9].includes(Number(d.category_id)))
      q.lines.push(
        'A cliente responsabiliza-se por trazer o cabelo devidamente esticado com o secador.',
      );
    // Durante o lançamento, a deslocação é grátis, sem alterar o desconto no serviço.
    if (d.location_type === 'home' && q.total !== null && q.total !== undefined) {
      const material = q.material_total || 0;
      const service = (q.service_total ?? q.total - material) + HOME_TRAVEL_FEE;
      const deposit = VQPricing.serviceDeposit(service);
      Object.assign(q, {
        total: service + material,
        service_total: service,
        ...(q.original_total !== undefined
          ? {
              original_total: q.original_total + HOME_TRAVEL_FEE,
              original_service_total: q.original_service_total + HOME_TRAVEL_FEE,
            }
          : {}),
        material_total: material,
        service_deposit: deposit,
        upfront_total: deposit + material,
        remaining_due: service - deposit,
        travel_total: HOME_TRAVEL_FEE,
        lines: [...q.lines, 'Com deslocação · GRÁTIS · ' + (HOME_TRAVEL_FEE / 100).toFixed(2) + ' €'],
      });
    }
    if (!d.vip && Number.isInteger(q.total)) {
      const material = q.material_total || 0;
      const service = q.service_total ?? q.total - material;
      const deposit = VQPricing.serviceDeposit(service);
      Object.assign(q, { service_total: service, deposit_percent: VQPricing.DEPOSIT_PERCENT, service_deposit: deposit,
        upfront_total: deposit + material, remaining_due: q.total - deposit - material });
    }
    return q;
  };
  const window = { VQPricing, VQWorkshop },
    copy = (x) => JSON.parse(JSON.stringify(x)),
    now = () => new Date().toISOString(),
    save = () => {};
  const zone = (zones, city) =>
    ['Lisboa', 'Margem Sul', 'Setúbal'].includes(city) ||
    zones.includes(city) ||
    zones.includes('Todo o Portugal');
  const next = (t) => Math.max(db._reservedIds?.[t] || 0, ...db[t].map((x) => x.id || 0)) + 1;
  const add = (t, v) => {
    const row = { id: next(t), ...v };
    db[t].push(row);
    return row;
  };
  const fail = (m) => {
    throw Error(m);
  };
  const notify = (user_id, kind, message, booking_id) =>
    add('notifications', { user_id, kind, message, booking_id, read: 0, created: now() });
  function view(personal = false, management = false, forced = null) {
    const u = db.users.find((u) => u.id === uid);
    if (!u) fail('Escolha um perfil para entrar.');
    if (u.role === 'mentor' && !forced && !management && !personal) return mentorView(db, u);
    for (const c of db.categories) {
      if (c.id === 1) c.base_price = 3000;
      if (c.id === 2) c.base_price = 1500;
      if (c.id === 3) c.base_price = 2000;
    }
    const role = forced || (management ? 'coordinator' : personal ? 'client' : u.role),
      pro = db.professionals.find((p) => p.user_id === uid),
      admin = role === 'admin',
      staff = role === 'staff',
      manager = admin || role === 'coordinator';
    const bookings = db.bookings
      .filter(
        (b) =>
          (!b.vip || admin || b.client_id === uid) &&
          (role === 'client'
            ? b.client_id === uid
            : role === 'professional'
              ? (b.professional_id === uid &&
                  pro?.active &&
                  JSON.parse(pro.skills || '[]').includes(
                    db.categories.find((c) => c.id === b.category_id)?.name,
                  )) ||
                (b.status === 'pending' &&
                  b.excluded_professional_id !== uid &&
                  (!b.preferred_professional_id || b.preferred_professional_id === uid) &&
                  b.payment_status === 'confirmed' &&
                  pro?.active &&
                  pro.available &&
                  profileReady(u) &&
                  capacityFree(db, pro, b) &&
                  zone(JSON.parse(pro.zones), b.city) &&
                  JSON.parse(pro.skills).includes(
                    db.categories.find((c) => c.id === b.category_id)?.name,
                  ) &&
                  !db.declines.some((d) => d.booking_id === b.id && d.professional_id === uid))
              : true),
      )
      .map((b) => {
        const row = {
          ...b,
          client_name: b.vip_name || db.users.find((u) => u.id === b.client_id)?.name || 'Cliente',
          client_phone: b.vip_phone || db.users.find((u) => u.id === b.client_id)?.phone,
          professional_name: db.users.find((u) => u.id === b.professional_id)?.name || null,
          ...(admin ? {
            professional_studio: db.professionals.find(p => p.user_id === b.professional_id)?.studio_address || '',
            contact_version: contactVersion(db, b),
          } : {}),
          professional_phone: db.users.find((u) => u.id === b.professional_id)?.phone,
          professional_photo: db.users.find((u) => u.id === b.professional_id)?.photo,
          client_photo:
            b.professional_id && ['confirmed', 'completed'].includes(b.status)
              ? db.users.find((u) => u.id === b.client_id)?.photo
              : null,
          category: b.custom_service || db.categories.find((c) => c.id === b.category_id)?.name,
        };
        if (
          role === 'professional' &&
          (b.professional_id !== uid || !['confirmed', 'completed'].includes(b.status))
        ) {
          row.address = null;
          row.municipality = null;
          row.district = null;
          row.client_instagram = null;
          row.locality = null;
          row.client_phone = null;
          row.client_name = 'Cliente Viquissil';
          row.client_id = null;
          row.service_config = undefined;
          row.professional_phone = null;
          row.professional_photo = null;
          row.client_photo = null;
        }
        if (
          b.professional_id &&
          ['confirmed', 'completed'].includes(b.status) &&
          ((manager && !b.vip) || admin || b.client_id === uid || b.professional_id === uid)
        ) {
          const ratings = db.reviews.filter((r) => r.professional_id === b.professional_id);
          row.professional_completed = db.bookings.filter(
            (x) => x.professional_id === b.professional_id && x.status === 'completed',
          ).length;
          row.professional_review_count = ratings.length;
          row.professional_rating = ratings.length
            ? ratings.reduce((n, r) => n + r.rating, 0) / ratings.length
            : null;
        }
        if (!admin) delete row.client_contact;
        if (!admin && !(role === 'professional' && b.professional_id === uid))
          delete row.result_photos;
        row.preferred_professional_name = b.preferred_professional_id
          ? db.users.find((x) => x.id === b.preferred_professional_id)?.name
          : null;
        if (staff) {
          delete row.address;
          delete row.client_phone;
          delete row.service_config;
          delete row.client_photo;
          delete row.professional_photo;
        }
        return row;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
    const out = {
      user: { ...copy(u), role, account_role: u.role },
      service_guides: serviceGuides,
      demo: false,
      payment_contact: db.settings.instagram_handle || '',
      bookings,
      catalog: db.categories.filter((c) => bookingCategory(c.id)),
      options: db.options,
      notifications: db.notifications
        .filter((n) => n.user_id === uid)
        .slice(-40)
        .reverse(),
      reviews: db.reviews
        .filter(
          (r) =>
            (!db.bookings.find((b) => b.id === r.booking_id)?.vip ||
              admin ||
              r.client_id === uid) &&
            (role === 'client'
              ? r.client_id === uid
              : role === 'professional'
                ? r.professional_id === uid
                : true),
        )
        .map((r) => ({ ...r, client_name: db.users.find((u) => u.id === r.client_id)?.name })),
    };
    out.workshops = db.workshops.filter((a) => admin || a.user_id === uid);
    out.workshop_sessions = db.workshop_sessions
      .filter(
        (s) =>
          admin || s.students.some((id) => db.workshops.find((a) => a.id === id)?.user_id === uid),
      )
      .map((s) =>
        admin
          ? s
          : {
              ...s,
              students: s.students.filter(
                (id) => db.workshops.find((a) => a.id === id)?.user_id === uid,
              ),
              count: s.students.length,
            },
      );
    if (manager)
      Object.assign(out, {
        clients: db.users
          .filter((u) => !u._trash && u.role === 'client')
          .map(({ identity_id, ...u }) => u),
        professionals: db.professionals.map((p) => ({
          ...p,
          ...Object.fromEntries(
            ['name', 'phone', 'city', 'municipality', 'locality'].map((k) => [
              k,
              db.users.find((u) => u.id === p.user_id)[k],
            ]),
          ),
        })),
        ...(admin
          ? {
              finance: db.finance,
              settings: db.settings,
              audit: db.audit,
              team: db.users
                .filter((x) => x.role === 'coordinator' || x.coordinator_enabled === true)
                .map(({ identity_id, ...x }) => x),
            }
          : {}),
      });
    if (manager || staff) out.issues = db.issues;
    if (manager) out.applications = admin ? db.applications : [];
    if (staff) {
      out.bookings = [];
      out.reviews = [];
      delete out.applications;
      delete out.issues;
    }
    if (pro) out.professional = pro;
    if (role === 'client') out.addresses = db.addresses.filter((a) => a.user_id === uid);
    delete out.user.identity_id;
    out.marketing = ['admin', 'staff'].includes(role) ? db.marketing : [];
    if (['admin', 'staff'].includes(role)) out.campaigns = db.campaigns || [];
    out.vip_access =
      db.vip_access?.some((a) => a.email.toLowerCase() === u.email.toLowerCase() && a.active) ||
      false;
    if (admin || out.vip_access || bookings.some((b) => b.vip))
      out.vip_payment = { ...ilianaPayment };
    if (admin || out.vip_access || bookings.some((b) => b.vip)) {
      const owner = db.users.find((p) => p.id === 1 && !p._trash);
      out.iliana_profile = {
        name: owner?.name || 'Iliana Quissanga',
        photo: owner?.photo ? '/api/iliana-photo' : null,
        phone: owner?.phone || ilianaPayment.mbway,
        about:
          'Profissional privada de beleza ao domicílio. Atendimento no local combinado com o cliente.',
      };
    }
    out.service_quotes = (db.service_quotes || []).filter((q) => admin || q.user_id === uid);
    if (admin) {
      out.panel_access = db.users
        .filter((x) => !x._trash && x.id !== 1)
        .map((x) => ({
          email: x.email,
          name: x.name,
          user_id: x.id,
          approve_bookings: x.approve_bookings !== false,
          approve_professionals: false,
          roles: rolesFor(x),
          pending: !x.identity_id,
          skills: JSON.parse(db.professionals.find((p) => p.user_id === x.id)?.skills || '[]'),
          zones: JSON.parse(
            db.professionals.find((p) => p.user_id === x.id)?.zones || '["Lisboa","Margem Sul"]',
          ),
        }));
      out.mentors = db.users
        .filter((u) => isMentor(u) && !u._trash)
        .map(({ identity_id, ...u }) => u);
      out.mentor_earnings = db.mentor_earnings || [];
      out.vip_accounts = db.vip_access || [];
      out.sms_outbox = (db.sms_outbox || []).map(({ body, to, ...x }) => x);
      out.inventory = db.inventory || [];
      out.stock_movements = db.stock_movements || [];
      out.reminder_runs = db.reminder_runs || [];
    }
    out.messages = db.messages.filter((m) =>
      db.bookings.some(
        (b) =>
          b.id === m.booking_id &&
          ((manager && !b.vip) || admin || b.client_id === uid || b.professional_id === uid),
      ),
    );
    if (personal && u.role === 'professional') {
      out.notifications = out.notifications.filter(
        (n) =>
          !n.booking_id || db.bookings.some((b) => b.id === n.booking_id && b.client_id === uid),
      );
      out.messages = out.messages.filter((m) =>
        db.bookings.some((b) => b.id === m.booking_id && b.client_id === uid),
      );
    }
    if (personal && u.role === 'professional')
      out.application = db.applications.filter((x) => x.user_id === uid).at(-1) || null;
    if (role === 'professional' && !pro?.active) {
      out.bookings = [];
      out.reviews = [];
      out.messages = [];
      out.notifications = out.notifications.filter((n) =>
        [
          'Decisão da candidatura',
          'Acesso profissional',
          'Nova candidatura profissional',
          'Inscrição recebida',
          'Workshop · decisão',
          'Workshop confirmado',
          'Workshop concluído',
        ].includes(n.kind),
      );
      out.professional_pending = true;
      out.application = db.applications.filter((x) => x.user_id === uid).at(-1) || null;
    }
    if (role === 'professional' && !personal) {
      const visible = new Set(out.bookings.map((b) => b.id));
      out.messages = out.messages.filter((m) => visible.has(m.booking_id));
      out.notifications = out.notifications.filter(
        (n) => !n.booking_id || visible.has(n.booking_id),
      );
      out.reviews = out.reviews.filter((r) => !r.booking_id || visible.has(r.booking_id));
    }
    if (isMentor(u) && !personal) {
      const m = mentorView(db, u);
      out.user.mentor_enabled = true;
      out.mentoring = {
        workshops: m.workshops,
        workshop_sessions: m.workshop_sessions,
        mentor_earnings: m.mentor_earnings,
      };
    }
    out.approval_permissions = {
      bookings: u.approve_bookings !== false,
      professionals: admin,
    };
    if (admin) {
      out.business_summary = businessSummary(db);
      out.monthly_reports = monthlyReports(db);
    }
    out.panel_roles = rolesFor(u);
    out.material_rules = { version: M.version, lists: M.lists, titles: M.titles };
    out.service_availability = serviceAvailability(db);
    out.pricing_rules = db.pricing_rules || [];
    out.payment_iban = db.settings.payment_iban || '';
    out.payment_name = db.settings.payment_name || '';
    out.daily_limit = db.settings.daily_limit || 1;
    if (manager) out.audience = audience(db);
    if (admin || role === 'staff') {
      out.daily_marketing = (db.daily_marketing || []).filter(
        (r) => admin || (r.account || 'viquissil') === 'viquissil',
      );
      if (admin)
        out.marketing_team = db.users
          .filter((x) => !x._trash && x.role === 'staff')
          .map(({ identity_id, ...x }) => x);
    }
    return copy(out);
  }
  async function api(path, method = 'GET', d = {}) {
    d = d || {};
    if (d.phone !== undefined) {
      const phone = normalizePhone(d.phone);
      if (!phone) fail('Indique um telemóvel válido com o indicativo do país.');
      d = { ...d, phone };
    }
    db.workshops ||= [];
    db.workshop_sessions ||= [];
    const u = db.users.find((u) => u.id === uid);
    if (!u) fail('Inicie sessão para continuar.');
    // Pending requests never expire automatically.
    if (path === 'panel-access' && (d.roles || []).includes('professional')) {
      const target = db.users.find(
        (x) => x.email?.toLowerCase() === String(d.email || '').toLowerCase(),
      );
      const a = db.applications.filter((a) => a.user_id === target?.id && !a._trash).at(-1);
      if (
        a &&
        (experienced(a) || a.interview_required) &&
        !(a.practical_required ? a.practical_passed_at : a.interview_completed_at) &&
        !db.professionals.find((p) => p.user_id === target?.id)?.active
      )
        throw Error('Conclua primeiro a videochamada com Iliana.');
    }
    const access = accessAction(db, u, path, d);
    if (access) return access;
    const panels = {
      'professional-state': 'professional',
      'mentor-state': 'mentor',
      'marketing-state': 'staff',
    };
    if (panels[path]) {
      if (!hasRole(u, panels[path])) fail('Sem acesso a este painel.');
      if (panels[path] === 'mentor')
        return {
          ...mentorView(db, u),
          user: { ...copy(u), identity_id: undefined, role: 'mentor', account_role: u.role },
          panel_roles: rolesFor(u),
          material_rules: { version: M.version, lists: M.lists, titles: M.titles },
        };
      return view(false, false, panels[path]);
    }
    const op = operationsAction(db, u, path, d);
    if (op) return op;
    if (path === 'management-state') {
      if (!isManager(u)) fail('Sem acesso à gestão.');
      return view(false, true);
    }
    if (path === 'state') return view();
    if (path === 'client-state') return view(true);
    if (isMentor(u) && /^workshop-sessions\/\d+\/attendance$/.test(path))
      return careAction(db, u, path, d);
    if (
      u.role === 'professional' &&
      !u.coordinator_enabled && !d[STRIPE_CONFIRMATION] &&
      !db.professionals.find((p) => p.user_id === uid)?.active &&
      ![
        'profile',
        'notifications/read',
        'workshops',
        'professional-application',
        'materials',
        'messages',
        'bookings',
        'slots',
        'service-quote',
        'service-quotes',
        'addresses',
      ].includes(path) &&
      !/^bookings\/\d+\/(review|reschedule|issue|other_professional)$/.test(path)
    )
      fail('Aguarde a aprovação da direção para aceder aos pedidos.');
    if (
      u.role === 'coordinator' &&
      !hasRole(u, 'professional') &&
      !['profile', 'notifications/read', 'professional-application', 'workshops'].includes(path) &&
      !/^bookings\/\d+\/(confirm_payment|reject_payment|confirm_booking|issue)$/.test(path) &&
      !/^applications\/\d+$/.test(path) &&
      !/^professionals\/\d+$/.test(path)
    )
      fail('Sem permissão para esta área.');
    if (
      u.role === 'mentor' && !d[STRIPE_CONFIRMATION] &&
      !hasRole(u, 'professional') &&
      !['profile', 'notifications/read', 'professional-application', 'workshops'].includes(path) &&
      !/^workshop-sessions\/\d+\/attendance$/.test(path)
    )
      fail('Sem acesso a esta área.');
    const allow = (...roles) => {
      if (
        !roles.includes(u.role) &&
        !(u.coordinator_enabled === true && roles.includes('coordinator')) &&
        !(u.role === 'professional' && roles.includes('client'))
      )
        fail('Este perfil não tem permissão para esta operação.');
    };
    if (path === 'slots') {
      allow('client', 'admin');
      if (d.vip === true) {
        if (
          u.role !== 'admin' &&
          !db.vip_access?.some((a) => a.email === u.email.toLowerCase() && a.active)
        )
          fail('Acesso VIP não autorizado.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) fail('Escolha uma data.');
        return {
          slots: Array.from({ length: 24 }, (_, i) => ({
            professional_id: 1,
            time: String(i).padStart(2, '0') + ':00',
            name: 'Iliana',
          })).filter(
            (s) =>
              Date.parse(d.date + 'T' + s.time + ':00Z') > Date.now() &&
              !ilianaBusy(db, d.date, null, s.time, priceFor(d).minutes || 60),
          ),
          checked_at: now(),
        };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
          !(['Lisboa', 'Margem Sul'].includes(d.city) ||
            (continentalDistricts.includes(d.district) && d.city === bookingZoneForDistrict(d.district))))
        fail('Escolha uma data e um distrito válido.');
      const q = priceFor(d);
      let previous = null;
      if (d.repeat_from) {
        previous = db.bookings.find(
          (b) => b.id === Number(d.repeat_from) && b.client_id === uid && b.status === 'completed',
        );
        if (!previous) fail('Marcação anterior inválida.');
      }
      if (q.total === null) return { slots: [], checked_at: now() };
      if (d.public_promotion && !previous) {
        const match = {date:d.date, city:d.city, category_id:Number(d.category_id), duration:q.minutes};
        const candidates = db.professionals.filter(p => !p._trash &&
          (!d.referral_professional_id || p.user_id === d.referral_professional_id) &&
          profileReady(db.users.find(u => u.id === p.user_id && !u._trash && u.active !== 0)));
        return {checked_at:now(), slots:requestTimes(d.date, q.minutes).map(time => ({
          time, professional_id:candidates.find(p => slotFree(db, p, {...match,time}))?.user_id || null,
        }))};
      }
      const hasLocalProfessional = db.professionals.some((p) =>
        p.active && p.available !== 0 &&
        zone(JSON.parse(p.zones || '[]'), d.city) &&
        JSON.parse(p.skills || '[]').includes(db.categories.find((x) => x.id === Number(d.category_id))?.name));
      if ((!hasServiceProfessionals(db, d.category_id) || (d.district && !hasLocalProfessional)) && !previous)
        return {
          manual_confirmation: true,
          slots: Array.from({ length: 13 }, (_, i) => ({
            professional_id: null,
            time: String(i + 8).padStart(2, '0') + ':00',
            name: 'Horário pretendido · confirmação pela direção',
          })).filter((s) => Date.parse(d.date + 'T' + s.time + ':00Z') > Date.now()),
          checked_at: now(),
        };
      return {
        slots: availableSlots(db, {
          date: d.date,
          city: d.city,
          category_id: Number(d.category_id),
          duration: q.minutes,
          preferred_professional_id:
            previous && d.same_professional === true ? previous.professional_id : null,
          excluded_professional_id:
            previous && d.same_professional !== true ? previous.professional_id : null,
        }),
        checked_at: now(),
      };
    }
    if (path === 'service-quote') {
      allow('admin', 'client');
      const q = priceFor(d);
      if (d.vip === true) {
        if (
          u.role !== 'admin' &&
          !db.vip_access?.some((a) => a.email === u.email.toLowerCase() && a.active)
        )
          fail('Acesso VIP não autorizado.');
        return vipQuote(
          q,
          d.city,
          u.role === 'admin' && d.vip_minutes ? Number(d.vip_minutes) : undefined,
        );
      }
      return q;
    }
    const care = careAction(db, u, path, d);
    if (care) return care;
    const special = vipAndQuotes(
      db,
      u.role === 'professional' && path === 'service-quotes' ? { ...u, role: 'client' } : u,
      path,
      d,
      priceFor,
    );
    if (special) return special;
    const growth = growthAction(db, u, path, d);
    if (growth) {
      add('audit', { user_id: uid, action: path, created: now() });
      return growth;
    }
    if (path === 'workshops' && method === 'POST') {
      if (
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date()) >
        window.VQWorkshop.bookingEnd
      )
        fail('As marcações de workshop desta campanha terminaram em 30 de novembro de 2026.');
      d = { ...d, course: M.canonicalCourse(d.course) };
      const commitment = M.validate([d.course], d.materials_commitment);
      if (
        d.source !== undefined &&
        !['TikTok', 'Instagram', 'YouTube', 'Amigos ou família', 'Facebook'].includes(d.source)
      )
        fail('Escolha como soube da Viquissil.');
      const W = window.VQWorkshop,
        intent = d.intent === 'team' ? 'team' : 'workshop';
      if (!phone9(d.phone)) fail('Indique um telemóvel válido com o indicativo do país.');
      if (!validAge(d.age)) fail('Indique a sua idade.');
      if (
        !W.courses.includes(d.course) ||
        !d.name?.trim() ||
        !d.phone?.trim() ||
        (!u.guest && !/^\S+@\S+\.\S+$/.test(d.email || '')) ||
        d.fullDay !== true
      )
        fail('Escolha uma técnica e complete os contactos e a disponibilidade.');
      if (
        intent === 'team' &&
        (Number(d.age) < 16 ||
          d.eligibility !== true ||
          !String(d.about || '').trim() ||
          !String(d.motivation || '').trim())
      )
        fail('Para concorrer à equipa, confirme que é mulher, tem 16 anos ou mais e apresente-se.');
      const days = [...new Set(d.days || [])],
        dates = [...new Set(d.dates || [])];
      if (
        days.some((x) => !['Sábado', 'Domingo'].includes(x)) ||
        dates.some((x) => !W.bookable(x) || x < now().slice(0, 10)) ||
        (!days.length && !dates.length)
      )
        fail(
          'Escolha sábados ou domingos de novembro de 2026. Dezembro e 2027 estão indisponíveis.',
        );
      if (dates.some((date) => workshopDayCount(db, date) >= W.capacity))
        fail('Dia lotado: já tem cinco formandas. Escolha outra data com vagas.');
      if (
        !dates.length &&
        days.length &&
        !workshopAvailability(db).some(
          (r) =>
            !r.full &&
            days.includes(new Date(r.date + 'T12:00Z').getUTCDay() === 6 ? 'Sábado' : 'Domingo'),
        )
      )
        fail('Não há vagas nos dias indicados. Escolha outra disponibilidade.');
      if (
        db.workshops.some(
          (a) =>
            a.user_id === uid &&
            a.course === d.course &&
            !['Recusada', 'Concluída'].includes(a.status),
        )
      )
        fail('Já tem uma inscrição ativa para esta técnica.');
      const free = W.fee() === 0,
        phone = phoneE164(d.phone);
      if (
        free &&
        db.workshops.some(
          (a) =>
            (a.user_id === uid || phoneE164(a.phone) === phone) &&
            a.promotion &&
            a.course !== d.course,
        )
      )
        fail(
          'A oferta permite escolher apenas uma técnica. Para outra técnica, inscreva-se após a campanha.',
        );
      const a = add('workshops', {
        user_id: uid,
        course: d.course,
        materials_commitment: commitment,
        intent,
        name: d.name.trim(),
        age: Number(d.age),
        phone: d.phone.trim(),
        email: u.email,
        experience: String(d.experience || 'Sem experiência').slice(0, 100),
        source: String(d.source || '').slice(0, 200),
        days,
        dates,
        fullDay: true,
        notes: String(d.notes || '').slice(0, 2000),
        about: intent === 'team' ? String(d.about).slice(0, 2000) : '',
        motivation: intent === 'team' ? String(d.motivation).slice(0, 2000) : '',
        eligibility: intent === 'team',
        price: W.fee(),
        list_price: W.price,
        promotion: free,
        hours: W.hours,
        status: 'Recebida',
        created: now(),
        session_id: null,
        decision_note: '',
      });
      notify(
        uid,
        'Inscrição recebida',
        'Recebemos a inscrição em ' +
          a.course +
          '. ' +
          (free ? 'Oferta registada antes do fim da campanha. ' : '') +
          'A data depende da confirmação da direção; não garante entrada na equipa.',
        null,
      );
      notify(1, 'Workshop · nova inscrição', a.name + ' escolheu ' + a.course + '.', null);
      save();
      return copy(a);
    }
    const paidWorkshop = path.match(/^workshops\/(\d+)\/confirm_payment$/);
    if (paidWorkshop) {
      // Manual verification for amounts received outside Stripe (e.g. bank transfer).
      if (method !== 'POST') fail('Use POST.');
      allow('admin');
      if (d.verified !== true) fail('Confirme que verificou a receção do pagamento do workshop.');
      const a = db.workshops.find((x) => x.id === Number(paidWorkshop[1]));
      const blocked = workshopPayable(a);
      if (blocked) fail(blocked);
      confirmWorkshopPayment(db, a, { by: uid, method: 'Pagamento verificado pela direção' });
      add('audit', { user_id: uid, action: 'workshop.payment', record_id: a.id, created: now() });
      save();
      return { ok: true };
    }
    const autoWorkshop = path.match(/^workshops\/(\d+)\/confirm-available$/);
    if (autoWorkshop) {
      if (method !== 'POST') fail('Use POST.');
      return confirmAvailableWorkshop(db, u, Number(autoWorkshop[1]), d, (state) =>
        activeEngine(state, uid),
      );
    }
    const wa = path.match(/^workshops\/(\d+)\/(accept|reject|assign)$/);
    if (wa) {
      allow('admin');
      const a = db.workshops.find((x) => x.id === Number(wa[1]));
      if (!a) fail('Inscrição não encontrada.');
      const action = wa[2],
        W = window.VQWorkshop;
      if (action === 'accept' || action === 'reject') {
        if (a.status !== 'Recebida') fail('Esta inscrição já foi analisada.');
        a.status = action === 'accept' ? 'Aceite · aguarda turma' : 'Recusada';
        a.decision_note = String(d.note || '').slice(0, 2000);
        notify(
          a.user_id,
          'Workshop · decisão',
          action === 'accept'
            ? 'Inscrição aceite em ' +
                a.course +
                '. A direção vai combinar a data consigo. Local: ' +
                attendanceLocation.address +
                ', ' +
                attendanceLocation.postal_code +
                ' ' +
                attendanceLocation.locality +
                '. Telefone: ' +
                attendanceLocation.phone
            : 'Inscrição recusada. ' + a.decision_note,
          null,
        );
      }
      if (action === 'assign') {
        if (a.status !== 'Aceite · aguarda turma' || a.session_id)
          fail('Aceite primeiro uma inscrição ainda sem turma.');
        if (!W.bookable(d.date) || d.date < now().slice(0, 10) || !W.available(a, d.date))
          fail(
            'Escolha uma data disponível até 30 de novembro de 2026, ao fim de semana. Dezembro e 2027 estão indisponíveis.',
          );
        if (personalOverlap(db, d.date, '08:00', '18:00'))
          fail('Existe um compromisso pessoal neste horário.');
        if (practicalOverlap(db, d.date, '08:00', 600))
          fail('Já existe um teste presencial neste horário. Escolha outro dia para o workshop.');
        if (
          db.bookings.some(
            (b) =>
              !b._trash &&
              (b.vip || b.professional_id === 1) &&
              ['confirmed', 'completed'].includes(b.status) &&
              b.date <= d.date &&
              new Date(Date.parse(b.date + 'T' + b.time + ':00Z') + (b.duration || 60) * 60000)
                .toISOString()
                .slice(0, 10) >= d.date,
          )
        )
          fail('Iliana tem um atendimento nesta data. Escolha outro dia para o workshop.');
        let s = db.workshop_sessions.find(
          (s) => !s._trash && s.status !== 'Cancelada' && s.date === d.date,
        );
        if (
          s &&
          s.students.some((id) => db.workshops.find((w) => w.id === id)?.price > 0 !== a.price > 0)
        )
          fail('Separe as inscrições gratuitas das pagas em turmas diferentes.');
        if (workshopDayCount(db, d.date) >= W.capacity || (s && s.status === 'Concluída'))
          fail('Esta turma já tem cinco alunas ou está concluída.');
        if (
          db.workshops.some(
            (x) =>
              x.user_id === a.user_id &&
              x.session_id &&
              db.workshop_sessions.find((s) => s.id === x.session_id)?.date === d.date,
          )
        )
          fail('Esta aluna já está inscrita nesse dia.');
        if (!s)
          s = add('workshop_sessions', {
            course: a.course,
            date: d.date,
            students: [],
            status: 'Confirmada',
            hours: W.hours,
            start: '08:00',
            end: '18:00',
          });
        s.students.push(a.id);
        s.courses = [
          ...new Set(
            s.students.map((id) => db.workshops.find((w) => w.id === id)?.course).filter(Boolean),
          ),
        ];
        s.course = s.courses.length > 1 ? 'Várias técnicas' : s.courses[0];
        s.status = 'Confirmada';
        a.session_id = s.id;
        a.status = 'Confirmada';
        const student = db.users.find((person) => person.id === a.user_id && !person._trash);
        if (student) {
          student.workshop_student = true;
          student.guest = false;
          if (!student.identity_id) student.invited = true;
        }
        notify(
          a.user_id,
          'Workshop confirmado',
          workshopInformation(a, s, attendanceLocation).message,
          null,
        );
      }
      add('audit', { user_id: uid, action: 'workshop.' + action, record_id: a.id, created: now() });
      save();
      return { ok: true };
    }
    const ws = path.match(/^workshop-sessions\/(\d+)\/complete$/);
    if (ws) {
      allow('admin');
      const s = db.workshop_sessions.find((x) => x.id === Number(ws[1]));
      if (s && workshopParticipantCount(db, s, { attended: true }) < window.VQWorkshop.minimum)
        fail(
          'O workshop só pode realizar-se com pelo menos duas alunas. Reúna o mínimo de 2 participantes antes de concluir.',
        );
      if (
        s &&
        s.students.some((id) => db.workshops.find((a) => a.id === id)?.price > 0) &&
        !s.mentor_id
      )
        fail('Atribua uma mentora à turma paga antes de registar a conclusão.');
      if (
        !s ||
        s.status !== 'Confirmada' ||
        !s.students.length ||
        s.students.length > 5 ||
        s.date > now().slice(0, 10)
      )
        fail(
          'Só pode concluir uma turma confirmada, com duas a cinco alunas, após a data do workshop.',
        );
      s.status = 'Concluída';
      accrueMentor(db, s);
      for (const id of s.students) {
        const a = db.workshops.find((x) => x.id === id);
        a.status = s.attendance && !s.attendance.includes(id) ? 'Não compareceu' : 'Concluída';
        if (a.status === 'Concluída') {
          const application = db.applications
            .filter((x) => x.user_id === a.user_id && !x._trash)
            .at(-1);
          if (application?.practical_result === 'workshop') application.practical_required = false;
        }
        notify(
          a.user_id,
          'Workshop concluído',
          (a.status === 'Não compareceu'
            ? 'A sua ausência foi registada no workshop de '
            : 'Concluiu o workshop de ') +
            a.course +
            '. ' +
            (a.intent === 'team' ? 'A candidatura à equipa continua sujeita a seleção.' : ''),
          null,
        );
      }
      save();
      return { ok: true };
    }

    if (path === 'bookings' && method === 'POST') {
      allow('client', 'admin');
      if (u.role !== 'admin' && !u.guest && !u.customer_account && !profileReady(u))
        fail('Complete o perfil: idade, idioma e fotografia do rosto.');
      if (u.role !== 'admin' && !serviceAvailability(db)[Number(d.category_id)])
        fail('Serviço bloqueado: não há profissionais disponíveis nesta especialidade.');
      const c = db.categories.find((x) => x.id === Number(d.category_id));
      if (!c) fail('Escolha uma categoria.');
      if (!d.date || !d.time || (!d.public_promotion && new Date(d.date + 'T' + d.time) < new Date()))
        fail('Escolha uma data e hora futuras.');
      if (d.location_type === 'studio') d.address = '';
      if ((d.location_type !== 'studio' && !d.address?.trim()) || !d.city?.trim()) fail('Preencha a morada e localidade.');
      if (!(['Lisboa', 'Margem Sul'].includes(d.city) ||
        (continentalDistricts.includes(d.district) && d.city === bookingZoneForDistrict(d.district))))
        fail('Escolha um distrito de Portugal continental válido.');
      const contact = String(d.phone || u.phone || '');
      if (!phone9(contact)) fail('Indique um telemóvel válido com o indicativo do país.');
      u.phone = contact;
      let preferred = null,
        excluded = null;
      if (d.repeat_from) {
        const previous = db.bookings.find(
          (x) => x.id === Number(d.repeat_from) && x.client_id === uid && x.status === 'completed',
        );
        if (!previous) fail('Só pode repetir uma marcação sua concluída.');
        if (d.same_professional !== true) excluded = previous.professional_id;
        if (d.same_professional === true) {
          preferred = db.professionals.find(
            (x) =>
              x.user_id === previous.professional_id &&
              x.active &&
              x.available &&
              zone(JSON.parse(x.zones), d.city) &&
              JSON.parse(x.skills).includes(c.name),
          );
          if (!preferred)
            fail(
              'Esta profissional não está disponível para este pedido. Escolha outra profissional.',
            );
        }
      }
      const options = [...new Set(d.options || [])].map((id) =>
        db.options.find((o) => o.id === id && o.category_id === c.id),
      );
      if (options.some((x) => !x)) fail('Opções inválidas.');
      if (d.quote_id && db.service_quotes?.find((q) => q.id === Number(d.quote_id))?.vip)
        fail('Use o espaço VIP para este orçamento.');
      const q = priceFor(d);
      if (q.total === null) fail('Peça um orçamento antes de reservar este serviço.');
      const total = q.total;
      let requested = null;
      if (d.public_promotion && !d.repeat_from) {
        if (!requestTimes(d.date, q.minutes).includes(d.time))
          fail('Escolha um horário futuro que permita terminar o serviço até às 22h.');
        const match = {date:d.date, time:d.time, city:d.city, category_id:c.id, duration:q.minutes};
        const free = p => !p._trash && (!d.referral_professional_id || p.user_id === d.referral_professional_id) &&
          profileReady(db.users.find(u => u.id === p.user_id && !u._trash && u.active !== 0)) && slotFree(db,p,match);
        requested = db.professionals.find(p => p.user_id === Number(d.slot_professional_id) && free(p)) ||
          db.professionals.find(free) || null;
      } else if (d.slot_professional_id) {
        requested = db.professionals.find((p) => p.user_id === Number(d.slot_professional_id));
        if (
          !requested ||
          !profileReady(db.users.find((x) => x.id === requested.user_id)) ||
          !slotFree(db, requested, {
            date: d.date,
            time: d.time,
            city: d.city,
            category_id: c.id,
            duration: q.minutes || requested?.schedule?.fallbackMinutes,
            preferred_professional_id: preferred?.user_id || null,
            excluded_professional_id: excluded,
          })
        )
          fail('Este horário já não está disponível. Volte ao calendário e escolha outro.');
      }
      const hasLocalProfessional = db.professionals.some((p) =>
        p.active && p.available !== 0 &&
        zone(JSON.parse(p.zones || '[]'), d.city) &&
        JSON.parse(p.skills || '[]').includes(c.name));
      if (
        u.role !== 'admin' &&
        !requested && (!d.public_promotion || d.repeat_from) &&
        hasServiceProfessionals(db, c.id) &&
        (!d.district || hasLocalProfessional) &&
        !db.professionals.some(
          (p) =>
            profileReady(db.users.find((x) => x.id === p.user_id)) &&
            slotFree(db, p, {
              date: d.date,
              time: d.time,
              city: d.city,
              category_id: c.id,
              duration: q.minutes,
              preferred_professional_id: preferred?.user_id || null,
              excluded_professional_id: excluded,
            }),
        )
      )
        fail('Não há profissional disponível para esta data e hora. Escolha outra.');
      const b = add('bookings', {
        client_id: uid,
        professional_id: null,
        slot_professional_id: requested?.user_id || null,
        manual_confirmation_required: !d.public_promotion && (!hasServiceProfessionals(db, c.id) || (Boolean(d.district) && !hasLocalProfessional)),
        preferred_professional_id: d.referral_professional_id || preferred?.user_id || null,
        excluded_professional_id: excluded,
        repeat_from: d.repeat_from ? Number(d.repeat_from) : null,
        eligibility_confirmed_at: now(),
        category_id: c.id,
        options: JSON.stringify(q.lines),
        duration: q.minutes || requested?.schedule?.fallbackMinutes || null,
        referenceFiles: d.referenceFiles || [],
        service_config: copy(d),
        total,
        service_total: q.service_total ?? total,
        material_total: q.material_total || 0,
        upfront_total: q.upfront_total ?? VQPricing.serviceDeposit(total),
        remaining_due: q.remaining_due ?? total - VQPricing.serviceDeposit(total),
        commission: q.service_deposit ?? VQPricing.serviceDeposit(total),
        deposit_percent: q.deposit_percent ?? VQPricing.DEPOSIT_PERCENT,
        campaign_percent: q.campaign_percent ?? 0,
        campaign_discount: q.campaign_discount ?? 0,
        status: 'awaiting_payment',
        payment_status: 'pending',
        date: d.date,
        time: d.time,
        address: d.address,
        city: d.city,
        district: d.district || null,
        created: now(),
        expires: null,
        sms_consent: d.sms_consent === true,
      });
      if (d.quote_id) {
        const quote = db.service_quotes.find((q) => q.id === Number(d.quote_id));
        quote.status = 'Aceite';
        quote.booking_id = b.id;
      }
      notify(
        1,
        'Novo pedido · pagamento por verificar',
        u.name + ' · cliente #C-' + uid + ' · pedido #VQ-' + b.id,
        b.id,
      );
      notify(
        uid,
        'Pedido recebido',
        'Conclua o pagamento do sinal (10% do serviço + material) para confirmar a marcação. O pagamento só é confirmado após verificação automática da Stripe ou da direção.',
        b.id,
      );
      save();
      return { id: b.id, eligible: 0 };
    }
    const photos = path.match(/^bookings\/(\d+)\/result-photos$/);
    if (photos) {
      if (method !== 'POST') fail('Use POST.');
      const b = db.bookings.find((b) => b.id === Number(photos[1]));
      if (
        !b ||
        b.professional_id !== uid ||
        b.status !== 'completed' ||
        (u.role !== 'admin' && !db.professionals.some((p) => p.user_id === uid && p.active))
      )
        fail('Só a profissional atribuída pode enviar o resultado de um serviço concluído.');
      if (
        !Array.isArray(d.resultPhotos) ||
        !d.resultPhotos.length ||
        d.resultPhotos.length > 10 ||
        d.resultPhotos.some(
          (url) => typeof url !== 'string' || !/^\/api\/uploads\/[a-f0-9-]+$/.test(url),
        )
      )
        fail('Envie entre 1 e 10 fotografias do resultado.');
      const existing = b.result_photos || [],
        fresh = [...new Set(d.resultPhotos)].filter((url) => !existing.some((p) => p.url === url));
      if (existing.length + fresh.length > 10)
        fail('Pode guardar até 10 fotografias por atendimento.');
      b.result_photos = [
        ...existing,
        ...fresh.map((url) => ({ url, submitted_by: uid, submitted_at: now() })),
      ];
      if (fresh.length)
        notify(
          1,
          'Fotografias do resultado',
          u.name + ' enviou o resultado do atendimento #' + b.id,
          b.id,
        );
      return { ok: true, count: b.result_photos.length };
    }
    const m = path.match(/^bookings\/(\d+)\/(\w+)$/);
    if (m) {
      const b = db.bookings.find((b) => b.id === Number(m[1]));
      if (!b) fail('Marcação não encontrada.');
      if (b.vip && u.role !== 'admin' && b.client_id !== uid)
        fail('Esta marcação é privada de Iliana.');
      const action = m[2],
        owner = b.client_id === uid,
        assigned = b.professional_id === uid;
      if (
        u.role === 'professional' &&
        !owner &&
        !(
          u.coordinator_enabled === true &&
          ['confirm_payment', 'reject_payment', 'confirm_booking', 'issue'].includes(action)
        ) &&
        !view().bookings.some((x) => x.id === b.id)
      )
        fail('Pedido incompatível com a sua especialidade.');
      if (action === 'accept' || action === 'decline') {
        allow('professional');
        const self = db.professionals.find((p) => p.user_id === uid);
        if (action === 'accept' && self?.direct_authorized_by && !materialsReady(db, self))
          fail('Confirme todos os materiais da sua especialidade antes de aceitar pedidos.');
        if (
          action === 'accept' &&
          (!self ||
            !profileReady(u) ||
            !capacityFree(db, self, b) ||
            (b.duration && !slotFree(db, self, b)))
        )
          fail('Sem disponibilidade: limite diário ou intervalo de 2 horas.');
        if (
          action === 'accept' &&
          db.workshop_sessions.some(
            (s) =>
              s.mentor_id === uid &&
              s.date === b.date &&
              ['Confirmada', 'Proposta'].includes(s.status),
          )
        )
          fail('Tem um workshop nesta data.');
        if (b.status !== 'pending' || b.payment_status !== 'confirmed')
          fail('O sinal tem de estar pago antes de aceitar a marcação.');
        if (!view().bookings.some((x) => x.id === b.id))
          fail('Pedido incompatível com o seu perfil.');
        if (action === 'decline') {
          db.declines.push({ booking_id: b.id, professional_id: uid });
          if (b.preferred_professional_id) {
            notify(
              b.client_id,
              'Profissional indisponível',
              'A profissional escolhida não pode aceitar. Abra o pedido para procurar outra profissional.',
              b.id,
            );
            notify(
              1,
              'Pedido de repetição recusado',
              'A profissional não pode aceitar o pedido #' + b.id,
              b.id,
            );
          }
        } else {
          const minute = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
          if (
            db.bookings.some(
              (x) =>
                x.professional_id === uid &&
                x.date === b.date &&
                ['confirmed', 'awaiting_payment'].includes(x.status) &&
                (!x.duration ||
                  !b.duration ||
                  (minute(x.time) < minute(b.time) + b.duration &&
                    minute(b.time) < minute(x.time) + x.duration)),
            )
          )
            fail('Já tem uma marcação neste horário. Escolha outra hora.');
          b.professional_id = uid;
          b.status = b.payment_status === 'confirmed' ? 'confirmed' : 'awaiting_payment';
          b.expires = null;
          notify(
            b.client_id,
            'Pedido aceite',
            'Pedido aceite. Pode consultar o perfil e contactar a profissional.',
            b.id,
          );
        }
      } else if (action === 'other_professional') {
        if (
          !owner ||
          !['pending', 'awaiting_payment'].includes(b.status) ||
          !b.preferred_professional_id
        )
          fail('Não é possível alterar esta preferência.');
        b.excluded_professional_id = b.preferred_professional_id;
        b.preferred_professional_id = null;
        if (b.service_config) {
          b.service_config.same_professional = false;
        }
        if (b.payment_status === 'confirmed')
          for (const p of db.professionals.filter(
            (p) =>
              b.excluded_professional_id !== p.user_id &&
              p.active &&
              p.available &&
              zone(JSON.parse(p.zones), b.city) &&
              JSON.parse(p.skills).includes(
                db.categories.find((c) => c.id === b.category_id)?.name,
              ) &&
              !db.declines.some((x) => x.booking_id === b.id && x.professional_id === p.user_id),
          ))
            notify(p.user_id, 'Novo pedido aprovado', 'Pedido disponível em ' + b.city, b.id);
        notify(
          uid,
          'Preferência atualizada',
          'Vamos procurar outra profissional compatível.',
          b.id,
        );
      } else if (action === 'pay') {
        fail('O site não recebe pagamentos. Contacte a direção pelo Instagram.');
      } else if (action === 'confirm_payment') {
        // Stripe confirmations come only from the signature-verified webhook (Symbol key).
        const stripe = d[STRIPE_CONFIRMATION] || null;
        if (!stripe) {
          allow('admin', 'coordinator');
          if (d.verified !== true) fail('Confirme que verificou a receção do valor da reserva.');
        }
        const payMethod = stripe
          ? 'Stripe Checkout' + (stripe.livemode ? '' : ' (modo de testes)')
          : 'Pagamento combinado por Instagram';
        if (
          !(
            ['awaiting_payment', 'pending'].includes(b.status) ||
            (b.manual_custom && b.status === 'confirmed')
          ) ||
          b.payment_status === 'confirmed'
        )
          fail('Este pedido já foi decidido ou o pagamento já foi confirmado.');
        if (b.vip && ilianaBusy(db, b.date, b.id, b.time, b.duration))
          fail(
            'Iliana já tem um atendimento ou workshop nesta data. Combine outra data antes de confirmar.',
          );
        if (b.vip) {
          const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
          const conflict = db.bookings.some(
            (x) =>
              x.id !== b.id &&
              x.vip &&
              x.status === 'confirmed' &&
              x.date === b.date &&
              m(x.time) < m(b.time) + b.duration &&
              m(b.time) < m(x.time) + x.duration,
          );
          if (!conflict) b.professional_id = 1;
          else b.slot_unavailable = true;
        }
        let chosen = db.professionals.find((p) => p.user_id === b.slot_professional_id);
        if (!b.vip && b.service_config?.public_promotion) {
          const free = p => p && !p._trash && profileReady(db.users.find(u => u.id === p.user_id && !u._trash && u.active !== 0)) && slotFree(db,p,b);
          if (!free(chosen)) chosen = db.professionals.find(free);
        }
        if (
          chosen &&
          profileReady(db.users.find((x) => x.id === chosen.user_id)) &&
          slotFree(db, chosen, b)
        ) {
          b.professional_id = chosen.user_id;
          b.confirmed_at = now();
          b.confirmed_by = uid;
          notify(chosen.user_id, 'Marcação confirmada', b.date + ' às ' + b.time, b.id);
        } else if (b.slot_professional_id) {
          notify(
            1,
            'Horário indisponível após sinal',
            'O sinal do pedido #' +
              b.id +
              ' será confirmado, mas o horário já não está livre. Combine uma alternativa com a cliente.',
            b.id,
          );
          b.slot_unavailable = true;
        }
        b.payment_status = 'confirmed';
        b.status = b.professional_id ? 'confirmed' : 'pending';
        b.expires = null;
        b.payment_confirmed_at = now();
        b.payment_confirmed_by = stripe ? 'stripe' : uid;
        b.payment_method = stripe ? 'stripe' : 'manual';
        if (stripe) {
          b.manual_confirmation_required = false;
          b.stripe_status = 'confirmed';
          b.stripe_session_id = stripe.session_id;
          b.stripe_payment_intent = stripe.payment_intent || null;
          b.stripe_amount = stripe.amount;
        }
        add('finance', {
          booking_id: b.id,
          category: b.vip ? 'Atendimento particular · Iliana' : 'Reserva',
          description: b.vip
            ? 'Pagamento integral particular — 100% para Iliana'
            : stripe
              ? 'Sinal pago online e confirmado pela Stripe'
              : 'Sinal recebido e verificado pela direção',
          incoming: b.vip ? (b.service_total ?? b.total) : b.commission,
          outgoing: 0,
          method: payMethod,
          responsible: stripe ? 'stripe' : uid,
          created: now(),
        });
        if (b.material_total > 0)
          add('finance', {
            booking_id: b.id,
            category: 'Material',
            description: 'Material pago na totalidade com o sinal',
            incoming: b.material_total,
            outgoing: 0,
            method: payMethod,
            responsible: stripe ? 'stripe' : uid,
            created: now(),
          });
        notify(
          b.client_id,
          stripe ? 'Pagamento recebido' : 'Pagamento confirmado pela direção',
          (stripe ? 'Pagamento online confirmado pela Stripe. ' : '') +
            (b.vip
              ? 'O pagamento integral VIP foi verificado. '
              : 'O sinal foi verificado. ') +
            (b.professional_id
              ? 'Marcação confirmada.'
              : 'Pedido aprovado; aguarda atribuição de profissional.'),
          b.id,
        );
        for (const p of db.professionals.filter(
          (p) =>
            !b.vip &&
            b.payment_status === 'confirmed' &&
            b.excluded_professional_id !== p.user_id &&
            (!b.preferred_professional_id || b.preferred_professional_id === p.user_id) &&
            p.active &&
            p.available &&
            zone(JSON.parse(p.zones), b.city) &&
            JSON.parse(p.skills).includes(db.categories.find((c) => c.id === b.category_id)?.name),
        ))
          notify(
            p.user_id,
            'Novo pedido aprovado',
            (stripe ? 'Pagamento online confirmado · ' : 'Pagamento verificado pela direção · ') +
              b.city,
            b.id,
          );
      } else if (action === 'confirm_booking') {
        allow('admin', 'coordinator');
        if (b.status !== 'pending' || b.payment_status !== 'confirmed')
          fail('Verifique e confirme primeiro a receção do sinal.');
        const p = db.professionals.find(
          (p) =>
            p.user_id === Number(d.professional_id) &&
            p.active &&
            p.available &&
            zone(JSON.parse(p.zones), b.city) &&
            JSON.parse(p.skills).includes(db.categories.find((c) => c.id === b.category_id)?.name),
        );
        if (
          p &&
          db.workshop_sessions.some(
            (s) =>
              s.mentor_id === p.user_id &&
              s.date === b.date &&
              ['Confirmada', 'Proposta'].includes(s.status),
          )
        )
          fail('A profissional tem um workshop nesta data.');
        if (p && !profileReady(db.users.find((u) => u.id === p.user_id)))
          fail('A profissional tem de completar a fotografia e os dados do perfil.');
        if (p && b.duration && !slotFree(db, p, b))
          fail('A profissional não está disponível neste horário.');
        if (p && !capacityFree(db, p, b))
          fail('Limite diário atingido ou intervalo de 2 horas indisponível.');
        if (
          !p ||
          p.user_id === b.excluded_professional_id ||
          (b.preferred_professional_id && p.user_id !== b.preferred_professional_id)
        )
          fail('Escolha uma profissional aprovada e compatível com este pedido.');
        const minute = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
        if (
          db.bookings.some(
            (x) =>
              x.professional_id === p.user_id &&
              x.date === b.date &&
              ['confirmed', 'awaiting_payment'].includes(x.status) &&
              (!x.duration ||
                !b.duration ||
                (minute(x.time) < minute(b.time) + b.duration &&
                  minute(b.time) < minute(x.time) + x.duration)),
          )
        )
          fail('A profissional já tem uma marcação neste horário.');
        if (d.verified !== true)
          fail('Confirme que combinou a disponibilidade com a profissional.');
        b.professional_id = p.user_id;
        b.status = 'confirmed';
        b.confirmed_by = uid;
        b.confirmed_at = now();
        notify(
          b.client_id,
          'Marcação confirmada',
          'A gestão confirmou a sua marcação. Consulte o contacto da profissional.',
          b.id,
        );
        notify(p.user_id, 'Marcação confirmada pela gestão', b.date + ' às ' + b.time, b.id);
      } else if (action === 'reject_payment') {
        allow('admin', 'coordinator');
        if (!['awaiting_payment', 'pending'].includes(b.status) || b.payment_status === 'confirmed')
          fail('Só pode recusar pedidos sem pagamento confirmado.');
        const note = String(d.note || '').trim();
        if (!note || note.length > 2000) fail('Indique o motivo da recusa.');
        b.status = 'rejected';
        b.payment_status = 'failed';
        b.expires = null;
        b.decision_note = note;
        b.decided_at = now();
        b.decided_by = uid;
        notify(b.client_id, 'Pedido recusado pela direção', note, b.id);
      } else if (action === 'complete') {
        if (!assigned || b.status !== 'confirmed')
          fail('Apenas a profissional atribuída pode concluir.');
        if (b.date > now().slice(0, 10)) fail('O serviço ainda não ocorreu.');
        b.status = 'completed';
        notify(b.client_id, 'Avaliação', 'Como correu o seu serviço?', b.id);
      } else if (action === 'cancel') {
        fail(
          'As marcações não podem ser canceladas. Remarque: o valor pago permanece como saldo associado à marcação.',
        );
      } else if (action === 'reschedule') {
        if (!b.vip && b.service_config?.public_promotion && !requestTimes(d.date,b.duration).includes(d.time)) fail('O serviço tem de terminar até às 22h.');
        if (!canReschedule(b) || !canReschedule(d)) fail('Só pode remarcar com pelo menos 48 horas de antecedência.');
        if (b.professional_id || b.time_proposal?.professional_id)
          return operationsAction(db, u, 'bookings/' + b.id + '/propose_time', d);
        if (!owner || !['pending', 'awaiting_payment', 'confirmed'].includes(b.status))
          fail('Alteração indisponível.');
        if (b.vip && ilianaBusy(db, d.date, b.id, d.time, b.duration))
          fail('Iliana tem um atendimento ou workshop nesta data e hora.');
        if (
          !d.date ||
          !d.time ||
          !Number.isFinite(new Date(d.date + 'T' + d.time).getTime()) ||
          new Date(d.date + 'T' + d.time) < new Date()
        )
          fail('Escolha uma data futura.');
        if (b.service_config?.action === 'maintenance' && b.category_id === 3) {
          // Comparar o preço base entre datas, sem perder o desconto original da reserva.
          const oldQuote = window.VQPricing.quote(
            { ...b.service_config, date: b.date },
            db.bookings,
            uid,
          );
          const newQuote = window.VQPricing.quote(
            { ...b.service_config, date: d.date },
            db.bookings,
            uid,
          );
          if (newQuote.total !== oldQuote.total)
            fail(
              'Esta data altera o preço da manutenção. Contacte a direção para ajustar o saldo.',
            );
        }
        const previous = b.professional_id;
        Object.assign(b, {
          date: d.date,
          time: d.time,
          status: b.payment_status === 'confirmed' ? 'pending' : 'awaiting_payment',
          professional_id: null,
          expires: null,
          credit: b.payment_status === 'confirmed' ? (b.upfront_total ?? b.commission) : 0,
        });
        if (previous) notify(previous, 'Remarcação', 'A cliente remarcou o serviço #' + b.id, b.id);
        for (const p of db.professionals.filter(
          (p) =>
            !b.vip &&
            b.payment_status === 'confirmed' &&
            b.excluded_professional_id !== p.user_id &&
            (!b.preferred_professional_id || b.preferred_professional_id === p.user_id) &&
            p.active &&
            p.available &&
            zone(JSON.parse(p.zones), b.city) &&
            JSON.parse(p.skills).includes(db.categories.find((c) => c.id === b.category_id)?.name),
        ))
          notify(p.user_id, 'Novo pedido', 'Pedido remarcado para ' + b.date, b.id);
      } else if (action === 'review') {
        if (
          d.punctuality_rating !== undefined &&
          ![1, 2, 3, 4, 5].includes(Number(d.punctuality_rating))
        )
          fail('Avalie a pontualidade de 1 a 5.');
        if (d.liked !== undefined && !['Sim', 'Em parte', 'Não'].includes(d.liked))
          fail('Indique se gostou do resultado.');
        if (
          [d.comment, d.improvements].some(
            (x) => x !== undefined && (typeof x !== 'string' || x.length > 2000),
          )
        )
          fail('Use até 2000 caracteres por comentário.');
        if (
          ![1, 2, 3, 4, 5].includes(Number(d.rating)) ||
          ![1, 2, 3, 4, 5].includes(Number(d.service_rating || d.rating))
        )
          fail('Avaliação inválida.');
        if (!owner || b.status !== 'completed')
          fail('Apenas pode avaliar serviços seus concluídos.');
        if (db.reviews.some((r) => r.booking_id === b.id)) fail('Já avaliou este serviço.');
        add('reviews', {
          booking_id: b.id,
          client_id: uid,
          professional_id: b.professional_id,
          rating: Number(d.rating),
          service_rating: Number(d.service_rating || d.rating),
          client_rating: null,
          punctuality_rating: d.punctuality_rating ? Number(d.punctuality_rating) : null,
          liked: d.liked || null,
          improvements: String(d.improvements || ''),
          comment: String(d.comment || ''),
          created: now(),
        });
        const p = db.professionals.find((p) => p.user_id === b.professional_id);
        if (!p) {
          save();
          return { ok: true };
        }
        const r = db.reviews.filter((r) => r.professional_id === p.user_id);
        p.rating = r.reduce((s, x) => s + x.rating, 0) / r.length;
        const last = r.slice(-3);
        if (last.length === 3 && last.every((x) => x.rating <= 2)) {
          p.red_card = true;
          notify(
            p.user_id,
            'Cartão vermelho',
            'Três notas baixas seguidas no atendimento. Workshop online obrigatório com Iliana.',
            b.id,
          );
          notify(1, 'Workshop obrigatório', 'Cartão vermelho: ' + p.user_id, b.id);
        }
        if (Number(d.service_rating) <= 2)
          notify(
            1,
            'Mau resultado',
            'Contactar a cliente e a profissional da marcação #' + b.id,
            b.id,
          );
        if (last.length === 3 && last.every((x) => (x.service_rating || x.rating) <= 2)) {
          p.active = 0;
          p.expel_review = true;
          notify(
            1,
            'Expulsão em revisão',
            'Três maus resultados seguidos. Profissional suspensa para decisão da direção.',
            b.id,
          );
        }
      } else if (action === 'issue') {
        if (!owner && !assigned && !['admin', 'staff'].includes(u.role)) fail('Sem permissão.');
        add('issues', {
          booking_id: b.id,
          user_id: uid,
          message: d.message,
          status: 'Aberto',
          created: now(),
        });
        notify(1, 'Intervenção', d.message, b.id);
      } else fail('Operação indisponível.');
      add('audit', { user_id: uid, action: 'booking.' + action, record_id: b.id, created: now() });
      save();
      return { ok: true };
    }
    if (path === 'marketing') {
      allow('admin', 'staff');
      const fields = ['stories', 'posts', 'likes', 'views', 'clicks', 'sales'];
      if (
        fields.some(
          (k) => !Number.isInteger(Number(d[k])) || Number(d[k]) < 0 || Number(d[k]) > 1000000000,
        )
      )
        fail('Verifique os números do relatório.');
      add('marketing', {
        date: d.date,
        network: d.network,
        link: String(d.link || '').slice(0, 1000),
        notes: String(d.notes || '').slice(0, 2000),
        ...Object.fromEntries(fields.map((k) => [k, Number(d[k])])),
        person: u.name,
        user_id: uid,
        created: now(),
      });
      save();
      return { ok: true };
    }
    if (path === 'messages') {
      if (
        u.role === 'professional' &&
        !view(true).bookings.some((b) => b.id === Number(d.id)) &&
        !view().bookings.some((b) => b.id === Number(d.id))
      )
        fail('Conversa indisponível.');
      const b = db.bookings.find((b) => b.id === Number(d.id));
      if (
        !b ||
        !(u.role === 'admin' || b.client_id === uid || b.professional_id === uid) ||
        !b.professional_id ||
        !['confirmed', 'completed'].includes(b.status)
      )
        fail('Conversa indisponível.');
      const text = String(d.text || '').trim();
      if (!text || text.length > 2000) fail('Escreva uma mensagem até 2000 caracteres.');
      if (
        u.role === 'professional' &&
        !u.coordinator_enabled &&
        !db.professionals.find((p) => p.user_id === uid)?.active &&
        b.client_id !== uid
      )
        fail('Aguarde a aprovação da direção.');
      const msg = add('messages', {
        booking_id: b.id,
        user_id: uid,
        name: u.name,
        text,
        created: now(),
      });
      const recipient = b.client_id === uid ? b.professional_id : b.client_id;
      notify(recipient, 'Nova mensagem', u.name + ': ' + text.slice(0, 100), b.id);
      save();
      return copy(msg);
    }
    if (path === 'client-review') {
      allow('professional');
      const b = db.bookings.find(
        (x) => x.id === Number(d.id) && x.professional_id === uid && x.status === 'completed',
      );
      if (!b) fail('Serviço indisponível.');
      b.client_rating = Number(d.rating);
      save();
      return { ok: true };
    }
    if (path === 'profile')
      Object.assign(
        u,
        ...[
          'employment_status',
          'name',
          'phone',
          'address',
          'city',
          'municipality',
          'locality',
          'photo',
          'days',
          'hours',
          'age',
          'language',
          'face_confirmed',
        ]
          .filter((k) => d[k] !== undefined)
          .map((k) => ({ [k]: d[k] })),
      );
    else if (path === 'addresses')
      add('addresses', { label: d.label, address: d.address, city: d.city, user_id: uid });
    else if (path === 'availability') {
      allow('professional');
      if (d.schedule !== undefined)
        db.professionals.find((p) => p.user_id === uid).schedule = validateSchedule(d.schedule);
      if (
        !Array.isArray(d.zones) ||
        !d.zones.length ||
        d.zones.some((z) => !['Lisboa', 'Margem Sul'].includes(z))
      )
        fail('Escolha Lisboa e/ou Margem Sul.');
      Object.assign(
        db.professionals.find((p) => p.user_id === uid),
        { available: d.available ? 1 : 0, zones: JSON.stringify(d.zones) },
      );
    } else if (path === 'settings') {
      allow('admin');
      if (d.instagram_handle !== undefined) {
        const handle = String(d.instagram_handle).trim().replace(/^@/, '');
        if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle))
          fail('Indique apenas o nome de utilizador do Instagram.');
        db.settings.instagram_handle = handle;
        delete d.instagram_handle;
      }
      for (const k in db.settings)
        if (
          !['instagram_handle', 'payment_iban', 'payment_name'].includes(k) &&
          d[k] !== undefined
        ) {
          const v = Number(d[k]);
          if (!(v > 0) || (['commission', 'approval_minimum'].includes(k) && v > 100))
            fail('Verifique os valores.');
        }
      for (const k in db.settings)
        if (!['instagram_handle', 'payment_iban', 'payment_name'].includes(k) && d[k] !== undefined)
          db.settings[k] = Number(d[k]);
    } else if (path === 'catalog') {
      allow('admin');
      if (d.category_id)
        add('options', {
          category_id: Number(d.category_id),
          group_name: d.group_name,
          label: d.name,
          price: d.base_price,
        });
      else
        add('categories', { name: d.name, description: d.description, base_price: d.base_price });
    } else if (path === 'applications') {
      allow('admin', 'staff');
      add('applications', { ...d, status: 'Em análise', created: now(), integrated: null });
    } else if (/^applications\/\d+$/.test(path)) {
      allow('admin', 'coordinator');
      const a = db.applications.find((a) => a.id === Number(path.split('/')[1]));
      if (
        !a ||
        ![
          'Em análise',
          'Integrada',
          'Recusada',
          'Suspensa',
          'Workshop recomendado',
          'Aguarda workshop online curto',
          'Portefólio aprovado · agendar videochamada',
          'Videochamada marcada',
          'Videochamada concluída · aguarda aprovação',
          TEST_INVITED,
          TEST_BOOKED,
          TEST_DONE,
        ].includes(d.status)
      )
        fail('Candidatura ou decisão inválida.');
      if (
        [
          'Portefólio aprovado · agendar videochamada',
          'Videochamada marcada',
          'Videochamada concluída · aguarda aprovação',
          TEST_INVITED,
          TEST_BOOKED,
          TEST_DONE,
        ].includes(d.status)
      )
        fail('Use o agendamento da videochamada.');
      if (a.user_id === uid && u.role !== 'admin')
        fail('A direção tem de aprovar o seu próprio acesso profissional.');
      const pu = db.users.find((x) => x.id === a.user_id);
      if (!pu || pu.role !== 'professional')
        fail('Esta candidatura não tem um perfil profissional associado.');
      const p = db.professionals.find((x) => x.user_id === pu.id);
      if (!p) fail('Perfil profissional não encontrado.');
      if (p.active && d.status !== 'Integrada' && u.role !== 'admin')
        fail('Só a direção pode remover o acesso profissional.');
      if (
        d.status === 'Integrada' &&
        !p.active &&
        (experienced(a) || a.interview_required) &&
        !(a.practical_required ? a.practical_passed_at : a.interview_completed_at) &&
        !(canAcceptPortfolio(u, a, d) || canAcceptByDirection(u, d))
      )
        fail('Aprove o portefólio, marque e conclua primeiro a videochamada com Iliana.');
      if (d.status === 'Integrada' && !profileReady(pu))
        fail('A profissional precisa de idade, idioma e fotografia do rosto.');
      if (d.status === 'Integrada' && !materialsReady(db, p))
        fail(
          'A profissional tem de confirmar os materiais básicos de todas as suas especialidades.',
        );
      if (
        d.status === 'Integrada' &&
        (a.experience === 'Sem experiência' || a.status === 'Workshop recomendado') &&
        !(canAcceptPortfolio(u, a, d) || canAcceptByDirection(u, d)) &&
        !db.workshops.some((w) => w.user_id === a.user_id && w.status === 'Concluída')
      )
        fail('É obrigatório concluir o workshop antes de aprovar esta profissional.');
      if (
        d.status === 'Integrada' &&
        a.status === 'Aguarda workshop online curto' &&
        d.training_completed !== true &&
        !(canAcceptPortfolio(u, a, d) || canAcceptByDirection(u, d))
      )
        fail('Registe a conclusão do workshop online antes de aprovar o acesso.');
      if (d.training_completed === true && d.status === 'Integrada') {
        a.training_completed_at = now();
        a.training_completed_by = uid;
      }
      if (d.status === 'Integrada') {
        a.acceptance_label = 'Aceite na equipa';
        a.team_accepted_at = now();
        if (canAcceptByDirection(u, d)) {
          a.direction_approved_at = now();
          a.direction_approved_by = uid;
        }
        if (canAcceptPortfolio(u, a, d)) {
          a.portfolio_reviewed_at = now();
          a.portfolio_reviewed_by = uid;
        }
      }
      a.status = d.status;
      a.decision_note = String(d.note || '').slice(0, 2000);
      a.decided_by = uid;
      a.integrated = d.status === 'Integrada' ? now() : null;
      p.active = d.status === 'Integrada' ? 1 : 0;
      if (p.active && p.available === 0) p.available = 1;
      notify(
        pu.id,
        'Decisão da candidatura',
        d.status === 'Integrada'
          ? 'Aceite na equipa. O seu acesso profissional foi aprovado. A direção vai contactá-la para combinar os próximos passos.'
          : (d.status === 'Workshop recomendado'
              ? 'Recomendamos o workshop presencial para alinhar a técnica antes de uma nova análise. '
              : d.status === 'Aguarda workshop online curto'
                ? 'A qualidade está alinhada. Vamos combinar um workshop online mais curto antes de aprovar o acesso. '
                : 'Estado: ' + d.status + '. ') + a.decision_note,
        null,
      );
    } else if (/^professionals\/\d+$/.test(path)) {
      allow('admin', 'coordinator');
      const p = db.professionals.find((p) => p.user_id === Number(path.split('/')[1]));
      if (!p) fail('Profissional não encontrada.');
      if (!d.active && u.role !== 'admin') fail('Só a direção pode remover o acesso profissional.');
      if (p.user_id === uid && u.role !== 'admin')
        fail('A direção gere o seu próprio acesso profissional.');
      const latest = db.applications.filter((a) => a.user_id === p.user_id).at(-1);
      if (d.active && !materialsReady(db, p))
        fail('A profissional tem de confirmar os materiais básicos.');
      if (d.active && (!latest || latest.status !== 'Integrada'))
        fail('Aprove primeiro a candidatura em Aprovar profissionais.');
      if (
        d.active &&
        db.applications.filter((a) => a.user_id === p.user_id).at(-1)?.status ===
          'Aguarda workshop online curto' &&
        !db.applications.filter((a) => a.user_id === p.user_id).at(-1)?.training_completed_at
      )
        fail('Confirme a conclusão do workshop online na candidatura antes de aprovar o acesso.');
      p.active = d.active ? 1 : 0;
      notify(
        p.user_id,
        'Acesso profissional',
        p.active
          ? 'O seu acesso está aprovado.'
          : 'O seu acesso aos clientes foi removido. Contacte a gestão para pedir nova análise.',
        null,
      );
    } else if (path === 'professional-application') {
      allow('client', 'professional', 'mentor', 'coordinator');
      if (!fullName(d.name) || !validAge(d.age) || Number(d.age) < 16)
        fail('Indique o nome completo e uma idade de 16 anos ou mais.');
      if (!phone9(d.phone)) fail('Indique um telemóvel válido com o indicativo do país.');
      if (Array.isArray(d.skills) && d.skills.includes('Cílios') && d.experienced !== true)
        fail('A candidatura a cílios exige experiência. O workshop de cílios está indisponível.');
      if (!Array.isArray(d.skills) || d.skills.some((x) => !specialties.includes(x)))
        fail('Escolha especialidades válidas.');
      if (
        d.eligibility !== true ||
        !String(d.about || '').trim() ||
        !String(d.motivation || '').trim() ||
        !String(d.phone || '').trim() ||
        !['Lisboa', 'Margem Sul'].includes(d.city)
      )
        fail(
          'Complete a apresentação, motivação, contacto, zona e confirmação de 16 anos ou mais.',
        );
      d = { ...d, skills: (d.skills || []).map(M.canonicalSkill) };
      const commitment = M.validate(d.skills, d.materials_commitment);
      const photos = Array.isArray(d.portfolioPhotos)
          ? d.portfolioPhotos.filter((x) => /^\/api\/uploads\/[a-f0-9-]+$/.test(x)).slice(0, 30)
          : [],
        link = String(d.portfolio || '').trim();
      if (link && !/^https:\/\//.test(link)) fail('Use uma ligação de portefólio https.');
      if (
        d.experienced === true &&
        !photos.length &&
        !link &&
        !(d.skills?.length === 1 && d.skills[0] === 'Cílios')
      )
        fail('Envie fotografias ou uma ligação para o seu portefólio.');
      if (db.applications.some((a) => a.user_id === uid && a.status === 'Em análise'))
        fail('Já tem uma candidatura em análise.');
      const skills = (d.skills || []).filter((x) => specialties.includes(x));
      if (!skills.length) fail('Indique pelo menos uma especialidade.');
      if (u.role === 'coordinator') u.coordinator_enabled = true;
      if (isMentor(u)) u.mentor_enabled = true;
      Object.assign(u, {
        role: 'professional',
        name: d.name.trim(),
        age: Number(d.age),
        phone: String(d.phone).slice(0, 50),
        city: d.city,
      });
      let p = db.professionals.find((p) => p.user_id === uid);
      if (p?.active) fail('O seu acesso já está aprovado.');
      if (!p) {
        p = {
          id: uid,
          user_id: uid,
          zones: JSON.stringify([u.city]),
          skills: JSON.stringify(skills),
          active: 0,
          available: 0,
          rating: 0,
        };
        db.professionals.push(p);
      } else {
        p.skills = JSON.stringify(skills);
        p.active = 0;
      }
      for (const c of db.categories.filter((c) => skills.includes(c.name) && serviceGuides[c.id]))
        p.materials = {
          ...p.materials,
          [c.id]: { version: guideVersion, confirmed: true, confirmed_at: now() },
        };
      add('applications', {
        practical_requested:
          skills.length === 1 && skills[0] === 'Cílios' && !link && !photos.length,
        user_id: uid,
        name: u.name,
        age: u.age,
        email: u.email,
        phone: u.phone,
        city: u.city,
        skills,
        experience: d.experienced ? 'Com experiência' : 'Sem experiência',
        about: String(d.about).slice(0, 2000),
        motivation: String(d.motivation).slice(0, 2000),
        portfolio: link.slice(0, 1000),
        portfolioPhotos: photos,
        portfolioFiles: d.portfolioFiles || [],
        materials_commitment: commitment,
        status: 'Em análise',
        eligibility: true,
        created: now(),
      });
      notify(1, 'Nova candidatura profissional', u.name + ' pediu acesso à equipa.', null);
    } else if (path === 'team-access') {
      allow('admin');
      const target = db.users.find(
        (x) =>
          x.email.toLowerCase() ===
          String(d.email || '')
            .trim()
            .toLowerCase(),
      );
      if (
        !target ||
        target.id === 1 ||
        target._trash ||
        !['client', 'coordinator', 'professional'].includes(target.role)
      )
        fail(
          'Peça à pessoa para criar um perfil de cliente com este e-mail antes de atribuir o acesso de apoio.',
        );
      target.coordinator_enabled = d.grant === true;
      if (target.role === 'client' && d.grant === true) target.role = 'coordinator';
      else if (target.role === 'coordinator' && d.grant !== true)
        target.role = db.professionals.some((p) => p.user_id === target.id)
          ? 'professional'
          : 'client';
      notify(
        target.id,
        'Permissões atualizadas',
        d.grant === true
          ? 'Tem acesso à gestão de pedidos e candidaturas. Não tem acesso às finanças.'
          : 'O acesso de apoio à gestão foi removido.',
        null,
      );
    } else if (path === 'notifications/read')
      db.notifications.filter((n) => n.user_id === uid).forEach((n) => (n.read = 1));
    else fail('Operação indisponível.');
    enqueueReminders(db);
    add('audit', { user_id: uid, action: path, record_id: 'server', created: now() });
    save();
    return { ok: true };
  }

  return { api };
}

export function createEngine(db, uid) {
  const manager = db.users.find((u) => u.id === uid && u.role === 'coordinator');
  if (
    manager &&
    manager.professional_enabled !== false &&
    db.professionals.some((p) => p.user_id === uid && !p._trash)
  ) {
    manager.role = 'professional';
    manager.coordinator_enabled = true;
  }
  const legacy = db.users.find((u) => u.id === uid && u.role === 'mentor');
  if (
    legacy &&
    legacy.professional_enabled !== false &&
    db.professionals.some((p) => p.user_id === uid && !p._trash)
  ) {
    legacy.role = 'professional';
    legacy.mentor_enabled = true;
  }
  return {
    async api(path, method = 'GET', d = {}) {
      const u = db.users.find((x) => x.id === uid);
      if (!u || u._trash) throw Error('Conta indisponível. Contacte a direção.');
      const today46 = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Lisbon',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      for (const r of db.practical_tests || [])
        if (
          !r._trash &&
          r.status === 'booked' &&
          r.date >= today46 &&
          (r.time !== '08:00' || r.duration !== 600)
        ) {
          r.history ||= [];
          r.history.push({
            date: r.date,
            time: r.time,
            duration: r.duration,
            changed_at: new Date().toISOString(),
            reason: 'Horário presencial atualizado pela direção: 08h–18h',
          });
          r.time = '08:00';
          r.duration = 600;
          r.end = '18:00';
        }
      if (path === 'applications/read') {
        if (u.role !== 'admin') throw Error('Só a direção pode marcar candidaturas como lidas.');
        if (method !== 'POST') throw Error('Use POST.');
        const table =
          d.kind === 'workshop' ? 'workshops' : d.kind === 'professional' ? 'applications' : null;
        if (!table || !Number.isInteger(Number(d.id))) throw Error('Inscrição inválida.');
        const record = db[table].find((a) => a.id === Number(d.id) && !a._trash);
        if (!record) throw Error('Inscrição não encontrada.');
        record.review_read_at ||= new Date().toISOString();
        record.review_read_by ||= u.id;
        return { ok: true, read_at: record.review_read_at, read_by: record.review_read_by };
      }
      if (!d[STRIPE_CONFIRMATION]) checkApprovalPermission(u, path, method);
      if (
        method !== 'GET' &&
        [
          'slots',
          'service-quote',
          'bookings',
          'vip/bookings',
          'vip/custom-bookings',
          'service-quotes',
        ].includes(path)
      )
        requireBookingCategory(d.category_id);
      const business = businessAction(db, u, path, method, d);
      if (business) return business;
      const managed = await agendaManagement(db, u, path, method, d, (trial) =>
        createEngine(trial, uid),
      );
      if (managed) return managed;
      const result = trashAction(db, u, path, method, d);
      if (result) return result;
      if (path === 'professional-welcome/seen') {
        if (method !== 'POST') throw Error('Use POST.');
        const p = db.professionals.find((p) => p.user_id === uid && !p._trash);
        if (!p?.active || !p.welcome_id || d.id !== p.welcome_id)
          throw Error('Boas-vindas indisponíveis.');
        p.welcome_seen = p.welcome_id;
        return { ok: true };
      }
      const restore = hideTrashed(db);
      try {
        if (
          method !== 'GET' &&
          path === 'panel-access' &&
          (d.roles || []).includes('professional')
        ) {
          const target = db.users.find(
              (x) =>
                x.email?.toLowerCase() ===
                String(d.email || '')
                  .trim()
                  .toLowerCase(),
            ),
            a = db.applications.filter((a) => a.user_id === target?.id && !a._trash).at(-1);
          if (
            a?.practical_required &&
            !a.practical_passed_at &&
            !db.professionals.find((p) => p.user_id === target?.id)?.active
          )
            throw Error('É necessário aprovar primeiro o teste presencial.');
        }
        if (method !== 'GET' && /^applications\/\d+$/.test(path) && d.status === 'Integrada') {
          const a = db.applications.find((a) => a.id === Number(path.split('/')[1]));
          if (
            a?.practical_required &&
            !a.practical_passed_at &&
            !(canAcceptPortfolio(u, a, d) || canAcceptByDirection(u, d))
          )
            throw Error('É necessário avaliar e aprovar primeiro o teste presencial.');
        }
        const online = onlineAction(db, u, path, d, method);
        if (online) return structuredClone(online);
        const practical = practicalAction(db, u, path, d, method);
        if (practical) return structuredClone(practical);
        const interview = interviewAction(db, u, path, d, method);
        if (interview) return structuredClone(interview);
        const before = new Set(db.professionals.filter((p) => p.active).map((p) => p.user_id));
        const submissions = [
          'bookings',
          'applications',
          'workshops',
          'service_quotes',
          'issues',
          'messages',
        ];
        const oldIds = Object.fromEntries(
          submissions.map((t) => [t, new Set((db[t] || []).map((r) => r.id))]),
        );
        if (
          [1, 2].includes(d.location_version) &&
          [
            'profile',
            'professional-application',
            'workshops',
            'bookings',
            'vip/bookings',
            'service-quotes',
          ].includes(path) &&
          (d.location_version === 2
            ? !municipalities.includes(d.municipality)
            : !(
                typeof d.municipality === 'string' &&
                d.municipality.trim().length > 1 &&
                d.municipality.length <= 100
              ))
        )
          throw Error('Escolha o seu município.');
        if (
          method !== 'GET' &&
          ['profile', 'professional-application', 'workshops'].includes(path) &&
          d.employment_status !== undefined
        )
          validateEmployment(d.employment_status);
        if (
          method !== 'GET' &&
          path === 'professional-application' &&
          d.work_profile_version === 1
        ) {
          validateEmployment(d.employment_status);
          validatePeriods(d.weekly_availability);
        }
        if (
          method !== 'GET' &&
          path === 'professional-application' &&
          d.weekly_availability !== undefined
        )
          validatePeriods(d.weekly_availability);
        const result = await activeEngine(db, uid).api(path, method, d);
        if (method !== 'GET' && path === 'workshops' && d.employment_status !== undefined)
          u.employment_status = d.employment_status;
        if (method !== 'GET' && path === 'professional-application') {
          if (d.employment_status !== undefined) u.employment_status = d.employment_status;
          const a = db.applications.filter((a) => a.user_id === uid).at(-1);
          if (a) {
            a.employment_status = u.employment_status || '';
            if (d.weekly_availability)
              a.weekly_availability = validatePeriods(d.weekly_availability);
          }
          if (d.weekly_availability) {
            const p = db.professionals.find((p) => p.user_id === uid);
            p.schedule = weeklySchedule(d.weekly_availability, p.schedule);
          }
        }
        if (method !== 'GET')
          for (const table of submissions)
            for (const row of db[table] || []) {
              if (!oldIds[table].has(row.id)) {
                row.created = new Date().toISOString();
                if (['bookings', 'applications', 'workshops', 'service_quotes'].includes(table)) {
                  row.municipality = String(d.municipality || u.municipality || '').trim();
                  row.locality = String(d.locality || u.locality || '').trim();
                }
              }
            }
        if (method !== 'GET' && path === 'professional-application') {
          if (d.municipality) u.municipality = d.municipality.trim();
          if (d.locality) u.locality = d.locality.trim();
        }
        if (method !== 'GET')
          for (const p of db.professionals) {
            if (p.active && !before.has(p.user_id)) {
              p.welcome_id = crypto.randomUUID();
              p.welcome_approved_at = new Date().toISOString();
            }
          }
        if (
          method === 'GET' &&
          [
            'state',
            'professional-state',
            'client-state',
            'management-state',
            'mentor-state',
            'marketing-state',
          ].includes(path)
        ) {
          Object.assign(
            result,
            interviewView(db, u),
            practicalView(db, u),
            inPersonView(db, u),
            onlineView(db, u),
          );
          const p = db.professionals.find((p) => p.user_id === uid);
          if (p?.active && p.welcome_id && p.welcome_seen !== p.welcome_id)
            result.team_welcome = {
              id: p.welcome_id,
              name: u.name,
              photo: u.photo || '',
              professional_id: p.user_id,
              skills: JSON.parse(p.skills || '[]'),
            };
        }
        return structuredClone(result);
      } finally {
        restore();
      }
    },
  };
}
