// E2E: booking with WhatsApp consent → Stripe Checkout (mock) → signed Stripe webhook → the Worker
// sends the WhatsApp template in the background (mock Meta on 127.0.0.1:4343) → signed Meta status
// webhooks → direction sees "WhatsApp lido". No real messages are sent.
// .env (local only): STRIPE_* as in stripe-checkout.e2e.mjs plus
//   WHATSAPP_ACCESS_TOKEN=test-token WHATSAPP_PHONE_NUMBER_ID=123456789012345
//   WHATSAPP_TEMPLATE_NAME=viquissil_payment_confirmation WHATSAPP_TEMPLATE_LANGUAGE=pt_PT
//   WHATSAPP_APP_SECRET=local-app-secret WHATSAPP_VERIFY_TOKEN=local-verify
//   WHATSAPP_API_BASE=http://127.0.0.1:4343
//   make dev   then   node tests/e2e/whatsapp.e2e.mjs
import http from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { signStripePayload } = await import('../../lib/stripe.mjs');
const { signMetaPayload } = await import('../../lib/whatsapp.mjs');
const { startMockStripe } = await import('./mock-stripe.mjs');
mkdirSync('outputs/e2e', { recursive: true });
const B = 'http://127.0.0.1:5173';
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_localmock123';
const APP_SECRET = process.env.WHATSAPP_APP_SECRET || 'local-app-secret';
const stripe = await startMockStripe();
const metaCalls = [];
const meta = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      metaCalls.push({
        url: req.url,
        auth: req.headers.authorization,
        body: JSON.parse(body || '{}'),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          messaging_product: 'whatsapp',
          contacts: [{ wa_id: '351912345678' }],
          messages: [{ id: 'wamid.E2E' + metaCalls.length }],
        }),
      );
    });
  });
  s.listen(4343, '127.0.0.1', () => resolve(s));
});
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await ctx.route('https://checkout.stripe.com/**', (r) =>
  r.fulfill({ contentType: 'text/html', body: '<h1>Stripe (simulado)</h1>' }),
);
// account first
await page.goto(B + '/entrar?modo=registo&return_to=' + encodeURIComponent('/?reservar=1'));
await page.fill('[name=name]', 'Maria Teste');
await page.fill('[name=email]', `wa${Date.now()}@example.com`);
await page.fill('[name=password]', 'segredo12345');
await page.click('#auth-submit');
await page.waitForURL(/reservar/);
await page.click('[data-guest=client]');
await page.click('[data-guest-category="1"]');
await page.waitForSelector('.vq-price-now');
await page.selectOption('[name=municipality]', 'Moita');
await page.waitForTimeout(600);
await page.fill('[name=address]', 'Rua das Flores 10, 2860-000 Moita');
await page.click('#guest-next');
const date = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
await page.fill('[name=date]', date);
await page.dispatchEvent('[name=date]', 'change');
await page.waitForSelector('[data-guest-slot]');
await page.waitForTimeout(500);
await page.click('[data-guest-slot]');
await page.click('#guest-next');
await page.fill('[name=name]', 'Maria Teste');
await page.fill('[name=age]', '29');
await page.fill('[name=phone_national]', '912345678');
console.log('consent unticked by default:', !(await page.isChecked('[name=whatsapp_consent]')));
await page.check('[name=whatsapp_consent]');
await page.screenshot({ path: 'outputs/e2e/whatsapp-consent.png', fullPage: true });
await page.click('#guest-next');
await page.waitForSelector('.vq-review-pay');
console.log('review:', (await page.textContent('.vq-review-whatsapp')).trim());
await page.check('[name=accept]');
await page.click('#guest-next');
await page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 });
const session = await (await fetch('http://127.0.0.1:4242/__last')).json();
const event = {
  id: 'evt_wa_e2e_' + Date.now(),
  type: 'checkout.session.completed',
  data: {
    object: {
      object: 'checkout.session',
      id: session.id,
      amount_total: session.amount_total,
      currency: 'eur',
      payment_status: 'paid',
      payment_intent: 'pi_wa',
      livemode: false,
      metadata: { kind: 'booking', item_id: session.params['metadata[item_id]'] },
    },
  },
};
const raw = JSON.stringify(event);
const post = () =>
  fetch(B + '/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': '' },
    body: raw,
  });
const sig = await signStripePayload(raw, WHSEC);
const wh = await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: { 'stripe-signature': sig, 'content-type': 'application/json' },
  body: raw,
});
console.log('stripe webhook', wh.status, await wh.text());
await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: {
    'stripe-signature': await signStripePayload(raw, WHSEC),
    'content-type': 'application/json',
  },
  body: raw,
}); // duplicate
for (let i = 0; i < 20 && !metaCalls.length; i++) await new Promise((r) => setTimeout(r, 250));
await new Promise((r) => setTimeout(r, 1500));
console.log(
  'meta calls:',
  metaCalls.length,
  '| to:',
  metaCalls[0]?.body?.to,
  '| template:',
  metaCalls[0]?.body?.template?.name,
  '| params:',
  JSON.stringify(metaCalls[0]?.body?.template?.components?.[0]?.parameters?.map((p) => p.text)),
);
for (const s of ['delivered', 'read']) {
  const payload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              statuses: [
                { id: 'wamid.E2E1', status: s, timestamp: String(Math.floor(Date.now() / 1000)) },
              ],
            },
          },
        ],
      },
    ],
  });
  const r = await fetch(B + '/api/whatsapp/webhook', {
    method: 'POST',
    headers: {
      'x-hub-signature-256': await signMetaPayload(payload, APP_SECRET),
      'content-type': 'application/json',
    },
    body: payload,
  });
  console.log('meta status', s, r.status);
}
const forged = await fetch(B + '/api/whatsapp/webhook', {
  method: 'POST',
  headers: { 'x-hub-signature-256': 'sha256=00' },
  body: '{}',
});
console.log('forged meta webhook', forged.status);
const verify = await fetch(
  B +
    '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=' +
    (process.env.WHATSAPP_VERIFY_TOKEN || 'local-verify') +
    '&hub.challenge=777',
);
console.log('meta verify', verify.status, await verify.text());
// Direction view
const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const ap = await admin.newPage();
ap.on('pageerror', (e) => errors.push(e.message));
await ap.goto(B + '/admin');
await ap.fill('[name=email]', process.env.VQ_OWNER_EMAIL || 'direcao@viquissil.test');
await ap.fill('[name=token]', process.env.VQ_OWNER_SETUP_TOKEN || 'local-setup-token-123456');
await ap.click('#admin-submit');
await ap.waitForURL(B + '/');
await ap.waitForTimeout(2000);
await ap.evaluate(() => document.querySelector('[data-page="payments"]')?.click());
await ap.waitForSelector('.vq-pay-table');
await ap.waitForTimeout(800);
console.log(
  'admin first row whatsapp:',
  await ap.$eval('.vq-pay-table tbody tr', (r) => r.textContent.match(/WhatsApp [a-zçãé ]+/i)?.[0]),
);
await ap.screenshot({ path: 'outputs/e2e/whatsapp-admin.png' });
console.log('errors:', errors);
await browser.close();
stripe.close();
meta.close();
void post;
