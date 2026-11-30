// Stripe Checkout + webhook integration over a real SQLite database (D1 shim).
// Stripe's HTTP API is replaced by a recorder; signatures use the real HMAC scheme.
import test, { mock as clockMock } from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './fixtures/d1.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { servicePromotionActive } from '../lib/service-promotion.mjs';
import { readState, transact } from '../lib/store.mjs';
import { service } from '../lib/service.mjs';
import {
  signStripePayload,
  verifyStripeSignature,
  formEncode,
  stripeConfig,
} from '../lib/stripe.mjs';
import {
  createBookingCheckout,
  handleStripeWebhook,
  paymentStatus,
  listPayments,
  paymentBreakdown,
  validateBookingAmount,
} from '../lib/payments.mjs';

// Business rules depend on the calendar (workshops: weekends of November 2026 only).
// Freeze the clock so these tests do not fail just because the date has passed.
clockMock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-14T10:00:00Z') });
const WHSEC = 'whsec_testsecret123';
const PROMO_PRICE = servicePromotionActive()
  ? { service: 2700, deposit: 270, upfront: 870, remaining: 2430, total: 3300 }
  : { service: 4500, deposit: 450, upfront: 1050, remaining: 4050, total: 5100 };
const OWNER = 'owner@test.invalid';
const client = { id: 'local:client-1', email: 'cliente@test.invalid', name: 'Cliente Teste' };
const intruder = { id: 'local:intruder', email: 'outra@test.invalid', name: 'Outra' };
const owner = { id: 'local:owner', email: OWNER, name: 'Direção' };

function stripeEnv() {
  const calls = [];
  let n = 0;
  const env = {
    STRIPE_SECRET_KEY: 'sk_test_abc123',
    STRIPE_WEBHOOK_SECRET: WHSEC,
    APP_URL: 'https://viquissil.example',
    async STRIPE_FETCH(url, init) {
      const params = new URLSearchParams(init.body || '');
      calls.push({ url, init, params });
      n++;
      const amount = [...params.entries()]
        .filter(([k]) => /^line_items\[\d+\]\[price_data\]\[unit_amount\]$/.test(k))
        .reduce((s, [, v]) => s + Number(v), 0);
      return new Response(
        JSON.stringify({
          id: 'cs_test_session' + n,
          object: 'checkout.session',
          url: 'https://checkout.stripe.com/c/pay/cs_test_session' + n,
          amount_total: amount,
          currency: 'eur',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  };
  return { env, calls };
}

const future = (() => {
  const d = new Date(Date.now() + 20 * 86400000);
  return d.toISOString().slice(0, 10);
})();

const choice = {
  category_id: 1,
  hairTechnique: 'braids',
  thickness: 1,
  length: 1,
  material: 'brand',
  materialColor: 'Preto',
  journey_version: 25,
  extras: [],
  stretch: false,
};

async function makeBooking(db, who = client, requestId = crypto.randomUUID()) {
  return guestService(
    db,
    'public/bookings',
    'POST',
    {
      ...choice,
      date: future,
      time: '10:00',
      municipality: 'Moita',
      address: 'Rua Teste 1, 2860-000 Moita',
      name: who.name,
      age: 30,
      phone: '+351912345678',
      accept: true,
      request_id: requestId,
    },
    'fp-' + who.id,
    who,
  );
}

async function webhook(db, env, event, opts = {}) {
  const raw = JSON.stringify(event);
  const sig = opts.signature ?? (await signStripePayload(raw, WHSEC));
  return handleStripeWebhook(db, env, raw, sig);
}

const completed = (session, over = {}) => ({
  id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
  type: 'checkout.session.completed',
  data: {
    object: {
      object: 'checkout.session',
      id: session.id,
      amount_total: session.amount_total,
      currency: 'eur',
      payment_status: 'paid',
      payment_intent: 'pi_test_1',
      livemode: false,
      metadata: { booking_id: String(session.booking_id) },
      ...over,
    },
  },
});

test('price breakdown: 10% on the discounted service + full materials', async () => {
  const db = createD1();
  const q = await guestService(db, 'public/quote', 'POST', choice);
  assert.equal(q.service_total, PROMO_PRICE.service);
  assert.equal(q.material_total, 600);
  assert.equal(q.service_deposit, PROMO_PRICE.deposit); // 10% do serviço, com desconto quando ativo
  assert.equal(q.upfront_total, PROMO_PRICE.upfront); // sinal + 6 € de material
  assert.equal(q.remaining_due, PROMO_PRICE.remaining);
  assert.equal(q.total, PROMO_PRICE.total);
  // The example from the brief: 50 € service, 5 € material → 10 € now, 45 € later.
  const ex = paymentBreakdown({ total: 5500, service_total: 5000, material_total: 500 });
  assert.deepEqual([ex.deposit, ex.upfront_total, ex.remaining_due], [500, 1000, 4500]);
  // VIP / private bookings keep the existing full-payment rule.
  assert.equal(
    paymentBreakdown({ total: 12000, service_total: 12000, vip: true }).upfront_total,
    12000,
  );
});

test('stored amounts that break the deposit rule are refused', () => {
  assert.throws(
    () =>
      validateBookingAmount({
        total: 5500,
        service_total: 4500,
        material_total: 1000,
        upfront_total: 100,
      }),
    /validar o valor do sinal/,
  );
  assert.doesNotThrow(() =>
    validateBookingAmount({
      total: 5500,
      service_total: 4500,
      material_total: 1000,
      upfront_total: 1450,
    }),
  );
});

test('signature verification', async () => {
  const raw = JSON.stringify({ id: 'evt_1', type: 'x' });
  const sig = await signStripePayload(raw, WHSEC);
  assert.equal((await verifyStripeSignature(raw, sig, WHSEC)).id, 'evt_1');
  await assert.rejects(verifyStripeSignature(raw + ' ', sig, WHSEC), /inválida/);
  await assert.rejects(verifyStripeSignature(raw, sig, 'whsec_other'), /inválida/);
  const old = await signStripePayload(raw, WHSEC, Math.floor(Date.now() / 1000) - 3600);
  await assert.rejects(verifyStripeSignature(raw, old, WHSEC), /expirada/);
  await assert.rejects(verifyStripeSignature(raw, undefined, WHSEC), /falta/);
  assert.equal(
    formEncode({ a: [{ b: 1 }], m: { k: 'v w' } }).join('&'),
    'a%5B0%5D%5Bb%5D=1&m%5Bk%5D=v%20w',
  );
  assert.equal(stripeConfig({ STRIPE_SECRET_KEY: 'sk_test_x1' }).mode, 'test');
  assert.equal(stripeConfig({}).enabled, false);
});

test('full flow: booking → checkout → webhook confirms → duplicates ignored', async () => {
  const db = createD1();
  const { env, calls } = stripeEnv();
  const receipt = await makeBooking(db);
  assert.equal(receipt.upfront_total, PROMO_PRICE.upfront);
  assert.equal(receipt.status, 'awaiting_payment');

  // Client tampering: amounts in the request body are ignored; only booking_id is read.
  const checkout = await createBookingCheckout(
    db,
    env,
    client,
    { booking_id: receipt.id, amount: 1, upfront_total: 1 },
    'https://ignored.example',
  );
  assert.match(checkout.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(calls.length, 1);
  const p = calls[0].params;
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk_test_abc123');
  assert.match(calls[0].init.headers['Idempotency-Key'], /^vq-checkout-/);
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), String(PROMO_PRICE.deposit));
  assert.equal(p.get('line_items[1][price_data][unit_amount]'), '600');
  assert.equal(p.get('line_items[0][price_data][currency]'), 'eur');
  assert.equal(p.get('metadata[booking_id]'), String(receipt.id));
  assert.equal(
    p.get('success_url'),
    'https://viquissil.example/?pagamento=sucesso&session_id={CHECKOUT_SESSION_ID}',
  );
  assert.equal(
    p.get('cancel_url'),
    `https://viquissil.example/?pagamento=cancelado&pedido=${receipt.id}`,
  );

  // Re-clicking "Pagar agora" reuses the open session; no second Stripe session.
  const again = await createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x');
  assert.equal(again.url, checkout.url);
  assert.equal(again.reused, true);
  assert.equal(calls.length, 1);

  // Other accounts cannot pay or read someone else's booking.
  await assert.rejects(
    createBookingCheckout(db, env, intruder, { booking_id: receipt.id }, 'x'),
    /Entre|não encontrada/,
  );

  // Returning to the success URL does not confirm anything.
  let status = await paymentStatus(db, client, { session_id: 'cs_test_session1' });
  assert.equal(status.status, 'pending');
  let { state } = await readState(db);
  assert.equal(state.bookings.find((b) => b.id === receipt.id).payment_status, 'pending');

  // Forged webhook (bad signature) is rejected and changes nothing.
  const event = completed({ id: 'cs_test_session1', amount_total: PROMO_PRICE.upfront, booking_id: receipt.id });
  await assert.rejects(webhook(db, env, event, { signature: 't=1,v1=deadbeef' }));
  ({ state } = await readState(db));
  assert.equal(state.bookings.find((b) => b.id === receipt.id).payment_status, 'pending');

  // Valid webhook confirms the payment and the booking.
  const res = await webhook(db, env, event);
  assert.equal(res.result, 'confirmed');
  status = await paymentStatus(db, client, { session_id: 'cs_test_session1' });
  assert.equal(status.status, 'confirmed');
  assert.equal(status.amount, PROMO_PRICE.upfront);
  assert.equal(status.remaining_due, PROMO_PRICE.remaining);
  ({ state } = await readState(db));
  const b = state.bookings.find((x) => x.id === receipt.id);
  assert.equal(b.payment_status, 'confirmed');
  assert.equal(b.payment_method, 'stripe');
  assert.equal(b.payment_confirmed_by, 'stripe');
  assert.equal(b.status, 'pending'); // paid; awaiting professional assignment (existing rule)
  const finance = state.finance.filter((f) => f.booking_id === b.id);
  assert.deepEqual(
    finance.map((f) => f.incoming).sort((a, c) => a - c),
    [PROMO_PRICE.deposit, 600].sort((a, b) => a - b),
  );
  assert(finance.every((f) => /Stripe/.test(f.method)));
  assert(
    state.notifications.some((n) => n.user_id === b.client_id && n.kind === 'Pagamento recebido'),
  );

  // Same event delivered again → acknowledged as duplicate, nothing re-applied.
  const dup = await webhook(db, env, event);
  assert.equal(dup.duplicate, true);
  // A different event id for the same session → payment already confirmed, no double finance.
  const dup2 = await webhook(db, env, { ...event, id: 'evt_other' });
  assert.equal(dup2.result, 'already_confirmed');
  ({ state } = await readState(db));
  assert.equal(state.finance.filter((f) => f.booking_id === b.id).length, 2);

  // A paid booking cannot start a new checkout.
  await assert.rejects(
    createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x'),
    /já está paga/,
  );
});

test('expired and failed sessions; client cannot change payment status', async () => {
  const db = createD1();
  const { env, calls } = stripeEnv();
  const receipt = await makeBooking(db);
  await createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x');
  const r = await webhook(db, env, {
    id: 'evt_exp',
    type: 'checkout.session.expired',
    data: { object: { object: 'checkout.session', id: 'cs_test_session1', metadata: {} } },
  });
  assert.equal(r.result, 'expired');
  assert.equal((await paymentStatus(db, client, { booking_id: receipt.id })).status, 'expired');
  let { state } = await readState(db);
  assert.equal(state.bookings.find((b) => b.id === receipt.id).stripe_status, 'expired');

  // After expiry the client can try again: a new session is created.
  const second = await createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x');
  assert.equal(calls.length, 2);
  assert.match(second.url, /session2/);

  // Delayed method: completed but unpaid → processing; then async failure → failed, booking retryable.
  await webhook(
    db,
    env,
    completed(
      { id: 'cs_test_session2', amount_total: PROMO_PRICE.upfront, booking_id: receipt.id },
      { payment_status: 'unpaid' },
    ),
  );
  assert.equal(
    (await paymentStatus(db, client, { session_id: 'cs_test_session2' })).status,
    'processing',
  );
  ({ state } = await readState(db));
  assert.equal(state.bookings.find((b) => b.id === receipt.id).payment_status, 'processing');
  await assert.rejects(
    createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x'),
    /processad/,
  );
  await webhook(db, env, {
    id: 'evt_fail',
    type: 'checkout.session.async_payment_failed',
    data: { object: { object: 'checkout.session', id: 'cs_test_session2', metadata: {} } },
  });
  assert.equal(
    (await paymentStatus(db, client, { session_id: 'cs_test_session2' })).status,
    'failed',
  );
  ({ state } = await readState(db));
  assert.equal(state.bookings.find((b) => b.id === receipt.id).payment_status, 'pending');

  // The client API cannot mark the booking as paid.
  await assert.rejects(
    service(db, client, OWNER, `bookings/${receipt.id}/confirm_payment`, 'POST', {
      verified: true,
    }),
  );
  await assert.rejects(service(db, client, OWNER, `bookings/${receipt.id}/pay`, 'POST', {}));
  ({ state } = await readState(db));
  assert.equal(state.bookings.find((b) => b.id === receipt.id).payment_status, 'pending');
});

test('amount mismatch or already-paid booking is flagged for the direction, not confirmed twice', async () => {
  const db = createD1();
  const { env } = stripeEnv();
  const receipt = await makeBooking(db);
  await createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x');
  const res = await webhook(
    db,
    env,
    completed({ id: 'cs_test_session1', amount_total: 100, booking_id: receipt.id }),
  );
  assert.equal(res.result, 'attention');
  const { state } = await readState(db);
  const b = state.bookings.find((x) => x.id === receipt.id);
  assert.equal(b.payment_status, 'pending');
  assert.match(b.stripe_attention, /valor diferente/);
  assert(state.notifications.some((n) => n.user_id === 1 && /requer atenção/.test(n.kind)));
});

test('admin payments list is restricted to the direction', async () => {
  const db = createD1();
  const { env } = stripeEnv();
  const receipt = await makeBooking(db);
  await createBookingCheckout(db, env, client, { booking_id: receipt.id }, 'x');
  await service(db, owner, OWNER, 'identity', 'GET', {});
  await transact(db, (s) => {
    if (!s.users.some((u) => u.id === 1))
      s.users.push({
        id: 1,
        identity_id: owner.id,
        email: OWNER,
        name: 'Direção',
        role: 'admin',
        active: 1,
      });
    else s.users.find((u) => u.id === 1).identity_id = owner.id;
    return null;
  });
  await assert.rejects(listPayments(db, env, client), /direção/);
  const list = await listPayments(db, env, owner);
  assert.equal(list.payments.length, 1);
  assert.equal(list.payments[0].status, 'pending');
  assert.equal(list.payments[0].client.name, 'Cliente Teste');
  assert.equal(list.totals.pending, PROMO_PRICE.upfront);
  assert.equal(list.mode, 'test');
});

test('without Stripe keys the checkout reports not configured (no simulated payment)', async () => {
  const db = createD1();
  const receipt = await makeBooking(db);
  await assert.rejects(
    createBookingCheckout(db, {}, client, { booking_id: receipt.id }, 'x'),
    (e) => e.code === 'stripe_not_configured' && e.status === 503,
  );
});

// ── Workshops ──────────────────────────────────────────────────────────────
import { kit } from './fixtures/kit.mjs';
const student = { id: 'local:student-1', email: 'aluna@test.invalid', name: 'Aluna Teste' };
async function makeWorkshop(db, who = student) {
  return guestService(
    db,
    'public/workshops',
    'POST',
    {
      course: 'Locs',
      date: '2026-11-21',
      date2: '2026-11-22',
      municipality: 'Moita',
      name: who.name,
      age: 25,
      phone: '+351913333333',
      accept: true,
      request_id: crypto.randomUUID(),
      materials_commitment: kit(['Locs']),
    },
    'fp-' + who.id,
    who,
  );
}

test('workshop: full price checkout, webhook confirms, finance + notifications, no duplicates', async () => {
  const db = createD1();
  const { env, calls } = stripeEnv();
  const receipt = await makeWorkshop(db);
  assert.equal(receipt.kind, 'workshop');
  assert.equal(receipt.total, 20000);
  const checkout = await createBookingCheckout(
    db,
    env,
    student,
    { workshop_id: receipt.id, amount: 1 },
    'x',
  );
  assert.equal(checkout.kind, 'workshop');
  const p = calls[0].params;
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '20000');
  assert.equal(p.get('line_items[1][price_data][unit_amount]'), null);
  assert.match(p.get('line_items[0][price_data][product_data][name]'), /Workshop · Locs/);
  assert.equal(p.get('metadata[kind]'), 'workshop');
  assert.equal(p.get('metadata[workshop_id]'), String(receipt.id));
  assert.equal(
    p.get('cancel_url'),
    `https://viquissil.example/?pagamento=cancelado&workshop=${receipt.id}`,
  );
  // Another account cannot pay this registration.
  await assert.rejects(createBookingCheckout(db, env, intruder, { workshop_id: receipt.id }, 'x'));
  // A booking with the same numeric id is a different item (kinds do not collide).
  let status = await paymentStatus(db, student, { workshop_id: receipt.id });
  assert.equal(status.kind, 'workshop');
  assert.equal(status.status, 'pending');
  assert.equal(status.booking.reference, 'WS-' + receipt.id);
  const event = {
    id: 'evt_ws_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        object: 'checkout.session',
        id: 'cs_test_session1',
        amount_total: 20000,
        currency: 'eur',
        payment_status: 'paid',
        payment_intent: 'pi_ws',
        livemode: false,
        metadata: { kind: 'workshop', item_id: String(receipt.id) },
      },
    },
  };
  assert.equal((await webhook(db, env, event)).result, 'confirmed');
  status = await paymentStatus(db, student, { session_id: 'cs_test_session1' });
  assert.equal(status.status, 'confirmed');
  let { state } = await readState(db);
  const a = state.workshops.find((w) => w.id === receipt.id);
  assert.equal(a.payment_status, 'confirmed');
  assert.equal(a.payment_method, 'stripe');
  assert.equal(a.status, 'Recebida'); // payment does not skip the direction's decision
  assert.deepEqual(
    state.finance.filter((f) => f.workshop_id === a.id).map((f) => f.incoming),
    [20000],
  );
  assert(
    state.notifications.some((n) => n.user_id === a.user_id && /workshop recebido/.test(n.kind)),
  );
  assert.equal((await webhook(db, env, { ...event, id: 'evt_ws_2' })).result, 'already_confirmed');
  ({ state } = await readState(db));
  assert.equal(state.finance.filter((f) => f.workshop_id === a.id).length, 1);
  await assert.rejects(
    createBookingCheckout(db, env, student, { workshop_id: receipt.id }, 'x'),
    /já está pago/,
  );
});

test('workshop: refused registration paid later is flagged; manual confirmation is admin-only', async () => {
  const db = createD1();
  const { env } = stripeEnv();
  const receipt = await makeWorkshop(db);
  await createBookingCheckout(db, env, student, { workshop_id: receipt.id }, 'x');
  await transact(db, (s) => {
    s.workshops.find((w) => w.id === receipt.id).status = 'Recusada';
    return null;
  });
  const res = await webhook(db, env, {
    id: 'evt_ws_ref',
    type: 'checkout.session.completed',
    data: {
      object: {
        object: 'checkout.session',
        id: 'cs_test_session1',
        amount_total: 20000,
        currency: 'eur',
        payment_status: 'paid',
        metadata: { kind: 'workshop', item_id: String(receipt.id) },
      },
    },
  });
  assert.equal(res.result, 'attention');
  let { state } = await readState(db);
  assert.notEqual(state.workshops.find((w) => w.id === receipt.id).payment_status, 'confirmed');

  // Manual confirmation (money received outside Stripe): direction only.
  const db2 = createD1();
  const r2 = await makeWorkshop(db2);
  await assert.rejects(
    service(db2, student, OWNER, `workshops/${r2.id}/confirm_payment`, 'POST', { verified: true }),
  );
  await service(db2, owner, OWNER, 'identity', 'GET', {});
  await transact(db2, (s) => {
    if (!s.users.some((u) => u.id === 1))
      s.users.push({
        id: 1,
        identity_id: owner.id,
        email: OWNER,
        name: 'Direção',
        role: 'admin',
        active: 1,
      });
    return null;
  });
  await service(db2, owner, OWNER, `workshops/${r2.id}/confirm_payment`, 'POST', {
    verified: true,
  });
  ({ state } = await readState(db2));
  const a = state.workshops.find((w) => w.id === r2.id);
  assert.equal(a.payment_status, 'confirmed');
  assert.equal(a.payment_method, 'manual');
  const list = await listPayments(db, env, { ...owner }).catch(() => null);
  assert.equal(list, null); // db has no admin bound: list stays restricted
});

test('workshop: a non-client account (e.g. the direction) can register with the age typed in the form', async () => {
  const db = createD1();
  await service(db, owner, OWNER, 'identity', 'GET', {});
  await transact(db, (s) => {
    if (!s.users.some((u) => u.id === 1))
      s.users.push({
        id: 1,
        identity_id: owner.id,
        email: OWNER,
        name: 'Direção',
        role: 'admin',
        active: 1,
      });
    return null;
  });
  const receipt = await guestService(
    db,
    'public/workshops',
    'POST',
    {
      course: 'Locs',
      date: '2026-11-21',
      municipality: 'Moita',
      name: 'Iliana Teste',
      age: 18,
      phone: '+351914444444',
      accept: true,
      request_id: crypto.randomUUID(),
      materials_commitment: kit(['Locs']),
    },
    'fp-owner',
    owner,
  );
  assert.equal(receipt.kind, 'workshop');
  const { state } = await readState(db);
  const a = state.workshops.find((w) => w.id === receipt.id);
  assert.equal(a.age, 18);
  assert.equal(a.name, 'Iliana Teste');
  // The direction profile itself is not overwritten by the form.
  assert.equal(state.users.find((u) => u.id === 1).role, 'admin');
});

test('atendimento: deslocação e esticar o cabelo são grátis em todos os locais', async () => {
  const db = createD1();
  const base = { ...choice, material: 'own' };
  const home = await guestService(db, 'public/quote', 'POST', { ...base, location_type: 'home' });
  const noTravel = await guestService(db, 'public/quote', 'POST', {
    ...base,
    location_type: 'studio',
  });
  assert.equal(home.total - noTravel.total, 0); // deslocação grátis
  assert.equal(home.service_deposit, Math.round(home.service_total * 0.1));
  assert.equal(home.upfront_total, home.service_deposit + home.material_total);
  assert(home.lines.some((line) => line.includes('Com deslocação') && line.includes('GRÁTIS')));
  assert(noTravel.lines.some((l) => /sem deslocação/.test(l)));
  assert(!noTravel.lines.some((l) => /Com deslocação/.test(l)));
  const stretched = await guestService(db, 'public/quote', 'POST', {
    ...base,
    location_type: 'studio',
    stretch: true,
  });
  assert.equal(stretched.total - noTravel.total, 0);
  await assert.rejects(
    guestService(db, 'public/quote', 'POST', { ...base, location_type: 'outro' }),
    /atendimento/,
  );
  // "Sem deslocação" keeps the client's own address and area (to match a nearby professional).
  const receipt = await guestService(
    db,
    'public/bookings',
    'POST',
    {
      ...base,
      location_type: 'studio',
      date: future,
      time: '10:00',
      municipality: 'Lisboa',
      address: 'Rua da Cliente 5, 1000-000 Lisboa',
      name: client.name,
      age: 30,
      phone: '+351912345678',
      accept: true,
      request_id: crypto.randomUUID(),
    },
    'fp',
    client,
  );
  const { state } = await readState(db);
  const b = state.bookings.find((x) => x.id === receipt.id);
  assert.equal(b.location_type, 'studio');
  assert.equal(b.address, 'Rua da Cliente 5, 1000-000 Lisboa');
  assert.equal(b.city, 'Lisboa');
  assert.equal(b.total, noTravel.total);
});

test('checkout confirma automaticamente o sinal público em pedidos novos e anteriores', async () => {
  for(const legacy of [true,false]){
   const db=createD1(), {env,calls}=stripeEnv();
   const options={...choice,length:2,material:'own',extras:['curls','tipCurls'],location_type:'studio',district:'Lisboa',
   date:future,time:'10:00',name:client.name,age:18,phone:'+351911111111',accept:true,request_id:crypto.randomUUID()};
   const receipt=await guestService(db,'public/bookings','POST',options,'fixture',client);
   const b=(await readState(db)).state.bookings[0];
   assert.equal(b.deposit_percent,10);
   if(legacy) await transact(db,state=>{delete state.bookings[0].deposit_percent;});
   assert.equal(receipt.upfront_total,Math.round(b.service_total*.1));
   const checkout=await createBookingCheckout(db,env,client,{booking_id:b.id},'https://example.invalid');
   assert.equal(Number(calls[0].params.get('line_items[0][price_data][unit_amount]')),receipt.upfront_total);
   await webhook(db,env,completed({id:'cs_test_session1',amount_total:receipt.upfront_total,booking_id:b.id}));
   assert.equal((await readState(db)).state.bookings[0].payment_status,'confirmed');
   console.log('Checkout e confirmação automática verificados',legacy?'pedido antigo':'pedido novo',receipt.upfront_total);
  }
});
