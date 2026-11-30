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
assert.equal(SERVICE_PROMOTION.rate, 40);
assert(servicePromotionActive(new Date('2026-11-22T00:00:00Z')));
assert(servicePromotionActive(new Date('2026-12-31T23:59:59Z')));
assert(!servicePromotionActive(new Date('2026-11-21T23:59:59Z')));
assert(!servicePromotionActive(new Date('2027-01-01T00:00:00Z')));
assert.equal(discountedCataloguePrice(5000, campaign), 3000);
assert.equal(discountedCataloguePrice(5000, new Date('2027-01-01T12:00:00Z')), 5000);
assert.equal(discountedCataloguePrice(null, campaign), null);

function priced(d) {
  return applyServicePromotion(specialQuote(d) || VQPricing.quote(d), d, campaign);
}

// Exemplo da live: tranças médias até à cintura, 50 € + 9 € de postiço.
const braids = {
  category_id: 1,
  hairTechnique: 'braids',
  thickness: 1,
  length: 2,
  material: 'brand',
};
let q = priced(braids);
assert.equal(q.original_total, 5900);
assert.equal(q.total, 3900);
assert.equal(q.service_total, 3000);
assert.equal(q.material_total, 900);
assert.equal(q.discount_total, 2000);
assert.equal(q.service_deposit, 300);
assert.equal(q.upfront_total, 1200);
assert.equal(q.remaining_due, 2700);
assert.equal(q.total, 3900); // deslocação gratuita é adicionada pelo motor a 0 €

// Cachos e esticar cabelo são grátis; só o material adicional tem custo.
q = priced({ ...braids, extras: ['curls', 'tipCurls'], stretch: true });
assert.equal(q.original_total, 6500);
assert.equal(q.discount_total, 2000);
assert.equal(q.service_total, 3000);
assert.equal(q.material_total, 1500);
assert.equal(q.total, 4500);
assert.equal(q.upfront_total, 1800);
assert.equal(q.remaining_due, 2700);
assert.equal(q.campaign_percent, 40);
assert.equal(q.deposit_percent, 10);

// Unhas: aplicação com 40%; nail art, formato e remoção extra grátis.
q = priced({ category_id: 2, kind: 'handsGel', action: 'replace',
  nailLength: 0, art: 2, art3d: 0, shape: true, material: 'brand' });
assert.equal(q.original_total, 2500);
assert.equal(q.discount_total, 1000);
assert.equal(q.total, 1500);

// Cílios: remoção ligada à substituição é grátis.
q = priced({ category_id: 3, volume: 0, action: 'replace', material: 'brand' });
assert.equal(q.original_total, 2000);
assert.equal(q.discount_total, 800);
assert.equal(q.total, 1200);

// Locs: a variante de densidade e comprimento também recebe os 40%.
q = priced({ category_id: 4, locCount: 'under200', hairLength: 'pastBack', locStyle: 'maintenance' });
assert.equal(q.original_total, 3000);
assert.equal(q.discount_total, 1200);
assert.equal(q.total, 1800);

// Tissagem: 40 € de serviço -> descontado no serviço; material e esticar inalterados.
q = priced({ category_id: 9, weaveMaterial: 'brand', weaveSize: 'short',
  weaveTexture: 'straight', weaveColor: 'black', weavePart: 'middle',
  weaveLeaveBack: 'no', stretch: true });
assert.equal(q.original_total, 7000);
assert.equal(q.discount_total, 1600);
assert.equal(q.service_total, 2400);
assert.equal(q.material_total, 3000);
assert.equal(q.total, 5400);
assert.equal(q.service_deposit, 240);
assert.equal(q.upfront_total, 3240);

// O preço antigo é preservado fora da campanha.
const raw = VQPricing.quote(braids);
assert.equal(
  applyServicePromotion(raw, braids, new Date('2027-01-01T12:00:00Z')).total,
  5900,
);
console.log('OK: 40% apenas nos serviços base, com materiais, extras, preparação e deslocação intactos.');

const allExtras = ['curls', 'tipCurls', 'burn', 'beads', 'ends'];
function checkVariant(d, prepared) {
  const normal = priced(d);
  const extra = priced(prepared);
  assert.equal(extra.service_total, normal.service_total);
  assert.equal(extra.discount_total, normal.discount_total);
  assert.equal(extra.remaining_due, normal.remaining_due);
  assert.equal(extra.upfront_total - normal.upfront_total, extra.material_total - normal.material_total);
  assert.equal(normal.total, normal.service_total + normal.material_total);
  assert.equal(extra.total, extra.upfront_total + extra.remaining_due);
  assert.equal(extra.service_deposit, Math.round(extra.service_total / 10));
  assert.equal(extra.deposit_percent, 10);
  assert.equal(extra.discount_total, Math.round(extra.original_service_total * .4));
  assert.equal(applyServicePromotion(extra, prepared, campaign), extra); // no double discount
}
for (const hairTechnique of ['braids', 'twist', 'cornrowsTwist', 'cornrowsBraids'])
  for (const thickness of [0,1,2])
    for (const length of [0,1,2,3])
      for (const material of ['own','brand']) {
        const d = {category_id:1, hairTechnique, thickness, length, material, stretch:false, extras:[]};
        checkVariant(d, {...d, stretch:true, extras:allExtras});
      }
for (const cornrowCount of ['4-6','8-10','12-14','16-20'])
  for (const hairLength of ['shoulder','back','waist','bottom'])
    for (const material of ['own','brand']) {
      const d = {category_id:7, cornrowCount, hairLength, material, stretch:false, extras:[]};
      checkVariant(d, {...d, stretch:true, extras:allExtras});
    }
for (const menLength of ['short','long']) {
  const d = {category_id:5, menLength, menStyle:'braids', hair_type_optional:true, stretch:false};
  checkVariant(d, {...d, stretch:true});
}

for (const d of [
  {...braids, extras:['curls','tipCurls'], stretch:true},
  {category_id:4, locCount:'under200', hairLength:'pastBack', locStyle:'twist'},
  {category_id:5, menLength:'long', menStyle:'braids', hair_type_optional:true, stretch:true},
  {category_id:7, cornrowCount:'16-20', hairLength:'waist', material:'brand', extras:allExtras, stretch:true}
]) {
  const raw = specialQuote(d) || VQPricing.quote(d);
  const browserRule = VQPricing.discountQuote(raw, d, '2026-12-01');
  const server = applyServicePromotion(raw, d, campaign);
  for (const key of ['total','service_total','material_total','upfront_total','remaining_due','campaign_discount'])
    assert.equal(server[key], browserRule[key], key);
}
