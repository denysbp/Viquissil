// Server-rendered sign-in / sign-up / password recovery page (AUTH_MODE=local).
import { escapeHtml, safeReturnTo } from './auth.mjs';

export function authPage(url, { emailDelivery = false } = {}) {
  const returnTo = safeReturnTo(url.searchParams.get('return_to') || '/');
  const reset = url.searchParams.get('reset') || '';
  const verified = url.searchParams.get('verificado');
  const initial = reset
    ? 'reset'
    : url.searchParams.get('modo') === 'registo'
      ? 'register'
      : 'login';
  const notice =
    verified === '1'
      ? '<p class="auth-notice ok" role="status">E-mail confirmado. Já pode entrar.</p>'
      : verified === '0'
        ? '<p class="auth-notice" role="alert">A ligação de confirmação expirou ou já foi usada.</p>'
        : '';
  const config = JSON.stringify({ returnTo, reset, initial, emailDelivery }).replace(
    /</g,
    '\\u003c',
  );
  return `<!DOCTYPE html><html lang="pt-PT"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#c2185b"><meta name="robots" content="noindex"><title>Entrar · Viquissil</title><link rel="icon" type="image/png" href="/assets/icon-192.png"><link rel="stylesheet" href="/style.css?v=102"></head><body class="auth-body">
<main class="auth-shell">
  <a class="auth-brand" href="/">VIQUISSIL<small>SERVIÇOS DE BELEZA</small></a>
  <section class="auth-card" aria-live="polite">
    ${notice}
    <div class="auth-tabs" role="tablist">
      <button type="button" role="tab" data-mode="login">Entrar</button>
      <button type="button" role="tab" data-mode="register">Criar conta</button>
    </div>
    <form id="auth-form" novalidate>
      <h1 id="auth-title">Bem-vinda de volta</h1>
      <p id="auth-lead" class="auth-lead">Entre para acompanhar as suas marcações e pagamentos.</p>
      <label class="field" data-show="register">Nome completo<input name="name" autocomplete="name" maxlength="120"></label>
      <label class="field" data-show="login register forgot">E-mail<input name="email" type="email" autocomplete="email" maxlength="200" inputmode="email"></label>
      <label class="field" data-show="login register reset">Palavra-passe<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="200"></label>
      <p class="tiny" data-show="register reset">Mínimo de 10 caracteres, com letras e números.</p>
      <details class="auth-owner" data-show="register"><summary>Sou a direção da Viquissil</summary><label class="field">Código de configuração<input name="setup_token" autocomplete="off" maxlength="200"></label><p class="tiny">Definido como segredo VQ_OWNER_SETUP_TOKEN no Cloudflare. Só é necessário para o e-mail da direção.</p></details>
      <p id="auth-error" class="form-error" role="alert" tabindex="-1"></p>
      <button class="btn primary auth-submit" type="submit" id="auth-submit">Entrar</button>
      <button type="button" class="text-btn auth-link" data-mode="forgot" data-show="login">Esqueci-me da palavra-passe</button>
      <button type="button" class="text-btn auth-link" data-mode="login" data-show="forgot reset">← Voltar a entrar</button>
    </form>
  </section>
  <p class="auth-foot"><a href="${escapeHtml(returnTo)}">← Voltar ao site</a></p>
</main>
<script>
(() => {
  const cfg = ${config};
  let mode = cfg.initial;
  const $ = (s) => document.querySelector(s);
  const form = $('#auth-form');
  const text = {
    login: ['Bem-vinda de volta', 'Entre para acompanhar as suas marcações e pagamentos.', 'Entrar'],
    register: ['Criar a sua conta', 'Guarde as suas marcações, pagamentos e confirmações num só lugar.', 'Criar conta'],
    forgot: ['Recuperar acesso', cfg.emailDelivery ? 'Enviamos uma ligação para definir uma nova palavra-passe.' : 'A recuperação por e-mail ainda não está ativa. Contacte a Viquissil pelo Instagram.', 'Enviar ligação'],
    reset: ['Nova palavra-passe', 'Escolha uma nova palavra-passe para a sua conta.', 'Guardar e entrar'],
  };
  function show(next) {
    mode = next;
    const [t, l, b] = text[mode];
    $('#auth-title').textContent = t;
    $('#auth-lead').textContent = l;
    $('#auth-submit').textContent = b;
    $('#auth-error').textContent = '';
    document.querySelectorAll('[data-show]').forEach((el) => (el.hidden = !el.dataset.show.split(' ').includes(mode)));
    document.querySelectorAll('[role=tab]').forEach((el) => el.setAttribute('aria-selected', String(el.dataset.mode === mode)));
    form.password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (b) { e.preventDefault(); show(b.dataset.mode); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('#auth-error'), btn = $('#auth-submit');
    out.textContent = '';
    out.classList.remove('ok');
    const d = Object.fromEntries(new FormData(form));
    if (mode !== 'reset' && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(String(d.email || '').trim())) { out.textContent = 'Indique um e-mail válido.'; out.focus(); return; }
    if (mode === 'register' && String(d.name || '').trim().length < 2) { out.textContent = 'Indique o seu nome.'; out.focus(); return; }
    if (['login', 'register', 'reset'].includes(mode) && !d.password) { out.textContent = 'Indique a palavra-passe.'; out.focus(); return; }
    btn.disabled = true;
    btn.dataset.label = btn.textContent;
    btn.textContent = 'Um momento…';
    try {
      const path = { login: 'login', register: 'register', forgot: 'forgot', reset: 'reset' }[mode];
      const body = mode === 'reset' ? { token: cfg.reset, password: d.password } : d;
      const r = await fetch('/api/auth/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || 'Não foi possível concluir.');
      if (mode === 'forgot') { out.classList.add('ok'); out.textContent = 'Se existir uma conta com este e-mail, enviámos uma ligação de recuperação.'; return; }
      location.replace(cfg.returnTo);
    } catch (err) {
      out.textContent = err.message;
      out.focus();
    } finally {
      btn.disabled = false;
      btn.textContent = btn.dataset.label;
    }
  });
  show(mode);
})();
</script></body></html>`;
}

// Direction access with VQ_OWNER_EMAIL + VQ_OWNER_SETUP_TOKEN (no registered account needed).
export function adminPage() {
  return `<!DOCTYPE html><html lang="pt-PT"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#c2185b"><meta name="robots" content="noindex, nofollow"><title>Direção · Viquissil</title><link rel="icon" type="image/png" href="/assets/icon-192.png"><link rel="stylesheet" href="/style.css?v=102"></head><body class="auth-body">
<main class="auth-shell">
  <a class="auth-brand" href="/">VIQUISSIL<small>ACESSO DA DIREÇÃO</small></a>
  <section class="auth-card">
    <form id="admin-form" novalidate>
      <h1>Entrar como direção</h1>
      <p class="auth-lead">Use o e-mail da direção e o token configurado no Cloudflare (VQ_OWNER_SETUP_TOKEN).</p>
      <label class="field">E-mail da direção<input name="email" type="email" autocomplete="username" maxlength="200" required></label>
      <label class="field">Token<input name="token" type="password" autocomplete="current-password" maxlength="300" required></label>
      <p id="admin-error" class="form-error" role="alert" tabindex="-1"></p>
      <button class="btn primary auth-submit" type="submit" id="admin-submit">Entrar no painel da direção</button>
    </form>
  </section>
  <p class="auth-foot"><a href="/">← Voltar ao site</a></p>
</main>
<script>
(() => {
  const form = document.getElementById('admin-form');
  const out = document.getElementById('admin-error');
  const btn = document.getElementById('admin-submit');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    out.textContent = '';
    const d = Object.fromEntries(new FormData(form));
    if (!d.email || !d.token) { out.textContent = 'Indique o e-mail e o token.'; out.focus(); return; }
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Um momento…';
    try {
      const r = await fetch('/api/auth/admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || 'Não foi possível entrar.');
      location.replace('/');
    } catch (err) {
      out.textContent = err.message;
      out.focus();
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });
})();
</script></body></html>`;
}
