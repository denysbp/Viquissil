import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { createD1 } from './fixtures/d1.mjs';

const browser = { window: {} };
runInNewContext(readFileSync('public/pricing.js', 'utf8'), browser);
const packetTable = [[2, 2, 2, 2], [2, 2, 3, 3], [2, 3, 3, 3]];
const euros = (cents) => (cents / 100).toFixed(2);

test('12 tipos e comprimentos: 3 €/pacote e 6 € se incluir cachos com material Viquissil', async () => {
  const db = createD1();
  for (let thickness = 0; thickness < 3; thickness++) {
    for (let length = 0; length < 4; length++) {
      for (const withCurls of [false, true]) {
        for (const material of ['brand', 'own']) {
          const packages = packetTable[thickness][length];
          const extras = withCurls ? ['curls'] : [];
          const choice = { category_id: 1, hairTechnique: 'braids', thickness, length, extras, material, materialColor: 'Preto' };
          const expectedMaterial = material === 'brand' ? packages * 300 + (withCurls ? 600 : 0) : 0;
          const normal = VQPricing.quote(choice);
          const browserNormal = browser.window.VQPricing.quote(choice);
          const campaign = VQPricing.discountQuote(normal, choice, '2026-11-22');
          assert.equal(normal.packages, packages);
          assert.equal(normal.material_total, expectedMaterial);
          assert.equal(browserNormal.material_total, expectedMaterial);
          assert.equal(campaign.material_total, expectedMaterial);
          assert.equal(campaign.total, campaign.service_total + expectedMaterial);
          assert.equal(campaign.service_deposit, Math.round(campaign.service_total * 0.1));
          assert.equal(campaign.upfront_total, campaign.service_deposit + expectedMaterial);
          assert.equal(campaign.remaining_due, campaign.service_total - campaign.service_deposit);
          if (material === 'brand') {
            assert(normal.lines.some((line) => line.includes(packages + ' pacotes × 3,00 €')));
            assert.equal(normal.lines.some((line) => line.includes('1 pacote × 6,00 €')), withCurls);
          }
          const booked = await guestService(db, 'public/quote', 'POST', choice);
          assert.equal(booked.material_total, expectedMaterial,
            `${thickness + 3} voltas, comprimento ${length}, cachos ${withCurls}: esperava ${euros(expectedMaterial)} €`);
          assert.equal(booked.upfront_total, booked.service_deposit + expectedMaterial);
        }
      }
    }
  }
});

test('twist com postiço e corridas/viradas também usam 3 €/pacote', () => {
  const twist = VQPricing.quote({ category_id: 1, hairTechnique: 'twist', thickness: 1, length: 3, extras: ['curls'], material: 'brand' });
  assert.equal(twist.packages, 3);
  assert.equal(twist.material_total, 1500);
  const cornrows = specialQuote({ category_id: 7, cornrowCount: '4-6', hairLength: 'shoulder', material: 'brand', extras: ['curls'] });
  assert.equal(cornrows.packages, 1);
  assert.equal(cornrows.material_total, 900);
});

test('preços mantêm-se sem material e a promoção de 40% não abate material', () => {
  const opts = { category_id: 1, hairTechnique: 'braids', thickness: 0, length: 3, extras: ['curls'], material: 'brand' };
  const original = VQPricing.quote(opts);
  const promo = VQPricing.discountQuote(original, opts, '2026-11-22');
  assert.equal(original.service_total, 4500);
  assert.equal(original.packages, 2);
  assert.equal(original.material_total, 1200); // 2 × 3 € + 6 € cachos
  assert.equal(promo.service_total, 2700); // serviço com -40%
  assert.equal(promo.total, 3900);
  assert.equal(promo.service_deposit, 270);
  assert.equal(promo.upfront_total, 1470);
  assert.equal(promo.remaining_due, 2430);
});
