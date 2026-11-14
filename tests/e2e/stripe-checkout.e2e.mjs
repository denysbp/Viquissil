// End-to-end test of the booking → Stripe Checkout → webhook → confirmation flow in the real
// Worker runtime. Usage (see GUIA-STRIPE.md, "Teste E2E local"):
//   .env: STRIPE_SECRET_KEY=sk_test_localmock123  STRIPE_WEBHOOK_SECRET=whsec_localmock123
//         STRIPE_API_BASE=http://127.0.0.1:4242/v1  APP_URL=http://127.0.0.1:5173
//   make db-init && make dev     (in another terminal)
//   node tests/e2e/stripe-checkout.e2e.mjs [mobile]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { signStripePayload } = await import('../../lib/stripe.mjs');
const { startMockStripe } = await import('./mock-stripe.mjs');
const mock = await startMockStripe();
const { mkdirSync } = await import('node:fs');
mkdirSync('outputs/e2e', { recursive: true });
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_localmock123';
const B = 'http://127.0.0.1:5173';
const mobile = process.argv[2] === 'mobile';
const tag = mobile ? 'mob' : 'desk';
const shot = async (p, n) => p.screenshot({ path: `outputs/e2e/${tag}-${n}.png`, fullPage: true });
const browser = await chromium.launch();
const ctx = await browser.newContext(
  mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 } },
);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
await ctx.route('https://checkout.stripe.com/**', (r) =>
  r.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (simulado no teste)</h1>' }),
);
await page.goto(B + '/?reservar=1');
await page.click('[data-guest=client]');
await shot(page, '01-servico');
await page.click('[data-guest-category="1"]');
await page.waitForSelector('.vq-price-now');
await page.selectOption('[name=material]', 'brand');
await page.waitForTimeout(600);
// "Ao domicílio" (default): the client's address is asked right here, in step 1.
await page.selectOption('[name=municipality]', 'Moita');
await page.waitForTimeout(600);
await page.fill('[name=address]', 'Rua das Flores 10, 2860-000 Moita');
await page.waitForTimeout(800);
await page.waitForSelector('.vq-price-now');
await shot(page, '02-personalizar');
const now1 = await page.textContent('.vq-price-now dd');
await page.click('#guest-next');
const date = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
await page.fill('[name=date]', date);
await page.dispatchEvent('[name=date]', 'change');
await page.waitForSelector('[data-guest-slot]');
await page.waitForTimeout(600);
await page.click('[data-guest-slot]');
await shot(page, '03-data');
await page.click('#guest-next');
await page.fill('[name=name]', 'Maria Teste');
await page.fill('[name=age]', '29');
await page.fill('[name=phone_national]', '912345678');
await shot(page, '04-dados');
await page.click('#guest-next');
await page.waitForSelector('.vq-review-pay');
await page.check('[name=accept]');
await shot(page, '05-revisao');
await page.click('#guest-next');
await page.waitForSelector('[data-guest=client-login]');
await page.click('[data-guest=client-login]');
await page.waitForURL(/\/entrar/);
await page.click('[role=tab][data-mode=register]');
await page.fill('[name=name]', 'Maria Teste');
await page.fill('[name=email]', `maria${Date.now()}@example.com`);
await page.fill('[name=password]', 'segredo12345');
await shot(page, '06-registo');
await page.click('#auth-submit');
await page.waitForURL(/finalizar_reserva/);
await page.waitForSelector('.vq-review-pay');
if (!(await page.isChecked('[name=accept]'))) await page.check('[name=accept]');
await page.click('#guest-next');
await page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 });
console.log('redirected to', page.url());
const session = await (await fetch('http://127.0.0.1:4242/__last')).json();
console.log(
  'amount charged',
  session.amount_total,
  'shown',
  now1,
  'auth header present',
  session.auth?.startsWith('Bearer sk_test_'),
);
// Return before webhook: must still be pending
await page.goto(session.success_url.replace('{CHECKOUT_SESSION_ID}', session.id));
await page.waitForSelector('.vq-status-card h1');
await page.waitForTimeout(1200);
console.log('before webhook:', await page.textContent('.vq-status-card h1'));
await shot(page, '07-aguarda');
const event = {
  id: 'evt_e2e_' + Date.now(),
  type: 'checkout.session.completed',
  data: {
    object: {
      object: 'checkout.session',
      id: session.id,
      amount_total: session.amount_total,
      currency: 'eur',
      payment_status: 'paid',
      payment_intent: 'pi_test_e2e',
      livemode: false,
      metadata: session.metadata,
    },
  },
};
const raw = JSON.stringify(event);
const bad = await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: { 'stripe-signature': 't=1,v1=00', 'content-type': 'application/json' },
  body: raw,
});
console.log('forged webhook status', bad.status);
const wh = await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: {
    'stripe-signature': await signStripePayload(raw, WHSEC),
    'content-type': 'application/json',
  },
  body: raw,
});
console.log('webhook', wh.status, await wh.text());
const wh2 = await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: {
    'stripe-signature': await signStripePayload(raw, WHSEC),
    'content-type': 'application/json',
  },
  body: raw,
});
console.log('webhook duplicate', wh2.status, await wh2.text());
await page.waitForFunction(
  () => /confirmado/.test(document.querySelector('.vq-status-card h1')?.textContent || ''),
  null,
  { timeout: 15000 },
);
console.log('after webhook:', await page.textContent('.vq-status-card h1'));
await shot(page, '08-confirmado');
await page.goto(B + '/?painel_cliente=1');
await page.waitForSelector('.pay-chip', { timeout: 15000 });
console.log('panel chip:', await page.textContent('.pay-chip'));
await shot(page, '09-painel');
await page.goto(B + '/?pagamento=cancelado&pedido=1');
await page.waitForSelector('.vq-status-card h1');
await shot(page, '10-cancelado');
console.log('errors:', errors);
await browser.close();
mock.close();
if (errors.length) process.exit(1);
