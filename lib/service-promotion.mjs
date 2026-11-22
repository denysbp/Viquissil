// Promoção pública da Viquissil: 30% apenas no preço base do serviço.
// Valores em cêntimos. Material, adicionais, preparação e deslocação não recebem desconto.
export const SERVICE_PROMOTION = Object.freeze({
  rate: 30,
  starts: '2026-11-22',
  ends: '2026-12-31',
});

export function servicePromotionActive(at = new Date()) {
  // Lisboa está em UTC durante todo o período desta campanha.
  const day = at.toISOString().slice(0, 10);
  return day >= SERVICE_PROMOTION.starts && day <= SERVICE_PROMOTION.ends;
}

const extras500 = (d) =>
  [...new Set(Array.isArray(d.extras) ? d.extras : [])].filter((x) => x !== 'tipCurls')
    .length * 500;

// Identificar o que NÃO faz parte do preço base a descontar.
function nonDiscountedAdditions(d) {
  const id = Number(d.category_id);
  const stretch = d.stretch === true ? 500 : 0;
  if ([1, 6, 7].includes(id)) return extras500(d) + stretch;
  if (id === 2)
    return (
      (d.action === 'replace' ? 1000 : 0) +
      (d.action === 'remove' ? 0 : Number(d.art || 0) * 50 + Number(d.art3d || 0) * 100 +
        (d.shape ? 500 : 0))
    );
  if (id === 3) return d.action === 'replace' ? 600 : 0;
  if (id === 4)
    return (
      (['under200', '200plus'].includes(d.locCount) ? 500 : 0) +
      (d.hairLength === 'pastBack' ? 500 : 0)
    );
  if (id === 5) return (d.menLength === 'long' ? 500 : 0) + stretch;
  if ([8, 9].includes(id)) return stretch;
  return 0;
}

export function discountedCataloguePrice(cents, at = new Date()) {
  return cents === null || cents === undefined || !servicePromotionActive(at)
    ? cents
    : Math.round(cents * (100 - SERVICE_PROMOTION.rate) / 100);
}

export function applyServicePromotion(q, d, at = new Date()) {
  if (!servicePromotionActive(at) || q?.total === null || !Number.isFinite(q?.total)) return q;

  const material = q.material_total || 0;
  const originalService = q.service_total ?? q.total - material;
  const additions = Math.min(originalService, Math.max(0, nonDiscountedAdditions(d)));
  const eligibleBase = Math.max(0, originalService - additions);
  const discount = Math.round((eligibleBase * SERVICE_PROMOTION.rate) / 100);
  if (!discount) return q;

  const service = originalService - discount;
  const deposit = Math.round(service * 0.2);
  return {
    ...q,
    total: service + material,
    service_total: service,
    material_total: material,
    service_deposit: deposit,
    upfront_total: deposit + material,
    remaining_due: service - deposit,
    original_total: q.total,
    original_service_total: originalService,
    discount_total: discount,
    promotion: { rate: SERVICE_PROMOTION.rate, ends: SERVICE_PROMOTION.ends },
    lines: [
      ...(q.lines || []),
      'Promoção até 31/12 · 30% só no serviço base · -' + (discount / 100).toFixed(2) + ' €',
    ],
  };
}
