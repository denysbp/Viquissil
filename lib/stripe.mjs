// Stripe REST client for Cloudflare Workers (fetch + WebCrypto, no Node SDK).
// The secret key and webhook secret are only ever read from the Worker env (server-side).
const API = 'https://api.stripe.com/v1';
// Local test harness only: a mock Stripe server on localhost. Any other host is ignored so the
// secret key can never be sent anywhere except api.stripe.com.
const apiBase = (env) => {
  const custom = String(env.STRIPE_API_BASE || '')
    .trim()
    .replace(/\/$/, '');
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/v1)?$/.test(custom) ? custom : API;
};
const enc = new TextEncoder();

export class StripeError extends Error {
  constructor(message, status = 502, code = 'stripe_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function stripeConfig(env = {}) {
  const secret = String(env.STRIPE_SECRET_KEY || '').trim();
  const webhook = String(env.STRIPE_WEBHOOK_SECRET || '').trim();
  const publishable = String(env.STRIPE_PUBLISHABLE_KEY || '').trim();
  const valid = /^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(secret);
  return {
    enabled: valid,
    webhookEnabled: /^whsec_[A-Za-z0-9]+$/.test(webhook),
    mode: valid ? (secret.includes('_live_') ? 'live' : 'test') : null,
    publishableKey: /^pk_(test|live)_[A-Za-z0-9]+$/.test(publishable) ? publishable : null,
  };
}

// Stripe expects application/x-www-form-urlencoded with bracket notation for nested values.
export function formEncode(value, prefix = '', out = []) {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  else if (typeof value === 'object')
    for (const [k, v] of Object.entries(value)) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.push(encodeURIComponent(prefix) + '=' + encodeURIComponent(String(value)));
  return out;
}

async function call(env, method, path, params, { idempotencyKey, fetchImpl } = {}) {
  const cfg = stripeConfig(env);
  if (!cfg.enabled)
    throw new StripeError(
      'Pagamentos online ainda não configurados.',
      503,
      'stripe_not_configured',
    );
  const headers = {
    Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY.trim(),
    'Stripe-Version': '2024-06-20',
  };
  let body;
  if (params && method !== 'GET') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = formEncode(params).join('&');
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let response;
  try {
    response = await (fetchImpl || env.STRIPE_FETCH || fetch)(apiBase(env) + path, {
      method,
      headers,
      body,
    });
  } catch {
    throw new StripeError('Não foi possível contactar a Stripe. Tente novamente.', 502);
  }
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) {
    console.error('Stripe API error', response.status, data?.error?.type, data?.error?.code);
    throw new StripeError(
      'A Stripe recusou o pedido de pagamento. Tente novamente ou contacte a Viquissil.',
      response.status >= 500 ? 502 : 400,
      data?.error?.code || 'stripe_request_failed',
    );
  }
  return data;
}

export const createCheckoutSession = (env, params, idempotencyKey) =>
  call(env, 'POST', '/checkout/sessions', params, { idempotencyKey });
export const retrieveCheckoutSession = (env, id) =>
  call(env, 'GET', '/checkout/sessions/' + encodeURIComponent(id));
export const expireCheckoutSession = (env, id) =>
  call(env, 'POST', '/checkout/sessions/' + encodeURIComponent(id) + '/expire', {});

const hex = (buf) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}

// Implements Stripe's documented scheme: header "t=<ts>,v1=<hex>[,v1=...]",
// signed payload "<ts>.<raw body>", HMAC-SHA256 with the endpoint secret, 5 min tolerance.
export async function verifyStripeSignature(rawBody, header, secret, toleranceSec = 300, nowSec) {
  if (!secret) throw new StripeError('Webhook não configurado.', 503, 'webhook_not_configured');
  if (!header) throw new StripeError('Assinatura em falta.', 400, 'signature_missing');
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !/^\d+$/.test(t) || !signatures.length)
    throw new StripeError('Assinatura inválida.', 400, 'signature_invalid');
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(t)) > toleranceSec)
    throw new StripeError('Assinatura expirada.', 400, 'signature_expired');
  const expected = await hmacHex(secret, `${t}.${rawBody}`);
  if (!signatures.some((s) => safeEqual(s, expected)))
    throw new StripeError('Assinatura inválida.', 400, 'signature_invalid');
  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new StripeError('Evento inválido.', 400, 'payload_invalid');
  }
  if (!event?.id || !event?.type) throw new StripeError('Evento inválido.', 400, 'payload_invalid');
  return event;
}

// Helper for tests and local tooling: builds a valid Stripe-Signature header.
export async function signStripePayload(
  rawBody,
  secret,
  timestamp = Math.floor(Date.now() / 1000),
) {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${rawBody}`)}`;
}
