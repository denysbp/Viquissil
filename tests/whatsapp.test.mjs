// WhatsApp payment confirmations: real Stripe webhook flow over SQLite (D1 shim) with the Meta
// Cloud API mocked. No real message is ever sent by these tests.
import test, { mock as clockMock } from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './fixtures/d1.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { readState } from '../lib/store.mjs';
import { signStripePayload } from '../lib/stripe.mjs';
import { createBookingCheckout, handleStripeWebhook, paymentStatus } from '../lib/payments.mjs';
import {
  drainWhatsAppOutbox,
  handleMetaWebhook,
  signMetaPayload,
  retryWhatsAppMessage,
  processMetaStatuses,
  formatEuro,
} from '../lib/whatsapp.mjs';

clockMock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-14T10:00:00Z') });

const WHSEC = 'whsec_testsecret123';
const APP_SECRET = 'meta-app-secret-test';
const client = { id: 'local:wa-client', email: 'cliente@test.invalid', name: 'Maria Silva' };
const future = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);

function setup({ meta = 'ok', configured = true } = {}) {
  const db = createD1();
  const calls = { stripe: 0, meta: [] };
  let n = 0;
  const env = {
    STRIPE_SECRET_KEY: 'sk_test_abc123',
    STRIPE_WEBHOOK_SECRET: WHSEC,
    APP_URL: 'https://viquissil.example',
    async STRIPE_FETCH(url, init) {
      calls.stripe++;
      const params = new URLSearchParams(init.body);
      const amount = [...params]
        .filter(([k]) => /unit_amount\]$/.test(k))
        .reduce((s, [, v]) => s + Number(v), 0);
      return Response.json({
        id: 'cs_test_wa' + ++n,
        object: 'checkout.session',
        url: 'https://checkout.stripe.com/c/pay/cs_test_wa' + n,
        amount_total: amount,
        currency: 'eur',
      });
    },
    ...(configured
      ? {
          WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token',
          WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
          WHATSAPP_APP_SECRET: APP_SECRET,
          WHATSAPP_VERIFY_TOKEN: 'verify-me-123',
          WHATSAPP_API_VERSION: 'v23.0',
          WHATSAPP_TEMPLATE_NAME: 'viquissil_payment_confirmation',
          WHATSAPP_TEMPLATE_LANGUAGE: 'pt_PT',
        }
      : {}),
    async WHATSAPP_FETCH(url, init) {
      calls.meta.push({ url, init, body: JSON.parse(init.body) });
      if (meta === 'ok')
        return Response.json({
          messaging_product: 'whatsapp',
          contacts: [{ input: '351912345678', wa_id: '351912345678' }],
          messages: [{ id: 'wamid.TEST' + calls.meta.length }],
        });
      if (meta === 'rate')
        return Response.json(
          { error: { code: 130429, message: 'Rate limit hit' } },
          { status: 429 },
        );
      if (meta === 'template')
        return Response.json(
          { error: { code: 132001, message: 'Template name does not exist in the translation' } },
          { status: 404 },
        );
      throw new TypeError('network down');
    },
  };
  return { db, env, calls };
}

async function book(db, { consent = true, phone = '+351912345678' } = {}) {
  return guestService(
    db,
    'public/bookings',
    'POST',
    {
      category_id: 1,
      hairTechnique: 'braids',
      thickness: 1,
      length: 1,
      material: 'brand',
      materialColor: 'Preto',
      journey_version: 25,
      extras: [],
      stretch: false,
      location_type: 'studio',
      date: future,
      time: '10:00',
      municipality: 'Moita',
      address: 'Rua Teste 1',
      name: client.name,
      age: 30,
      phone,
      accept: true,
      whatsapp_consent: consent,
      request_id: crypto.randomUUID(),
    },
    'fp',
    client,
  );
}

async function stripeEvent(
  db,
  env,
  sessionId,
  amount,
  bookingId,
  over = {},
  type = 'checkout.session.completed',
) {
  const event = {
    id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
    type,
    data: {
      object: {
        object: 'checkout.session',
        id: sessionId,
        amount_total: amount,
        currency: 'eur',
        payment_status: 'paid',
        payment_intent: 'pi_test',
        livemode: false,
        metadata: { kind: 'booking', item_id: String(bookingId) },
        ...over,
      },
    },
  };
  const raw = JSON.stringify(event);
  return {
    event,
    result: await handleStripeWebhook(db, env, raw, await signStripePayload(raw, WHSEC)),
  };
}

const rows = (db) => db.sql.prepare('SELECT * FROM whatsapp_messages').all();

async function paidBooking(opts = {}, bookingOpts = {}) {
  const ctx = setup(opts);
  const receipt = await book(ctx.db, bookingOpts);
  const co = await createBookingCheckout(ctx.db, ctx.env, client, { booking_id: receipt.id }, 'x');
  const amount = receipt.upfront_total;
  const sessionId = co.url.split('/').pop();
  return { ...ctx, receipt, amount, sessionId };
}

test('1 + 7: confirmed payment queues one message; Meta acceptance → status sent with message id', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking();
  const { result } = await stripeEvent(db, env, sessionId, amount, receipt.id);
  assert.equal(result.result, 'confirmed');
  let [row] = rows(db);
  assert.equal(row.status, 'pending'); // queued; the webhook does not wait for Meta
  assert.equal(calls.meta.length, 0);
  const out = await drainWhatsAppOutbox(db, env);
  assert.equal(out.sent, 1);
  [row] = rows(db);
  assert.equal(row.status, 'sent');
  assert.equal(row.meta_message_id, 'wamid.TEST1');
  assert.equal(row.attempts, 1);
  assert.equal(row.to_phone, '+351912345678');
  assert.ok(row.sent_at);
  const call = calls.meta[0];
  assert.equal(call.url, 'https://graph.facebook.com/v23.0/123456789012345/messages');
  assert.equal(call.init.headers.Authorization, 'Bearer EAAG-test-token');
  assert.equal(call.body.type, 'template');
  assert.equal(call.body.to, '351912345678');
  assert.equal(call.body.template.name, 'viquissil_payment_confirmation');
  assert.equal(call.body.template.language.code, 'pt_PT');
  assert.deepEqual(
    call.body.template.components[0].parameters.map((p) => p.text),
    [
      'Maria',
      'VQ-' + String(receipt.id).padStart(4, '0'),
      'Tranças e Twist soltas com postiço',
      formatEuro(amount),
    ],
  );
});

test('2 + 3: pending (unpaid / delayed method), failed and expired payments send nothing', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking();
  await stripeEvent(db, env, sessionId, amount, receipt.id, { payment_status: 'unpaid' });
  assert.equal(rows(db).length, 0);
  await stripeEvent(
    db,
    env,
    sessionId,
    amount,
    receipt.id,
    {},
    'checkout.session.async_payment_failed',
  );
  assert.equal(rows(db).length, 0);
  const second = await paidBooking();
  await stripeEvent(
    second.db,
    second.env,
    second.sessionId,
    second.amount,
    second.receipt.id,
    {},
    'checkout.session.expired',
  );
  assert.equal(rows(second.db).length, 0);
  await drainWhatsAppOutbox(db, env);
  assert.equal(calls.meta.length, 0);
});

test('4: duplicated / repeated webhooks never produce duplicate messages', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking();
  const { event } = await stripeEvent(db, env, sessionId, amount, receipt.id);
  const raw = JSON.stringify(event);
  await handleStripeWebhook(db, env, raw, await signStripePayload(raw, WHSEC)); // same event id
  await stripeEvent(db, env, sessionId, amount, receipt.id); // new event id, same payment
  assert.equal(rows(db).length, 1);
  await Promise.all([drainWhatsAppOutbox(db, env), drainWhatsAppOutbox(db, env)]); // concurrent runs
  await drainWhatsAppOutbox(db, env);
  assert.equal(calls.meta.length, 1);
});

test('5: invalid phone → no send attempt, reason recorded', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking();
  // Corrupt the consented number to simulate a legacy/invalid record.
  const { transact } = await import('../lib/store.mjs');
  await transact(db, (s) => {
    s.bookings.find((b) => b.id === receipt.id).whatsapp_consent.phone = '12345';
    return null;
  });
  await stripeEvent(db, env, sessionId, amount, receipt.id);
  const [row] = rows(db);
  assert.equal(row.status, 'skipped');
  assert.equal(row.skip_reason, 'invalid_phone');
  await drainWhatsAppOutbox(db, env);
  assert.equal(calls.meta.length, 0);
});

test('6: Meta API errors are recorded; temporary errors retried with backoff, permanent ones fail', async () => {
  const perm = await paidBooking({ meta: 'template' });
  await stripeEvent(perm.db, perm.env, perm.sessionId, perm.amount, perm.receipt.id);
  await drainWhatsAppOutbox(perm.db, perm.env);
  let [row] = rows(perm.db);
  assert.equal(row.status, 'failed'); // never marked sent on a Meta error
  assert.equal(row.meta_message_id, null);
  assert.match(row.last_error, /132001/);

  const temp = await paidBooking({ meta: 'rate' });
  await stripeEvent(temp.db, temp.env, temp.sessionId, temp.amount, temp.receipt.id);
  await drainWhatsAppOutbox(temp.db, temp.env);
  [row] = rows(temp.db);
  assert.equal(row.status, 'pending');
  assert.equal(row.attempts, 1);
  assert.match(row.last_error, /130429/);
  assert.ok(Date.parse(row.next_attempt_at) > Date.now()); // backoff
  await drainWhatsAppOutbox(temp.db, temp.env); // not due yet
  assert.equal(temp.calls.meta.length, 1);
  clockMock.timers.tick(2 * 60000);
  await drainWhatsAppOutbox(temp.db, temp.env);
  assert.equal(temp.calls.meta.length, 2);

  // Controlled manual resend of a failed message (direction).
  const { state } = await readState(perm.db);
  perm.env.WHATSAPP_FETCH = (await paidBooking()).env.WHATSAPP_FETCH; // Meta now accepts
  assert.equal((await retryWhatsAppMessage(perm.db, perm.env, state, row.id)).ok, false); // wrong id (temp row)
  const [permRow] = rows(perm.db);
  assert.equal((await retryWhatsAppMessage(perm.db, perm.env, state, permRow.id)).ok, true);
  await drainWhatsAppOutbox(perm.db, perm.env);
  assert.equal(rows(perm.db)[0].status, 'sent');
});

test('8: Meta status webhook (signed) moves sent → delivered → read, ignores regressions; failed recorded', async () => {
  const { db, env, receipt, amount, sessionId } = await paidBooking();
  await stripeEvent(db, env, sessionId, amount, receipt.id);
  await drainWhatsAppOutbox(db, env);
  const status = (s, extra = {}) => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              statuses: [{ id: 'wamid.TEST1', status: s, timestamp: '1794650000', ...extra }],
            },
          },
        ],
      },
    ],
  });
  const post = async (payload, signature) => {
    const raw = JSON.stringify(payload);
    return handleMetaWebhook(
      db,
      env,
      new Request('https://viquissil.example/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signature ?? (await signMetaPayload(raw, APP_SECRET)) },
        body: raw,
      }),
    );
  };
  assert.equal((await post(status('delivered'), 'sha256=bad')).status, 401); // forged
  assert.equal(rows(db)[0].status, 'sent');
  assert.equal((await post(status('delivered'))).status, 200);
  assert.equal(rows(db)[0].status, 'delivered');
  await post(status('read'));
  assert.equal(rows(db)[0].status, 'read');
  await post(status('delivered')); // out of order: must not go back
  assert.equal(rows(db)[0].status, 'read');
  assert.ok(rows(db)[0].read_at && rows(db)[0].delivered_at);

  // GET verification handshake
  const ok = await handleMetaWebhook(
    db,
    env,
    new Request(
      'https://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me-123&hub.challenge=4242',
    ),
  );
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '4242');
  const bad = await handleMetaWebhook(
    db,
    env,
    new Request(
      'https://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1',
    ),
  );
  assert.equal(bad.status, 403);

  // failed status for another message
  const second = await paidBooking();
  await stripeEvent(second.db, second.env, second.sessionId, second.amount, second.receipt.id);
  await drainWhatsAppOutbox(second.db, second.env);
  await processMetaStatuses(second.db, {
    entry: [
      {
        changes: [
          {
            value: {
              statuses: [
                {
                  id: 'wamid.TEST1',
                  status: 'failed',
                  errors: [{ code: 131026, title: 'Message undeliverable' }],
                },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(rows(second.db)[0].status, 'failed');
  assert.match(rows(second.db)[0].last_error, /131026/);
});

test('9: no consent (unticked) → nothing sent, reason recorded; consent proof stored when given', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking({}, { consent: false });
  await stripeEvent(db, env, sessionId, amount, receipt.id);
  const [row] = rows(db);
  assert.equal(row.status, 'skipped');
  assert.equal(row.skip_reason, 'no_consent');
  await drainWhatsAppOutbox(db, env);
  assert.equal(calls.meta.length, 0);

  const yes = await paidBooking();
  const { state } = await readState(yes.db);
  const c = state.bookings.find((b) => b.id === yes.receipt.id).whatsapp_consent;
  assert.equal(c.granted, true);
  assert.equal(c.phone, '+351912345678');
  assert.equal(c.version, 'whatsapp-pagamento-v1');
  assert.match(c.text, /WhatsApp/);
  assert.ok(c.at && c.identity === client.id);
});

test('10: payments keep working normally (WhatsApp not configured, or Meta down)', async () => {
  const off = await paidBooking({ configured: false });
  const { result } = await stripeEvent(off.db, off.env, off.sessionId, off.amount, off.receipt.id);
  assert.equal(result.result, 'confirmed');
  assert.equal(
    (await paymentStatus(off.db, client, { session_id: off.sessionId })).status,
    'confirmed',
  );
  assert.equal(rows(off.db)[0].skip_reason, 'not_configured');
  await drainWhatsAppOutbox(off.db, off.env);
  assert.equal(off.calls.meta.length, 0);

  const down = await paidBooking({ meta: 'network' });
  const r2 = await stripeEvent(down.db, down.env, down.sessionId, down.amount, down.receipt.id);
  assert.equal(r2.result.result, 'confirmed');
  await drainWhatsAppOutbox(down.db, down.env);
  const { state } = await readState(down.db);
  assert.equal(state.bookings.find((b) => b.id === down.receipt.id).payment_status, 'confirmed');
  assert.equal(rows(down.db)[0].status, 'pending'); // network error → retry later
});

test('uncertain outcome (Meta timeout or interrupted send) is never retried automatically', async () => {
  const { db, env, calls, receipt, amount, sessionId } = await paidBooking();
  env.WHATSAPP_FETCH = async () => {
    calls.meta.push({});
    throw new DOMException('timed out', 'TimeoutError');
  };
  await stripeEvent(db, env, sessionId, amount, receipt.id);
  await drainWhatsAppOutbox(db, env);
  const [row] = rows(db);
  assert.equal(row.status, 'failed');
  assert.match(row.last_error, /incerto/);
  clockMock.timers.tick(3 * 3600000);
  await drainWhatsAppOutbox(db, env);
  assert.equal(calls.meta.length, 1);

  // A row stuck in "sending" (worker crashed mid-send) becomes failed/uncertain, not resent.
  const other = await paidBooking();
  await stripeEvent(other.db, other.env, other.sessionId, other.amount, other.receipt.id);
  other.db.sql
    .prepare("UPDATE whatsapp_messages SET status='sending', locked_until=? ")
    .run(new Date(Date.now() - 1000).toISOString());
  await drainWhatsAppOutbox(other.db, other.env);
  assert.equal(rows(other.db)[0].status, 'failed');
  assert.equal(other.calls.meta.length, 0);
});
