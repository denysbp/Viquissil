// A Symbol cannot be produced by JSON.parse, so request bodies can never carry this key.
// Only server code (the verified Stripe webhook) can attach it to an engine call.
export const STRIPE_CONFIRMATION = Symbol('viquissil.stripe-confirmation');
