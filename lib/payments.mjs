// Stripe Checkout for bookings, on Cloudflare Workers + D1.
// - Amounts come exclusively from the server-side booking record (computed by the pricing engine
//   when the booking was created) and are re-validated against the 20% deposit rules here.
// - A booking is only marked as paid by a signature-verified webhook event, never by the redirect.
import { readState, transact, HttpError } from './store.mjs';
import { createEngine } from './engine.mjs';
import { STRIPE_CONFIRMATION } from './payment-system.mjs';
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
// deposit = 20% of the service, materials paid in full upfront, rest due on the day.
// VIP/private and direction-built custom bookings are paid in full (existing rule).
export function paymentBreakdown(b) {
  const total = Number(b.total);
  const material = Number(b.material_total || 0);
  const service = Number(b.service_total ?? total - material);
  const full = !!(b.vip || b.manual_custom || b.payment_policy === 'full');
  const deposit = full ? service : Math.round(service * 0.2);
  const upfront = deposit + material;
  return {
    total,
    service_total: service,
    material_total: material,
    deposit,
    upfront_total: upfront,
    remaining_due: total - upfront,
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
    fail(409, 'O valor deste pedido precisa de ser revisto pela direção.', 'amount_invalid');
  if (stored !== calc.upfront_total)
    fail(409, 'O valor deste pedido precisa de ser revisto pela direção.', 'amount_mismatch');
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

async function openPaymentFor(db, bookingId) {
  return db
    .prepare(
      "SELECT * FROM payments WHERE booking_id = ? AND status IN ('pending','processing','confirmed') ORDER BY created_at DESC LIMIT 1",
    )
    .bind(bookingId)
    .first();
}

function appUrl(env, origin) {
  const configured = String(env.APP_URL || env.NEXT_PUBLIC_APP_URL || '')
    .trim()
    .replace(/\/$/, '');
  if (configured && /^https?:\/\//.test(configured)) return configured;
  return origin;
}

export async function createBookingCheckout(db, env, identity, input, origin) {
  const cfg = stripeConfig(env);
  if (!cfg.enabled)
    fail(
      503,
      'Os pagamentos online ainda não estão ativos. A direção vai contactar para combinar o sinal.',
      'stripe_not_configured',
    );
  const bookingId = Number(input?.booking_id);
  if (!Number.isInteger(bookingId) || bookingId < 1) fail(400, 'Marcação inválida.');
  const { state } = await readState(db);
  const user = accountFor(state, identity);
  if (!user) fail(401, 'Entre com a sua conta para pagar.');
  const b = state.bookings.find((x) => x.id === bookingId && !x._trash);
  if (!b || b.client_id !== user.id) fail(404, 'Marcação não encontrada.');
  const blocked = bookingPayable(b);
  if (blocked) fail(409, blocked, 'not_payable');
  const amounts = validateBookingAmount(b);

  // One open checkout per booking (partial UNIQUE index). Reuse a live session instead of creating another.
  const existing = await openPaymentFor(db, bookingId);
  if (existing) {
    if (existing.status === 'confirmed') fail(409, 'Esta marcação já está paga.', 'already_paid');
    if (existing.status === 'processing')
      fail(409, 'O pagamento desta marcação está a ser processado.', 'processing');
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
        'INSERT INTO payments (id,booking_id,client_identity,status,amount,currency,service_total,material_total,deposit_amount,remaining_due,livemode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        id,
        bookingId,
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
      'Já existe um pagamento em curso para esta marcação. Atualize a página.',
      'in_progress',
    );
  }

  const category =
    b.custom_service || state.categories.find((c) => c.id === b.category_id)?.name || 'Serviço';
  const ref = 'VQ-' + String(b.id).padStart(4, '0');
  const lineItems = [
    {
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: amounts.deposit,
        product_data: {
          name: (amounts.full ? 'Pagamento do serviço · ' : 'Sinal de 20% · ') + category,
          description: `Pedido ${ref} · ${b.date} às ${b.time}`,
        },
      },
    },
  ];
  if (amounts.material_total > 0)
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: amounts.material_total,
        product_data: { name: 'Material Viquissil', description: 'Pago na totalidade com o sinal' },
      },
    });
  const base = appUrl(env, origin);
  const email =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email || '') && !/\.invalid$/i.test(user.email)
      ? user.email
      : undefined;
  let session;
  try {
    session = await createCheckoutSession(
      env,
      {
        mode: 'payment',
        locale: 'pt',
        client_reference_id: String(b.id),
        customer_email: email,
        line_items: lineItems,
        expires_at: expiresAt,
        success_url: `${base}/?pagamento=sucesso&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/?pagamento=cancelado&pedido=${b.id}`,
        metadata: { booking_id: String(b.id), payment_id: id, reference: ref },
        payment_intent_data: {
          description: `Viquissil ${ref}`,
          metadata: { booking_id: String(b.id), payment_id: id },
        },
      },
      'vq-checkout-' + id,
    );
  } catch (e) {
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    throw e;
  }
  if (!session?.id || !session?.url || session.amount_total !== amounts.upfront_total) {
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
  } catch (e) {
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    throw new StripeError('Não foi possível registar o pagamento. Tente novamente.', 502);
  }
  await transact(db, (s) => {
    const row = s.bookings.find((x) => x.id === b.id);
    if (row && row.payment_status !== 'confirmed') {
      row.stripe_status = 'pending';
      row.stripe_checkout_at = nowIso();
    }
    return null;
  });
  return { url: session.url, payment_id: id, reused: false, mode: cfg.mode };
}

function publicPayment(p, b, categoryName) {
  return {
    id: p.id,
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
    booking: b
      ? {
          id: b.id,
          reference: 'VQ-' + String(b.id).padStart(4, '0'),
          category: b.custom_service || categoryName,
          date: b.date,
          time: b.time,
          status: b.status,
          payment_status: b.payment_status,
          total: b.total,
          lines: (() => {
            try {
              return JSON.parse(b.options || '[]');
            } catch {
              return [];
            }
          })(),
        }
      : null,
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
  } else if (query.booking_id) {
    p = await db
      .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(Number(query.booking_id))
      .first();
  } else fail(400, 'Indique o pagamento.');
  const b = p && state.bookings.find((x) => x.id === p.booking_id && !x._trash);
  const admin = user.role === 'admin';
  if (!p || !b || (b.client_id !== user.id && !admin)) fail(404, 'Pagamento não encontrado.');
  return publicPayment(p, b, state.categories.find((c) => c.id === b.category_id)?.name);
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
    const b = state.bookings.find((x) => x.id === p.booking_id);
    const client = b && state.users.find((u) => u.id === b.client_id);
    return {
      ...publicPayment(p, b, b && state.categories.find((c) => c.id === b.category_id)?.name),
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

async function confirmFromSession(db, payment, session) {
  if (payment.status === 'confirmed') return 'already_confirmed';
  const problems = [];
  if (session.amount_total !== payment.amount) problems.push('valor diferente do esperado');
  if (String(session.currency).toLowerCase() !== payment.currency) problems.push('moeda diferente');
  if (String(session.metadata?.booking_id) !== String(payment.booking_id))
    problems.push('marcação diferente');
  let attention = problems.length
    ? 'Pagamento recebido com ' + problems.join(', ') + '. Verifique e reembolse se necessário.'
    : null;
  let outcome = 'confirmed';
  await transact(db, async (state) => {
    const b = state.bookings.find((x) => x.id === payment.booking_id);
    if (!attention) {
      if (!b || b._trash)
        attention =
          'Pagamento recebido para uma marcação removida. Reembolse ou recupere a marcação.';
      else if (b.payment_status === 'confirmed')
        attention =
          'Pagamento duplicado: a marcação já estava paga. Reembolse este pagamento na Stripe.';
      else if (
        !(
          ['awaiting_payment', 'pending'].includes(b.status) ||
          (b.manual_custom && b.status === 'confirmed')
        )
      )
        attention =
          'Pagamento recebido para uma marcação já decidida (' +
          b.status +
          '). Contacte a cliente e reembolse se necessário.';
    }
    if (attention) {
      outcome = 'attention';
      notifyAdmin(state, attention + ' Pedido #VQ-' + payment.booking_id, payment.booking_id);
      if (b) b.stripe_attention = attention;
      return null;
    }
    await createEngine(state, b.client_id).api('bookings/' + b.id + '/confirm_payment', 'POST', {
      [STRIPE_CONFIRMATION]: {
        session_id: session.id,
        payment_intent:
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id,
        amount: session.amount_total,
        livemode: !!session.livemode,
      },
    });
    return null;
  });
  await markPayment(db, payment.id, {
    status: 'confirmed',
    confirmed_at: nowIso(),
    stripe_payment_intent:
      (typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id) || null,
    requires_attention: attention,
  });
  return outcome;
}

async function setBookingStripeStatus(db, bookingId, status, extra = {}) {
  await transact(db, (state) => {
    const b = state.bookings.find((x) => x.id === bookingId);
    if (b && b.payment_status !== 'confirmed') {
      b.stripe_status = status;
      if (extra.processing) b.payment_status = 'processing';
      if (extra.reset && b.payment_status === 'processing') b.payment_status = 'pending';
    }
    return null;
  });
}

export async function processStripeEvent(db, event) {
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
      return confirmFromSession(db, payment, session);
    // Delayed methods (e.g. Multibanco/SEPA): wait for async_payment_succeeded.
    if (payment.status === 'pending') {
      await markPayment(db, payment.id, { status: 'processing' });
      await setBookingStripeStatus(db, payment.booking_id, 'processing', { processing: true });
    }
    return 'processing';
  }
  if (event.type === 'checkout.session.async_payment_succeeded')
    return confirmFromSession(db, payment, session);
  if (event.type === 'checkout.session.async_payment_failed') {
    if (payment.status === 'confirmed') return 'already_confirmed';
    await markPayment(db, payment.id, {
      status: 'failed',
      failure_reason: 'Pagamento recusado pelo método escolhido.',
    });
    await setBookingStripeStatus(db, payment.booking_id, 'failed', { reset: true });
    return 'failed';
  }
  if (event.type === 'checkout.session.expired') {
    if (!['pending'].includes(payment.status)) return 'noop';
    await markPayment(db, payment.id, { status: 'expired' });
    await setBookingStripeStatus(db, payment.booking_id, 'expired');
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
    const result = await processStripeEvent(db, event);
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
