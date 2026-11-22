import assert from 'node:assert/strict';
import { VQPricing } from '../lib/rules.mjs';
import { specialQuote } from '../lib/catalogue.mjs';
import {
  SERVICE_PROMOTION,
  servicePromotionActive,
  discountedCataloguePrice,
  applyServicePromotion,
} from '../lib/service-promotion.mjs';

const campaign = new Date('2026-12-01T12:00:00Z');
assert.equal(SERVICE_PROMOTION.rate, 30);
assert(servicePromotionActive(new Date('2026-11-22T00:00:00Z')));
assert(servicePromotionActive(new Date('2026-12-31T23:59:59Z')));
assert(!servicePromotionActive(new Date('2026-11-21T23:59:59Z')));
assert(!servicePromotionActive(new Date('2027-01-01T00:00:00Z')));
assert.equal(discountedCataloguePrice(5000, campaign), 3500);
assert.equal(discountedCataloguePrice(5000, new Date('2027-01-01T12:00:00Z')), 5000);
assert.equal(discountedCataloguePrice(null, campaign), null);

function priced(d) {
  return applyServicePromotion(specialQuote(d) || VQPricing.quote(d), d, campaign);
}

// Exemplo da live: tranças médias até à cintura, 50 € + 15 € de postiço.
// Deslocação de 10 € entra no total depois do desconto, sem receber desconto.
const braids = {
  category_id: 1,
  hairTechnique: 'braids',
  thickness: 1,
  length: 2,
  material: 'brand',
};
let q = priced(braids);
assert.equal(q.original_total, 6500);
assert.equal(q.total, 5000);
assert.equal(q.service_total, 3500);
assert.equal(q.material_total, 1500);
assert.equal(q.discount_total, 1500);
assert.equal(q.service_deposit, 700);
assert.equal(q.upfront_total, 2200);
assert.equal(q.remaining_due, 2800);
assert.equal(q.total + 1000, 6000); // com deslocação: 60 €

// Cachos, esticar cabelo e material não recebem desconto.
q = priced({ ...braids, extras: ['curls', 'tipCurls'], stretch: true });
assert.equal(q.original_total, 8200);
assert.equal(q.discount_total, 1500);
assert.equal(q.service_total, 4500);
assert.equal(q.material_total, 2200);
assert.equal(q.total, 6700);
assert.equal(q.upfront_total, 3100);
assert.equal(q.remaining_due, 3600);

// Unhas: descontar a aplicação, mas não a nail art, a mudança de formato nem a remoção extra.
q = priced({ category_id: 2, kind: 'handsGel', action: 'replace',
  nailLength: 0, art: 2, art3d: 0, shape: true, material: 'brand' });
assert.equal(q.original_total, 4100);
assert.equal(q.discount_total, 750);
assert.equal(q.total, 3350);

// Cílios: remoção ligada à substituição mantém o valor.
q = priced({ category_id: 3, volume: 0, action: 'replace', material: 'brand' });
assert.equal(q.original_total, 2600);
assert.equal(q.discount_total, 600);
assert.equal(q.total, 2000);

// Locs: suplementos de densidade e comprimento são preservados.
q = priced({ category_id: 4, locCount: 'under200', hairLength: 'pastBack', locStyle: 'maintenance' });
assert.equal(q.original_total, 3000);
assert.equal(q.discount_total, 600);
assert.equal(q.total, 2400);

// Tissagem: 40 € de serviço -> 28 €, material 30 € e esticar 5 € inalterados.
q = priced({ category_id: 9, weaveMaterial: 'brand', weaveSize: 'short',
  weaveTexture: 'straight', weaveColor: 'black', weavePart: 'middle',
  weaveLeaveBack: 'no', stretch: true });
assert.equal(q.original_total, 7500);
assert.equal(q.discount_total, 1200);
assert.equal(q.service_total, 3300);
assert.equal(q.material_total, 3000);
assert.equal(q.total, 6300);
assert.equal(q.service_deposit, 660);
assert.equal(q.upfront_total, 3660);

// O preço antigo é preservado fora da campanha.
const raw = VQPricing.quote(braids);
assert.equal(
  applyServicePromotion(raw, braids, new Date('2027-01-01T12:00:00Z')).total,
  6500,
);
console.log('OK: 30% apenas nos serviços base, com materiais, extras, preparação e deslocação intactos.');
