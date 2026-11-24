// Browse freely; identify the customer only when finalizing the request.
(() => {
  const $ = (s) => document.querySelector(s),
    esc = (v) =>
      String(v ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      );
  const money = (n) =>
    new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format((n || 0) / 100);
  const today = () =>
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  const insta = 'https://www.instagram.com/viquissil?srtk=ZzR1bDExMmN6ZWl2&utm_source=qr';
  let active = false,
    callbacks = {},
    catalogue = null,
    kind = '',
    step = 1,
    d = {},
    quote = null,
    slots = [],
    receipt = null,
    busy = false,
    quoteSerial = 0,
    slotSerial = 0;
  // Online payments (Stripe Checkout). The browser never sees secret keys or decides amounts.
  let payCfg = { enabled: false, mode: null },
    pollTimer = null;
  async function fetchJSON(path, method = 'GET', data) {
    const r = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    });
    let out = {};
    try {
      out = await r.json();
    } catch {}
    if (!r.ok) {
      const e = Error(out.error || 'Não foi possível concluir. Tente novamente.');
      e.code = out.code;
      e.status = r.status;
      throw e;
    }
    return out;
  }
  const STEPS = [
    'Serviço',
    'Personalizar',
    'Data e hora',
    'Os seus dados',
    'Revisão',
    'Pagamento',
    'Confirmação',
  ];
  function visualStep() {
    if (step === 1) return d.category_id ? 2 : 1;
    return { 2: 3, 3: 4, 4: 5, 5: 6, 6: 7 }[step] || 1;
  }
  function progress7(current = visualStep()) {
    return (
      '<nav class="vq-steps" aria-label="Etapas da marcação"><p class="vq-steps-label">Etapa ' +
      current +
      ' de 7 · <strong>' +
      esc(STEPS[current - 1]) +
      '</strong></p><div class="vq-steps-bar" role="progressbar" aria-valuemin="1" aria-valuemax="7" aria-valuenow="' +
      current +
      '"><i style="width:' +
      Math.round((current / 7) * 100) +
      '%"></i></div><ol>' +
      STEPS.map(
        (t, i) =>
          '<li class="' +
          (i + 1 < current ? 'done' : i + 1 === current ? 'current' : '') +
          '"' +
          (i + 1 === current ? ' aria-current="step"' : '') +
          '><span>' +
          (i + 1 < current ? '✓' : i + 1) +
          '</span><em>' +
          esc(t) +
          '</em></li>',
      ).join('') +
      '</ol></nav>'
    );
  }
  const categoryName = () =>
    catalogue?.catalog?.find((c) => c.id === Number(d.category_id))?.name || '';
  const prettyDate = (v) => (v ? v.split('-').reverse().join('/') : '');
  const duration = (m) =>
    m ? Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '') : '';
  function priceRows(q) {
    if (!q || q.total === null || q.total === undefined) return '';
    const material = q.material_total || 0,
      service = q.service_total ?? q.total - material,
      deposit = q.service_deposit ?? Math.round(service * 0.2),
      upfront = q.upfront_total ?? deposit + material,
      rest = q.remaining_due ?? q.total - upfront;
    return (
      '<dl class="vq-price">' +
      '<div class="' + (q.discount_total ? 'vq-promo-service' : '') + '"><dt>Serviço' +
      (q.discount_total ? ' · <span class="vq-promo-tag">-40% no preço base</span>' : '') +
      '</dt><dd>' +
      (q.discount_total ? '<del class="vq-old-price">' + money(q.original_service_total) + '</del>' : '') +
      '<strong class="vq-new-price">' + money(service) + '</strong>' +
      '</dd></div>' +
      (q.discount_total
        ? '<div class="vq-price-sub"><dt>Antes da promoção</dt><dd><s>' +
          money(q.original_total) +
          '</s></dd></div><div class="vq-price-sub"><dt>40% no serviço base</dt><dd>−' +
          money(q.discount_total) +
          '</dd></div>'
        : '') +
      (material ? '<div><dt>Material</dt><dd>' + money(material) + '</dd></div>' : '') +
      '<div class="vq-price-total"><dt>Total</dt><dd>' +
      money(q.total) +
      '</dd></div>' +
      '<div class="vq-price-sub"><dt>Sinal · 20% do serviço</dt><dd>' +
      money(deposit) +
      '</dd></div>' +
      (material
        ? '<div class="vq-price-sub"><dt>Material (pago na totalidade)</dt><dd>' +
          money(material) +
          '</dd></div>'
        : '') +
      '<div class="vq-price-now"><dt>A pagar agora</dt><dd>' +
      money(upfront) +
      '</dd></div>' +
      '<div class="vq-price-sub"><dt>Restante no dia do serviço</dt><dd>' +
      money(rest) +
      '</dd></div>' +
      '</dl>'
    );
  }
  function summaryPanel() {
    if (kind !== 'client') return '';
    const name = categoryName();
    const lines = quote?.lines || [];
    return (
      '<aside class="vq-summary" id="guest-summary" aria-live="polite"><p class="vq-summary-eyebrow">O seu pedido</p>' +
      (name
        ? '<h2>' +
          esc(name) +
          '</h2>' +
          (lines.length
            ? '<ul class="vq-summary-lines">' +
              lines.map((l) => '<li>' + esc(l) + '</li>').join('') +
              '</ul>'
            : '') +
          (quote?.minutes
            ? '<p class="vq-summary-meta">Duração prevista · ' + duration(quote.minutes) + '</p>'
            : '') +
          (d.date
            ? '<p class="vq-summary-meta">' +
              esc(prettyDate(d.date)) +
              (d.time ? ' · ' + esc(d.time) : '') +
              (d.district ? '<br>' + placeLabel() + ' · ' + esc(d.district) : '') +
              '</p>'
            : '') +
          (quote
            ? priceRows(quote)
            : '<p class="vq-summary-loading"><span class="vq-spinner" aria-hidden="true"></span>A calcular o preço…</p>')
        : '<p class="vq-summary-empty">Escolhe um serviço para veres o preço, o sinal e o valor a pagar.</p>') +
      '<p class="vq-summary-secure">🔒 Pagamento do sinal seguro com Stripe</p></aside>'
    );
  }
  function updateSummary() {
    const el = $('#guest-summary');
    if (el) el.outerHTML = summaryPanel();
  }
  async function uploadReferences(input) {
    const files = Array.from(input.files);
    const refs = d.referenceFiles ||= [];
    if (refs.length + files.length > 30 || files.some(f => f.size > 3000000 || !['image/jpeg','image/png','image/webp'].includes(f.type))) {
      input.value = '';
      throw Error('Escolhe até 30 fotografias em JPEG, PNG ou WebP, com até 3 MB cada.');
    }
    collect(input.form);
    busy = true;
    input.disabled = true;
    $('#guest-next').disabled = true;
    try {
      for (const file of files) {
        const response = await fetch('/api/uploads', {method:'POST', body:file});
        const data = await response.json();
        if (!response.ok) throw Error(data.error || 'Não foi possível enviar a fotografia.');
        refs.push({name:file.name, type:file.type, url:data.url});
      }
    } finally {
      busy = false;
      render();
    }
  }
  function referenceField() {
    if (!callbacks.clientAuthenticated) return '<p>Depois de entrares na conta, podes adicionar fotos de referência antes de confirmar.</p>';
    return '<section class="vq-review"><label class="field">Fotos de referência (opcional)<input type="file" data-reference-photos multiple accept="image/jpeg,image/png,image/webp"></label><small>JPEG, PNG ou WebP · até 3 MB por foto</small>' +
      (d.referenceFiles || []).map((f,i) => '<p>' + esc(f.name) + ' <button type="button" data-remove-photo="' + i + '">Remover</button></p>').join('') + '</section>';
  }
  function reviewBody() {
    const name = categoryName();
    return (
      '<h1>Rever o pedido</h1><p class="guest-lead">Confirma os detalhes antes do pagamento.</p>' +
      '<section class="vq-review"><header><h2>' +
      esc(name) +
      '</h2><button type="button" class="text-btn" data-guest-edit="1">Alterar</button></header>' +
      '<ul class="vq-summary-lines">' +
      (quote?.lines || []).map((l) => '<li>' + esc(l) + '</li>').join('') +
      '</ul></section>' +
      '<section class="vq-review"><header><h2>Data e local</h2><button type="button" class="text-btn" data-guest-edit="2">Alterar</button></header><p><strong>' +
      esc(prettyDate(d.date)) +
      ' · ' +
      esc(d.time) +
      '</strong>' +
      (quote?.minutes ? ' · ' + duration(quote.minutes) : '') +
      '<br>' +
      '<strong>' +
      placeLabel() +
      '</strong> · ' +
      esc(d.district) +
      '<br>' +
      esc(d.address || '') +
      '</p></section>' +
      '<section class="vq-review"><header><h2>Os seus dados</h2><button type="button" class="text-btn" data-guest-edit="3">Alterar</button></header><p>' +
      esc(d.name) +
      ' · ' +
      esc(d.age) +
      ' anos<br>' +
      esc(d.phone) +
      (d.client_instagram ? '<br>Instagram: ' + esc(d.client_instagram) : '') +
      (d.notes ? '<br><em>' + esc(d.notes) + '</em>' : '') +
      '</p></section>' +
      referenceField() +
      '<section class="vq-review vq-review-pay"><header><h2>Pagamento</h2>' +
      (payCfg.mode === 'test' ? '<span class="vq-test-badge">Modo de testes</span>' : '') +
      '</header>' +
      priceRows(quote) +
      (payCfg.enabled
        ? '<div class="vq-stripe"><span class="vq-stripe-logo" aria-hidden="true">stripe</span><p>Será redirecionada para a página segura da Stripe para pagar <strong>' +
          money(quote?.upfront_total) +
          '</strong>. Os dados do cartão nunca passam pelo site da Viquissil.</p></div>'
        : '<p class="notice">Os pagamentos online ainda não estão ativos. O pedido fica registado e a direção indica como pagar o sinal.</p>') +
      '</section>' +
      '<label class="guest-check"><input type="checkbox" name="accept" required ' +
      (d.accept ? 'checked' : '') +
      '> Li e aceito a política de cancelamento de 24 horas e autorizo o contacto sobre este pedido.</label>'
    );
  }
  function payingView(message = 'A preparar o pagamento seguro…', k = 'booking') {
    frame(
      (k === 'workshop' ? '' : progress7(6)) +
        '<section class="vq-status-card"><span class="vq-spinner vq-spinner-lg" aria-hidden="true"></span><h1>' +
        esc(message) +
        '</h1><p>Vai ser redirecionada para a Stripe. Não feche esta página.</p></section>',
    );
  }
  const payTarget = (value) => {
    const [k, id] = String(value).includes(':') ? String(value).split(':') : ['booking', value];
    return { kind: k === 'workshop' ? 'workshop' : 'booking', id: Number(id) };
  };
  const payAttr = (k, id) => esc(k + ':' + Number(id));
  async function payNow(value) {
    const t = payTarget(value);
    payingView('A preparar o pagamento seguro…', t.kind);
    try {
      const out = await fetchJSON(
        'payments/checkout',
        'POST',
        t.kind === 'workshop' ? { workshop_id: t.id } : { booking_id: t.id },
      );
      if (!/^https:\/\/[^/\s]+\//.test(out.url)) throw Error('Ligação de pagamento inválida.');
      location.assign(out.url);
    } catch (e) {
      paymentProblem(value, e);
    }
  }
  function paymentProblem(value, e) {
    const t = payTarget(value);
    const notConfigured = e?.code === 'stripe_not_configured';
    frame(
      (t.kind === 'workshop' ? '' : progress7(6)) +
        '<section class="vq-status-card vq-status-warn"><span class="vq-status-icon" aria-hidden="true">!</span><h1>' +
        (notConfigured ? 'Pedido registado' : 'Não foi possível abrir o pagamento') +
        '</h1><p role="alert">' +
        esc(e?.message || e) +
        '</p>' +
        (receipt
          ? '<p class="guest-reference">Pedido nº ' +
            esc(receipt.reference) +
            ' · a pagar agora ' +
            money(receipt.upfront_total) +
            '</p>'
          : '') +
        '<div class="guest-receipt-actions">' +
        (notConfigured
          ? ''
          : '<button type="button" class="btn primary" data-guest-pay="' +
            payAttr(t.kind, t.id) +
            '">Tentar novamente</button>') +
        '<a class="btn" href="/?painel_cliente=1">' +
        (t.kind === 'workshop' ? 'Ver as minhas inscrições' : 'Ver as minhas marcações') +
        '</a></div></section>',
    );
  }
  const STATUS_VIEW = {
    confirmed: [
      'ok',
      '✓',
      'Pagamento confirmado',
      'Recebemos o seu pagamento. O pedido está aprovado e a Viquissil vai atribuir a profissional.',
    ],
    processing: [
      'wait',
      '⋯',
      'Pagamento em processamento',
      'O método escolhido demora a confirmar (ex.: Multibanco). Avisamos assim que a Stripe confirmar.',
    ],
    pending: [
      'wait',
      '⋯',
      'A confirmar o pagamento',
      'Estamos a aguardar a confirmação segura da Stripe. Isto demora normalmente poucos segundos.',
    ],
    failed: [
      'warn',
      '!',
      'Pagamento falhado',
      'O pagamento não foi concluído. Nenhum valor foi cobrado por esta tentativa. Pode tentar novamente.',
    ],
    expired: [
      'warn',
      '!',
      'Sessão de pagamento expirada',
      'A sessão expirou antes do pagamento. A sua marcação continua guardada — pode tentar novamente.',
    ],
  };
  function paymentResultView(p, timedOut = false) {
    const ws = p.kind === 'workshop';
    let [tone, ico, title, text] = STATUS_VIEW[p.status] || STATUS_VIEW.pending;
    if (ws && p.status === 'confirmed')
      text =
        'Recebemos o pagamento do workshop. A direção confirma a data da turma e envia-lhe a informação no painel.';
    if (ws && p.status === 'expired')
      text =
        'A sessão expirou antes do pagamento. A sua inscrição continua guardada — pode tentar novamente.';
    const b = p.booking || {};
    const canRetry = ['failed', 'expired'].includes(p.status) && b.payment_status !== 'confirmed';
    frame(
      (ws ? '' : progress7(p.status === 'confirmed' ? 7 : 6)) +
        '<section class="vq-status-card vq-status-' +
        tone +
        '">' +
        (tone === 'wait' && !timedOut
          ? '<span class="vq-spinner vq-spinner-lg" aria-hidden="true"></span>'
          : '<span class="vq-status-icon" aria-hidden="true">' + ico + '</span>') +
        '<h1>' +
        esc(title) +
        '</h1><p>' +
        esc(
          timedOut
            ? 'Ainda não recebemos a confirmação da Stripe. Vai receber uma notificação no painel assim que for confirmado.'
            : text,
        ) +
        '</p>' +
        (p.livemode === false
          ? '<p><span class="vq-test-badge">Modo de testes Stripe · sem cobrança real</span></p>'
          : '') +
        '</section><section class="vq-review"><header><h2>' +
        esc(b.category || 'Marcação') +
        '</h2><span class="guest-reference">' +
        esc(b.reference || '') +
        '</span></header>' +
        (b.date
          ? '<p><strong>' +
            esc(prettyDate(b.date)) +
            ' · ' +
            esc(
              ws
                ? '08h–18h' + (b.status === 'Confirmada' ? '' : ' · data por confirmar')
                : b.time || '',
            ) +
            '</strong></p>'
          : '') +
        (b.lines?.length
          ? '<ul class="vq-summary-lines">' +
            b.lines.map((l) => '<li>' + esc(l) + '</li>').join('') +
            '</ul>'
          : '') +
        '<dl class="vq-price"><div><dt>' +
        (ws ? 'Preço do workshop' : 'Total do serviço') +
        '</dt><dd>' +
        money(b.total) +
        '</dd></div>' +
        '<div class="vq-price-now"><dt>' +
        (p.status === 'confirmed' ? 'Pago agora' : 'A pagar agora') +
        '</dt><dd>' +
        money(p.amount) +
        '</dd></div>' +
        (p.remaining_due
          ? '<div class="vq-price-sub"><dt>Restante no dia do serviço</dt><dd>' +
            money(p.remaining_due) +
            '</dd></div>'
          : '') +
        '</dl></section>' +
        '<div class="guest-receipt-actions">' +
        (canRetry
          ? '<button type="button" class="btn primary" data-guest-pay="' +
            payAttr(ws ? 'workshop' : 'booking', b.id) +
            '">Tentar pagar novamente</button>'
          : '') +
        (ws && b.materials_url
          ? '<a class="btn" href="' + esc(b.materials_url) + '">Lista de materiais</a>'
          : '') +
        (tone === 'wait' && timedOut
          ? '<button type="button" class="btn primary" data-guest="check-again">Verificar novamente</button>'
          : '') +
        '<a class="btn' +
        (p.status === 'confirmed' ? ' primary' : '') +
        '" href="/?painel_cliente=1">' +
        (ws ? 'Ver as minhas inscrições' : 'Ver as minhas marcações') +
        '</a><a class="btn" href="/?reservar=1">Voltar ao início</a></div>',
    );
  }
  async function showPaymentResult(params) {
    clearTimeout(pollTimer);
    const outcome = params.get('pagamento');
    if (outcome === 'cancelado') {
      const ws = params.has('workshop');
      const id = Number(params.get(ws ? 'workshop' : 'pedido'));
      frame(
        (ws ? '' : progress7(6)) +
          '<section class="vq-status-card vq-status-warn"><span class="vq-status-icon" aria-hidden="true">×</span><h1>Pagamento cancelado</h1><p>' +
          (ws
            ? 'Não foi cobrado nenhum valor. A sua inscrição ficou guardada; pode pagar quando quiser no seu painel.'
            : 'Não foi cobrado nenhum valor. A sua marcação ficou guardada, mas só fica confirmada depois do pagamento do sinal.') +
          '</p><div class="guest-receipt-actions">' +
          (id
            ? '<button type="button" class="btn primary" data-guest-pay="' +
              payAttr(ws ? 'workshop' : 'booking', id) +
              '">Pagar agora</button>'
            : '') +
          '<a class="btn" href="/?painel_cliente=1">Ver as minhas marcações</a></div></section>',
      );
      return;
    }
    const session = params.get('session_id') || '';
    const started = Date.now();
    let lastKey = '';
    frame(
      progress7(6) +
        '<section class="vq-status-card"><span class="vq-spinner vq-spinner-lg" aria-hidden="true"></span><h1>A confirmar o pagamento…</h1></section>',
    );
    const tick = async () => {
      try {
        const p = await fetchJSON('payments/status?session_id=' + encodeURIComponent(session));
        const waiting = p.status === 'pending';
        const timedOut = waiting && Date.now() - started > 60000;
        const key = p.status + ':' + timedOut;
        if (active && key !== lastKey) paymentResultView(p, timedOut);
        lastKey = key;
        if (waiting && !timedOut && active) pollTimer = setTimeout(tick, 2500);
      } catch (e) {
        if (e.status === 401) {
          frame(
            '<section class="vq-status-card"><h1>Entre para ver o pagamento</h1><p>Por segurança, o estado do pagamento só é mostrado na sua conta.</p><a class="btn primary" href="/entrar?return_to=' +
              encodeURIComponent(location.pathname + location.search) +
              '">Entrar</a></section>',
          );
        } else error(e);
      }
    };
    tick();
  }
  async function api(path, method = 'GET', data) {
    const r = await fetch('/api/public/' + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(data),
    });
    const out = await r.json();
    if (!r.ok) throw Error(out.error || 'Não foi possível concluir.');
    return out;
  }
  const field = (key, label, type = 'text', extra = '') =>
    '<label class="field">' +
    label +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(d[key] || '') +
    '" ' +
    extra +
    '></label>';
  const select = (key, label, values) =>
    '<label class="field">' +
    label +
    '<select name="' +
    key +
    '" ' +
    (['municipality', 'district'].includes(key) ? 'required' : '') +
    '>' +
    values
      .map((v) => {
        const [value, label] = Array.isArray(v) ? v : [v, v];
        return (
          '<option value="' +
          esc(value) +
          '" ' +
          (String(d[key]) === String(value) ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>'
        );
      })
      .join('') +
    '</select></label>';
  const check = (key, label) =>
    '<label class="guest-check"><input type="checkbox" name="' +
    key +
    '" ' +
    (key === 'committed' ? 'required ' : '') +
    (d[key] ? 'checked' : '') +
    '> ' +
    label +
    '</label>';
  const help = () =>
    '<a class="btn guest-help" href="' +
    insta +
    '" target="_blank" rel="noopener">Preciso de ajuda ↗</a>';
  function frame(body) {
    document.body.classList.remove('app-signed-in');
    $('#app').innerHTML =
      '<main id="guest-booking" class="guest-shell"><header class="guest-header"><a href="/?reservar=1" class="guest-brand">VIQUISSIL<small>SERVIÇOS DE BELEZA</small></a><button type="button" class="text-btn" data-guest="access">A minha conta</button></header>' +
      body +
      '<footer class="guest-footer">' +
      help() +
      (kind === 'workshop'
        ? '<a class="guest-materials-link57" href="/?materiais=1">Materiais dos workshops</a>'
        : '') +
      '<span>© Viquissil · Beleza ao domicílio</span></footer></main>';
  }
  const materialsFor57 = (course) =>
    (window.VQMaterials.lists[window.VQMaterials.groupFor(course)] || []).slice();
  const materialsUrl57 = (course) =>
    new URL('/?materiais=' + encodeURIComponent(course), location.origin).href;
  function materialsSection57(course, items = materialsFor57(course)) {
    return (
      '<section class="panel materials-after57"><h2>Materiais para o workshop de ' +
      esc(course) +
      '</h2><p class="materials-required55"><strong>É obrigatório ter e trazer TODOS os materiais. Sem o kit completo, o workshop não se realiza.</strong></p><ul>' +
      items.map((item) => '<li>' + esc(item) + '</li>').join('') +
      '</ul><p class="tiny">Guarda esta lista para preparar o dia do workshop.</p><div class="guest-receipt-actions"><a class="btn" href="' +
      esc(materialsUrl57(course)) +
      '">Consultar esta lista a qualquer momento</a><button type="button" class="btn" data-materials-copy57="' +
      esc(course) +
      '">Copiar link da lista</button><button type="button" class="btn" data-materials-save57="' +
      esc(course) +
      '">Guardar lista de materiais</button></div></section>'
    );
  }
  function showMaterials57(course) {
    const courses = catalogue.workshops,
      selected = window.VQMaterials.groupFor(course) ? course : null;
    frame(
      '<div class="guest-top"><button type="button" class="text-btn" data-guest="home">← Voltar ao início</button></div><h1>Materiais dos workshops</h1><p>Consulta a lista antes e depois da inscrição.</p><nav class="materials-nav57" aria-label="Escolher workshop">' +
        courses
          .map(
            (c) =>
              '<a class="btn ' +
              (selected === c ? 'primary' : '') +
              '" href="' +
              esc(materialsUrl57(c)) +
              '">' +
              esc(c) +
              '</a>',
          )
          .join('') +
        '</nav>' +
        (selected
          ? materialsSection57(selected)
          : courses.map((c) => materialsSection57(c)).join('')),
    );
  }
  function downloadMaterials57(course) {
    const text = [
      'VIQUISSIL · MATERIAIS DO WORKSHOP',
      course,
      'É obrigatório ter e trazer TODOS os materiais. Sem o kit completo, o workshop não se realiza.',
      '',
      ...materialsFor57(course).map((item) => '• ' + item),
      '',
      materialsUrl57(course),
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = 'Viquissil-materiais-' + window.VQMaterials.groupFor(course) + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function policy() {
    return (
      '<p class="guest-policy"><strong>Cancelamento · 24 horas</strong><br>' +
      esc(
        catalogue?.cancellation ||
          'Cancele ou remarque pelo Instagram com pelo menos 24 horas de antecedência. Com menos de 24 horas, o sinal não é devolvido.',
      ) +
      '</p>'
    );
  }
  function error(e) {
    markMissing55();
    const box = $('#guest-error');
    if (box) {
      box.textContent = e.message || e;
      box.focus();
    } else
      frame(
        '<h1>Vamos tentar novamente.</h1><p role="alert">' +
          esc(e.message || e) +
          '</p><button class="btn primary" data-guest="reload">Tentar novamente</button>',
      );
  }
  function markMissing55() {
    const f = $('#guest-form');
    if (!f) return;
    const fb = window.VQFeedback;
    if (!fb) return;
    let first = null;
    const mark = (selector, message) => {
      const el = f.querySelector(selector);
      if (el) {
        fb.mark(el, message);
        first ||= el;
      }
    };
    for (const input of f.querySelectorAll(':invalid')) {
      fb.mark(input, input.validationMessage);
      first ||= input;
    }
    if (step === 1 && Number(d.art || 0) + Number(d.art3d || 0) > 10) {
      mark('[name="art"]', 'Escolhe até 10 unhas no total.');
      mark('[name="art3d"]', 'Escolhe até 10 unhas no total.');
    }
    if (step === 1) {
      if ((kind === 'client' && !d.category_id) || (kind === 'workshop' && !d.course))
        mark('.guest-catalogue', 'Escolhe uma opção.');
      if (kind === 'client' && d.category_id) {
        if (!d.district) mark('[name="district"]', 'Escolhe o distrito.');
        if (d.location_type === 'home' && !d.address?.trim()) mark('[name="address"]', 'Preenche a morada.');
      }
    }
    if (step === 2) {
      if (kind === 'client' && !d.district) mark('[name="district"]', 'Escolhe o distrito.');
      if (kind === 'workshop' && !d.municipality) mark('[name="municipality"]', 'Escolhe o município.');
      if (kind === 'workshop')
        for (const key of ['date2', 'date3'])
          if (d[key] && !window.VQWorkshop.bookable(d[key]))
            mark('[name="' + key + '"]', 'Escolhe sábado ou domingo.');
      if (!d.date || (kind === 'workshop' && !window.VQWorkshop.bookable(d.date)))
        mark('[name="date"]', 'Escolhe uma data válida ao fim de semana.');
      if (kind === 'client') {
        if (!d.time) mark('#guest-slots', 'Escolhe a hora.');
        if (d.location_type === 'home' && !d.address?.trim()) mark('[name="address"]', 'Preenche a morada.');
      } else if (!d.materials_commitment?.committed)
        mark('[name="committed"]', 'Confirma que vais trazer o kit completo.');
    }
    if (step === 3) {
      if (!d.name?.trim()) mark('[name="name"]');
      if (!Number.isInteger(Number(d.age)) || Number(d.age) < 1 || Number(d.age) > 120)
        mark('[name="age"]', 'Indica uma idade válida.');
      if (
        !window.VQPhone.valid(d.phone) ||
        (d.phone_national !== undefined &&
          window.VQPhone.nationalError(d.phone_country || '351', d.phone_national))
      )
        mark('[name="phone_national"]', window.VQPhone.nationalHint(d.phone_country || '351'));
      if (!d.accept && kind !== 'client')
        mark('[name="accept"]', 'Aceita as condições para continuar.');
    }
    if (step === 4 && !d.accept) mark('[name="accept"]', 'Aceita as condições para continuar.');
    if (first) fb.reveal(first);
  }
  function home() {
    kind = '';
    receipt = null;
    frame(
      '<section class="guest-intro"><p class="eyebrow">BELEZA AO DOMICÍLIO</p><h1>Marcações rápidas</h1>' +
      (catalogue.promotion?.active ? '<p class="vq-promo-banner">40% DE DESCONTO NO SERVIÇO BASE ATÉ 31/12 · MATERIAIS E ADICIONAIS À PARTE</p>' : '') + '</section><div class="guest-entry"><button class="guest-entry-card" data-guest="client"><span>01</span><h2>Sou cliente</h2><p>Ver tranças, locs e cabelo natural e preços.</p><b>Escolher serviço →</b></button><button class="guest-entry-card" data-guest="workshop"><span>02</span><h2>Quero um workshop</h2><p>Formações pagas por técnica.</p><b>Entrar e inscrever-me →</b></button><button class="guest-entry-card" data-guest="professional"><span>03</span><h2>Já tenho experiência</h2><p>Quero fazer parte da Viquissil.</p><b>Registo e candidatura →</b></button></div><p class="guest-note">Escolhe o serviço primeiro. Cria a conta no final para acompanhares a marcação.</p>',
    );
  }
  function start(type) {
    kind = type;
    step = 1;
    quote = null;
    slots = [];
    busy = false;
    d = {
      request_id: crypto.randomUUID(),
      professional: new URLSearchParams(location.search).get('profissional') || '',
      category_id: null,
      municipality: '',
      district: '',
      client_instagram: '',
      extras: [],
      time: '',
      date: '',
    };
    render();
  }
  function defaults(id) {
    Object.assign(d, {
      category_id: Number(id),
      action: 'new',
      kind: 'handsGel',
      nailService: 'handsGel',
      nailLength: 0,
      thickness: 0,
      length: 0,
      volume: 0,
      art: 0,
      art3d: 0,
      shape: false,
      finish: 'Verniz gel',
      color: 'Nude',
      extras: [],
      material: Number(id) === 1 ? 'own' : 'brand',
      materialColor: 'Preto',
      hairTechnique: 'braids',
      stretch: false,
      locCount: 'under60',
      hairLength: Number(id) === 7 ? 'shoulder' : 'shoulder',
      locStyle: 'maintenance',
      menLength: 'short',
      menStyle: 'twist',
      cornrowCount: '4-6',
      stylingLength: 'short',
      weaveMaterial: 'own',
      weaveSize: 'short',
      weaveTexture: 'straight',
      weaveColor: 'black',
      weavePart: 'middle',
      weaveLeaveBack: 'no',
      journey_version: 25,
      location_type: d.location_type === 'home' ? 'home' : 'studio',
    });
  }
  // Local, morada e quem prepara o cabelo (todas as opções grátis no lançamento).
  const placeLabel = () => (d.location_type === 'home' ? 'Com deslocação' : 'Sem deslocação');
  function first() {
    const id = Number(d.category_id);
    const place = d.location_type === 'home' ? 'home' : 'studio';
    const option = (value, title) =>
      '<label class="vq-place-option"><input type="radio" name="location_type" value="' +
      value +
      '" ' +
      (place === value ? 'checked' : '') +
      '><span><strong>' +
      esc(title) +
      '</strong>' + (value === 'home' ? '<b class="vq-free-tag">GRÁTIS · 0 €</b>' : '') + '</span></label>';
    return (
      '<fieldset class="vq-place"><legend>Como pretende o atendimento?</legend><div class="vq-place-grid">' +
      option('studio', 'Sem deslocação') +
      option('home', 'Com deslocação') +
      '</div>' +
      '<div class="vq-home-address"><p class="vq-home-title">' +
      (place === 'home'
        ? 'Morada onde será feito o atendimento'
        : 'Distrito do atendimento') +
      '</p><div class="guest-form-grid">' +
      select('district', 'Distrito', [
        ['', 'Escolhe o distrito'],
        ...(catalogue.districts || []),
      ]) +
      (place === 'home' ? field(
        'address',
        'Morada completa',
        'text',
        'required maxlength="500" autocomplete="street-address" placeholder="Rua, número, andar e código postal"',
      ) : '') +
      '</div></div></fieldset>' +
      ([1, 5, 6, 7, 8, 9].includes(id)
        ? '<fieldset class="vq-stretch-choices"><legend>Preparação do cabelo <b class="vq-free-tag">GRÁTIS · 0 €</b></legend>' +
          '<label><input type="radio" name="stretch_choice" value="own" ' + (!d.stretch ? 'checked' : '') + '>Vou esticar o meu cabelo</label>' +
          '<label><input type="radio" name="stretch_choice" value="brand" ' + (d.stretch ? 'checked' : '') + '>Quero que estiquem o meu cabelo</label></fieldset>'
        : '')
    );
  }
  function config() {
    const id = Number(d.category_id),
      P = window.VQPricing.names,
      actions = Object.entries(P.action).filter(([k]) => id !== 3 || k !== 'maintenance');
    let out = '';
    if ([1,7].includes(id) && [1,7].every(key => catalogue.catalog.some(c => c.id === key)))
      out += '<label class="field">Tipo de tranças<select data-braid-type>' +
        [[1,'Tranças soltas ou mistas'],[7,'Corridas / viradas com postiço']].map(([key,label]) =>
          '<option value="' + key + '"' + (id === key ? ' selected' : '') + '>' + label + '</option>').join('') +
        '</select></label>';

    if ([1, 6].includes(id))
      out +=
        select(
          'hairTechnique',
          'Técnica',
          Object.entries({
            braids: 'Trança com postiço',
            cornrowsTwist: 'Corridas / viradas + twist',
            cornrowsBraids: 'Corridas / viradas + trança',
          }),
        ) +
        select(
          'thickness',
          'Grossura',
          P.thickness.map((x, i) => [i, x]),
        ) +
        select(
          'length',
          'Comprimento',
          P.length.map((x, i) => [i, x]),
        );
    if (id === 2)
      out +=
        select('nailService', 'Tipo de serviço', [
          ...Object.entries(P.kind),
          ['remove', 'Remoção total'],
        ]) +
        (d.action !== 'remove'
          ? select(
              'action',
              'Tipo de marcação',
              actions.filter(([value]) => value !== 'remove'),
            )
          : '') +
        (d.action !== 'remove'
          ? select('nailLength', 'Comprimento do alongamento', [
              [0, 'Curto'],
              [1, 'Médio'],
              [2, 'Comprido'],
            ]) +
            select('finish', 'Acabamento', ['Verniz gel', 'Base gel']) +
            select('color', 'Cor', [
              'Nude',
              'Branco leitoso',
              'Branco',
              'Rosa leitoso',
              'Rosa bebé',
              'Rosa forte',
              'Vermelho',
              'Bordeaux',
              'Castanho',
              'Preto',
              'Verde',
              'Azul',
              'Lilás',
              'Prateado',
              'Dourado',
            ]) +
            select(
              'art',
              'Quantas unhas com nail art simples? · <strong class="vq-free-tag">GRÁTIS · 0 €</strong>',
              Array.from({ length: 11 }, (_, i) => [
                i,
                i === 0 ? 'Nenhuma' : i === 1 ? '1 unha' : i + ' unhas',
              ]),
            ) +
            select(
              'art3d',
              'Quantas unhas com nail art elaborada / 3D? · <strong class="vq-free-tag">GRÁTIS · 0 €</strong>',
              Array.from({ length: 11 }, (_, i) => [
                i,
                i === 0 ? 'Nenhuma' : i === 1 ? '1 unha' : i + ' unhas',
              ]),
            ) +
            '<p class="tiny">Escolhe até 10 unhas no total entre os dois tipos de nail art.</p>' +
            (d.kind.endsWith('Gel') ? check('shape', 'Mudança de formato · <strong class="vq-free-tag">GRÁTIS · 0 €</strong>') : '')
          : '');
    if (id === 3)
      out +=
        select('action', 'Tipo de marcação', actions) +
        (d.action !== 'remove'
          ? select(
              'volume',
              'Volume',
              P.volume.map((x, i) => [i, x]),
            )
          : '') +
        '<p class="tiny">Para manutenção de cílios, pede ajuda pelo Instagram para verificarmos a aplicação anterior.</p>';
    if (id === 4)
      out +=
        select('locCount', 'Quantidade de locs', [
          ['under60', 'Menos de 60'],
          ['under120', '60 a 119'],
          ['under200', '120 a 199'],
          ['200plus', '200 ou mais'],
        ]) +
        select('hairLength', 'Comprimento', [
          ['shoulder', 'Até ao ombro'],
          ['back', 'Até às costas'],
          ['pastBack', 'Abaixo das costas'],
        ]) +
        select('locStyle', 'Serviço', [
          ['maintenance', 'Manutenção'],
          ['twist', 'Manutenção + twist'],
          ['barrel', 'Manutenção + barrel'],
          ['frontBarrelTwist', 'Barrel à frente + twist atrás'],
        ]);
    if (id === 5)
      out +=
        select('menLength', 'Comprimento', [
          ['short', 'Até ao ombro'],
          ['long', 'Abaixo do ombro'],
        ]) +
        select('menStyle', 'Penteado', [
          ['twist', 'Twist'],
          ['braids', 'Tranças'],
          ['barrel', 'Barrel twist'],
          ['barrelTwist', 'Barrel + twist'],
          ['cornrowsTwist', 'Corridas + twist'],
          ['cornrowsBraids', 'Corridas + trança'],
          ['cornrows', 'Corridas / viradas'],
        ]) +
        (d.menStyle === 'cornrows'
          ? select('cornrowCount', 'Quantidade de corridas', ['4-6', '8-10', '12-16'])
          : '');
    if (id === 7)
      out +=
        select('cornrowCount', 'Quantidade de tranças', ['4-6', '8-10', '12-14', '16-20']) +
        select('hairLength', 'Comprimento', [
          ['shoulder', 'Ombro'],
          ['back', 'Costas'],
          ['waist', 'Cintura'],
          ['bottom', 'Rabo'],
        ]);
    if (id === 8)
      out += select('stylingLength', 'Comprimento', [
        ['short', 'Até ao ombro'],
        ['long', 'Abaixo do ombro'],
      ]);
    if ([1, 6, 7].includes(id))
      out +=
        '<fieldset class="guest-extras"><legend>Extras opcionais</legend>' +
        Object.entries(P.extra)
          .map(
            ([v, l]) =>
              '<label class="guest-check"><input type="checkbox" name="extras" value="' +
              v +
              '" ' +
              (d.extras.includes(v) ? 'checked' : '') +
              '> ' +
              l +
              ' · <strong class="vq-free-tag">GRÁTIS · 0 €</strong>' +
              '</label>',
          )
          .join('') +
        '</fieldset>';
    if ([1, 6, 7, 8].includes(id))
      out +=
        select('material', 'Material', [
          ['own', 'Trago o meu material'],
          ['brand', 'Material Viquissil'],
        ]) +
        (d.material === 'brand' && [1, 6, 7].includes(id)
          ? select('materialColor', 'Cor do postiço', [
              'Preto',
              'Castanho escuro',
              'Caramelo',
              'Loiro',
            ])
          : '');
    if ([1, 6, 7].includes(id) && d.material === 'brand' && d.extras.includes('curls'))
      out += '<p class="tiny">Material de cachos Viquissil: +6 €. <strong class="vq-free-tag">Aplicação GRÁTIS.</strong></p>';
    if (id === 9)
      out +=
        select('weaveMaterial', 'Material da tissagem', [
          ['own', 'Trago o meu material · aplicação 40 €'],
          ['brand', 'Material Viquissil · total 70 €'],
        ]) +
        (d.weaveMaterial === 'brand'
          ? select('weaveSize', 'Tamanho', [
              ['short', 'Curto'],
              ['medium', 'Médio'],
              ['long', 'Comprido'],
            ]) +
            select('weaveTexture', 'Textura', [
              ['straight', 'Liso'],
              ['curly', 'Cacheado'],
            ]) +
            select('weaveColor', 'Cor', [
              ['black', 'Preto'],
              ['darkBrown', 'Castanho escuro'],
              ['darkRed', 'Vermelho escuro'],
              ['caramel', 'Caramelo'],
            ]) +
            select('weavePart', 'Risco', [
              ['middle', 'Meio'],
              ['side', 'Lado'],
            ]) +
            select('weaveLeaveBack', 'Deixar cabelo atrás', [
              ['no', 'Não'],
              ['yes', 'Sim'],
            ])
          : '');
    return first() + '<div class="guest-form-grid">' + out + '</div>';
  }
  function summary() {
    const q = quote;
    if (!q) return '<p>A calcular o preço…</p>';
    return (
      '<section class="guest-total"><span>TOTAL</span><strong>' +
      money(q.total) +
      '</strong>' +
      (q.discount_total ? '<del class="vq-old-price">' + money(q.original_total) + '</del>' : '') +
      (q.minutes
        ? '<small>' +
          Math.floor(q.minutes / 60) +
          'h' +
          (q.minutes % 60 ? String(q.minutes % 60).padStart(2, '0') : '') +
          '</small>'
        : '') +
      '</section>' +
      (q.discount_total
        ? '<p class="tiny">40% de desconto só no serviço base. Poupas <strong>' +
          money(q.discount_total) +
          '</strong> nesta marcação.</p>'
        : '')
    );
  }
  function collect(form) {
    if (!form) return;
    const fd = new FormData(form);
    for (const [k, v] of fd) {
      if (!['extras', 'materials', 'accept', 'shape', 'stretch'].includes(k)) d[k] = v;
    }
    if (step === 1 && kind === 'client') {
      if (Number(d.category_id) === 2 && fd.has('nailService')) {
        if (d.nailService === 'remove') {
          d.action = 'remove';
          d.art = 0;
          d.art3d = 0;
          d.shape = false;
        } else {
          d.kind = d.nailService;
          if (d.action === 'remove') d.action = 'new';
        }
      }
      d.extras = fd.getAll('extras');
      d.shape = fd.has('shape');
      d.stretch = fd.get('stretch_choice') === 'brand';
      d.location_type = d.location_type === 'home' ? 'home' : 'studio';
      if (d.location_type === 'studio') delete d.address;
      if (!String(d.kind).endsWith('Gel')) d.shape = false;
    }
    if (step === 2 && kind === 'workshop') {
      const key = window.VQMaterials.groupFor(d.course);
      d.materials_commitment = {
        version: window.VQMaterials.version,
        committed: fd.has('committed'),
        groups: { [key]: fd.getAll('materials').map(Number) },
      };
    }
    if (step === 3 || step === 4) {
      d.accept = fd.has('accept');
      const input = form.querySelector?.('[name=phone_national]');
      if (input) {
        const code = form.querySelector('[name=phone_country]').value;
        d.phone_country = code;
        d.phone_national = input.value.replace(/\s/g, '');
        d.phone = window.VQPhone.join(code, d.phone_national);
      }
    }
  }
  async function loadQuote() {
    if (!d.category_id) return;
    const serial = ++quoteSerial;
    quote = null;
    const el = $('#guest-total');
    if (el) el.innerHTML = summary();
    try {
      const q = await api('quote', 'POST', { ...d, phone: undefined });
      if (serial !== quoteSerial || !active) return;
      quote = q;
      if (el?.isConnected) el.innerHTML = summary();
      updateSummary();
      const next = $('#guest-next');
      if (next) next.disabled = false;
    } catch (e) {
      if (serial === quoteSerial) {
        error(e);
        const next = $('#guest-next');
        if (next) next.disabled = true;
      }
    }
  }
  async function loadSlots(preserveTime = false) {
    const serial = ++slotSerial,
      previous = preserveTime ? d.time : '';
    slots = [];
    d.time = '';
    d.slot_professional_id = null;
    const out = $('#guest-slots');
    if (!out) return;
    if (!d.date) {
      out.innerHTML = '<p>Escolhe o dia.</p>';
      return;
    }
    if (!d.district) {
      slots = Array.from({ length: 13 }, (_, i) => ({
        time: String(i + 8).padStart(2, '0') + ':00',
        professional_id: null,
      }));
      out.innerHTML =
        '<div class="guest-times">' +
        slots
          .map(
            (s, i) =>
              '<button type="button" data-guest-slot="' +
              i +
              '" aria-pressed="' +
              (s.time === previous) +
              '">' +
              s.time +
              '</button>',
          )
          .join('') +
        '</div><p class="tiny">O horário será verificado quando escolheres o distrito.</p>';
      d.time = slots.some((s) => s.time === previous) ? previous : '';
      return;
    }
    out.innerHTML = '<p>A consultar horários…</p>';
    try {
      const result = await api('slots', 'POST', { ...d, phone: undefined });
      if (serial !== slotSerial || !active || step !== 2) return;
      slots = result.slots;
      const selected = slots.find((s) => s.time === previous);
      d.time = selected?.time || '';
      d.slot_professional_id = selected?.professional_id || null;
      out.innerHTML =
        '<div class="guest-times">' +
        slots
          .map(
            (s, i) =>
              '<button type="button" data-guest-slot="' +
              i +
              '" aria-pressed="' +
              (s.time === d.time) +
              '">' +
              esc(s.time) +
              '</button>',
          )
          .join('') +
        '</div>' +
        (result.manual_confirmation
          ? '<p class="notice">Horários pretendidos · sujeitos à confirmação da direção, após verificar profissionais disponíveis neste distrito.</p>' : '') +
        (!slots.length
          ? '<p>Sem horários para este dia. Escolhe outra data.</p>'
          : previous && !selected
            ? '<p role="alert">Esse horário não está disponível neste distrito. Escolhe outro.</p>'
            : '');
    } catch (e) {
      if (serial === slotSerial) error(e);
    }
  }
  function workshopMaterials() {
    const key = window.VQMaterials.groupFor(d.course),
      list = window.VQMaterials.lists[key] || [],
      selected = d.materials_commitment?.groups?.[key] || [];
    return (
      '<details class="guest-materials" open><summary>Material obrigatório · ' +
      list.length +
      ' itens</summary><p class="materials-required55"><strong>É obrigatório ter e trazer TODOS os materiais desta lista. Sem o kit completo, o workshop não se realiza.</strong></p><button type="button" class="btn" data-guest="materials-all"><strong>Selecionar todos os materiais</strong></button>' +
      list
        .map(
          (x, i) =>
            '<label class="guest-check"><input type="checkbox" name="materials" required value="' +
            i +
            '" ' +
            (selected.includes(i) ? 'checked' : '') +
            '> ' +
            esc(x) +
            '</label>',
        )
        .join('') +
      check('committed', 'Comprometo-me a trazer todo o material.') +
      '</details>'
    );
  }
  function workshopDate66(name, label, required = false) {
    const available = catalogue.workshop_availability;
    if (!available)
      return field(
        name,
        label,
        'date',
        (required ? 'required ' : '') + 'min="' + today() + '" max="2026-11-30"',
      );
    return (
      '<label class="field">' +
      label +
      '<select name="' +
      name +
      '" ' +
      (required ? 'required' : '') +
      '><option value="">' +
      (required ? 'Escolhe uma data com vagas' : 'Sem preferência adicional') +
      '</option>' +
      available
        .map(
          (r) =>
            '<option value="' +
            r.date +
            '" ' +
            (r.full ? 'disabled ' : '') +
            (d[name] === r.date && !r.full ? 'selected' : '') +
            '>' +
            r.date.split('-').reverse().join('/') +
            ' · ' +
            (r.full ? 'LOTADO' : r.remaining + ' vaga(s) restantes') +
            '</option>',
        )
        .join('') +
      '</select></label>'
    );
  }
  function phoneFields82() {
    const p = window.VQPhone.split(d.phone || ''),
      code = d.phone_country || p.code || '351',
      national = d.phone_national ?? p.national ?? '';
    return (
      '<div class="guest-phone82"><label class="field">País / indicativo<select name="phone_country" autocomplete="tel-country-code">' +
      window.VQPhone.countries
        .map(
          ([c, n]) =>
            '<option value="' +
            c +
            '" ' +
            (c === code ? 'selected' : '') +
            '>' +
            esc(n) +
            ' (+' +
            c +
            ')</option>',
        )
        .join('') +
      '</select></label><label class="field">Telemóvel<input name="phone_national" type="tel" inputmode="numeric" autocomplete="tel-national" required pattern="[0-9]+" value="' +
      esc(national) +
      '" aria-describedby="phone-hint82"></label><p id="phone-hint82" class="tiny" hidden>' +
      esc(window.VQPhone.nationalHint(code)) +
      '</p><input name="phone" type="hidden" value="' +
      esc(d.phone || '') +
      '"></div>'
    );
  }
  function updatePhone82() {
    const input = $('[name=phone_national]'),
      select = $('[name=phone_country]');
    if (!input || !select) return;
    input.value = input.value.replace(/\s/g, '');
    const code = select.value,
      message = window.VQPhone.nationalError(code, input.value),
      range = window.VQPhone.nationalLengths[code] || [7, 12];
    input.minLength = range[0];
    input.maxLength = 15;
    input.setAttribute('title', window.VQPhone.nationalHint(code));
    input.setCustomValidity(input.value ? message : '');
    const hint = $('#phone-hint82');
    if (hint) {
      hint.textContent = window.VQPhone.nationalHint(code);
      hint.hidden = !input.value || !message;
    }
    const hidden = $('input[name=phone]');
    if (hidden) hidden.value = window.VQPhone.join(code, input.value);
    window.VQFeedback?.clear(input);
    if (input.value && message) window.VQFeedback?.mark(input, message);
  }
  window.addEventListener(
    'invalid',
    (e) => {
      if (!active || e.target.name !== 'phone_national') return;
      const hint = $('#phone-hint82'),
        input = e.target,
        code = $('[name=phone_country]')?.value || '351';
      input.setCustomValidity(window.VQPhone.nationalHint(code));
      if (hint) {
        hint.textContent = window.VQPhone.nationalHint(code);
        hint.hidden = false;
      }
      window.VQFeedback?.mark(input, window.VQPhone.nationalHint(code));
    },
    true,
  );
  window.addEventListener(
    'input',
    (e) => {
      if (active && e.target.closest?.('#guest-form') && e.target.name === 'phone_national')
        updatePhone82();
    },
    true,
  );
  window.addEventListener(
    'change',
    (e) => {
      if (
        active &&
        e.target.closest?.('#guest-form') &&
        ['phone_country', 'phone_national'].includes(e.target.name)
      )
        updatePhone82();
    },
    true,
  );
  function render(keepScroll = false) {
    const scrollY = window.scrollY || 0;
    const titles =
      kind === 'workshop'
        ? ['Técnica', 'Dia e material', 'Os Seus Dados']
        : ['Serviço', 'Dia e local', 'Os Seus Dados'];
    let body = '';
    if (step === 1 && kind === 'client')
      body =
        (d.category_id ? '<h1>Personaliza o serviço</h1>' : '<h1>Escolhe o serviço</h1>') +
        (catalogue.promotion?.active
          ? '<p class="tiny"><strong>40% de desconto no serviço base até 31 de dezembro.</strong> Material, adicionais, esticar cabelo e deslocação mantêm o preço normal.</p>'
          : '') +
        (catalogue.professional
          ? '<p>Reserva com <strong>' + esc(catalogue.professional.name) + '</strong>.</p>'
          : '') +
        (!d.category_id
          ? '<div class="guest-catalogue">' +
            catalogue.catalog.filter(c => c.id !== 7 || !catalogue.catalog.some(other => other.id === 1))
              .map(
                (c) =>
                  '<button type="button" class="guest-service" data-guest-category="' +
                  c.id +
                  '"><span><strong>' +
                  esc(c.name) +
                  '</strong></span><span>' +
                  (c.base_price === null
                    ? 'Escolher →'
                    : 'desde <b>' + money(c.base_price) + '</b>' +
                      (catalogue.promotion?.active && c.base_price_original > c.base_price
                        ? ' <s>' + money(c.base_price_original) + '</s>'
                        : '')) +
                  '</span></button>',
              )
              .join('') +
            '</div>'
          : config() + '<div id="guest-total">' + summary() + '</div>');
    if (step === 1 && kind === 'workshop')
      body =
        '<h1>O que queres aprender?</h1><p class="guest-workshop-price91">' +
        money(catalogue.workshop_price) +
        ' por workshop</p><div class="guest-catalogue">' +
        catalogue.workshops
          .map(
            (c) =>
              '<button type="button" class="guest-service ' +
              (d.course === c ? 'selected' : '') +
              '" data-guest-course="' +
              esc(c) +
              '"><strong>' +
              esc(c) +
              '</strong></button>',
          )
          .join('') +
        '</div><p class="guest-note"><strong>Apenas uma técnica por pessoa.</strong> Escolhe com responsabilidade.</p>' +
        (catalogue.workshop_price === 0
          ? '<p class="tiny">Uma técnica gratuita para inscrições até 10/11/2026. Preço habitual: ' +
            money(catalogue.workshop_list_price) +
            '.</p>'
          : '');
    if (step === 2)
      body =
        '<h1>Dia e local</h1>' +
        (kind === 'workshop'
          ? workshopDate66('date', '1.ª opção · sábado ou domingo', true) +
            workshopDate66('date2', '2.ª opção (opcional)') +
            workshopDate66('date3', '3.ª opção (opcional)') +
            '<p><strong>08h–18h · presencial</strong><br>Indica as datas por ordem de preferência. Mínimo de 2 alunas · máximo de 5 por dia. Workshops pagos, apenas em novembro de 2026.</p>' +
            select('municipality', 'Município', [
              ['', 'Escolhe o município'],
              ...catalogue.municipalities,
            ]) +
            workshopMaterials()
          : field('date', 'Dia', 'date', 'required min="' + today() + '"') +
            '<h2>Hora</h2><div id="guest-slots"></div>' +
            '<input type="hidden" name="district" value="' +
            esc(d.district || '') +
            '"><div class="vq-place-info"><strong>📍 ' +
            placeLabel() +
            ' · ' +
            esc(d.district || '') +
            '</strong><span>' +
            esc(d.address || '') +
            '</span><button type="button" class="text-btn" data-guest-edit="1">Alterar</button></div>');
    if (step === 3 && kind === 'client')
      body =
        '<h1>Os seus dados</h1><p class="guest-lead">Usamos estes dados apenas para esta marcação.</p><div class="guest-form-grid">' +
        field('name', 'Nome completo', 'text', 'required maxlength="200" autocomplete="name"') +
        field('age', 'Idade', 'number', 'required min="1" max="120" step="1"') +
        phoneFields82() +
        field('client_instagram', 'Instagram (opcional)', 'text', 'maxlength="31" pattern="@?[A-Za-z0-9._]{1,30}" placeholder="@oseuinstagram" autocomplete="off"') +
        '</div><label class="field">Observações (opcional)<textarea name="notes" maxlength="2000" placeholder="Alguma informação útil para a profissional?">' +
        esc(d.notes || '') +
        '</textarea></label>';
    else if (step === 4 && kind === 'client') body = reviewBody();
    else if (step === 3)
      body =
        '<h1>Os Seus Dados</h1><section class="guest-review"><h2>' +
        esc(
          kind === 'workshop'
            ? d.course
            : catalogue.catalog.find((c) => c.id === Number(d.category_id))?.name,
        ) +
        '</h2><p class="guest-date">' +
        esc(d.date.split('-').reverse().join('/')) +
        ' · ' +
        (kind === 'workshop' ? '08h–18h' : esc(d.time)) +
        '</p><p>' +
        esc(d.municipality) +
        '</p>' +
        summary() +
        (kind === 'client'
          ? '<div class="guest-pay"><span>Sinal · 10% do serviço + material</span><b>' +
            money(quote.upfront_total) +
            '</b><span>Restante no dia do serviço</span><b>' +
            money(quote.remaining_due) +
            '</b></div>'
          : Number(quote?.total) > 0
            ? '<div class="guest-pay"><span>Pagamento do workshop · valor total</span><b>' +
              money(quote.total) +
              '</b></div>' +
              (payCfg.enabled
                ? '<div class="vq-stripe"><span class="vq-stripe-logo" aria-hidden="true">stripe</span><p>Depois de enviar, é redirecionada para a página segura da Stripe. Os dados do cartão nunca passam pelo site da Viquissil.' +
                  (payCfg.mode === 'test'
                    ? ' <span class="vq-test-badge">Modo de testes</span>'
                    : '') +
                  '</p></div>'
                : '')
            : '') +
        '</section><div class="guest-form-grid">' +
        field('name', 'Nome completo', 'text', 'required maxlength="200" autocomplete="name"') +
        field('age', 'Idade', 'number', 'required min="1" max="120" step="1"') +
        phoneFields82() +
        '</div><label class="field">Observações (opcional)<textarea name="notes" maxlength="2000">' +
        esc(d.notes || '') +
        '</textarea></label><label class="guest-check"><input type="checkbox" name="accept" required ' +
        (d.accept ? 'checked' : '') +
        '> Li e aceito a política de cancelamento de 24 horas e autorizo o contacto sobre este pedido.</label>';
    if (kind === 'client') {
      const last = step === 4;
      frame(
        '<div class="guest-top"><button type="button" class="text-btn" data-guest="back">← Voltar</button></div>' +
          progress7() +
          '<div class="vq-booking-layout' +
          (last ? ' vq-single' : '') +
          '"><form id="guest-form" class="vq-booking-form" novalidate>' +
          body +
          '<p id="guest-error" class="form-error" tabindex="-1" role="alert"></p><button id="guest-next" class="btn primary guest-next' +
          (last ? ' vq-pay-btn' : '') +
          '" type="submit">' +
          (last
            ? payCfg.enabled
              ? '🔒 Continuar para pagamento · ' + money(quote?.upfront_total)
              : 'Enviar pedido'
            : step === 3
              ? 'Rever pedido'
              : 'Continuar') +
          ' →</button></form>' +
          (last ? '' : summaryPanel()) +
          '</div>' +
          policy(),
      );
      if (step === 2) loadSlots(true);
      if (step === 3) updatePhone82();
      window.scrollTo?.(0, keepScroll ? scrollY : 0);
      return;
    }
    frame(
      '<div class="guest-top"><button type="button" class="text-btn" data-guest="back">← Voltar</button></div><ol class="guest-progress">' +
        titles
          .map(
            (t, i) =>
              '<li class="' +
              (i < step ? 'done' : '') +
              '" ' +
              (i + 1 === step ? 'aria-current="step"' : '') +
              '><span>' +
              (i + 1) +
              '</span>' +
              t +
              '</li>',
          )
          .join('') +
        '</ol><form id="guest-form">' +
        body +
        '<p id="guest-error" class="form-error" tabindex="-1" role="alert"></p><button id="guest-next" class="btn primary guest-next" type="submit" ' +
        '' +
        '>' +
        (step === 3
          ? payCfg.enabled && Number(quote?.total) > 0
            ? '🔒 Inscrever e pagar · ' + money(quote.total)
            : 'Enviar pedido'
          : 'Continuar') +
        ' →</button></form>' +
        policy(),
    );
    if (step === 2 && kind === 'client') loadSlots(true);
    if (step === 3) updatePhone82();
    window.scrollTo?.(0, keepScroll ? scrollY : 0);
  }
  function receiptText() {
    const r = receipt;
    return (
      r.name +
      ' · Pedido nº ' +
      r.reference +
      (r.client_instagram ? ' · Instagram: ' + r.client_instagram : '') +
      ' · Valor a pagar: ' +
      money(r.upfront_total) +
      '. Vou enviar o comprovativo de pagamento.'
    );
  }
  function showReceipt() {
    const r = receipt;
    frame(
      '<section class="guest-success"><div class="guest-review"><h1>' +
        esc(r.name) +
        '</h1><p class="guest-reference">Pedido nº ' +
        esc(r.reference) +
        '</p><p>Valor a pagar: <strong>' +
        money(r.upfront_total) +
        '</strong></p>' +
        (r.iban
          ? '<div class="guest-bank89"><p>IBAN</p><strong>' +
            esc(
              r.iban
                .replace(/\s/g, '')
                .replace(/(.{4})/g, '$1 ')
                .trim(),
            ) +
            '</strong>' +
            (r.payment_name ? '<p>' + esc(r.payment_name) + '</p>' : '') +
            '</div>'
          : '') +
        '</div><p>Envia o comprovativo de pagamento pelo Instagram.</p>' +
        (r.kind === 'workshop'
          ? materialsSection57(r.course, r.materials || materialsFor57(r.course))
          : '') +
        '<div class="guest-receipt-actions"><button type="button" class="btn" data-guest="copy">Copiar</button><a class="btn primary" target="_blank" rel="noopener" data-instagram-dm84 href="https://ig.me/m/viquissil">Enviar mensagem no Instagram</a><a class="btn" href="/?painel_cliente=1">Ir para o painel de cliente</a><a class="btn" href="/?reservar=1">Voltar ao painel principal</a></div></section>',
    );
  }
  async function submit(form) {
    collect(form);
    if (step === 1) {
      if (kind === 'client' && !quote) throw Error('Escolhe o serviço e aguarda o preço.');
      if (kind === 'client' && (!d.district || (d.location_type === 'home' && !d.address?.trim())))
        throw Error('Escolhe o distrito e, para atendimento ao domicílio, indica a morada.');
      if (kind === 'workshop') {
        if (!d.course) throw Error('Escolhe uma técnica.');
        catalogue = await api('catalogue');
        quote = { total: catalogue.workshop_price, minutes: 600 };
      }
      step = 2;
      render();
      return;
    }
    if (step === 2) {
      if (!d.date || (kind === 'client' ? !d.district : !d.municipality))
        throw Error(kind === 'client' ? 'Escolhe o distrito e a data.' : 'Escolhe o município e a data.');
      if (kind === 'client' && (!d.time || (d.location_type === 'home' && !d.address?.trim())))
        throw Error('Escolhe a hora e indica a morada.');
      if (kind === 'workshop') {
        catalogue = await api('catalogue');
        if (
          [d.date, d.date2, d.date3]
            .filter(Boolean)
            .some((date) => catalogue.workshop_availability?.some((r) => r.date === date && r.full))
        ) {
          render();
          throw Error('Uma das datas está lotada. Escolhe outra data com vagas.');
        }
        if (
          [d.date, d.date2, d.date3]
            .filter(Boolean)
            .some((date) => !window.VQWorkshop.bookable(date))
        )
          throw Error('Escolhe sábados ou domingos de novembro de 2026.');
        window.VQMaterials.validate([d.course], d.materials_commitment);
      }
      step = 3;
      render();
      return;
    }
    if (step === 3 || kind === 'workshop') {
      if (
        d.phone_national !== undefined &&
        window.VQPhone.nationalError(d.phone_country || '351', d.phone_national)
      )
        throw Error(window.VQPhone.nationalHint(d.phone_country || '351'));
      if (
        !String(d.name || '').trim() ||
        !Number.isInteger(Number(d.age)) ||
        Number(d.age) < 1 ||
        Number(d.age) > 120 ||
        !window.VQPhone.valid(d.phone)
      )
        throw Error('Preenche os campos assinalados a vermelho.');
    }
    if (kind === 'client' && step === 3) {
      step = 4;
      render();
      return;
    }
    if (!d.accept) throw Error('Aceita a política de cancelamento.');
    if (kind === 'client' && !callbacks.clientAuthenticated) {
      try {
        sessionStorage.setItem(
          'vq-final-booking63',
          JSON.stringify({ saved: Date.now(), draft: d, quote }),
        );
      } catch {
        throw Error(
          'Não foi possível guardar as escolhas. Ativa o armazenamento do navegador para continuar.',
        );
      }
      frame(
        progress7(5) +
          '<section class="guest-auth84 vq-status-card"><h1>Falta só a tua conta.</h1><p>O serviço e os teus dados estão guardados. Entra ou cria a conta para pagar o sinal e acompanhar a marcação.</p><div class="guest-receipt-actions"><button type="button" class="btn primary" data-guest="client-login">Entrar ou criar conta</button><button type="button" class="btn" data-guest="final-back">← Voltar ao pedido</button></div></section>',
      );
      return;
    }
    busy = true;
    $('#guest-next').disabled = true;
    try {
      receipt = await api(kind === 'workshop' ? 'workshops' : 'bookings', 'POST', d);
      try {
        sessionStorage.removeItem('vq-final-booking63');
      } catch {}
      if (kind === 'client' && payCfg.enabled && receipt.status === 'awaiting_payment') {
        busy = false;
        await payNow('booking:' + receipt.id);
        return;
      }
      if (kind === 'workshop' && payCfg.enabled && Number(receipt.total) > 0) {
        busy = false;
        await payNow('workshop:' + receipt.id);
        return;
      }
      showReceipt();
    } catch (err) {
      if (kind === 'workshop' && /lotado|cinco formandas/i.test(err.message)) {
        catalogue = await api('catalogue');
        step = 2;
        render();
      }
      throw err;
    } finally {
      busy = false;
      if ($('#guest-next')) $('#guest-next').disabled = false;
    }
  }
  window.addEventListener(
    'click',
    (e) => {
      if (!active || !e.target.closest?.('#guest-booking')) return;
      const dm = e.target.closest('[data-instagram-dm84]');
      if (dm) {
        if (receipt && navigator.clipboard?.writeText)
          navigator.clipboard
            .writeText(receiptText())
            .then(() => {
              const copy = $('[data-guest=copy]');
              if (copy) copy.textContent = '✓ Copiado';
            })
            .catch(() => {});
        return;
      }
      const b = e.target.closest('button');
      if (!b || b.id === 'guest-next') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busy) return;
      if (b.hasAttribute('data-remove-photo')) {
        collect($('#guest-form'));
        d.referenceFiles.splice(Number(b.dataset.removePhoto),1);
        render();
        return;
      }
      if (b.dataset.materialsCopy57) {
        navigator.clipboard
          .writeText(materialsUrl57(b.dataset.materialsCopy57))
          .then(() => {
            b.textContent = '✓ Link copiado';
          })
          .catch(() => error('Não foi possível copiar. Usa Guardar lista de materiais.'));
        return;
      }
      if (b.dataset.materialsSave57) {
        downloadMaterials57(b.dataset.materialsSave57);
        return;
      }
      if (b.dataset.guestPay) {
        payNow(b.dataset.guestPay);
        return;
      }
      if (b.dataset.guestEdit) {
        collect($('#guest-form'));
        step = Number(b.dataset.guestEdit);
        render();
        if (step === 1) loadQuote();
        return;
      }
      const action = b.dataset.guest;
      if (action === 'check-again') {
        showPaymentResult(new URLSearchParams(location.search));
        return;
      }
      if (action === 'client-login') {
        callbacks.clientSignIn?.();
        return;
      }
      if (action === 'final-back') {
        step = kind === 'client' ? 4 : 3;
        render();
        return;
      }
      if (action === 'materials-all') {
        const form = $('#guest-form');
        collect(form);
        form.querySelectorAll('[name="materials"]').forEach((input) => {
          input.checked = true;
          window.VQFeedback?.clear(input);
        });
        collect(form);
        b.textContent = '✓ Todos os materiais selecionados';
        return;
      }

      if (action === 'access' || action === 'professional') {
        active = false;
        callbacks[action]?.();
        return;
      }
      if (action === 'workshop' && !callbacks.workshopAuthenticated) {
        callbacks.workshopSignIn?.();
        return;
      }
      if (action === 'client' || action === 'workshop') {
        start(action);
        return;
      }
      if (action === 'home') {
        home();
        return;
      }
      if (action === 'reload') {
        open(callbacks);
        return;
      }
      if (action === 'back') {
        collect($('#guest-form'));
        if (step > 1) {
          step--;
          render();
        } else if (kind === 'client' && d.category_id) {
          d.category_id = null;
          quote = null;
          render();
        } else home();
        return;
      }
      if (b.dataset.guestCategory) {
        defaults(b.dataset.guestCategory);
        render();
        loadQuote();
        return;
      }
      if (b.dataset.guestCourse) {
        d.course = b.dataset.guestCourse;
        render();
        return;
      }
      if (b.dataset.guestSlot !== undefined) {
        const s = slots[Number(b.dataset.guestSlot)];
        d.time = s.time;
        d.slot_professional_id = s.professional_id;
        document
          .querySelectorAll('[data-guest-slot]')
          .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        updateSummary();
        return;
      }
      if (action === 'copy')
        navigator.clipboard
          .writeText(receiptText())
          .then(() => {
            b.textContent = '✓ Copiado';
          })
          .catch(() => error('Não foi possível copiar. Tenta novamente.'));
    },
    true,
  );
  window.addEventListener(
    'change',
    (e) => {
      if (!active || !e.target.closest?.('#guest-form')) return;
      e.stopImmediatePropagation();
      if (e.target.matches('[data-braid-type]')) {
        defaults(e.target.value);
        render();
        loadQuote();
        return;
      }
      if (e.target.matches('[data-reference-photos]')) {
        uploadReferences(e.target).catch(error);
        return;
      }
      collect(e.target.form);
      // Typing the address must not redraw the form (it would swallow the next click).
      if (step === 1 && kind === 'client' && e.target.name === 'address') return;
      if (step === 1 && kind === 'client') {
        render(true);
        loadQuote();
      } else if (
        step === 2 &&
        kind === 'client' &&
        ['date', 'municipality'].includes(e.target.name)
      ) {
        loadSlots(e.target.name === 'municipality');
        updateSummary();
      }
    },
    true,
  );
  window.addEventListener(
    'submit',
    (e) => {
      if (!active || e.target.id !== 'guest-form') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busy) return;
      submit(e.target).catch(error);
    },
    true,
  );
  async function open(options = {}) {
    callbacks = options;
    active = true;
    frame('<h1>Marcações rápidas</h1><p>A abrir os serviços…</p>');
    try {
      const id = new URLSearchParams(location.search).get('profissional');
      const [cat, cfg] = await Promise.all([
        api('catalogue' + (id ? '?professional=' + encodeURIComponent(id) : '')),
        fetchJSON('payments/config').catch(() => ({ enabled: false })),
      ]);
      catalogue = cat;
      payCfg = cfg;
      const params = new URLSearchParams(location.search);
      if (params.has('pagamento')) {
        showPaymentResult(params);
        return;
      }
      const materials = new URLSearchParams(location.search).get('materiais');
      if (new URLSearchParams(location.search).has('finalizar_reserva')) {
        let saved;
        try {
          saved = JSON.parse(sessionStorage.getItem('vq-final-booking63') || 'null');
        } catch {}
        if (saved?.draft && Date.now() - saved.saved < 3600000) {
          kind = 'client';
          d = saved.draft;
          quote = saved.quote;
          step = 4;
          render();
        } else home();
      } else if (materials) showMaterials57(materials);
      else if (
        new URLSearchParams(location.search).has('inscrever_workshop') &&
        callbacks.workshopAuthenticated
      )
        start('workshop');
      else if (id || new URLSearchParams(location.search).has('marcar_trancas')) start('client');
      else home();
    } catch (e) {
      error(e);
    }
  }
  window.VQGuest = {
    open,
    close: () => {
      active = false;
    },
    isActive: () => active,
  };
})();
