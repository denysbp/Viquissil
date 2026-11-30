import { vipInvitationService, findVipInvitation } from '../../../lib/vip-invitations.mjs';
import { env } from 'cloudflare:workers';
import { guestService } from '../../../lib/guest-booking.mjs';
import { service } from '../../../lib/service.mjs';
import { readState, HttpError } from '../../../lib/store.mjs';
import { smsConfigured } from '../../../lib/sms.mjs';
import { stripeConfig } from '../../../lib/stripe.mjs';
import {
  handleMetaWebhook,
  listWhatsAppMessages,
  retryWhatsAppMessage,
  whatsappConfig,
} from '../../../lib/whatsapp.mjs';
import {
  createItemCheckout,
  handleStripeWebhook,
  listPayments,
  paymentStatus,
} from '../../../lib/payments.mjs';
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
function identity(request: Request) {
  const h = request.headers;
  let name = h.get('oai-authenticated-user-full-name') || '';
  if (h.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try {
      name = decodeURIComponent(name);
    } catch {
      name = '';
    }
  }
  return {
    id: h.get('oai-authenticated-user-id'),
    email: h.get('oai-authenticated-user-email'),
    name,
    // Set by worker/index.ts. ChatGPT Sites identities are verified by the host.
    verified: h.get('x-vq-email-verified') !== '0',
  };
}
async function validateReferences(db: D1Database, owner: string | null, files: any) {
  if (files === undefined) return;
  if (!Array.isArray(files) || files.length > 30) throw new HttpError(400, 'Referências inválidas.');
  for (const file of files) {
    const id = typeof file?.url === 'string' && file.url.match(/^\/api\/uploads\/([a-f0-9-]{36})$/)?.[1];
    if (!owner || !id || typeof file.name !== 'string' || file.name.length > 255)
      throw new HttpError(400, 'Fotografia inválida.');
    const row = await db.prepare('SELECT content_type FROM uploads WHERE id = ? AND owner_identity = ?')
      .bind(id, owner).first<{content_type:string}>();
    if (!row || row.content_type !== file.type) throw new HttpError(400, 'Fotografia indisponível.');
  }
}
async function handle(request: Request) {
  try {
    if (!env.DB) return json({ error: 'Base de dados indisponível.' }, 503);
    const url = new URL(request.url),
      path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, ''),
      who = identity(request),
      db = env.DB;
    // Stripe webhook: authenticated by its HMAC signature over the raw body (no cookies/origin).
    if (path === 'stripe/webhook') {
      if (request.method !== 'POST') return json({ error: 'Método inválido.' }, 405);
      const raw = await request.text();
      if (raw.length > 1000000) return json({ error: 'Pedido demasiado grande.' }, 413);
      try {
        return json(
          await handleStripeWebhook(db, env, raw, request.headers.get('stripe-signature')),
        );
      } catch (caught) {
        const error = caught as { code?: string; status?: number };
        console.error('Stripe webhook:', error?.code || error?.status || 'error');
        const status = error?.status === 503 ? 503 : error?.status === 400 ? 400 : 500;
        return json({ error: status === 400 ? 'Assinatura inválida.' : 'Erro.' }, status);
      }
    }
    // WhatsApp Cloud API webhook (Meta): GET verify-token handshake, POST signed status updates.
    // Distinct from the Stripe payment webhook above.
    if (path === 'whatsapp/webhook') return handleMetaWebhook(db, env, request);
    if (path === 'payments/config' && request.method === 'GET') {
      const cfg = stripeConfig(env);
      return json({ enabled: cfg.enabled, mode: cfg.mode, publishableKey: cfg.publishableKey });
    }
    if (request.method !== 'GET') {
      if (
        request.headers.get('origin') !== url.origin ||
        request.headers.get('sec-fetch-site') === 'cross-site'
      )
        return json({ error: 'Origem do pedido inválida.' }, 403);
      if (Number(request.headers.get('content-length') || 0) > 4200000)
        return json({ error: 'Ficheiro demasiado grande.' }, 413);
    }
    // Anonymous discovery reveals no account information; all other API data requires identity.
    if (path === 'identity' && request.method === 'GET')
      return json(await service(db, who, env.VQ_OWNER_EMAIL, path, 'GET', {}));
    if (path === 'health' && request.method === 'GET') {
      await db.prepare('SELECT revision FROM platform_state WHERE id = 1').first();
      return json({
        database: 'connected',
        shared: true,
        payments: stripeConfig(env).enabled ? 'stripe-' + stripeConfig(env).mode : 'manual',
        webhook: stripeConfig(env).webhookEnabled,
        whatsapp: whatsappConfig(env).enabled,
      });
    }
    if (['public/vip-photo', 'iliana-photo'].includes(path) && request.method === 'GET') {
      const { state } = await readState(db);
      if (path === 'public/vip-photo') findVipInvitation(state, url.searchParams.get('token'));
      else {
        const viewer = state.users.find(
          (u: any) => !u._trash && u.active !== 0 && u.identity_id === who.id,
        );
        if (
          !viewer ||
          !(
            viewer.role === 'admin' ||
            state.vip_access?.some(
              (a: any) => a.active && a.email === viewer.email?.toLowerCase(),
            ) ||
            state.bookings.some((b: any) => !b._trash && b.vip && b.client_id === viewer.id)
          )
        )
          return json({ error: 'Sem permissão.' }, 403);
      }
      const owner = state.users.find((u: any) => u.id === 1 && !u._trash),
        id = owner?.photo?.match(/^\/api\/uploads\/([a-f0-9-]+)$/)?.[1];
      if (!id || !env.BUCKET) return json({ error: 'Fotografia indisponível.' }, 404);
      const record = await db
        .prepare('SELECT owner_identity, content_type FROM uploads WHERE id = ?')
        .bind(id)
        .first<{ owner_identity: string; content_type: string }>();
      if (
        !record ||
        record.owner_identity !== owner.identity_id ||
        !record.content_type.startsWith('image/')
      )
        return json({ error: 'Fotografia indisponível.' }, 404);
      const object = await env.BUCKET.get(id);
      if (!object) return json({ error: 'Fotografia indisponível.' }, 404);
      return new Response(object.body, {
        headers: {
          'Content-Type': record.content_type,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    if (path.startsWith('public/')) {
      if (!['GET', 'POST'].includes(request.method))
        return json({ error: 'Método inválido.' }, 405);
      let data: any = Object.fromEntries(url.searchParams);
      if (request.method === 'POST') {
        if (!request.headers.get('content-type')?.startsWith('application/json'))
          return json({ error: 'Formato inválido.' }, 415);
        const raw = await request.text();
        if (raw.length > 30000) return json({ error: 'Pedido demasiado grande.' }, 413);
        try {
          data = JSON.parse(raw);
        } catch {
          return json({ error: 'Pedido inválido.' }, 400);
        }
        if (!data || typeof data !== 'object' || Array.isArray(data))
          return json({ error: 'Pedido inválido.' }, 400);
      }
      if (path === 'public/bookings') await validateReferences(db, who.id, data.referenceFiles);
      if (path === 'public/vip-invitation')
        return json(await vipInvitationService(db, who, request.method, data));
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(request.headers.get('cf-connecting-ip') || 'unknown'),
      );
      const fingerprint = Array.from(new Uint8Array(bytes))
        .map((x) => x.toString(16).padStart(2, '0'))
        .join('');
      return json(await guestService(db, path, request.method, data, fingerprint, who));
    }
    if (!who.id || !who.email)
      return json({ error: 'Entre com a sua conta.', signIn: '/entrar?return_to=/' }, 401);
    if (path === 'whatsapp/messages' || path === 'whatsapp/retry') {
      const { state } = await readState(db);
      const viewer = (
        state.users as { _trash?: boolean; active?: number; identity_id?: string; role?: string }[]
      ).find((u) => !u._trash && u.active !== 0 && u.identity_id === who.id);
      if (viewer?.role !== 'admin') return json({ error: 'Só a direção.' }, 403);
      if (path === 'whatsapp/messages' && request.method === 'GET')
        return json({
          configured: whatsappConfig(env).enabled,
          webhook: whatsappConfig(env).webhookEnabled,
          messages: await listWhatsAppMessages(db),
        });
      if (path === 'whatsapp/retry' && request.method === 'POST') {
        let data: { id?: unknown } = {};
        try {
          data = JSON.parse(await request.text());
        } catch {}
        if (typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id))
          return json({ error: 'Mensagem inválida.' }, 400);
        const out = await retryWhatsAppMessage(db, env, state, data.id);
        return json(out, out.ok ? 200 : 409);
      }
      return json({ error: 'Método inválido.' }, 405);
    }
    if (path.startsWith('payments')) {
      if (path === 'payments/checkout' && request.method === 'POST') {
        if (!request.headers.get('content-type')?.startsWith('application/json'))
          return json({ error: 'Formato inválido.' }, 415);
        const raw = await request.text();
        if (raw.length > 2000) return json({ error: 'Pedido demasiado grande.' }, 413);
        let data: { booking_id?: unknown; workshop_id?: unknown };
        try {
          data = JSON.parse(raw);
        } catch {
          return json({ error: 'Pedido inválido.' }, 400);
        }
        return json(await createItemCheckout(db, env, who, data, url.origin));
      }
      if (path === 'payments/status' && request.method === 'GET')
        return json(await paymentStatus(db, who, Object.fromEntries(url.searchParams)));
      if (path === 'payments' && request.method === 'GET')
        return json(await listPayments(db, env, who, Object.fromEntries(url.searchParams)));
      return json({ error: 'Página não encontrada.' }, 404);
    }
    if (path === 'uploads' && request.method === 'POST') {
      if (!env.BUCKET) return json({ error: 'Armazenamento de fotografias indisponível.' }, 503);
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (!bytes.length || bytes.length > 3000000)
        return json({ error: 'Escolha uma fotografia até 3 MB.' }, 413);
      const mime =
        bytes[0] === 0xff && bytes[1] === 0xd8
          ? 'image/jpeg'
          : bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
            ? 'image/png'
            : String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
                String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
              ? 'image/webp'
              : String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-'
                ? 'application/pdf'
                : null;
      if (!mime) return json({ error: 'Use JPEG, PNG, WebP ou PDF.' }, 400);
      const count = await db
        .prepare('SELECT COUNT(*) AS total FROM uploads WHERE owner_identity = ?')
        .bind(who.id)
        .first<{ total: number }>();
      if ((count?.total || 0) >= 100)
        return json({ error: 'Limite de fotografias atingido. Contacte a direção.' }, 429);
      const id = crypto.randomUUID();
      await env.BUCKET.put(id, bytes, { httpMetadata: { contentType: mime } });
      try {
        await db
          .prepare(
            'INSERT INTO uploads (id,owner_identity,content_type,created_at) VALUES (?,?,?,?)',
          )
          .bind(id, who.id, mime, new Date().toISOString())
          .run();
      } catch (e) {
        await env.BUCKET.delete(id);
        throw e;
      }
      return json({ url: '/api/uploads/' + id });
    }
    if (path.startsWith('uploads/') && request.method === 'GET') {
      const id = path.slice(8);
      if (!/^[a-f0-9-]{36}$/.test(id)) return json({ error: 'Ficheiro inválido.' }, 404);
      const record = await db
        .prepare('SELECT owner_identity,content_type FROM uploads WHERE id = ?')
        .bind(id)
        .first<{ owner_identity: string; content_type: string }>();
      if (!record || !env.BUCKET) return json({ error: 'Fotografia não encontrada.' }, 404);
      const { state } = await readState(db),
        u = state.users.find((x: any) => x.identity_id === who.id),
        owner = state.users.find((x: any) => x.identity_id === record.owner_identity);
      const isAdmin =
        u?.role === 'admin' ||
        (who.verified && who.email.toLowerCase() === env.VQ_OWNER_EMAIL?.toLowerCase());
      const canReview =
        !u?._trash &&
        (u?.role === 'coordinator' || u?.coordinator_enabled === true) &&
        u.active !== 0 &&
        state.applications.some(
          (a: any) =>
            !a._trash &&
            a.user_id === owner?.id &&
            [...(a.materialPhotos || []), ...(a.portfolioPhotos || [])].includes(
              '/api/uploads/' + id,
            ),
        );
      const visibleProfile =
        !u?._trash &&
        u?.active !== 0 &&
        !owner?._trash &&
        owner?.photo === '/api/uploads/' + id &&
        state.bookings.some(
          (b: any) =>
            !b._trash &&
            ((b.professional_id === owner.id && b.client_id === u?.id) ||
              (b.client_id === owner.id &&
                b.professional_id === u?.id &&
                state.professionals.some(
                  (p: any) => !p._trash && p.user_id === u?.id && p.active,
                ))) &&
            ['confirmed', 'completed'].includes(b.status),
        );
      const bookingReference =
        !u?._trash &&
        u?.active !== 0 &&
        state.bookings.some(
          (b: any) =>
            !b._trash &&
            (b.referenceFiles || []).some((f: any) => f.url === '/api/uploads/' + id) &&
            (b.client_id === u.id ||
              (!b.vip && (u.role === 'coordinator' || u.coordinator_enabled === true)) ||
              (b.professional_id === u.id &&
                ['confirmed', 'completed'].includes(b.status) &&
                state.professionals.some((p: any) => !p._trash && p.user_id === u.id && p.active))),
        );
      if (
        record.owner_identity !== who.id &&
        !isAdmin &&
        !canReview &&
        !visibleProfile &&
        !bookingReference
      )
        return json({ error: 'Sem permissão.' }, 403);
      const object = await env.BUCKET.get(id);
      if (!object) return json({ error: 'Fotografia não encontrada.' }, 404);
      return new Response(object.body, {
        headers: {
          'Content-Type': record.content_type,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          ...(record.content_type === 'application/pdf'
            ? {
                'Content-Disposition': 'attachment; filename=portfolio.pdf',
                'Content-Security-Policy': 'sandbox',
              }
            : {}),
        },
      });
    }
    if (!['GET', 'POST', 'PATCH'].includes(request.method))
      return json({ error: 'Método inválido.' }, 405);
    let data: any = {};
    if (request.method !== 'GET') {
      if (!request.headers.get('content-type')?.startsWith('application/json'))
        return json({ error: 'Formato inválido.' }, 415);
      const raw = await request.text();
      if (raw.length > 100000) return json({ error: 'Pedido demasiado grande.' }, 413);
      try {
        data = JSON.parse(raw);
      } catch {
        return json({ error: 'Pedido inválido.' }, 400);
      }
      if (!data || typeof data !== 'object' || Array.isArray(data))
        return json({ error: 'Pedido inválido.' }, 400);
    }
    if (request.method === 'POST' && path.endsWith('bookings')) await validateReferences(db, who.id, data.referenceFiles);
    const result = await service(db, who, env.VQ_OWNER_EMAIL, path, request.method, data);
    if (path === 'state' && result.user?.role === 'admin')
      result.sms_configured = smsConfigured(env);
    if (path.endsWith('state') && result && typeof result === 'object') {
      result.payments_online = stripeConfig(env).enabled;
      result.payments_mode = stripeConfig(env).mode;
    }
    return json(result);
  } catch (error: any) {
    // 503/507 are deliberate configuration/capacity messages (e.g. missing VQ_OWNER_EMAIL),
    // safe to show; other server errors stay generic.
    const explained = [503, 507].includes(error?.status) && error instanceof HttpError;
    console.error('Viquissil API:', error?.status || 'validation', explained ? error.message : '');
    return json(
      {
        ...(error?.code ? { code: error.code } : {}),
        error:
          error?.status >= 500 && !explained && error?.code !== 'stripe_not_configured'
            ? 'Não foi possível concluir. Tente novamente.'
            : error?.message || 'Pedido inválido.',
      },
      error?.status || 400,
    );
  }
}
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
