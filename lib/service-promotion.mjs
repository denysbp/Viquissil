// Promoção pública da Viquissil: 40% apenas no preço base do serviço.
// Valores em cêntimos. Os adicionais, preparação e deslocação já custam zero;
// apenas o material fornecido é cobrado separadamente, sem desconto.
export const SERVICE_PROMOTION = Object.freeze({
  rate: 40,
  starts: '2026-11-22',
  ends: '2026-12-31',
});

export function servicePromotionActive(at = new Date()) {
  // Lisboa está em UTC durante todo o período desta campanha.
  const day = at.toISOString().slice(0, 10);
  return day >= SERVICE_PROMOTION.starts && day <= SERVICE_PROMOTION.ends;
}

export function discountedCataloguePrice(cents, at = new Date()) {
  return cents === null || cents === undefined || !servicePromotionActive(at)
    ? cents
    : Math.round(cents * (100 - SERVICE_PROMOTION.rate) / 100);
}

export function applyServicePromotion(q, d, at = new Date()) {
  if (!servicePromotionActive(at) || q?.total === null || !Number.isFinite(q?.total) ||
      q.vip || d?.vip || d?.quote_id || q.campaign_calculated) return q;

  const material = q.material_total || 0;
  const originalService = q.service_total ?? q.total - material;
  // The quote already excludes all free extras. Subtracting fictional extra fees
  // here reduced the discount when the customer selected a free option.
  const discount = Math.round((originalService * SERVICE_PROMOTION.rate) / 100);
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
    campaign_discount: discount,
    campaign_percent: SERVICE_PROMOTION.rate,
    campaign_calculated: true,
    deposit_percent: 20,
    promotion: { rate: SERVICE_PROMOTION.rate, ends: SERVICE_PROMOTION.ends },
    lines: [
      ...(q.lines || []),
      'Promoção até 31/12 · 40% só no serviço base · -' + (discount / 100).toFixed(2) + ' €',
    ],
  };
}
