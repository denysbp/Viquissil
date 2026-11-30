import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import { HOME_TRAVEL_FEE } from '../lib/engine.mjs';
import { paymentBreakdown } from '../lib/payments.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { createD1 } from './fixtures/d1.mjs';

const web = { window: {} };
runInNewContext(readFileSync('public/pricing.js', 'utf8'), web);

const d = {
  category_id: 1, hairTechnique: 'braids', thickness: 2, length: 2,
  material: 'brand', materialColor: 'Preto', extras: [], stretch: false,
};

test('40% sobre o serviço base, material integral e sinal de 10%', () => {
  const initial = VQPricing.quote(d);
  const quote = VQPricing.discountQuote(initial, d, '2026-11-22');
  assert.equal(initial.service_total, 6000);
  assert.equal(initial.material_total, 900);
  assert.equal(quote.original_service_total, 6000);
  assert.equal(quote.campaign_discount, 2400);
  assert.equal(quote.service_total, 3600);
  assert.equal(quote.material_total, 900);
  assert.equal(quote.total, 4500);
  assert.equal(quote.service_deposit, 360);
  assert.equal(quote.upfront_total, 1260);
  assert.equal(quote.remaining_due, 3240);
  const browser = web.window.VQPricing.discountQuote(
    web.window.VQPricing.quote(d), d, '2026-11-22'
  );
  assert.equal(browser.total, quote.total);
  assert.equal(browser.upfront_total, quote.upfront_total);
});

test('cachos, missangas, esticar cabelo e outros extras são GRÁTIS; materiais pagos', () => {
  const choice = { ...d, extras: ['curls', 'beads', 'burn', 'ends', 'tipCurls'], stretch: true };
  const q = VQPricing.discountQuote(VQPricing.quote(choice), choice, '2026-11-22');
  assert.equal(q.campaign_discount, 2400);
  assert.equal(q.material_total, 1500); // 3 pacotes de postiço × 3 € + material de cachos 6 €
  assert.equal(q.service_total, 3600);
  assert.equal(q.total, 5100);
  assert.equal(q.upfront_total, 1860); // 10% do serviço mais 100% do material
  assert.equal(q.remaining_due, 3240);
  assert(q.lines.some((line) => line.includes('Esticar cabelo') || line.includes('esticar cabelo')));
});

test('nail art, mudança de formato e remoção para nova aplicação grátis', () => {
  const choice = {
    category_id: 2, kind: 'handsGel', action: 'replace',
    nailLength: 1, art: 2, art3d: 1, shape: true, material: 'brand',
  };
  const q = VQPricing.discountQuote(VQPricing.quote(choice), choice, '2026-11-22');
  assert.equal(q.campaign_discount, 1200);
  assert.equal(q.service_total, 1800);
  assert.equal(q.service_deposit, 180);
  assert.equal(q.upfront_total, 180);
  assert(q.lines.some((line) => line.includes('Nail art') && line.includes('GRÁTIS')));
  const lashes = { category_id: 3, action: 'replace', volume: 1, material: 'brand' };
  const l = VQPricing.discountQuote(VQPricing.quote(lashes), lashes, '2026-11-22');
  assert.equal(l.service_total, 1500);
  assert.equal(l.upfront_total, 150);
});

test('deslocação grátis e duas opções de esticar cabelo no formulário', async () => {
  assert.equal(HOME_TRAVEL_FEE, 0);
  const db = createD1();
  const choice = { ...d, extras: ['curls'], stretch: true };
  const studio = await guestService(db, 'public/quote', 'POST', { ...choice, location_type: 'studio' });
  const home = await guestService(db, 'public/quote', 'POST', { ...choice, location_type: 'home' });
  assert.equal(home.total, studio.total);
  assert.equal(home.service_deposit, studio.service_deposit);
  assert.equal(home.upfront_total, studio.upfront_total);
  assert.equal(home.travel_total, 0);
  assert(home.lines.some((line) => line.includes('GRÁTIS') && line.includes('deslocação')));
  const page = readFileSync('public/guest-booking.js', 'utf8');
  assert(page.includes('Vou esticar o meu cabelo'));
  assert(page.includes('Quero que estiquem o meu cabelo'));
  assert(page.includes('name="stretch_choice"'));
});

test('promoção termina em dezembro, mantendo sinal de 10%', () => {
  const after = VQPricing.discountQuote(VQPricing.quote(d), d, '2027-01-01');
  assert.equal(after.campaign_discount, 0);
  assert.equal(after.service_total, 6000);
  assert.equal(after.service_deposit, 600);
  assert.equal(after.upfront_total, 1500);
});

test('reservas antigas com taxa registada preservada; novas reservas 10%', () => {
  const old = paymentBreakdown({ total: 6200, service_total: 5000, material_total: 1200, deposit_percent: 20 });
  const latest = paymentBreakdown({
    total: 6200, service_total: 5000, material_total: 1200, deposit_percent: 10,
  });
  assert.equal(old.upfront_total, 2200);
  assert.equal(latest.upfront_total, 1700);
  assert.equal(latest.remaining_due, 4500);
});

test('tissagem e corridas: desconto no serviço e materiais separados', () => {
  const weave = { category_id: 9, weaveMaterial: 'brand', weaveSize: 'short',
    weaveTexture: 'straight', weaveColor: 'black', weavePart: 'middle', weaveLeaveBack: 'no' };
  const w = VQPricing.discountQuote(specialQuote(weave), weave, '2026-11-22');
  assert.equal(w.service_total, 2400);
  assert.equal(w.material_total, 3000);
  assert.equal(w.upfront_total, 3240);
  const cornrows = { category_id: 7, cornrowCount: '4-6', hairLength: 'shoulder',
    material: 'brand', extras: ['curls'] };
  const c = VQPricing.discountQuote(specialQuote(cornrows), cornrows, '2026-11-22');
  assert.equal(c.service_total, 1200);
  assert.equal(c.material_total, 900);
  assert.equal(c.upfront_total, 1020);
});

test('tranças continuam com preço base de 10 €/hora e ficam a 6 €/hora na campanha', () => {
  for (const [thickness, hours] of [[0, 3], [1, 4], [2, 5]]) {
    const options = { category_id: 1, hairTechnique: 'braids', thickness, length: 0, material: 'own', extras: [] };
    const original = VQPricing.quote(options);
    const promo = VQPricing.discountQuote(original, options, '2026-11-22');
    assert.equal(original.service_total, hours * 1000);
    assert.equal(promo.service_total, hours * 600);
    assert.equal(promo.campaign_percent, 40);
    assert.equal(promo.deposit_percent, 10);
  }
});
