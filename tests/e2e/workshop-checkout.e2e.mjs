// E2E: workshop registration → Stripe Checkout (full price) → signed webhook → confirmation,
// then the student's panel shows the workshop as paid. Same setup as stripe-checkout.e2e.mjs.
//   node tests/e2e/workshop-checkout.e2e.mjs [mobile]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { signStripePayload } = await import('../../lib/stripe.mjs');
const { startMockStripe } = await import('./mock-stripe.mjs');
const mock = await startMockStripe();
mkdirSync('outputs/e2e', { recursive: true });
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_localmock123';
const B = 'http://127.0.0.1:5173';
const mobile = process.argv[2] === 'mobile';
const tag = 'ws-' + (mobile ? 'mob' : 'desk');
const shot = (p, n) => p.screenshot({ path: `outputs/e2e/${tag}-${n}.png`, fullPage: true });
const browser = await chromium.launch();
const ctx = await browser.newContext(
  mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 } },
);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await ctx.route('https://checkout.stripe.com/**', (r) =>
  r.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (simulado no teste)</h1>' }),
);
// Account first (workshop registration requires sign-in), returning to the workshop flow.
await page.goto(
  B + '/entrar?modo=registo&return_to=' + encodeURIComponent('/?inscrever_workshop=1'),
);
await page.fill('[name=name]', 'Aluna Teste');
await page.fill('[name=email]', `aluna${Date.now()}@example.com`);
await page.fill('[name=password]', 'segredo12345');
await page.click('#auth-submit');
await page.waitForURL(/inscrever_workshop/);
await page.waitForSelector('[data-guest-course]');
await page.click('[data-guest-course="Locs"]');
await page.click('#guest-next');
await page.waitForSelector('[name=date]');
const dateField = await page.$('select[name=date]');
if (dateField) {
  const value = await page.$eval(
    'select[name=date]',
    (s) => [...s.options].find((o) => o.value && !o.disabled)?.value,
  );
  if (!value) throw Error('Sem datas de workshop disponíveis para o teste.');
  await page.selectOption('select[name=date]', value);
} else await page.fill('[name=date]', '2026-11-28');
await page.selectOption('[name=municipality]', 'Moita');
await page.click('[data-guest="materials-all"]');
const committed = await page.$('[name=committed]');
if (committed && !(await committed.isChecked())) await committed.check();
await shot(page, '01-data');
await page.click('#guest-next');
await page.waitForSelector('[name=phone_national]');
await page.fill('[name=name]', 'Aluna Teste');
await page.fill('[name=age]', '24');
await page.fill('[name=phone_national]', '91' + String(Date.now()).slice(-7));
await page.check('[name=accept]');
const label = await page.textContent('#guest-next');
console.log('final button:', label.trim());
await shot(page, '02-dados');
await page.click('#guest-next');
await page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 });
const session = await (await fetch('http://127.0.0.1:4242/__last')).json();
console.log(
  'charged',
  session.amount_total,
  'kind',
  session.params['metadata[kind]'],
  'item',
  session.params['line_items[0][price_data][product_data][name]'],
);
const event = {
  id: 'evt_ws_e2e_' + Date.now(),
  type: 'checkout.session.completed',
  data: {
    object: {
      object: 'checkout.session',
      id: session.id,
      amount_total: session.amount_total,
      currency: 'eur',
      payment_status: 'paid',
      payment_intent: 'pi_ws_e2e',
      livemode: false,
      metadata: {
        kind: session.params['metadata[kind]'],
        item_id: session.params['metadata[item_id]'],
      },
    },
  },
};
await page.goto(session.success_url.replace('{CHECKOUT_SESSION_ID}', session.id));
await page.waitForSelector('.vq-status-card h1');
const raw = JSON.stringify(event);
const wh = await fetch(B + '/api/stripe/webhook', {
  method: 'POST',
  headers: {
    'stripe-signature': await signStripePayload(raw, WHSEC),
    'content-type': 'application/json',
  },
  body: raw,
});
console.log('webhook', wh.status, await wh.text());
await page.waitForFunction(
  () => /confirmado/.test(document.querySelector('.vq-status-card h1')?.textContent || ''),
  null,
  { timeout: 15000 },
);
console.log(
  'result:',
  await page.textContent('.vq-status-card h1'),
  '| materials link:',
  !!(await page.$('a[href^="/?materiais="]')),
);
await shot(page, '03-confirmado');
await page.goto(B + '/');
await page.waitForTimeout(2000);
await page.evaluate(() => document.querySelector('[data-page="workshops"]')?.click());
await page.waitForTimeout(1500);
await shot(page, '04-painel');
await page.waitForSelector('.vq-ws-payments96 .pay-chip', { timeout: 10000 });
console.log('panel:', await page.textContent('.vq-ws-payments96 .pay-chip'));
await shot(page, '04-painel');
console.log('errors:', errors);
await browser.close();
mock.close();
if (errors.length) process.exit(1);
