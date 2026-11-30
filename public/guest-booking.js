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
    'Finalizar',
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
  // Keep unauthenticated reference photos in this browser until the account is authenticated.
  // IndexedDB stores the files, not the payment draft JSON; uploads still require a valid session.
  async function referenceStore(mode, operation) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('vq-reference-drafts', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts', {keyPath: 'id'});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(Error('Não foi possível guardar as fotografias neste dispositivo.'));
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', mode);
        const store = tx.objectStore('drafts');
        let value;
        tx.oncomplete = () => resolve(value);
        tx.onabort = tx.onerror = () => reject(Error('Não foi possível guardar ou recuperar as fotografias.'));
        operation(store, v => { value = v; });
      });
    } finally { db.close(); }
  }
  function savedReferences(id) {
    return referenceStore('readonly', (store, done) => {
      const r = store.get(id);
      r.onsuccess = () => done(r.result?.expires > Date.now() ? r.result.files : []);
    });
  }
  function saveReferences(id, files) {
    return referenceStore('readwrite', (store) => {
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) {
          if (files.length) store.put({id, files, expires: Date.now() + 3600000});
          else store.delete(id);
          return;
        }
        if (row.value.expires <= Date.now()) row.delete();
        row.continue();
      };
    });
  }
  async function uploadReferenceFile(file) {
    const response = await fetch('/api/uploads', {method:'POST', body:file});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Não foi possível enviar a fotografia.');
    return {name:file.name, type:file.type, url:data.url};
  }
  async function uploadReferences(input) {
    const files = Array.from(input.files);
    if (!files.length) return;
    const refs = d.referenceFiles ||= [];
    const pending = d.pendingReferences ||= [];
    if (refs.length + pending.length + files.length > 30 || files.some(f => f.size > 3000000 || !['image/jpeg','image/png','image/webp'].includes(f.type))) {
      input.value = '';
      throw Error('Escolhe até 30 fotografias em JPEG, PNG ou WebP, com até 3 MB cada.');
    }
    remember(input.form);
    busy = true;
    input.disabled = true;
    $('#guest-next').disabled = true;
    try {
      if (callbacks.clientAuthenticated) {
        for (const file of files) refs.push(await uploadReferenceFile(file));
      } else {
        const stored = await savedReferences(d.request_id);
        if (pending.some(p => !stored.some(f => f.id === p.id)))
          throw Error('As fotografias anteriores expiraram. Remove-as e volta a escolhê-las.');
        const added = files.map(file => ({id:crypto.randomUUID(), file}));
        await saveReferences(d.request_id, [...stored, ...added]);
        pending.push(...added.map(({id,file}) => ({id,name:file.name})));
      }
    } finally {
      busy = false;
      render(true);
    }
  }
  async function finishReferenceUploads() {
    if (!d.pendingReferences?.length) return;
    const files = await savedReferences(d.request_id);
    if (d.pendingReferences.some(p => !files.some(f => f.id === p.id)))
      throw Error('As fotografias de referência expiraram. Volta à personalização do serviço para as escolher novamente.');
    const refs = d.referenceFiles ||= [];
    while (d.pendingReferences.length) {
      const item = d.pendingReferences[0];
      refs.push(await uploadReferenceFile(files.find(f => f.id === item.id).file));
      d.pendingReferences.shift();
      // Save progress across a repeated login/refresh, without putting photo bytes in sessionStorage.
      try {
        const saved = JSON.parse(sessionStorage.getItem('vq-final-booking63') || 'null');
        if (saved?.draft?.request_id === d.request_id)
          sessionStorage.setItem('vq-final-booking63', JSON.stringify({...saved, draft:d}));
      } catch {}
    }
  }
  async function removeReference(index, pending) {
    remember($('#guest-form'));
    if (!pending) { d.referenceFiles?.splice(index, 1); render(true); return; }
    const item = d.pendingReferences?.[index];
    if (!item) return;
    busy = true;
    try {
      const files = await savedReferences(d.request_id);
      await saveReferences(d.request_id, files.filter(f => f.id !== item.id));
      d.pendingReferences.splice(index, 1);
    } finally { busy = false; render(true); }
  }
  function referenceField() {
    return '<section class="vq-review"><label class="field">Fotos de referência (opcional)<input type="file" data-reference-photos multiple accept="image/jpeg,image/png,image/webp"></label><small>JPEG, PNG ou WebP · até 3 MB por foto</small>' +
      (d.referenceFiles || []).map((f,i) => '<p>' + esc(f.name) + ' <button type="button" data-remove-photo="' + i + '">Remover</button></p>').join('') +
      (d.pendingReferences || []).map((f,i) => '<p>' + esc(f.name) + ' <button type="button" data-pending-photo="1" data-remove-photo="' + i + '">Remover</button></p>').join('') + '</section>';
  }
  function reviewBody() {
    return (
      '<section class="vq-simple-payment"><header class="vq-simple-header"><h2>Pagamento</h2><span class="vq-simple-state">Pagamento pendente</span></header>' +
      '<p>' + esc(prettyDate(d.date)) + ' · ' + esc(d.time) + '<br>' + esc(d.location_type === 'home' ? d.address + ', ' + d.district : d.district) + '</p>' +
      '<section class="vq-simple-services"><h3>Serviço</h3><ul>' +
      (window.VQPricing?.paymentLines?.(quote?.lines) || quote?.lines || []).map(line => '<li>' + esc(line) + '</li>').join('') +
      '</ul></section><div class="vq-simple-values"><div><span>Valor da reserva</span><strong>' +
      money(quote?.upfront_total) + '</strong></div><div><span>Pagar no dia do atendimento</span><strong>' +
      money(quote?.remaining_due) + '</strong></div></div>' +
      (payCfg.mode === 'test' ? '<p class="vq-simple-test">Modo de testes · sem cobrança real</p>' : '') +
      '</section>' +
      whatsappConsent() +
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
    if (!ws && p.status === 'confirmed') {
      location.replace('/?painel_cliente=1');
      return;
    }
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
  // WhatsApp transactional notifications: explicit, unticked opt-in (proof stored server-side).
  const whatsappConsent = () =>
    '<label class="guest-check vq-whatsapp-consent"><input type="checkbox" name="whatsapp_consent" ' +
    (d.whatsapp_consent === true ? 'checked' : '') +
    '><span>Aceito receber por WhatsApp a confirmação do pagamento e mensagens sobre este pedido. <small>Opcional · sem publicidade · pode retirar o consentimento a qualquer momento.</small></span></label>';
  const help = () =>
    '<a class="btn guest-help" href="' +
    insta +
    '" target="_blank" rel="noopener">Preciso de ajuda ↗</a>';
  function frame(body) {
    document.body.classList.remove('app-signed-in');
    $('#app').innerHTML =
      '<main id="guest-booking" class="guest-shell"><header class="guest-header"><a href="/?reservar=1" class="guest-brand">VIQUISSIL<small>SERVIÇOS DE BELEZA</small></a>' + (callbacks.panelUrl ? '<a class="text-btn" href="' + callbacks.panelUrl + '">Voltar ao meu painel</a>' : '<button type="button" class="text-btn" data-guest="access">A minha conta</button>') + '</header>' +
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
          'Pode alterar a data ou a hora até 48 horas antes do atendimento. Para cancelar, contacte pelo Instagram com pelo menos 24 horas de antecedência. Com menos de 24 horas, o sinal não é devolvido.',
      ) +
      '</p>'
    );
  }
  function error(e) {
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
  function home() {
    receipt = null;
    start('client');
  }
  function start(type) {
    kind = type;
    question = type === 'workshop' ? 'course' : 'category_id';
    step = 1;
    quote = null;
    slots = [];
    busy = false;
    d = {
      request_id: crypto.randomUUID(),
      answered: {},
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
  function categoryDefaults(id) {
    return {
      category_id: Number(id),
      action: 'new',
      kind: 'handsGel',
      nailService: 'handsGel',
      nailLength: 0,
      thickness: 0,
      length: 1,
      volume: 0,
      art: 0,
      art3d: 0,
      shape: false,
      finish: 'Verniz gel',
      color: 'Nude',
      extras: [],
      material: [1,7].includes(Number(id)) ? 'own' : 'brand',
      materialColor: 'Castanho escuro',
      hairTechnique: 'braids',
      stretch: false,
      locCount: 'under60',
      hairLength: Number(id) === 7 ? 'back' : 'shoulder',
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
      journey_version: 26,
      location_type: d.location_type === 'home' ? 'home' : 'studio',
    };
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
    out.innerHTML = '<p>A consultar horários…</p>';
    try {
      const result = await api('slots', 'POST', quoteData());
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
        (!slots.length ? '<p>Hoje este serviço já terminaria depois das 22h.</p><button type="button" data-guest="tomorrow">Ver horários de amanhã</button>' : '');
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
      '<label class="guest-check"><input type="checkbox" name="committed" required '+(d.materials_commitment?.committed?'checked':'')+'> Comprometo-me a trazer todo o material.</label>' +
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
      if (active && e.target.matches?.('[data-quiz-search]')) {
        const term = e.target.value.trim().toLocaleLowerCase('pt');
        for (const btn of document.querySelectorAll('[data-answer]')) btn.hidden = !btn.textContent.toLocaleLowerCase('pt').includes(term);
      }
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
  let question = 'category_id';
  let viewId = 0;
  const thicknesses = ['Grossas','Médias','Finas','Extra finas'];
  function questions() {
    const common = ['name','age','phone','client_instagram','notes','review'];
    if (kind === 'workshop') return ['course','date','date2','date3','district','kit',...common];
    const id = Number(d.category_id);
    return ['category_id','location_type','district',...(d.location_type === 'home' ? ['address'] : []),
      ...(id !== 4 ? ['stretch'] : []),
      ...(id === 1 ? ['hairTechnique','thickness','length'] : []),
      ...(id === 4 ? ['locCount','hairLength','locStyle'] : []),
      ...(id === 5 ? ['menLength','menStyle',...(d.menStyle === 'cornrows' ? ['cornrowCount'] : [])] : []),
      ...(id === 7 ? ['cornrowCount','hairLength'] : []),
      ...([1,7].includes(id) ? ['extras','material',...(d.material === 'brand' ? ['materialColor'] : [])] : []),
      'photo','date','time',...common];
  }
  const titles = {
    category_id:'Que serviço queres?', location_type:'Onde queres ser atendida?', district:'Em que distrito?',
    address:'Qual é a tua morada?', stretch:'Quem vai esticar o cabelo?', hairTechnique:'Qual é a técnica?',
    thickness:'Que grossura preferes?', length:'Até onde queres as tranças?', locCount:'Quantos locs tens?',
    hairLength:'Qual é o comprimento?', locStyle:'Que manutenção queres?', menLength:'Qual é o comprimento?',
    menStyle:'Que penteado queres?', cornrowCount:'Quantas corridas?', extras:'Extras?',
    material:'Que material vais usar?', materialColor:'Que cor queres?', photo:'Tens uma foto de referência?',
    date:'Em que dia?', time:'A que horas?', name:'Qual é o teu nome completo?', age:'Que idade tens?',
    phone:'Qual é o teu telemóvel?', client_instagram:'Qual é o teu Instagram?', notes:'Queres acrescentar algo?',
    review:'Pagamento', course:'Que workshop queres?', date2:'Tens uma segunda data?', date3:'E outra data?',
    municipality:'Em que município?', kit:'Tens o material do workshop?',
  };
  function optionsFor(key) {
    const id = Number(d.category_id);
    switch (key) {
      case 'category_id': return catalogue.catalog.filter(c => c.id !== 7 || !catalogue.catalog.some(x => x.id === 1)).map(c => [c.id,({1:'Tranças com postiço',4:'Locs',5:'Cabelo natural'})[c.id] || c.name]);
      case 'location_type': return [['studio','Vou até à profissional'],['home','Quero atendimento ao domicílio']];
      case 'district': return catalogue.districts;
      case 'stretch': return [[false,'Vou esticar o meu cabelo'],[true,'Quero que a profissional o estique']];
      case 'hairTechnique': return [['braids','Tranças com postiço'],['twist','Twist com postiço'],['cornrowsTwist','Corridas + twist'],['cornrowsBraids','Corridas + tranças']];
      case 'thickness': return thicknesses.map((label,i) => [i,label]);
      case 'length': return [[1,'Costas'],[2,'Cintura'],[3,'Rabo']];
      case 'material': return [['own','Trago o meu material'],['brand','Material da Viquissil']];
      case 'materialColor': return ['Castanho escuro','Caramelo','Vermelho escuro'];
      case 'course': return catalogue.workshops;
      case 'municipality': return catalogue.municipalities;
      case 'locCount': return [['under60','Menos de 60'],['under120','60 a 119'],['under200','120 a 199'],['200plus','200 ou mais']];
      case 'hairLength': return id === 4 ? [['shoulder','Até ao ombro'],['back','Até às costas'],['pastBack','Abaixo das costas']] : [['back','Costas'],['waist','Cintura'],['bottom','Rabo']];
      case 'locStyle': return [['maintenance','Manutenção'],['twist','Manutenção + twist'],['barrel','Manutenção + barrel'],['frontBarrelTwist','Barrel à frente + twist atrás']];
      case 'menLength': return [['short','Até ao ombro'],['long','Abaixo do ombro']];
      case 'menStyle': return [['twist','Twist'],['braids','Tranças'],['barrel','Barrel twist'],['barrelTwist','Barrel + twist'],['cornrowsTwist','Corridas + twist'],['cornrowsBraids','Corridas + tranças'],['cornrows','Corridas']];
      case 'cornrowCount': return id === 7 ? ['4-6','8-10','12-14','16-20'] : ['4-6','8-10','12-16'];
      default: return null;
    }
  }
  function quizInput(key) {
    switch(key) {
      case 'address': return field(key,'Rua, número, andar e código postal','text','required maxlength="500" autocomplete="street-address"');
      case 'extras': return [['curls','Cachos soltos'],['tipCurls','Cachos nas pontas'],['ends','Trançar até à ponta'],['burn','Queimar a ponta']].map(([v,t]) => '<label class="guest-check"><input type="checkbox" name="extras" value="'+v+'" '+(d.extras.includes(v)?'checked':'')+'> '+t+' <small>Grátis</small></label>').join('');
      case 'photo': return referenceField();
      case 'date': return kind === 'workshop' ? workshopDate66(key,'Data preferida',true) : field(key,'Dia','date','required min="'+today()+'"');
      case 'date2': case 'date3': return workshopDate66(key,'Opcional');
      case 'time': return '<p>'+esc(prettyDate(d.date))+' · '+esc(d.district)+'</p><div id="guest-slots"></div>';
      case 'kit': return workshopMaterials();
      case 'name': return field(key,'Nome completo','text','required minlength="2" maxlength="200" autocomplete="name"');
      case 'age': return field(key,'Idade','number','min="1" max="120" step="1" required');
      case 'phone': return phoneFields82();
      case 'client_instagram': return field(key,'Opcional','text','maxlength="31" pattern="@?[A-Za-z0-9._]{1,30}" placeholder="@nome"');
      case 'notes': return '<label class="field">Opcional<textarea name="notes" maxlength="2000">'+esc(d.notes || '')+'</textarea></label>';
      case 'review': return kind === 'client' ? reviewBody() : '<p>'+esc(d.course)+' · '+prettyDate(d.date)+' · '+esc(d.district || d.municipality)+'</p><p>Inscrição <strong>'+money(catalogue.workshop_price)+'</strong></p>'+whatsappConsent()+'<label class="guest-check"><input type="checkbox" name="accept" required '+(d.accept?'checked':'')+'> Aceito a política de cancelamento de 24 horas.</label>';
      default: return '';
    }
  }
  function quoteData(changes = {}) {
    const {answered,request_id,time,slot_professional_id,phone,phone_national,phone_country,address,name,age,client_instagram,notes,referenceFiles,pendingReferences,...options} = d;
    return {...options,...changes};
  }
  const priceCache = new Map();
  function choicePrice(changes = {}) {
    const data = quoteData(changes);
    const key = JSON.stringify(data);
    if (!priceCache.has(key)) {
      if (priceCache.size >= 80) priceCache.clear();
      priceCache.set(key, api('quote','POST',data).catch(error => { priceCache.delete(key); throw error; }));
    }
    return priceCache.get(key);
  }
  function tomorrow() {
    const day = new Date(today()+'T12:00:00Z');
    day.setUTCDate(day.getUTCDate()+1);
    return day.toISOString().slice(0,10);
  }
  let totalRevision = 0;
  async function updateTotal() {
    const field = $('#guest-running-total'), id = ++totalRevision;
    if (!field) return;
    try {
      const q = !d.category_id ? {total:0} : question === 'review' ? quote : await choicePrice();
      if (id !== totalRevision || field !== $('#guest-running-total')) return;
      field.textContent = money(q.total);
      if (question === 'date') {
        const input = $('#guest-form input[name=date]');
        const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
        const [hour, minute] = clock.split(':').map(Number);
        const nextStart = Math.max(480, (Math.floor((hour*60+minute)/30)+1)*30);
        if (input && nextStart+q.minutes > 1320) {
          input.min = tomorrow();
          if (input.value && input.value < input.min) input.value = '';
        }
      }
    } catch {
      if (field === $('#guest-running-total')) field.innerHTML = '<button type="button" data-price-retry>Recalcular</button>';
    }
  }
  function render() {
    const id = ++viewId, key = question, flow = questions(), index = flow.indexOf(key);
    step = key === 'review' ? (kind === 'client' ? 4 : 3) : key === 'time' ? 2 : 1;
    const list = optionsFor(key);
    const free = kind === 'client' && ['district','location_type','stretch','materialColor'].includes(key);
    const priced = kind === 'client' && !!list && !free;
    const filter = ['district','municipality'].includes(key);
    const body = list ? (filter ? '<label class="field">Procurar<input type="search" data-quiz-search autocomplete="off" placeholder="Escreve o nome"></label>' : '') +
      '<div class="vq-answers">'+list.map((opt,i) => {
        const [value,label] = Array.isArray(opt) ? opt : [opt,opt];
        return '<button type="button" class="vq-answer" data-answer="'+esc(value)+'" aria-pressed="'+(String(d.answered?.[key])===String(value))+'" '+(priced?'disabled':'')+'><span>'+esc(label)+'</span>'+(priced?'<small data-option-price="'+i+'">A calcular…</small>':free?'<small>Grátis</small>':'')+'</button>';
      }).join('')+'</div>' : quizInput(key);
    frame('<section class="vq-quiz"><div class="vq-quiz-nav">'+(index || kind === 'workshop' ? '<button type="button" data-guest="back">← Voltar</button>' : '')+'<progress aria-label="Progresso" max="'+flow.length+'" value="'+(index+1)+'"></progress></div>'+
      (key === 'category_id' && catalogue.promotion?.active ? '<p class="vq-offer"><strong>40% de desconto</strong> no serviço até 31 de dezembro.</p>' : '')+
      '<form id="guest-form">'+(key === 'category_id' && catalogue.professional ? '<p>Marcação com '+esc(catalogue.professional.name)+'</p>' : '')+(key === 'review' && kind === 'client' ? '' : '<h1>'+titles[key]+'</h1>')+body+
      (kind === 'client' ? '<div class="vq-running-total"><span>Total</span><strong id="guest-running-total" aria-live="polite">…</strong></div>' : '')+
      '<p id="guest-error" role="alert" tabindex="-1"></p>'+(!list && key !== 'time' ? '<button class="btn primary" id="guest-next" type="submit">'+
      (key === 'review' ? kind === 'client' ? 'Reservar agora' : 'Confirmar inscrição' : 'Continuar')+'</button>' : '')+
      '</form>'+(key === 'category_id' ? '<nav class="vq-other"><button type="button" data-guest="workshop">Fazer um workshop</button><button type="button" data-guest="professional">Candidatar-me à equipa</button></nav>' : '')+(key === 'review' ? policy() : '')+'</section>');
    if (kind === 'client') updateTotal();
    if (key === 'phone') updatePhone82();
    if (key === 'time') loadSlots(true);
    if (priced) {
      const base = key === 'category_id' || key === 'material' ? null : choicePrice();
      Promise.all(list.map(async (option,i) => {
        const value = Array.isArray(option) ? option[0] : option;
        const [q, current] = await Promise.all([
          choicePrice(key === 'category_id' ? categoryDefaults(value) : {[key]:value}), base,
        ]);
        if (!active || viewId !== id) return;
        const price = $('[data-option-price="'+i+'"]');
        if (!price) return;
        if (key === 'category_id') price.textContent = money(q.total);
        else if (key === 'material') price.textContent = value === 'own' ? '' : '+ '+money(q.material_total);
        else {
          const delta = q.total-current.total;
          price.textContent = delta === 0 ? 'Incluído' : (delta > 0 ? '+ ' : '− ')+money(Math.abs(delta));
        }
        price.parentElement.disabled=false;
      })).catch(() => {
        if (id === viewId) $('#guest-error').innerHTML='Não foi possível carregar todos os preços. <button type="button" data-price-retry>Tentar novamente</button>';
      });
    }
    const heading = $('#guest-form h1') || $('#guest-form h2');
    if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
    window.scrollTo?.(0,0);
  }
  function remember(form) {
    if (!form) return;
    const fd = new FormData(form);
    if (question === 'extras') d.extras = fd.getAll('extras');
    if (question === 'kit') {
      const key = window.VQMaterials.groupFor(d.course);
      d.materials_commitment = {version:window.VQMaterials.version, committed:fd.has('committed'),groups:{[key]:fd.getAll('materials').map(Number)}};
    }
    for (const [k,v] of fd) if (!['extras','materials','committed','accept','whatsapp_consent'].includes(k)) d[k]=v;
    if (question === 'review') {
      d.accept = fd.has('accept');
      d.whatsapp_consent = fd.has('whatsapp_consent');
    }
  }
  async function advance() {
    const flow = questions(), next = flow[flow.indexOf(question)+1];
    if (next === 'review' && kind === 'client') {
      const revision = viewId;
      busy = true;
      try { quote = await api('quote','POST',quoteData()); }
      finally { busy = false; }
      if (!active || viewId !== revision) return;
    }
    question = next;
    render();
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
    remember(form);
    if (!form.reportValidity()) return;
    if (question === 'kit') window.VQMaterials.validate([d.course], d.materials_commitment);
    if (kind === 'workshop' && ['date','date2','date3'].includes(question) && d[question] && !window.VQWorkshop.bookable(d[question]))
      throw Error('Escolhe uma data disponível.');
    if (question === 'phone' && !window.VQPhone.valid(d.phone)) throw Error('Confirma o número e o indicativo.');
    if (question !== 'review') return advance();
    if (!d.accept) throw Error('Aceita a política de cancelamento.');
    if (!(kind === 'client' ? callbacks.clientAuthenticated : callbacks.workshopAuthenticated)) {
      try {
        sessionStorage.setItem(
          'vq-final-booking63',
          JSON.stringify({ saved: Date.now(), draft: d, kind, quote }),
        );
      } catch {
        throw Error(
          'Não foi possível guardar as escolhas. Ativa o armazenamento do navegador para continuar.',
        );
      }
      frame(
        progress7(5) +
          '<section class="guest-auth84 vq-status-card"><h1>Falta só a tua conta.</h1><p>Entra ou cria a conta para concluir o pagamento.</p><div class="guest-receipt-actions"><button type="button" class="btn primary" data-guest="client-login">Entrar ou criar conta</button><button type="button" class="btn" data-guest="final-back">← Voltar ao pedido</button></div></section>',
      );
      return;
    }
    busy = true;
    $('#guest-next').disabled = true;
    try {
      if (kind === 'client') await finishReferenceUploads();
      const { answered, pendingReferences, ...payload } = d;
      receipt = await api(kind === 'workshop' ? 'workshops' : 'bookings', 'POST', payload);
      if (kind === 'client' && pendingReferences) await saveReferences(d.request_id, []).catch(() => {});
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
        question = 'date';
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
        removeReference(Number(b.dataset.removePhoto), b.dataset.pendingPhoto === '1').catch(error);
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
      if (b.hasAttribute('data-price-retry')) { render(); return; }
      if (b.hasAttribute('data-answer')) {
        const key = question, value = b.dataset.answer;
        (d.answered ||= {})[key] = value;
        if (key === 'category_id') {
          if (Number(d.category_id) !== Number(value)) Object.assign(d,categoryDefaults(value),{answered:{category_id:value}});
        } else {
          d[key] = key === 'stretch' ? value === 'true' : ['thickness','length'].includes(key) ? Number(value) : value;
          if (key === 'location_type' && value === 'studio') delete d.address;
          if (key === 'course') quote = {total:catalogue.workshop_price,minutes:600};
        }
        advance().catch(error); return;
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
        remember(form);
        form.querySelectorAll('[name="materials"]').forEach((input) => {
          input.checked = true;
          window.VQFeedback?.clear(input);
        });
        remember(form);
        b.textContent = '✓ Todos os materiais selecionados';
        return;
      }

      if (action === 'access' || action === 'professional') {
        active = false;
        callbacks[action]?.();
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
      if (action === 'tomorrow') {
        d.date = tomorrow();
        render();
        return;
      }
      if (action === 'back') {
        remember($('#guest-form'));
        const flow = questions(), index = flow.indexOf(question);
        if (index > 0) { question = flow[index-1]; render(); } else home();
        return;
      }
      if (b.dataset.guestSlot !== undefined) {
        const s = slots[Number(b.dataset.guestSlot)];
        d.time = s.time;
        d.slot_professional_id = s.professional_id;
        advance().catch(error);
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
      if (e.target.matches('[data-reference-photos]')) {
        uploadReferences(e.target).catch(error);
        return;
      }
      remember(e.target.form);
      if (question === 'extras') updateTotal();
      if ((question === 'date' && kind === 'workshop' || question === 'date2' || question === 'date3') && e.target.value)
        submit(e.target.form).catch(error);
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
          kind = saved.kind || 'client';
          question = 'review';
          d = saved.draft;
          quote = saved.quote;
          step = 4;
          render();
        } else home();
      } else if (materials) showMaterials57(materials);
      else if (
        new URLSearchParams(location.search).has('inscrever_workshop')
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
