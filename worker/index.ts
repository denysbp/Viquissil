import handler from 'vinext/server/fetch-handler';
import { runWithConnectorBinding } from '../lib/connector-context';
import type { ConnectorBinding } from '../lib/connector-contract.mjs';
import {
  authMode,
  emailConfigured,
  handleAuthApi,
  readSessionToken,
  resolveSession,
  resolveAdmin,
  safeReturnTo,
  sessionCookie,
  adminCookie,
  sha256,
  withTrustedIdentity,
} from '../lib/auth.mjs';
import { adminPage, authPage } from '../lib/auth-page.mjs';
import { drainWhatsAppOutbox } from '../lib/whatsapp.mjs';

const htmlHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

// Authentication front door. AUTH_MODE=local (default): own accounts stored in D1.
// AUTH_MODE=sites: identity headers injected by the ChatGPT Sites host (original setup).
async function authenticate(request: Request, env: Cloudflare.Env, onRenew: (cookie: string) => void): Promise<Request | Response> {
  const url = new URL(request.url);
  const mode = authMode(env);
  const path = url.pathname;
  if (mode === 'sites') {
    if (path === '/entrar')
      return Response.redirect(
        `${url.origin}/signin-with-chatgpt?return_to=${encodeURIComponent(safeReturnTo(url.searchParams.get('return_to')))}`,
        302,
      );
    if (path === '/sair')
      return Response.redirect(`${url.origin}/signout-with-chatgpt?return_to=/`, 302);
    return withTrustedIdentity(null, request, 'sites');
  }
  const db = env.DB;
  if (path.startsWith('/api/auth/')) {
    if (!db) return Response.json({ error: 'Base de dados indisponível.' }, { status: 503 });
    return handleAuthApi(db, env, request, path.slice(5));
  }
  if (path === '/signin-with-chatgpt')
    return Response.redirect(
      `${url.origin}/entrar?return_to=${encodeURIComponent(safeReturnTo(url.searchParams.get('return_to')))}`,
      302,
    );
  if (path === '/admin' && request.method === 'GET') {
    if (await resolveAdmin(env, request)) {
      return new Response(null, {status: 303, headers: {Location: '/', 'Cache-Control': 'no-store'}});
    }
    return new Response(adminPage(), { headers: htmlHeaders });
  }
  if (path === '/entrar' && request.method === 'GET') {
    if (!url.searchParams.has('reset') && !url.searchParams.has('verificado') &&
        url.searchParams.get('modo') !== 'registo') {
      const headers = new Headers({
        Location: safeReturnTo(url.searchParams.get('return_to')),
        'Cache-Control': 'no-store',
      });
      const user = (await resolveAdmin(env, request)) ||
        (db ? await resolveSession(db, request, (cookie: string) => headers.append('Set-Cookie', cookie)) : null);
      if (user) return new Response(null, {status: 303, headers});
    }
    return new Response(authPage(url, { emailDelivery: emailConfigured(env) }), {
      headers: htmlHeaders,
    });
  }
  if ((path === '/sair' || path === '/signout-with-chatgpt') && request.method === 'GET') {
    const token = readSessionToken(request);
    if (token && db)
      await db
        .prepare('DELETE FROM auth_sessions WHERE id = ?')
        .bind(await sha256(token))
        .run();
    const out = new Headers({ Location: '/', 'Cache-Control': 'no-store' });
    out.append('Set-Cookie', sessionCookie('', url.protocol === 'https:', 0));
    out.append('Set-Cookie', adminCookie('', url.protocol === 'https:', 0));
    return new Response(null, { status: 303, headers: out });
  }
  return withTrustedIdentity(db || null, request, 'local', env,
    path === '/api/identity' ? onRenew : null);
}

const worker = {
  async fetch(
    request: Request,
    env: Cloudflare.Env,
    ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>,
  ) {
    let renewedCookie = '';
    const authenticated = await authenticate(request, env, cookie => { renewedCookie = cookie; });
    if (authenticated instanceof Response) return authenticated;
    request = authenticated;
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: 'request_context_expired' };
          return preview.getContext?.() ?? { status: 'binding_unavailable' };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return {
              status: 'request_context_expired',
              message: 'This request has expired. Please try again.',
            };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    // WhatsApp confirmations are sent after the Stripe webhook has been answered, so the payment
    // webhook never waits for the Meta API.
    if (
      env.DB &&
      request.method === 'POST' &&
      new URL(request.url).pathname === '/api/stripe/webhook' &&
      response.ok
    )
      ctx.waitUntil(drainWhatsAppOutbox(env.DB, env).catch(() => undefined));
    if (!renewedCookie) return response;
    const headers = new Headers(response.headers);
    headers.append('Set-Cookie', renewedCookie);
    headers.set('Cache-Control', 'private, no-store');
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  },
  // Cron safety net (see vite.config.ts triggers): scheduled retries of queued confirmations.
  async scheduled(_event: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    if (env.DB) ctx.waitUntil(drainWhatsAppOutbox(env.DB, env).catch(() => undefined));
  },
};

export default worker;
