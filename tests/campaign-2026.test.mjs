import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import { paymentBreakdown } from '../lib/payments.mjs';

const web = { window: {} };
runInNewContext(readFileSync('public/pricing.js', 'utf8'), web);

const d = {
  category_id: 1, hairTechnique: 'braids', thickness: 2, length: 2,
  material: 'brand', materialColor: 'Preto', extras: [], stretch: false,
};
test('30% sobre o serviço base; materiais a 4 euros e sinal de 10%', () => {
  const initial = VQPricing.quote(d);
  const quote = VQPricing.discountQuote(initial, d, '2026-11-22');
  assert.equal(initial.service_total, 6000);
  assert.equal(initial.material_total, 1200);
  assert.equal(quote.original_service_total, 6000);
  assert.equal(quote.campaign_discount, 1800);
  assert.equal(quote.service_total, 4200);
  assert.equal(quote.material_total, 1200);
  assert.equal(quote.total, 5400);
  assert.equal(quote.service_deposit, 420);
  assert.equal(quote.upfront_total, 1620);
  assert.equal(quote.remaining_due, 3780);
  const browser = web.window.VQPricing.discountQuote(
    web.window.VQPricing.quote(d), d, '2026-11-22'
  );
  assert.equal(browser.total, quote.total);
  assert.equal(browser.upfront_total, quote.upfront_total);
});

test('cachos e esticar cabelo ficam a preço inteiro', () => {
  const choice = { ...d, extras: ['curls'], stretch: true };
  const q = VQPricing.discountQuote(VQPricing.quote(choice), choice, '2026-11-22');
  assert.equal(q.campaign_discount, 1800); // apenas os 60 euros de serviço base
  assert.equal(q.material_total, 1800); // 3 postiços x4 + cachos x6
  assert.equal(q.service_total, 5200); // 42 euros +5 cachos +5 esticar
  assert.equal(q.upfront_total, 2320); // 10% dos 52 euros +18 euros de material
  assert.equal(q.remaining_due, 4680);
});

test('nail art e remoção adicional não recebem desconto', () => {
  const choice = {
    category_id: 2, kind: 'handsGel', action: 'replace',
    nailLength: 1, art: 2, art3d: 1, shape: true, material: 'brand',
  };
  const q = VQPricing.discountQuote(VQPricing.quote(choice), choice, '2026-11-22');
  assert.equal(q.campaign_discount, 900);
  assert.equal(q.service_total, 3800);
  assert.equal(q.service_deposit, 380);
});

test('promoção termina em dezembro, mantendo sinal de 10%', () => {
  const after = VQPricing.discountQuote(VQPricing.quote(d), d, '2027-01-01');
  assert.equal(after.campaign_discount, 0);
  assert.equal(after.service_total, 6000);
  assert.equal(after.service_deposit, 600);
  assert.equal(after.upfront_total, 1800);
});

test('clientes com reservas antigas continuam com o sinal original de 20%', () => {
  const old = paymentBreakdown({ total: 6200, service_total: 5000, material_total: 1200 });
  const latest = paymentBreakdown({
    total: 6200, service_total: 5000, material_total: 1200, deposit_percent: 10,
  });
  assert.equal(old.upfront_total, 2200);
  assert.equal(latest.upfront_total, 1700);
  assert.equal(latest.remaining_due, 4500);
});

test('tissagem e corridas/viradas descontam só o serviço', () => {
  const weave = { category_id: 9, weaveMaterial: 'brand' };
  // Os restantes campos são necessários quando o material é da Viquissil.
  Object.assign(weave, { weaveSize: 'short', weaveTexture: 'straight',
    weaveColor: 'black', weavePart: 'middle', weaveLeaveBack: 'no' });
  const w = VQPricing.discountQuote(specialQuote(weave), weave, '2026-11-22');
  assert.equal(w.service_total, 2800);
  assert.equal(w.material_total, 3000);
  assert.equal(w.upfront_total, 3280);
  const cornrows = { category_id: 7, cornrowCount: '4-6', hairLength: 'shoulder',
    material: 'brand', extras: ['curls'] };
  const c = VQPricing.discountQuote(specialQuote(cornrows), cornrows, '2026-11-22');
  assert.equal(c.service_total, 1900); // 20 euros -30% +5 euros aplicação
  assert.equal(c.material_total, 1000); // 4 euros postiço +6 euros cachos
  assert.equal(c.upfront_total, 1190);
});
