// Stripe Checkout for bookings and workshop registrations, on Cloudflare Workers + D1.
// - Amounts come exclusively from the server-side booking record (computed by the pricing engine
//   when the booking was created) and are re-validated against the deposit rules saved with each booking.
// - A booking is only marked as paid by a signature-verified webhook event, never by the redirect.
import { readState, transact, HttpError } from './store.mjs';
import { createEngine } from './engine.mjs';
import { VQPricing } from './rules.mjs';
import { STRIPE_CONFIRMATION } from './payment-system.mjs';
import { enqueuePaymentConfirmation } from './whatsapp.mjs';
import { WORKSHOP_PAYABLE, workshopPayable, confirmWorkshopPayment } from './workshop-payment.mjs';
import {
  stripeConfig,
  createCheckoutSession,
  verifyStripeSignature,
  StripeError,
} from './stripe.mjs';

export const PAYMENT_STATUSES = ['pending', 'processing', 'confirmed', 'failed', 'expired'];
const OPEN = ['pending', 'processing', 'confirmed'];
const CHECKOUT_TTL_SECONDS = 30 * 60; // Stripe minimum for expires_at.
const MIN_AMOUNT = 50; // Stripe minimum charge in EUR cents.
const nowIso = () => new Date().toISOString();

const fail = (status, message, code) => {
  const e = new HttpError(status, message);
  if (code) e.code = code;
  throw e;
};

function accountFor(state, identity) {
  if (!identity?.id) return null;
  return state.users.find((u) => u.identity_id === identity.id && !u._trash && u.active !== 0);
}

// Re-validates the stored amounts against the business rules:
// New normal bookings collect 10% of the service plus full material cost.
// Previously recorded amounts are preserved to avoid changing existing Stripe payments.
// VIP/private and direction-built custom bookings are paid in full (existing rule).
export function paymentBreakdown(b) {
  const total = Number(b.total);
  const material = Number(b.material_total || 0);
  const service = Number(b.service_total ?? total - material);
  const full = !!(b.vip || b.manual_custom || b.payment_policy === 'full');
  let depositRate = b.deposit_percent == null ? VQPricing.DEPOSIT_PERCENT : Number(b.deposit_percent);
  // Legacy rows without a rate: honour 20% only if the stored deposit and balances prove it.
  if (!full && b.deposit_percent == null && b.commission === Math.round(service * 0.2) &&
      Number(b.upfront_total ?? b.commission) === Math.round(service * 0.2) + material &&
      (b.remaining_due == null || b.remaining_due === total - Number(b.upfront_total ?? b.commission))) depositRate = 20;
  // Older public bookings saved 10 in metadata while quoting and recording 20%.
  if (!full && depositRate === 10 && b.service_config?.public_promotion === true) {
    const quotedDeposit = Math.round(service * 0.2);
    if (b.commission === quotedDeposit && b.upfront_total === quotedDeposit + material &&
        b.remaining_due === total - b.upfront_total) depositRate = 20;
  }
  const deposit = full ? service : Math.round(service * depositRate / 100);
  const upfront = deposit + material;
  return {
    total,
    service_total: service,
    material_total: material,
    deposit,
    upfront_total: upfront,
    remaining_due: total - upfront,
    deposit_percent: full ? 100 : depositRate,
    full,
  };
}

export function validateBookingAmount(b) {
  const stored = Number(b.upfront_total ?? b.commission);
  const calc = paymentBreakdown(b);
  if (
    ![stored, calc.total, calc.service_total, calc.material_total].every(Number.isInteger) ||
    calc.total <= 0 ||
    calc.service_total + calc.material_total !== calc.total
  )
    fail(409, 'Não foi possível validar o valor do sinal.', 'amount_invalid');
  if (stored !== calc.upfront_total)
    fail(409, 'Não foi possível validar o valor do sinal.', 'amount_mismatch');
  if (stored < MIN_AMOUNT)
    fail(
      409,
      'O valor a pagar é inferior ao mínimo aceite online. Contacte a Viquissil.',
      'amount_too_low',
    );
  return calc;
}

export function bookingPayable(b) {
  if (!b || b._trash) return 'Marcação não encontrada.';
  if (b.payment_status === 'confirmed') return 'Esta marcação já está paga.';
  if (b.payment_status === 'processing') return 'O pagamento desta marcação está a ser processado.';
  if (
    !(
      ['awaiting_payment', 'pending'].includes(b.status) ||
      (b.manual_custom && b.status === 'confirmed')
    )
  )
    return 'Esta marcação já não aceita pagamentos.';
  if (b.date && b.time && new Date(b.date + 'T' + b.time) < new Date())
    return 'A data desta marcação já passou. Escolha uma nova data antes de pagar.';
  return null;
}

async function paymentRow(db, where, value) {
  return db.prepare(`SELECT * FROM payments WHERE ${where} = ?`).bind(value).first();
}

async function openPaymentFor(db, kind, itemId) {
  return db
    .prepare(
      "SELECT * FROM payments WHERE kind = ? AND booking_id = ? AND status IN ('pending','processing','confirmed') ORDER BY created_at DESC LIMIT 1",
    )
    .bind(kind, itemId)
    .first();
}

function appUrl(env, origin) {
  const configured = String(env.APP_URL || env.NEXT_PUBLIC_APP_URL || '')
    .trim()
    .replace(/\/$/, '');
  if (configured && /^https?:\/\//.test(configured)) return configured;
  return origin;
}

const pad = (id) => String(id).padStart(4, '0');
const parseLines = (json) => {
  try {
    return JSON.parse(json || '[]');
  } catch {
    return [];
  }
};
const intentId = (session) =>
  (typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id) || null;

// One adapter per payable item. Bookings use their saved deposit rate + materials; workshops are
// paid in full at the price stored on the registration (existing rule shown on the receipt).
const KINDS = {
  booking: {
    noun: 'marcação',
    cancelParam: 'pedido',
    ref: (b) => 'VQ-' + pad(b.id),
    find: (state, id) => state.bookings.find((x) => x.id === id && !x._trash),
    owner: (b, user) => b.client_id === user.id,
    payable: bookingPayable,
    amounts: validateBookingAmount,
    lineItems(b, state, amounts) {
      const category =
        b.custom_service || state.categories.find((c) => c.id === b.category_id)?.name || 'Serviço';
      const items = [
        {
          quantity: 1,
          price_data: {
            currency: 'eur',
            unit_amount: amounts.deposit,
            product_data: {
              name: (amounts.full ? 'Pagamento do serviço · ' : 'Sinal de ' + amounts.deposit_percent + '% · ') + category,
              description: `Pedido ${this.ref(b)} · ${b.date} às ${b.time}`,
            },
          },
        },
      ];
      if (amounts.material_total > 0)
        items.push({
          quantity: 1,
          price_data: {
            currency: 'eur',
            unit_amount: amounts.material_total,
            product_data: {
              name: 'Material Viquissil',
              description: 'Pago na totalidade com o sinal',
            },
          },
        });
      return items;
    },
    summary: (b, state) => ({
      id: b.id,
      kind: 'booking',
      reference: 'VQ-' + pad(b.id),
      category: b.custom_service || state.categories.find((c) => c.id === b.category_id)?.name,
      date: b.date,
      time: b.time,
      status: b.status,
      payment_status: b.payment_status,
      total: b.total,
      lines: parseLines(b.options),
    }),
    clientOf: (b, state) => state.users.find((u) => u.id === b.client_id),
    attention(b) {
      if (!b || b._trash)
        return 'Pagamento recebido para uma marcação removida. Reembolse ou recupere a marcação.';
      if (b.payment_status === 'confirmed')
        return 'Pagamento duplicado: a marcação já estava paga. Reembolse este pagamento na Stripe.';
      if (
        !(
          ['awaiting_payment', 'pending'].includes(b.status) ||
          (b.manual_custom && b.status === 'confirmed')
        )
      )
        return (
          'Pagamento recebido para uma marcação já decidida (' +
          b.status +
          '). Contacte a cliente e reembolse se necessário.'
        );
      return null;
    },
    async confirm(state, b, session) {
      await createEngine(state, b.client_id).api('bookings/' + b.id + '/confirm_payment', 'POST', {
        [STRIPE_CONFIRMATION]: {
          session_id: session.id,
          payment_intent: intentId(session),
          amount: session.amount_total,
          livemode: !!session.livemode,
        },
      });
    },
  },
  workshop: {
    noun: 'inscrição',
    cancelParam: 'workshop',
    ref: (a) => 'WS-' + a.id,
    find: (state, id) => (state.workshops || []).find((x) => x.id === id && !x._trash),
    owner: (a, user) => a.user_id === user.id,
    payable: workshopPayable,
    amounts(a) {
      const price = Number(a.price);
      if (!Number.isInteger(price) || (a.list_price && price > Number(a.list_price)))
        fail(409, 'Não foi possível validar o valor da inscrição.', 'amount_invalid');
      if (price < MIN_AMOUNT)
        fail(409, 'O valor a pagar é inferior ao mínimo aceite online.', 'amount_too_low');
      return {
        total: price,
        service_total: price,
        material_total: 0,
        deposit: price,
        upfront_total: price,
        remaining_due: 0,
        full: true,
      };
    },
    lineItems(a, state, amounts) {
      return [
        {
          quantity: 1,
          price_data: {
            currency: 'eur',
            unit_amount: amounts.upfront_total,
            product_data: {
              name: 'Workshop · ' + a.course,
              description: `Inscrição ${this.ref(a)} · 10 horas (08h–18h) · presencial`,
            },
          },
        },
      ];
    },
    summary: (a, state) => {
      const session = (state.workshop_sessions || []).find((s) => s.id === a.session_id);
      return {
        id: a.id,
        kind: 'workshop',
        reference: 'WS-' + a.id,
        category: 'Workshop · ' + a.course,
        course: a.course,
        date: session?.date || (a.dates || [])[0] || null,
        time: '08:00',
        status: a.status,
        payment_status: a.payment_status || 'pending',
        total: a.price,
        lines: [a.course + ' · 10 horas · 08h–18h · presencial'],
        materials_url: '/?materiais=' + encodeURIComponent(a.course),
      };
    },
    clientOf: (a, state) => state.users.find((u) => u.id === a.user_id),
    attention(a) {
      if (!a || a._trash)
        return 'Pagamento recebido para uma inscrição removida. Reembolse ou recupere-a.';
      if (a.payment_status === 'confirmed')
        return 'Pagamento duplicado: o workshop já estava pago. Reembolse este pagamento na Stripe.';
      if (!WORKSHOP_PAYABLE.includes(a.status))
        return (
          'Pagamento recebido para uma inscrição já decidida (' +
          a.status +
          '). Contacte a aluna e reembolse se necessário.'
        );
      return null;
    },
    async confirm(state, a, session) {
      confirmWorkshopPayment(state, a, {
        by: 'stripe',
        method: 'Stripe Checkout' + (session.livemode ? '' : ' (modo de testes)'),
        stripe: {
          session_id: session.id,
          payment_intent: intentId(session),
          amount: session.amount_total,
        },
      });
    },
  },
};

async function createCheckout(db, env, identity, kind, itemId, origin) {
  const K = KINDS[kind];
  const cfg = stripeConfig(env);
  if (!cfg.enabled)
    fail(
      503,
      'Os pagamentos online ainda não estão ativos. A direção vai contactar para combinar o pagamento.',
      'stripe_not_configured',
    );
  if (!Number.isInteger(itemId) || itemId < 1) fail(400, 'Pedido inválido.');
  const { state } = await readState(db);
  const user = accountFor(state, identity);
  if (!user) fail(401, 'Entre com a sua conta para pagar.');
  const item = K.find(state, itemId);
  if (!item || !K.owner(item, user)) fail(404, 'Pedido não encontrado.');
  const blocked = K.payable(item);
  if (blocked) fail(409, blocked, 'not_payable');
  const amounts = K.amounts(item);

  // One open checkout per item (partial UNIQUE index). Reuse a live session instead of creating another.
  const existing = await openPaymentFor(db, kind, itemId);
  if (existing) {
    if (existing.status === 'confirmed') fail(409, 'Este pedido já está pago.', 'already_paid');
    if (existing.status === 'processing')
      fail(409, 'O pagamento deste pedido está a ser processado.', 'processing');
    const live = existing.expires_at && Date.parse(existing.expires_at) > Date.now() + 60000;
    if (live && existing.checkout_url && existing.amount === amounts.upfront_total)
      return { url: existing.checkout_url, payment_id: existing.id, reused: true, mode: cfg.mode };
    if (!existing.stripe_session_id && Date.parse(existing.created_at) > Date.now() - 60000)
      fail(409, 'Já estamos a preparar o pagamento. Aguarde alguns segundos.', 'in_progress');
    // Stripe enforces expires_at, so a past-due session can no longer be paid.
    await db
      .prepare(
        "UPDATE payments SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'",
      )
      .bind(nowIso(), existing.id)
      .run();
  }

  const id = crypto.randomUUID();
  const created = nowIso();
  const expiresAt = Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS;
  try {
    await db
      .prepare(
        'INSERT INTO payments (id,kind,booking_id,client_identity,status,amount,currency,service_total,material_total,deposit_amount,remaining_due,livemode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        id,
        kind,
        itemId,
        identity.id,
        'pending',
        amounts.upfront_total,
        'eur',
        amounts.service_total,
        amounts.material_total,
        amounts.deposit,
        amounts.remaining_due,
        cfg.mode === 'live' ? 1 : 0,
        created,
        created,
      )
      .run();
  } catch {
    fail(
      409,
      'Já existe um pagamento em curso para este pedido. Atualize a página.',
      'in_progress',
    );
  }

  const ref = K.ref(item);
  const base = appUrl(env, origin);
  const email =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email || '') && !/\.invalid$/i.test(user.email)
      ? user.email
      : undefined;
  const metadata = { kind, item_id: String(itemId), payment_id: id, reference: ref };
  metadata[kind + '_id'] = String(itemId);
  let session;
  try {
    session = await createCheckoutSession(
      env,
      {
        mode: 'payment',
        locale: 'pt',
        client_reference_id: kind + '-' + itemId,
        customer_email: email,
        line_items: K.lineItems(item, state, amounts),
        expires_at: expiresAt,
        success_url: `${base}/?pagamento=sucesso&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/?pagamento=cancelado&${K.cancelParam}=${itemId}`,
        metadata,
        payment_intent_data: { description: `Viquissil ${ref}`, metadata },
      },
      'vq-checkout-' + id,
    );
  } catch (e) {
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    throw e;
  }
  if (
    !session?.id ||
    !/^https:\/\//.test(session?.url || '') ||
    session.amount_total !== amounts.upfront_total
  ) {
    console.error(
      'Stripe checkout: unexpected session',
      !!session?.id,
      String(session?.url || '').slice(0, 30),
      session?.amount_total,
      amounts.upfront_total,
    );
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    throw new StripeError('Resposta inesperada da Stripe. Tente novamente.', 502);
  }
  try {
    await db
      .prepare(
        'UPDATE payments SET stripe_session_id = ?, checkout_url = ?, expires_at = ?, updated_at = ? WHERE id = ?',
      )
      .bind(session.id, session.url, new Date(expiresAt * 1000).toISOString(), nowIso(), id)
      .run();
  } catch {
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    throw new StripeError('Não foi possível registar o pagamento. Tente novamente.', 502);
  }
  await transact(db, (s) => {
    const row = K.find(s, itemId);
    if (row && row.payment_status !== 'confirmed') {
      row.stripe_status = 'pending';
      row.stripe_checkout_at = nowIso();
    }
    return null;
  });
  console.log('Stripe checkout created', kind, itemId, new URL(session.url).host);
  return { url: session.url, payment_id: id, reused: false, mode: cfg.mode, kind };
}

// POST /api/payments/checkout { booking_id } or { workshop_id }. Only the id is read from the body.
export async function createItemCheckout(db, env, identity, input, origin) {
  if (input?.workshop_id !== undefined)
    return createCheckout(db, env, identity, 'workshop', Number(input.workshop_id), origin);
  return createCheckout(db, env, identity, 'booking', Number(input?.booking_id), origin);
}
export const createBookingCheckout = createItemCheckout;

function publicPayment(p, item, state) {
  const K = KINDS[p.kind || 'booking'];
  return {
    id: p.id,
    kind: p.kind || 'booking',
    status: p.status,
    amount: p.amount,
    currency: p.currency,
    service_total: p.service_total,
    material_total: p.material_total,
    deposit_amount: p.deposit_amount,
    remaining_due: p.remaining_due,
    livemode: !!p.livemode,
    created_at: p.created_at,
    confirmed_at: p.confirmed_at,
    failure_reason: p.failure_reason || null,
    // `booking` keeps its name for compatibility; it describes the paid item of either kind.
    booking: item ? K.summary(item, state) : null,
  };
}

// Read-only status for the return page: the source of truth is the D1 row updated by webhooks.
export async function paymentStatus(db, identity, query) {
  const { state } = await readState(db);
  const user = accountFor(state, identity);
  if (!user) fail(401, 'Entre com a sua conta para consultar o pagamento.');
  let p = null;
  if (query.session_id) {
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(query.session_id)) fail(400, 'Sessão inválida.');
    p = await paymentRow(db, 'stripe_session_id', query.session_id);
  } else if (query.booking_id || query.workshop_id) {
    p = await db
      .prepare(
        'SELECT * FROM payments WHERE kind = ? AND booking_id = ? ORDER BY created_at DESC LIMIT 1',
      )
      .bind(
        query.workshop_id ? 'workshop' : 'booking',
        Number(query.workshop_id || query.booking_id),
      )
      .first();
  } else fail(400, 'Indique o pagamento.');
  const K = p && KINDS[p.kind || 'booking'];
  const item = p && K.find(state, p.booking_id);
  const admin = user.role === 'admin';
  if (!p || !item || (!K.owner(item, user) && !admin)) fail(404, 'Pagamento não encontrado.');
  return publicPayment(p, item, state);
}

export async function listPayments(db, env, identity, query = {}) {
  const { state } = await readState(db);
  const user = accountFor(state, identity);
  if (user?.role !== 'admin') fail(403, 'Só a direção pode consultar os pagamentos.');
  const status = PAYMENT_STATUSES.includes(query.status) ? query.status : null;
  const rows = await db
    .prepare(
      status
        ? 'SELECT * FROM payments WHERE status = ? ORDER BY created_at DESC LIMIT 500'
        : 'SELECT * FROM payments ORDER BY created_at DESC LIMIT 500',
    )
    .bind(...(status ? [status] : []))
    .all();
  const list = (rows.results || []).map((p) => {
    const K = KINDS[p.kind || 'booking'];
    const item = (p.kind === 'workshop' ? state.workshops || [] : state.bookings).find(
      (x) => x.id === p.booking_id,
    );
    const client = item && K.clientOf(item, state);
    return {
      ...publicPayment(p, item, state),
      stripe_session_id: p.stripe_session_id,
      stripe_payment_intent: p.stripe_payment_intent,
      requires_attention: p.requires_attention || null,
      client: client
        ? {
            id: client.id,
            name: client.vip_name || client.name,
            phone: client.phone,
            email: client.email,
          }
        : null,
    };
  });
  // WhatsApp confirmation status per transaction (lib/whatsapp.mjs), shown to the direction.
  try {
    const wa = await db
      .prepare(
        "SELECT id, kind, item_id, status, skip_reason, last_error FROM whatsapp_messages WHERE purpose = 'payment_confirmation'",
      )
      .all();
    const byItem = new Map((wa.results || []).map((r) => [r.kind + ':' + r.item_id, r]));
    for (const p of list) {
      const r = p.booking && byItem.get((p.kind || 'booking') + ':' + p.booking.id);
      p.whatsapp = r
        ? { id: r.id, status: r.status, reason: r.skip_reason || null, error: r.last_error || null }
        : null;
    }
  } catch {}
  const sum = (s) => list.filter((p) => p.status === s).reduce((n, p) => n + p.amount, 0);
  return {
    payments: list,
    totals: {
      confirmed: sum('confirmed'),
      pending: sum('pending') + sum('processing'),
      count: Object.fromEntries(
        PAYMENT_STATUSES.map((s) => [s, list.filter((p) => p.status === s).length]),
      ),
      attention: list.filter((p) => p.requires_attention).length,
    },
    stripe: stripeConfig(env).enabled,
    mode: stripeConfig(env).mode,
  };
}

function notifyAdmin(state, message, bookingId) {
  state.notifications ||= [];
  const id =
    Math.max(state._reservedIds?.notifications || 0, ...state.notifications.map((n) => n.id || 0)) +
    1;
  state.notifications.push({
    id,
    user_id: 1,
    kind: 'Pagamento Stripe · requer atenção',
    message,
    booking_id: bookingId,
    read: 0,
    created: nowIso(),
  });
}

async function markPayment(db, id, fields) {
  const keys = Object.keys(fields);
  await db
    .prepare(
      `UPDATE payments SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`,
    )
    .bind(...keys.map((k) => fields[k]), nowIso(), id)
    .run();
}

// WhatsApp payment confirmation: queued only for a payment confirmed by a verified Stripe event.
// Idempotent (one row per transaction) and isolated: an error here never undoes the payment.
async function queueWhatsApp(db, env, payment) {
  if (!env) return;
  try {
    const { state } = await readState(db);
    await enqueuePaymentConfirmation(db, env, state, {
      kind: payment.kind || 'booking',
      itemId: payment.booking_id,
      paymentId: payment.id,
      amount: payment.amount,
    });
  } catch (e) {
    console.error('WhatsApp enqueue error', payment.kind || 'booking', payment.booking_id);
  }
}

async function confirmFromSession(db, payment, session, env) {
  if (payment.status === 'confirmed') {
    // Webhook retried after a crash between confirmation and queueing: queue again (idempotent).
    if (!payment.requires_attention) await queueWhatsApp(db, env, payment);
    return 'already_confirmed';
  }
  const kind = payment.kind || 'booking';
  const K = KINDS[kind];
  const meta = session.metadata || {};
  const metaKind = meta.kind || 'booking';
  const metaId = meta.item_id ?? meta[kind + '_id'] ?? meta.booking_id;
  const problems = [];
  if (session.amount_total !== payment.amount) problems.push('valor diferente do esperado');
  if (String(session.currency).toLowerCase() !== payment.currency) problems.push('moeda diferente');
  if (metaKind !== kind || String(metaId) !== String(payment.booking_id))
    problems.push(K.noun + ' diferente');
  let attention = problems.length
    ? 'Pagamento recebido com ' + problems.join(', ') + '. Verifique e reembolse se necessário.'
    : null;
  let outcome = 'confirmed';
  await transact(db, async (state) => {
    const item = (kind === 'workshop' ? state.workshops || [] : state.bookings).find(
      (x) => x.id === payment.booking_id,
    );
    if (!attention) attention = K.attention(item);
    if (attention) {
      outcome = 'attention';
      const ref = item ? K.ref(item) : (kind === 'workshop' ? 'WS-' : 'VQ-') + payment.booking_id;
      notifyAdmin(
        state,
        attention + ' Pedido #' + ref,
        kind === 'booking' ? payment.booking_id : null,
      );
      if (item) item.stripe_attention = attention;
      return null;
    }
    await K.confirm(state, item, session);
    return null;
  });
  await markPayment(db, payment.id, {
    status: 'confirmed',
    confirmed_at: nowIso(),
    stripe_payment_intent: intentId(session),
    requires_attention: attention,
  });
  if (outcome === 'confirmed') await queueWhatsApp(db, env, payment);
  return outcome;
}

async function setItemStripeStatus(db, payment, status, extra = {}) {
  const K = KINDS[payment.kind || 'booking'];
  await transact(db, (state) => {
    const item = K.find(state, payment.booking_id);
    if (item && item.payment_status !== 'confirmed') {
      item.stripe_status = status;
      if (extra.processing) item.payment_status = 'processing';
      if (extra.reset && item.payment_status === 'processing') item.payment_status = 'pending';
    }
    return null;
  });
}

export async function processStripeEvent(db, event, env = null) {
  const session = event.data?.object;
  const relevant = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ];
  if (!relevant.includes(event.type) || session?.object !== 'checkout.session') return 'ignored';
  const payment = await paymentRow(db, 'stripe_session_id', session.id);
  if (!payment) return 'unknown_session';
  if (event.type === 'checkout.session.completed') {
    if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required')
      return confirmFromSession(db, payment, session, env);
    // Delayed methods (e.g. Multibanco/SEPA): wait for async_payment_succeeded.
    if (payment.status === 'pending') {
      await markPayment(db, payment.id, { status: 'processing' });
      await setItemStripeStatus(db, payment, 'processing', { processing: true });
    }
    return 'processing';
  }
  if (event.type === 'checkout.session.async_payment_succeeded')
    return confirmFromSession(db, payment, session, env);
  if (event.type === 'checkout.session.async_payment_failed') {
    if (payment.status === 'confirmed') return 'already_confirmed';
    await markPayment(db, payment.id, {
      status: 'failed',
      failure_reason: 'Pagamento recusado pelo método escolhido.',
    });
    await setItemStripeStatus(db, payment, 'failed', { reset: true });
    return 'failed';
  }
  if (event.type === 'checkout.session.expired') {
    if (!['pending'].includes(payment.status)) return 'noop';
    await markPayment(db, payment.id, { status: 'expired' });
    await setItemStripeStatus(db, payment, 'expired');
    return 'expired';
  }
  return 'ignored';
}

// Webhook entry point: verify signature on the raw body, deduplicate by event id, then process.
export async function handleStripeWebhook(db, env, rawBody, signature) {
  const event = await verifyStripeSignature(
    rawBody,
    signature,
    String(env.STRIPE_WEBHOOK_SECRET || '').trim(),
  );
  const received = nowIso();
  const inserted = await db
    .prepare(
      "INSERT OR IGNORE INTO stripe_events (id,type,status,received_at) VALUES (?,?,'processing',?)",
    )
    .bind(event.id, event.type, received)
    .run();
  if (inserted.meta.changes !== 1) {
    const prior = await db
      .prepare('SELECT status, received_at FROM stripe_events WHERE id = ?')
      .bind(event.id)
      .first();
    // A crashed attempt older than 2 minutes may be retried; otherwise acknowledge the duplicate.
    if (!(prior?.status === 'processing' && Date.parse(prior.received_at) < Date.now() - 120000))
      return { received: true, duplicate: true };
    await db
      .prepare('UPDATE stripe_events SET received_at = ? WHERE id = ?')
      .bind(received, event.id)
      .run();
  }
  try {
    const result = await processStripeEvent(db, event, env);
    await db
      .prepare(
        "UPDATE stripe_events SET status = 'processed', result = ?, processed_at = ? WHERE id = ?",
      )
      .bind(String(result), nowIso(), event.id)
      .run();
    return { received: true, result };
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is processed.
    await db.prepare('DELETE FROM stripe_events WHERE id = ?').bind(event.id).run();
    throw e;
  }
}

export { OPEN as OPEN_PAYMENT_STATUSES };
