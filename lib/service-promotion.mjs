// Promoção pública da Viquissil: 40% apenas no preço base do serviço.
// Valores em cêntimos. Os adicionais, preparação e deslocação já custam zero;
// apenas o material fornecido é cobrado separadamente, sem desconto.
import { VQPricing } from './rules.mjs';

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

  // Reuse the same discount and deposit calculation as the customer interface.
  const discounted = VQPricing.discountQuote(q, d || {}, at.toISOString().slice(0, 10));
  if (!discounted.campaign_discount) return q;
  return {
    ...discounted,
    discount_total: discounted.campaign_discount,
    promotion: { rate: SERVICE_PROMOTION.rate, ends: SERVICE_PROMOTION.ends },
  };
}
