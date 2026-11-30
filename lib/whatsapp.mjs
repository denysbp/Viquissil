// WhatsApp Business Cloud API (Meta) — payment confirmation notifications.
//
// Flow: the signature-verified Stripe webhook confirms a payment → enqueuePaymentConfirmation()
// records ONE row per transaction (UNIQUE purpose+kind+item_id) → drainWhatsAppOutbox() sends it
// in the background (ctx.waitUntil after the webhook, plus a cron safety net) → Meta status
// webhooks move it to delivered/read/failed.
//
// Status meaning: pending (queued/retry scheduled) · sending (claimed by one worker) ·
// sent (ACCEPTED by the Meta API, has meta_message_id) · delivered · read · failed ·
// skipped (never attempted: no consent, invalid phone, missing data or not configured).
// Credentials only come from the Worker environment; nothing secret is logged.

const enc = new TextEncoder();
export const PURPOSE = 'payment_confirmation';
export const MAX_AUTO_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 15, 60];
const SEND_TIMEOUT_MS = 10000;
const LOCK_MS = 60000;
export const CONSENT_VERSION = 'whatsapp-pagamento-v1';
export const CONSENT_TEXT =
  'Aceito receber por WhatsApp a confirmação do pagamento e mensagens sobre este pedido.';
const nowIso = () => new Date().toISOString();
const RANK = { pending: 0, sending: 0, sent: 1, delivered: 2, read: 3 };

export function whatsappConfig(env = {}) {
  const token = String(env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const template = String(env.WHATSAPP_TEMPLATE_NAME || '').trim();
  return {
    enabled: !!(token && /^\d+$/.test(phoneNumberId) && /^[a-z0-9_]+$/.test(template)),
    phoneNumberId,
    template,
    language: String(env.WHATSAPP_TEMPLATE_LANGUAGE || 'pt_PT').trim(),
    version: /^v\d+\.\d+$/.test(String(env.WHATSAPP_API_VERSION || '').trim())
      ? String(env.WHATSAPP_API_VERSION).trim()
      : 'v23.0',
    webhookEnabled: !!String(env.WHATSAPP_APP_SECRET || '').trim(),
  };
}

// E.164 check (the project's lib/phone.mjs already normalises to +<country><number>).
export const validE164 = (v) => /^\+[1-9]\d{7,14}$/.test(String(v || ''));
export const maskPhone = (v) => String(v || '').replace(/^(\+\d{3})\d+(\d{3})$/, '$1•••$2');
export const formatEuro = (cents) =>
  new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(cents / 100);

// ── Meta Cloud API client ────────────────────────────────────────────────────
export class WhatsAppError extends Error {
  constructor(message, { retryable = false, uncertain = false, code = null, status = 0 } = {}) {
    super(message);
    this.retryable = retryable;
    this.uncertain = uncertain;
    this.code = code;
    this.status = status;
  }
}
// Meta error codes that are temporary (rate limits / service issues).
const RETRYABLE_CODES = new Set([
  1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131048, 131056, 133004,
]);

export async function sendTemplateMessage(env, { to, template, language, parameters }) {
  const cfg = whatsappConfig(env);
  if (!cfg.enabled)
    throw new WhatsAppError('WhatsApp não configurado.', { code: 'not_configured' });
  if (!validE164(to))
    throw new WhatsAppError('Número de destino inválido.', { code: 'invalid_phone' });
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: to.slice(1), // digits, country code first
    type: 'template',
    template: {
      name: template || cfg.template,
      language: { code: language || cfg.language },
      components: [
        {
          type: 'body',
          parameters: parameters.map((text) => ({ type: 'text', text: String(text) })),
        },
      ],
    },
  };
  // Local E2E only: a mock Meta server on localhost. Any other value is ignored, so the access
  // token can only ever be sent to graph.facebook.com.
  const custom = String(env.WHATSAPP_API_BASE || '')
    .trim()
    .replace(/\/$/, '');
  const base = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(custom)
    ? custom
    : 'https://graph.facebook.com';
  const url = `${base}/${cfg.version}/${cfg.phoneNumberId}/messages`;
  let response;
  try {
    response = await (env.WHATSAPP_FETCH || fetch)(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + String(env.WHATSAPP_ACCESS_TOKEN).trim(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (e) {
    // A timeout may happen after Meta accepted the message: never retry automatically.
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError')
      throw new WhatsAppError('Sem resposta da Meta (resultado incerto).', {
        uncertain: true,
        code: 'timeout',
      });
    throw new WhatsAppError('Falha de rede ao contactar a Meta.', {
      retryable: true,
      code: 'network',
    });
  }
  let data = {};
  try {
    data = await response.json();
  } catch {}
  const messageId = data?.messages?.[0]?.id;
  if (response.ok && messageId) return { messageId, waId: data?.contacts?.[0]?.wa_id || null };
  const err = data?.error || {};
  const code = err.code ?? null;
  const detail = [err.code, err.error_subcode, err.message, err.error_data?.details]
    .filter((x) => x !== undefined && x !== null && x !== '')
    .join(' · ')
    .slice(0, 500);
  throw new WhatsAppError(detail || 'Erro da API WhatsApp (HTTP ' + response.status + ').', {
    retryable: response.status >= 500 || response.status === 429 || RETRYABLE_CODES.has(code),
    code,
    status: response.status,
  });
}

// ── Building the notification from the confirmed transaction ────────────────
// Returns { phone, params, userId } or { skip: reason }. Never invents missing data.
export function buildConfirmation(state, kind, itemId, amount) {
  const item =
    kind === 'workshop'
      ? (state.workshops || []).find((w) => w.id === itemId)
      : (state.bookings || []).find((b) => b.id === itemId);
  if (!item) return { skip: 'item_not_found' };
  const userId = kind === 'workshop' ? item.user_id : item.client_id;
  const user = (state.users || []).find((u) => u.id === userId);
  const consent = item.whatsapp_consent;
  if (!consent?.granted) return { skip: 'no_consent', userId };
  const phone = consent.phone;
  if (!validE164(phone)) return { skip: 'invalid_phone', userId };
  const name =
    kind === 'workshop'
      ? String(item.name || '').trim()
      : String(item.vip_name || user?.name || '').trim();
  const reference =
    kind === 'workshop' ? 'WS-' + item.id : 'VQ-' + String(item.id).padStart(4, '0');
  const service =
    kind === 'workshop'
      ? item.course
        ? 'Workshop · ' + item.course
        : ''
      : item.custom_service ||
        (state.categories || []).find((c) => c.id === item.category_id)?.name ||
        '';
  const value = Number.isInteger(amount) && amount > 0 ? formatEuro(amount) : '';
  const params = [name.split(/\s+/)[0] || '', reference, service, value];
  if (params.some((p) => !p)) return { skip: 'missing_data', userId };
  return { phone, params, userId };
}

// ── Outbox ───────────────────────────────────────────────────────────────────
// Idempotent: INSERT OR IGNORE on (purpose, kind, item_id). Safe to call on every webhook retry.
export async function enqueuePaymentConfirmation(
  db,
  env,
  state,
  { kind, itemId, paymentId, amount },
) {
  const cfg = whatsappConfig(env);
  const built = buildConfirmation(state, kind, itemId, amount);
  const skip = !cfg.enabled ? 'not_configured' : built.skip || null;
  const now = nowIso();
  const res = await db
    .prepare(
      'INSERT OR IGNORE INTO whatsapp_messages (id,purpose,kind,item_id,payment_id,client_user_id,to_phone,template,language,params,status,skip_reason,attempts,next_attempt_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?)',
    )
    .bind(
      crypto.randomUUID(),
      PURPOSE,
      kind,
      itemId,
      paymentId || null,
      built.userId ?? null,
      built.phone || null,
      cfg.template || null,
      cfg.language,
      built.params ? JSON.stringify(built.params) : null,
      skip ? 'skipped' : 'pending',
      skip,
      skip ? null : now,
      now,
      now,
    )
    .run();
  if (res.meta.changes === 1)
    console.log('WhatsApp confirmation', skip ? 'skipped: ' + skip : 'queued', kind, itemId);
  return { created: res.meta.changes === 1, status: skip ? 'skipped' : 'pending', skip };
}

async function update(db, id, fields, where = '') {
  const keys = Object.keys(fields);
  return db
    .prepare(
      `UPDATE whatsapp_messages SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?${where}`,
    )
    .bind(...keys.map((k) => fields[k]), id)
    .run();
}

// Sends due messages. Each row is claimed atomically (status pending → sending), so two
// concurrent runs can never send the same confirmation twice.
export async function drainWhatsAppOutbox(db, env, { limit = 10 } = {}) {
  const now = nowIso();
  // A row left in "sending" after its lock expired may or may not have reached Meta: never resend
  // it automatically (it is marked failed/uncertain; the direction can resend after checking).
  await db
    .prepare(
      "UPDATE whatsapp_messages SET status = 'failed', failed_at = ?, updated_at = ?, last_error = 'Envio interrompido (resultado incerto). Verifique antes de reenviar.' WHERE status = 'sending' AND locked_until < ?",
    )
    .bind(now, now, now)
    .run();
  if (!whatsappConfig(env).enabled) return { sent: 0, failed: 0, retry: 0 };
  const due = await db
    .prepare(
      "SELECT * FROM whatsapp_messages WHERE status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT ?",
    )
    .bind(now, limit)
    .all();
  const out = { sent: 0, failed: 0, retry: 0 };
  for (const row of due.results || []) {
    const claimed = await update(
      db,
      row.id,
      {
        status: 'sending',
        locked_until: new Date(Date.now() + LOCK_MS).toISOString(),
        attempts: (row.attempts || 0) + 1,
        updated_at: nowIso(),
      },
      " AND status = 'pending'",
    );
    if (claimed.meta.changes !== 1) continue; // another run took it
    const attempts = (row.attempts || 0) + 1;
    try {
      const { messageId } = await sendTemplateMessage(env, {
        to: row.to_phone,
        template: row.template,
        language: row.language,
        parameters: JSON.parse(row.params || '[]'),
      });
      await update(db, row.id, {
        status: 'sent',
        meta_message_id: messageId,
        sent_at: nowIso(),
        locked_until: null,
        last_error: null,
        updated_at: nowIso(),
      });
      out.sent++;
      console.log('WhatsApp confirmation accepted by Meta', row.kind, row.item_id, messageId);
    } catch (e) {
      const retry = e.retryable && attempts < MAX_AUTO_ATTEMPTS;
      const wait = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)];
      await update(db, row.id, {
        status: retry ? 'pending' : 'failed',
        next_attempt_at: retry ? new Date(Date.now() + wait * 60000).toISOString() : null,
        failed_at: retry ? null : nowIso(),
        locked_until: null,
        last_error: String(e.message || 'Erro desconhecido').slice(0, 500),
        updated_at: nowIso(),
      });
      retry ? out.retry++ : out.failed++;
      console.error(
        'WhatsApp send error',
        row.kind,
        row.item_id,
        e.code ?? '',
        retry ? 'retry' : 'failed',
      );
    }
  }
  return out;
}

// Direction-only controlled resend of a failed message (e.g. after fixing the token/template or
// confirming an uncertain send did not arrive). Rebuilds parameters from current data.
export async function retryWhatsAppMessage(db, env, state, id) {
  const row = await db.prepare('SELECT * FROM whatsapp_messages WHERE id = ?').bind(id).first();
  if (!row) return { ok: false, error: 'Mensagem não encontrada.' };
  if (
    !(row.status === 'failed' || (row.status === 'skipped' && row.skip_reason === 'not_configured'))
  )
    return { ok: false, error: 'Só é possível reenviar mensagens falhadas.' };
  const payment = row.payment_id
    ? await db.prepare('SELECT amount FROM payments WHERE id = ?').bind(row.payment_id).first()
    : null;
  const built = buildConfirmation(state, row.kind, row.item_id, payment?.amount);
  if (built.skip) {
    await update(db, id, { status: 'skipped', skip_reason: built.skip, updated_at: nowIso() });
    return { ok: false, error: 'Não é possível enviar: ' + built.skip };
  }
  const cfg = whatsappConfig(env);
  await update(
    db,
    id,
    {
      status: 'pending',
      skip_reason: null,
      to_phone: built.phone,
      params: JSON.stringify(built.params),
      template: cfg.template || row.template,
      language: cfg.language,
      attempts: 0,
      next_attempt_at: nowIso(),
      failed_at: null,
      updated_at: nowIso(),
    },
    " AND status IN ('failed','skipped')",
  );
  return { ok: true };
}

// ── Meta webhook (separate from the Stripe payment webhook) ─────────────────
async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function signMetaPayload(raw, secret) {
  return 'sha256=' + (await hmacHex(secret, raw));
}
export async function verifyMetaSignature(raw, header, secret) {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  return safeEqual(header.slice(7), await hmacHex(secret, raw));
}

// GET verification handshake: returns the challenge text or null.
export function verifyMetaSubscription(env, params) {
  const token = String(env.WHATSAPP_VERIFY_TOKEN || '');
  if (
    token &&
    params.get('hub.mode') === 'subscribe' &&
    safeEqual(String(params.get('hub.verify_token') || ''), token)
  )
    return String(params.get('hub.challenge') || '');
  return null;
}

export async function processMetaStatuses(db, payload) {
  let updated = 0;
  for (const entry of payload?.entry || [])
    for (const change of entry?.changes || [])
      for (const st of change?.value?.statuses || []) {
        const id = String(st?.id || '');
        const status = String(st?.status || '');
        if (!id || !['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
        const row = await db
          .prepare('SELECT id, status FROM whatsapp_messages WHERE meta_message_id = ?')
          .bind(id)
          .first();
        if (!row) continue;
        const at = /^\d+$/.test(String(st.timestamp || ''))
          ? new Date(Number(st.timestamp) * 1000).toISOString()
          : nowIso();
        if (status === 'failed') {
          if (['delivered', 'read'].includes(row.status)) continue;
          const err = st.errors?.[0] || {};
          await update(db, row.id, {
            status: 'failed',
            failed_at: at,
            last_error: String(
              [err.code, err.title, err.error_data?.details].filter(Boolean).join(' · ') ||
                'Falha reportada pela Meta',
            ).slice(0, 500),
            updated_at: nowIso(),
          });
          updated++;
          continue;
        }
        // Never move backwards (Meta may deliver events out of order).
        if (!(RANK[status] > (RANK[row.status] ?? -1)) || row.status === 'failed') continue;
        await update(db, row.id, {
          status,
          ...(status === 'delivered' ? { delivered_at: at } : {}),
          ...(status === 'read' ? { read_at: at } : {}),
          updated_at: nowIso(),
        });
        updated++;
      }
  return updated;
}

export async function handleMetaWebhook(db, env, request) {
  const url = new URL(request.url);
  const plain = (body, status = 200) =>
    new Response(body, {
      status,
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
    });
  if (request.method === 'GET') {
    const challenge = verifyMetaSubscription(env, url.searchParams);
    return challenge === null ? plain('Forbidden', 403) : plain(challenge);
  }
  if (request.method !== 'POST') return plain('Method not allowed', 405);
  const raw = await request.text();
  if (raw.length > 1000000) return plain('Too large', 413);
  const secret = String(env.WHATSAPP_APP_SECRET || '').trim();
  if (!(await verifyMetaSignature(raw, request.headers.get('x-hub-signature-256'), secret)))
    return plain('Invalid signature', 401);
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return plain('Bad request', 400);
  }
  await processMetaStatuses(db, payload);
  return plain('OK');
}

export async function listWhatsAppMessages(db, limit = 200) {
  const rows = await db
    .prepare('SELECT * FROM whatsapp_messages ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all();
  return (rows.results || []).map((r) => ({ ...r, to_phone: maskPhone(r.to_phone) }));
}
