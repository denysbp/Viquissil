import { canReschedule } from './reschedule-window.mjs';
// Keep the municipality list in this module so registration never depends on a second script.
const VQMunicipalities = {
  Lisboa: [
    'Alenquer',
    'Amadora',
    'Arruda dos Vinhos',
    'Azambuja',
    'Cadaval',
    'Cascais',
    'Lisboa',
    'Loures',
    'Lourinhã',
    'Mafra',
    'Odivelas',
    'Oeiras',
    'Sintra',
    'Sobral de Monte Agraço',
    'Torres Vedras',
    'Vila Franca de Xira',
  ],
  Setúbal: [
    'Alcácer do Sal',
    'Alcochete',
    'Almada',
    'Barreiro',
    'Grândola',
    'Moita',
    'Montijo',
    'Palmela',
    'Santiago do Cacém',
    'Seixal',
    'Sesimbra',
    'Setúbal',
    'Sines',
  ],
};
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const euro = (v) =>
    new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format((v || 0) / 100),
  initials = (n) =>
    n
      .split(' ')
      .slice(0, 2)
      .map((x) => x[0])
      .join(''),
  date = (v) =>
    new Date(v + 'T12:00').toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });
const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  calendar: 'M4 5h16v16H4z M7 3v4 M17 3v4 M4 10h16 M8 14h2 M14 14h2 M8 18h2',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M16 4a4 4 0 0 1 0 7 M22 21v-2a4 4 0 0 0-3-4',
  bag: 'M5 7h14l2 14H3z M8 7V5a4 4 0 0 1 8 0v2',
  wallet: 'M3 5h17v16H3z M3 5V3h14 M15 11h7v5h-7z M18 13h1',
  spark: 'm12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
  star: 'm12 3 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
  settings:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
  help: 'M9 8a3 3 0 0 1 6 0c0 3-3 3-3 6 M12 18h.01 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  arrow: 'M5 12h14 M14 7l5 5-5 5',
  down: 'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
  chevron: 'm9 5 7 7-7 7',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
  plus: 'M12 5v14 M5 12h14',
  filter: 'M4 6h16 M7 12h10 M10 18h4',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2',
  pin: 'M12 22s8-9 8-14a8 8 0 0 0-16 0c0 5 8 14 8 14 M12 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  logout: 'M9 3H3v18h6 M9 12h12 M16 7l5 5-5 5',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  check: 'm5 12 4 4L19 6',
  mail: 'M3 5h18v14H3z M3 5l9 8 9-8',
  chart: 'M4 3v18h18 M8 16v-5 M13 16V7 M18 16v-8',
  heart: 'M20 4c-3-3-7-1-8 2-1-3-5-5-8-2-6 6 8 16 8 16S26 10 20 4',
  shield: 'm12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6z M8 12l3 3 5-6',
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n] || paths.spark}"/></svg>`;
let S = null,
  page = 'dashboard',
  tab = 'all',
  search = '',
  pageNumber = 1,
  period = 'month',
  draft = null;
const labels = {
  pending: 'Por atribuir',
  awaiting_payment: 'Aguarda pagamento do sinal',
  confirmed: 'Confirmada',
  completed: 'Concluída',
  cancelled: 'Cancelada',
  expired: 'Expirada',
  rejected: 'Recusada',
};
const badge = (s) =>
  `<span class="badge ${s}"><span class="dot"></span>${labels[s] || esc(s)}</span>`;
function toast(msg) {
  $('#toast').textContent = msg;
  $('#toast').classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 9000);
}
async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(data || {}),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw Error('Não foi possível contactar a base de dados. Tente novamente.');
  }
  if (!response.ok) {
    const error = new Error(result.error || 'Não foi possível concluir.');
    error.status = response.status;
    throw error;
  }
  return result;
}
async function refresh() {
  S = await api('state');
  render();
}
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    toast(e.message);
  }
}
function modal(html) {
  $('#modal').classList?.remove('receipt-dialog');
  $('#modal').innerHTML =
    `<button class="close" data-action="close" aria-label="Fechar">✕</button>${html}`;
  if (!$('#modal').open) $('#modal').showModal();
}
function close() {
  $('#modal').close();
}
function roleName() {
  return {
    admin: 'Administradora',
    client: 'Cliente',
    professional: 'Profissional',
    staff: 'Equipa · marketing',
    coordinator: 'Apoio à gestão',
    mentor: 'Mentora de workshops',
  }[S.user.role];
}
function navItems() {
  if (S.user.role === 'client')
    return [
      ['dashboard', 'grid', 'O meu espaço'],
      ['services', 'spark', 'Marcar serviço'],
      ['bookings', 'calendar', 'As minhas marcações'],
      ['reviews', 'star', 'Avaliações'],
      ['profile', 'users', 'O meu perfil'],
    ];
  if (S.user.role === 'professional')
    return [
      ['dashboard', 'grid', 'O meu espaço'],
      ['requests', 'bag', 'Pedidos disponíveis'],
      ['bookings', 'calendar', 'As minhas marcações'],
      ['availability', 'clock', 'Disponibilidade'],
      ['reviews', 'star', 'Avaliações'],
      ['profile', 'users', 'O meu perfil'],
    ];
  if (S.user.role === 'staff')
    return [
      ['dashboard', 'grid', 'Visão geral'],
      ['bookings', 'calendar', 'Marcações'],
      ['recruitment', 'bag', 'Recrutamento'],
      ['reviews', 'star', 'Avaliações'],
    ];
  return [
    ['dashboard', 'grid', 'Visão geral'],
    ['bookings', 'calendar', 'Marcações'],
    ['clients', 'users', 'Clientes'],
    ['professionals', 'spark', 'Profissionais'],
    ['recruitment', 'bag', 'Recrutamento'],
    ['finance', 'wallet', 'Financeiro'],
    ['catalog', 'spark', 'Catálogo de serviços'],
    ['reviews', 'star', 'Avaliações'],
    ['settings', 'settings', 'Definições'],
  ];
}
function render() {
  if (!S) return login();
  const nav = navItems();
  if (!nav.some((x) => x[0] === page) && page !== 'customize') page = 'dashboard';
  const current = nav.find((x) => x[0] === page)?.[2] || 'Personalizar serviço';
  $('#app').innerHTML =
    `<aside class="sidebar"><a class="brand" href="/">Viquissil<span>✳</span></a><div class="brand-sub">BELEZA QUE VAI ATÉ SI</div><div class="nav-label">ESPAÇO ${S.user.role === 'admin' ? 'DE GESTÃO' : S.user.role === 'client' ? 'DA CLIENTE' : S.user.role === 'professional' ? 'DA PROFISSIONAL' : 'DA EQUIPA'}</div><nav class="nav">${nav.map(([id, ic, label]) => `<button class="${page === id ? 'active' : ''}" data-page="${id}">${icon(ic)}${label}${id === 'bookings' ? `<span class="count">${S.bookings.filter((x) => x.status === 'pending').length}</span>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="support">${icon('heart')}<h4>Estamos aqui para ajudar</h4><p>Uma equipa, o mesmo cuidado.<br>Conte connosco a cada passo.</p><button data-action="support">Ajuda da demonstração ${icon('arrow')}</button></div><div class="user"><span class="avatar">${initials(S.user.name)}</span><div><strong>${esc(S.user.name)}</strong><small>${roleName()}</small></div><button data-action="logout" title="Terminar sessão">${icon('logout')}</button></div></div></aside><div class="main"><header class="topbar"><button class="mobile-menu" data-action="menu" aria-label="Abrir menu">${icon('menu')}</button><div class="crumb">O meu espaço <span style="margin-left:12px">/</span><b>${current}</b></div><div class="top-actions">${S.demo ? '<span class="demo"><span class="dot"></span> Pré-visualização · dados sincronizados</span>' : ''}<button class="icon-button" data-action="notifications" aria-label="Notificações">${icon('bell')}${S.notifications.some((n) => !n.read) ? '<i></i>' : ''}</button><span style="height:24px;border-left:1px solid var(--line)"></span><button class="avatar" data-page="profile" title="O meu perfil">${initials(S.user.name)}</button></div></header><main class="content">${content()}<footer class="footer"><span>© ${new Date().getFullYear()} Viquissil. Beleza com cuidado, em cada detalhe.</span><span>${icon('shield')} Versão de testes · registos da Viquissil.</span></footer></main></div>`;
}
function head(title, subtitle, actions = '', eyebrow = 'O SEU NEGÓCIO, COM CUIDADO') {
  return `<div class="pagehead"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="buttons">${actions}</div></div>`;
}
const btn = (text, action, ic = 'plus', primary = false) =>
  `<button class="btn ${primary ? 'primary' : ''}" data-action="${action}">${icon(ic)}${text}</button>`;
function content() {
  switch (page) {
    case 'dashboard':
      return ['admin', 'staff'].includes(S.user.role) ? dashboard() : personalDashboard();
    case 'bookings':
      return bookingsPage();
    case 'clients':
      return directory('clients');
    case 'professionals':
      return directory('professionals');
    case 'recruitment':
      return recruitment();
    case 'finance':
      return finance();
    case 'services':
      return services();
    case 'customize':
      return customize();
    case 'catalog':
      return catalog();
    case 'settings':
      return settings();
    case 'profile':
      return profile();
    case 'availability':
      return availability();
    case 'requests':
      return requests();
    case 'reviews':
      return reviews();
    default:
      return '';
  }
}
function stats(items) {
  return `<div class="stats">${items
    .map(([label, value, ic, note]) => {
      const destination =
        S?.clients && ['Clientes', 'Clientes registadas'].includes(label)
          ? 'clients'
          : S?.professionals && ['Profissionais', 'Profissionais ativas'].includes(label)
            ? 'professionals'
            : '';
      const tag = destination ? 'button' : 'div';
      return `<${tag} class="stat ${destination ? 'stat-link' : ''}" ${destination ? `type="button" data-page="${destination}" aria-label="Ver lista de ${destination === 'clients' ? 'clientes' : 'profissionais'}"` : ''}><div class="stat-head">${label}<span class="bubble">${icon(ic)}</span></div><strong>${value}</strong><small>${note}${destination ? ' · Ver lista →' : ''}</small></${tag}>`;
    })
    .join('')}</div>`;
}

function selectedBookings() {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  if (period === 'week') cutoff.setDate(cutoff.getDate() - 6);
  if (period === 'month') cutoff.setDate(1);
  return S.bookings.filter((x) => new Date(x.date + 'T12:00') >= cutoff);
}
function dashboard() {
  const b = selectedBookings(),
    all = S.bookings,
    valid = b.filter((x) => !['cancelled', 'expired', 'rejected'].includes(x.status)),
    total = valid.reduce((s, x) => s + x.total, 0),
    confirmed = b.filter((x) => ['confirmed', 'completed'].includes(x.status)).length;
  return (
    head(
      'O seu negócio, num olhar.',
      'Bem-vinda de volta. Vamos cuidar de mais um dia de beleza.',
      `${btn('Exportar relatório', 'report', 'down')}${btn('Nova marcação', 'new-booking', 'plus', true)}`,
    ) +
    `<div class="overview-title"><h3>Resumo da atividade</h3><div class="period">${[
      ['day', 'Hoje'],
      ['week', 'Esta semana'],
      ['month', 'Este mês'],
    ]
      .map(
        ([id, t]) =>
          `<button data-period="${id}" class="${period === id ? 'selected' : ''}">${t}</button>`,
      )
      .join('')}</div></div>` +
    stats([
      ['Valor dos serviços', euro(total), 'wallet', 'Pedidos no período selecionado'],
      ['Marcações', b.length, 'calendar', `<em>${confirmed} confirmadas / concluídas</em>`],
      [
        'Clientes registadas',
        S.clients?.length || new Set(all.map((x) => x.client_id)).size,
        'users',
        'Uma comunidade a crescer',
      ],
      [
        'Profissionais ativas',
        S.professionals?.filter((x) => x.active).length || '—',
        'spark',
        `${S.professionals?.length || '—'} profissionais na plataforma`,
      ],
    ]) +
    `<div class="two-col"><section class="panel"><div class="panel-title"><div><h3>Atividade de marcações</h3><p>Um olhar sobre a sua semana</p></div><div class="chart-meta"><span><i></i>Marcações</span><span><i></i>Concluídas</span></div></div>${activityChart()}<div class="chart-footer">${icon('calendar')}<span>Dados de demonstração ·</span><strong>últimos 7 dias</strong></div></section><section class="panel"><div class="panel-title"><div><h3>Estado das marcações</h3><p>Cada pedido, no seu caminho</p></div><button data-page="bookings" class="link">${icon('arrow')}</button></div><div class="donut-body"><div class="donut" style="${donutStyle(b)}"><div><strong>${b.length}</strong><small>marcações</small></div></div><div class="legend">${[
      ['confirmed', 'Confirmadas', '#805069'],
      ['completed', 'Concluídas', '#b58ea4'],
      ['pending', 'Pendentes', '#e5d8e1'],
      ['cancelled', 'Canceladas', '#efeaf0'],
    ]
      .map(
        ([s, l, c]) =>
          `<div class="legend-row" style="--color:${c}"><i></i>${l}<strong>${b.filter((x) => (s === 'pending' ? ['pending', 'awaiting_payment'].includes(x.status) : s === 'cancelled' ? ['cancelled', 'expired', 'rejected'].includes(x.status) : x.status === s)).length}</strong></div>`,
      )
      .join(
        '',
      )}</div></div><div class="chart-footer">${icon('check')}<span>Aprovação após verificação do sinal pela direção</span></div></section></div>${bookingTable(true)}<div class="bottom-grid"><section class="panel"><div class="panel-title"><h3>Os serviços mais pedidos</h3><button class="link" data-page="catalog">Ver catálogo ${icon('arrow')}</button></div><div class="service-list">${S.catalog
      .slice(0, 4)
      .map((c) => {
        const count = all.filter((x) => x.category_id === c.id).length;
        return `<div class="service-row"><span class="service-icon">${icon(c.name === 'Tranças' ? 'spark' : c.name === 'Unhas' ? 'heart' : 'star')}</span><div class="service-info"><div><strong>${esc(c.name)}</strong><span>${count} marcações · ${Math.round((count / (all.length || 1)) * 100)}%</span></div><div class="track"><i style="width:${(count / (all.length || 1)) * 100}%"></i></div></div></div>`;
      })
      .join(
        '',
      )}</div></section><section class="panel"><div class="panel-title"><h3>Precisam da sua atenção</h3><span class="badge pending">${all.filter((x) => x.status === 'awaiting_payment').length + S.notifications.filter((x) => x.kind === 'Intervenção').length} pedidos</span></div><div class="alert">${icon('clock')}<div><strong>${all.filter((x) => x.status === 'awaiting_payment').length} reservas aguardam pagamento</strong><p>A confirmação está a um passo de acontecer.</p></div><button data-action="pending-payments" title="Ver reservas">${icon('chevron')}</button></div><div class="alert" style="background:#faf7fb;border-color:#eee5ee;color:#a18aa0">${icon('bag')}<div><strong>${S.applications?.filter((x) => x.status === 'Em análise').length || 0} candidaturas por analisar</strong><p>Novos talentos para fazer parte da Viquissil.</p></div><button data-page="recruitment" title="Ver candidaturas">${icon('chevron')}</button></div></section></div>`
  );
}
function donutStyle(b) {
  let at = 0,
    parts = [];
  for (const [states, color] of [
    [['confirmed'], '#805069'],
    [['completed'], '#b58ea4'],
    [['pending', 'awaiting_payment'], '#e5d8e1'],
    [['cancelled', 'expired', 'rejected'], '#efeaf0'],
  ]) {
    let next = at + (b.filter((x) => states.includes(x.status)).length / (b.length || 1)) * 100;
    parts.push(`${color} ${at}% ${next}%`);
    at = next;
  }
  return `background:conic-gradient(${parts.join(',')})`;
}
function activityChart() {
  const days = Array.from({ length: 7 }, (_, i) => {
      let d = new Date();
      d.setDate(d.getDate() - 6 + i);
      return d.toISOString().slice(0, 10);
    }),
    counts = days.map((d) => S.bookings.filter((b) => b.date === d).length),
    done = days.map(
      (d) => S.bookings.filter((b) => b.date === d && b.status === 'completed').length,
    ),
    max = Math.max(4, ...counts);
  const points = (values) => values.map((v, i) => `${52 + i * 80},${135 - (v / max) * 105}`);
  return `<div class="chart"><svg viewBox="0 0 560 170" role="img" aria-label="Marcações nos últimos sete dias"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#aa7d98" stop-opacity=".18"/><stop offset="100%" stop-color="#aa7d98" stop-opacity="0"/></linearGradient></defs>${[0, 1, 2, 3].map((_, i) => `<line x1="35" x2="550" y1="${30 + i * 35}" y2="${30 + i * 35}"/><text x="5" y="${34 + i * 35}">${Math.round((max * (3 - i)) / 3)}</text>`).join('')}<path d="M${points(counts).join(' L')} L532,135 L52,135Z" fill="url(#area)"/><polyline points="${points(done).join(' ')}" stroke="#d9c3d0" stroke-width="2" fill="none"/><polyline points="${points(counts).join(' ')}" stroke="#805069" stroke-width="2.5" fill="none"/>${counts.map((v, i) => `<circle cx="${52 + i * 80}" cy="${135 - (v / max) * 105}" r="3" fill="#805069" stroke="white" stroke-width="2"/>`).join('')}${days.map((d, i) => `<text x="${52 + i * 80}" y="163" text-anchor="middle">${new Date(d + 'T12:00').toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '')}</text>`).join('')}</svg></div>`;
}
function bookingTable(compact = false) {
  let rows = S.bookings.filter(
    (b) =>
      (tab === 'all' || b.status === tab) &&
      (!search ||
        [
          b.id,
          b.client_id,
          'C-' + String(b.client_id).padStart(4, '0'),
          b.client_name,
          b.professional_name,
          b.city,
          b.category,
        ]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase())),
  );
  rows = [...rows].sort((a, b) => (a.created || '').localeCompare(b.created || '') || a.id - b.id);
  const total = rows.length,
    limit = compact ? 5 : 10;
  rows = rows.slice((pageNumber - 1) * limit, pageNumber * limit);
  return `<section class="panel"><div class="table-toolbar"><h3>${compact ? 'Marcações recentes' : 'Todas as marcações'} <span>${total}</span></h3>${compact ? `<button class="link tiny" data-page="bookings">Ver todas as marcações ${icon('arrow')}</button>` : `<div class="tools"><label class="search">${icon('search')}<input id="search" placeholder="Pedido, ID da cliente, nome…" value="${esc(search)}"></label>${btn('Exportar', 'export-bookings', 'down')}</div>`}</div><div class="tabs">${[
    ['all', 'Todas as marcações'],
    ['pending', 'Por atribuir'],
    ['awaiting_payment', 'Por verificar'],
    ['confirmed', 'Confirmadas'],
    ['completed', 'Concluídas'],
    ['cancelled', 'Canceladas'],
    ['rejected', 'Recusadas'],
  ]
    .map(
      ([id, l]) => `<button data-tab="${id}" class="${tab === id ? 'active' : ''}">${l}</button>`,
    )
    .join(
      '',
    )}</div><div class="table-scroll"><table><thead><tr><th>CLIENTE</th><th>SERVIÇO</th><th>DATA E HORA</th><th>PROFISSIONAL</th><th>Pagamento</th><th>ESTADO</th><th></th></tr></thead><tbody>${rows.map((b, i) => `<tr><td><div class="person"><span class="avatar" style="--av:${['#f0e2dd', '#e9e3f0', '#e5ece4', '#f1e8d9'][i % 4]}">${initials(b.client_name)}</span><div><strong class="${S.user.role === 'admin' && (messageDue(b,'confirmation') || messageDue(b,'reminder')) ? 'contact-due' : ''}">${esc(b.client_name)}</strong><small>#VQ-${String(b.id).padStart(4, '0')} · Cliente #C-${String(b.client_id).padStart(4, '0')}<br>${esc(b.city)}${specificLocation(b)}${receivedStamp(b)}</small></div></div></td><td><strong>${esc(b.category)}</strong><div class="tiny" style="margin-top:4px">Ao domicílio</div></td><td><strong>${date(b.date)}</strong><div class="tiny" style="margin-top:4px">${esc(b.time)}</div></td><td>${b.professional_name ? `<div class="person"><span class="avatar" style="--av:#ede4e9;width:25px;height:25px;font-size:8px">${initials(b.professional_name)}</span>${esc(b.professional_name)}</div>` : '<span class="tiny">Por atribuir</span>'}</td><td>${bookingListAmounts(b)}</td><td>${badge(b.status)}</td><td><button data-booking="${b.id}" aria-label="Detalhes da marcação ${b.id}">${icon('chevron')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Ainda não há marcações neste estado.</td></tr>'}</tbody></table></div><div class="table-footer"><span>A mostrar ${total ? 1 + (pageNumber - 1) * limit : 0}–${Math.min(pageNumber * limit, total)} de ${total} marcações</span><div class="pagination">${Array.from({ length: Math.ceil(total / limit) }, (_, i) => `<button data-pagination="${i + 1}" class="${pageNumber === i + 1 ? 'active' : ''}">${i + 1}</button>`).join('')}</div></div></section>`;
}
function bookingsPage() {
  return (
    head(
      'Cada marcação, um cuidado.',
      'Acompanhe os pedidos e cada etapa do serviço.',
      S.user.role === 'client' || S.user.role === 'admin'
        ? btn('Nova marcação', 'new-booking', 'plus', true)
        : '',
    ) + bookingTable()
  );
}
function directory(kind) {
  const prof = kind === 'professionals',
    all = S[kind],
    rows = all.filter((x) =>
      [x.name, x.city, x.phone, x.id || x.user_id]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  return (
    head(
      prof ? 'O talento da Viquissil.' : 'A nossa comunidade.',
      prof
        ? 'Profissionais que levam beleza e confiança a cada casa.'
        : 'Cada cliente, uma relação para cuidar.',
      btn('Exportar Excel', 'export-' + kind, 'down'),
    ) +
    `<section class="panel"><div class="table-toolbar"><h3>${prof ? 'Profissionais' : 'Clientes'} <span>${all.length}</span></h3><label class="search">${icon('search')}<input id="search" value="${esc(search)}" placeholder="Procurar nome, zona, ID…"></label></div><div class="table-scroll"><table><thead><tr><th>${prof ? 'PROFISSIONAL' : 'CLIENTE'}</th><th>CONTACTO</th><th>MUNICÍPIO</th><th>${prof ? 'ESPECIALIDADES' : 'REGISTO'}</th><th>${prof ? 'AVALIAÇÃO' : 'MARCAÇÕES'}</th><th>ESTADO</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr><td><div class="person"><span class="avatar">${initials(x.name)}</span><div><strong>${esc(x.name)}</strong><small>#${prof ? 'P' : 'C'}-${String(x.id || x.user_id).padStart(4, '0')}</small></div></div></td><td>${esc(x.phone)}</td><td>${esc(x.city)}${specificLocation(x)}</td><td>${prof ? JSON.parse(x.skills).map(esc).join(' · ') : new Date(x.created).toLocaleDateString('pt-PT')}</td><td>${prof ? '★ ' + Number(x.rating || 0).toFixed(1) : S.bookings.filter((b) => b.client_id === x.id).length}</td><td><span class="badge ${x.active ? 'completed' : 'cancelled'}"><span class="dot"></span>${x.active ? 'Ativa' : 'Inativa'}</span></td><td>${prof ? `<button class="tiny" data-toggle-pro="${x.user_id}" ${x.active && S.user.role !== 'admin' ? 'disabled title="Só a direção pode remover acesso"' : ''}>${x.active ? 'Desativar' : 'Ativar'}</button>` : `<button data-client="${x.id}" aria-label="Ver cliente">${icon('chevron')}</button>`}</td></tr>`).join('')}</tbody></table></div><div class="table-footer">${rows.length} registos · Dados fictícios do piloto</div></section>`
  );
}
function recruitment() {
  const rows = S.applications.filter((x) => tab === 'all' || x.level === tab);
  return (
    head(
      'O próximo talento começa aqui.',
      'Acompanhe candidaturas, formação e integração.',
      btn('Nova candidatura', 'new-application', 'plus', true),
    ) +
    stats([
      ['Candidaturas', S.applications.length, 'bag', 'Talentos em descoberta'],
      [
        'Em análise',
        S.applications.filter((x) => x.status === 'Em análise').length,
        'clock',
        'À espera do próximo passo',
      ],
      [
        'Em formação',
        S.applications.filter((x) => x.status === 'Formação').length,
        'spark',
        'A aprender e a crescer',
      ],
      [
        'Integradas',
        S.applications.filter((x) => x.status === 'Integrada').length,
        'check',
        'Prontas para começar',
      ],
    ]) +
    `<section class="panel"><div class="table-toolbar"><h3>Recrutamento</h3>${btn('Exportar', 'export-applications', 'down')}</div><div class="tabs">${['all', 'Iniciante', 'Com conhecimentos'].map((x) => `<button data-tab="${x}" class="${tab === x ? 'active' : ''}">${x === 'all' ? 'Todas as candidaturas' : x === 'Iniciante' ? 'Iniciantes' : x}</button>`).join('')}</div><div class="table-scroll"><table><thead><tr><th>CANDIDATA</th><th>MUNICÍPIO</th><th>EXPERIÊNCIA</th><th>FORMAÇÃO</th><th>PREÇO</th><th>ESTADO</th><th>INTEGRAÇÃO</th></tr></thead><tbody>${rows.map((x) => `<tr><td><strong>${esc(x.name)}</strong>${receivedStamp(x)}${specificLocation(x)}<div class="tiny">#R-${x.id} · ${esc(x.phone)}</div></td><td>${esc(x.city)}${specificLocation(x)}</td><td>${esc(x.level)}</td><td>${esc(x.training)}</td><td>${euro(x.price)}</td><td><select data-application="${x.id}" aria-label="Estado de ${esc(x.name)}">${['Em análise', 'Aprovada', 'Formação', 'Integrada', 'Recusada'].map((s) => `<option ${x.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td>${x.integrated ? new Date(x.integrated).toLocaleDateString('pt-PT') : '—'}</td></tr>`).join('')}</tbody></table></div></section>`
  );
}
function finance() {
  const f = S.finance;
  return (
    head(
      'Contas claras. Negócio cuidado.',
      'Valores e clientes das marcações confirmadas.',
      btn('Exportar Excel', 'export-finance', 'down'),
    ) +
    `<div class="notice">Atendimentos das profissionais contam a percentagem da Viquissil. Workshops contam apenas inscrições pagas confirmadas.</div>` +
    financeMetrics75() +
    `<section class="panel"><div class="table-toolbar"><h3>Movimentos financeiros</h3></div><div class="table-scroll"><table><thead><tr><th>DATA / ID</th><th>CATEGORIA</th><th>DESCRIÇÃO</th><th>ENTRADA</th><th>SAÍDA</th><th>MÉTODO</th><th>MARCAÇÃO</th><th>RESPONSÁVEL</th></tr></thead><tbody>${f.map((x) => `<tr><td>${new Date(x.created).toLocaleDateString('pt-PT')}<div class="tiny">#M-${x.id}</div></td><td>${esc(x.category)}</td><td>${esc(x.description)}</td><td style="color:var(--green)">${x.incoming ? euro(x.incoming) : '—'}</td><td>${x.outgoing ? euro(x.outgoing) : '—'}</td><td>${esc(x.method)}</td><td>#VQ-${x.booking_id}</td><td>#U-${x.responsible}</td></tr>`).join('')}</tbody></table></div></section>`
  );
}
function services() {
  return (
    head(
      'Beleza, ao seu ritmo.',
      'O seu próximo momento de cuidado começa aqui.',
      '',
      'O SEU MOMENTO, ONDE ESTIVER',
    ) +
    `<div class="hero"><div class="eyebrow">O SALÃO VAI ATÉ SI</div><h2>A sua beleza.<br>O conforto da sua casa.</h2><p>Escolha o serviço, dê-lhe o seu toque e deixe o resto connosco. Profissionais de confiança, ao seu domicílio.</p></div><div class="overview-title"><h3>O que vamos cuidar hoje?</h3><span class="tiny">Personalizado por si, cuidado por nós</span></div><div class="cards">${S.catalog.map((c, i) => `<button class="category-card" data-category="${c.id}"><div class="category-art">${art(i)}</div><section><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p><div><span>A partir de ${campaignPriceHTML(c.base_price)}</span>${icon('arrow')}</div></section></button>`).join('')}</div>`
  );
}
function campaignServiceCents(price) {
  return window.VQPricing?.campaignActive() ? price - Math.round(price * 0.4) : price;
}
function campaignPriceHTML(price) {
  if (price === null || price === undefined) return 'Preço a confirmar';
  if (!window.VQPricing?.campaignActive()) return '<strong>' + euro(price) + '</strong>';
  return '<span class="vq-promo-list"><small class="vq-promo-tag">-40%</small><del class="vq-old-price">' + euro(price) + '</del><strong class="vq-new-price">' + euro(campaignServiceCents(price)) + '</strong></span>';
}
function art(i) {
  if (i % 3 === 0)
    return `<svg viewBox="0 0 250 190" style="height:100%;width:100%;stroke:none" aria-label="Ilustração de tranças"><circle cx="125" cy="90" r="80" fill="#e7cdd5"/><path d="M90 185c-30-40-25-80-20-110 0-60 110-60 110 0 5 35 10 70-15 110" fill="#59413e"/><path d="M100 152v26h50v-26" fill="#bb8068"/><ellipse cx="125" cy="95" rx="38" ry="54" fill="#cb9377"/><path d="M86 83c10-5 15-25 18-40 30 20 30 17 62 29-2-70-87-73-80 11" fill="#46322e"/><path d="M105 97h9m22 0h9" stroke="#714b40" stroke-width="3"/><path d="M115 126q10 6 20 0" stroke="#a16657" stroke-width="2" fill="none"/>${Array.from({ length: 7 }, (_, j) => `<path d="M${77 + j * 4} 55q-12 55-7 130 M${169 + j * 3} 55q12 55 7 130" stroke="${j % 2 ? '#845a48' : '#a2775b'}" stroke-width="3" fill="none" stroke-dasharray="5 2"/>`).join('')}<path d="M95 175q30-13 60 0l32 25H60" fill="#a77383"/></svg>`;
  if (i % 3 === 1)
    return `<svg viewBox="0 0 250 190" style="height:100%;width:100%;stroke:none" aria-label="Ilustração de manicure"><circle cx="125" cy="95" r="75" fill="#e3d6c7"/><path d="m68 190 8-64-11-48q-4-17 7-18 10-2 15 16l8 23-2-60q0-16 10-16 9 0 10 15l5 55 3-71q0-16 10-16t10 16l-1 72 9-59q2-15 12-13 10 2 7 18l-8 75 14-33q7-13 16-7t1 24l-25 68-4 33" fill="#c9957f"/><path d="m97 41 13-1-1-13q-7-10-12 0z M125 29h13V15q-7-9-13 0z M153 41l12 2 2-14q-4-12-11-4z M69 77l12-4-5-13q-8-6-11 2z" fill="#9e546b"/><path d="m80 162 76 7" stroke="#d8b782" stroke-width="5"/></svg>`;
  return `<svg viewBox="0 0 250 190" style="height:100%;width:100%;stroke:none" aria-label="Ilustração de cílios"><circle cx="125" cy="95" r="75" fill="#d9cddd"/><path d="M59 95q66-58 132 0-65 59-132 0" fill="#f6f0f3"/><ellipse cx="125" cy="95" rx="24" ry="29" fill="#9a7f72"/><ellipse cx="125" cy="95" rx="12" ry="18" fill="#4c3c40"/><circle cx="131" cy="87" r="5" fill="white"/><path d="M59 95q66-58 132 0 M66 87l-10-15 M79 77l-7-20 M94 69l-3-22 M111 65l-1-24 M130 65l3-24 M149 69l7-22 M166 77l12-21 M179 86l17-15" fill="none" stroke="#674a5c" stroke-width="3"/><path d="M65 53q50-40 115 0" stroke="#997d93" stroke-width="5" fill="none"/></svg>`;
}
function customize() {
  const c = S.catalog.find((c) => c.id === draft.category_id),
    opts = S.options.filter((x) => x.category_id === c.id),
    total =
      c.base_price +
      opts.filter((x) => draft.options.includes(x.id)).reduce((s, x) => s + x.price, 0);
  return (
    head(
      'Um serviço com o seu toque.',
      `Personalize ${c.name.toLowerCase()} e escolha o seu momento.`,
      btn('Voltar aos serviços', 'back-services', 'arrow'),
      'FEITO À SUA MEDIDA',
    ) +
    `<form id="booking-form"><div class="config-layout"><section class="panel"><div style="display:flex;align-items:center;gap:15px;margin-bottom:24px"><span class="service-icon">${icon('spark')}</span><div><h3 style="margin:0 0 5px">${esc(c.name)}</h3><span class="tiny">Escolha os detalhes que fazem a diferença.</span></div></div>${[
      ...new Set(opts.map((x) => x.group_name)),
    ]
      .map(
        (g) =>
          `<h3>${esc(g)} ${g === 'Complementos' ? '<span class="tiny">· opcional</span>' : ''}</h3><div class="option-grid">${opts
            .filter((x) => x.group_name === g)
            .map(
              (x) =>
                `<button type="button" class="option ${draft.options.includes(x.id) ? 'selected' : ''}" data-option="${x.id}">${draft.options.includes(x.id) ? '✓ ' : ''}${esc(x.label)}<small>${x.price ? '+' + euro(x.price) : 'Incluído'}</small></button>`,
            )
            .join('')}</div>`,
      )
      .join(
        '',
      )}<h3>Quando e onde?</h3><div class="form-grid"><label class="field">Data<input type="date" name="date" min="${new Date().toISOString().slice(0, 10)}" value="${draft.date || ''}" required></label><label class="field">Hora<input type="time" name="time" value="${draft.time || '08:00'}" required></label></div><label class="field">Morada completa<input name="address" required value="${esc(draft.address)}" placeholder="Rua, número, andar e código postal"></label><label class="field">Localidade<input name="city" required value="${esc(draft.city)}" placeholder="Lisboa"></label>${S.addresses?.length ? `<label class="field">Usar morada guardada<select id="saved-address"><option value="">Escolher morada…</option>${S.addresses.map((x) => `<option value="${x.id}">${esc(x.label)} · ${esc(x.address)}</option>`).join('')}</select></label>` : ''}</section><aside class="panel summary"><div class="eyebrow">O SEU MOMENTO DE BELEZA</div><h2 style="font:700 22px Manrope">Resumo do pedido</h2><div class="summary-row"><span>${esc(c.name)}</span><strong>${euro(c.base_price)}</strong></div>${opts
      .filter((x) => draft.options.includes(x.id))
      .map(
        (x) =>
          `<div class="summary-row"><span>${esc(x.label)}</span><span>${euro(x.price)}</span></div>`,
      )
      .join(
        '',
      )}<div class="summary-row total"><span>Total</span><span>${euro(total)}</span></div><div class="summary-note">${icon('shield')} Só paga a reserva de <strong>${euro(Math.round((total * 10) / 100))}</strong> depois de uma profissional aceitar. O restante é pago diretamente à profissional no dia do serviço.</div><button class="btn primary" style="width:100%" type="submit">Enviar pedido ${icon('arrow')}</button><p class="tiny" style="line-height:1.8;margin-top:15px;text-align:center">Sem cobranças nesta fase.<br>A sua morada fica protegida até à confirmação.</p></aside></div></form>`
  );
}
function personalDashboard() {
  const pro = S.user.role === 'professional',
    b = S.bookings,
    mine = b.filter((x) => !pro || x.professional_id === S.user.id);
  return (
    head(
      `Olá, ${esc(S.user.name.split(' ')[0])}.`,
      pro
        ? 'O seu talento transforma o dia de alguém. Vamos começar?'
        : 'Reserve um momento só para si. Nós tratamos do resto.',
      pro
        ? btn('Ver pedidos', 'view-requests', 'bag', true)
        : btn('Marcar um serviço', 'new-booking', 'plus', true),
      'BEM-VINDA AO SEU ESPAÇO',
    ) +
    stats([
      [
        'Próximas marcações',
        mine.filter((x) => x.status === 'confirmed').length,
        'calendar',
        'O seu próximo cuidado',
      ],
      [
        pro ? 'Pedidos disponíveis' : 'Pedidos em curso',
        b.filter((x) => x.status === 'pending').length,
        'bag',
        'À espera do próximo passo',
      ],
      [
        'Serviços concluídos',
        mine.filter((x) => x.status === 'completed').length,
        'check',
        'Momentos de beleza',
      ],
      [
        pro ? 'Avaliação média' : 'As suas avaliações',
        pro ? `★ ${S.professional.rating.toFixed(1)}` : S.reviews.length,
        'star',
        'O cuidado faz a diferença',
      ],
    ]) +
    (!pro
      ? `<div class="hero"><div class="eyebrow">BELEZA QUE VAI ATÉ SI</div><h2>O seu próximo look<br>começa em casa.</h2><p>Tranças, unhas ou cílios: escolha o seu cuidado e personalize cada detalhe.</p><button class="btn primary" data-page="services">Descobrir serviços ${icon('arrow')}</button></div>`
      : '') +
    `<div class="overview-title"><h3>As suas marcações</h3><button class="tiny" data-page="bookings">Ver todas ${icon('arrow')}</button></div><div class="book-cards">${
      mine
        .filter((x) => ['confirmed', 'awaiting_payment'].includes(x.status))
        .slice(0, 4)
        .map(bookingCard)
        .join('') || '<section class="panel empty">Ainda não tem marcações confirmadas.</section>'
    }</div>`
  );
}
function bookingCard(b) {
  return `<article class="booking-card"><header><span class="tiny">#VQ-${String(b.id).padStart(4, '0')}</span>${badge(b.status)}</header><h3>${esc(b.category)}</h3>${receivedStamp(b)}${specificLocation(b)}<p>${icon('calendar')} ${date(b.date)} · ${esc(b.time)}<br>${icon('pin')} ${esc(b.city)}${b.professional_name ? '<br>' + icon('spark') + ' ' + esc(b.professional_name) : ''}</p><div class="price">${bookingListAmounts(b)}</div><div class="buttons"><button class="btn" data-booking="${b.id}">Ver detalhes ${icon('arrow')}</button>${S.user.role === 'professional' && b.status === 'pending' ? `<button class="btn primary" data-book-action="accept" data-id="${b.id}">Aceitar pedido</button>` : ''}</div></article>`;
}
function requests() {
  const b = S.bookings.filter((x) => x.status === 'pending');
  return (
    head(
      'O seu próximo cuidado espera por si.',
      'Pedidos compatíveis com os distritos escolhidos e especialidades.',
      '',
      'PEDIDOS DISPONÍVEIS',
    ) +
    `<div class="notice">A primeira aceitação válida garante a atribuição. A morada e os dados da cliente ficam protegidos até à confirmação.</div><div class="book-cards">${b.map(bookingCard).join('') || '<section class="panel empty">Não há pedidos compatíveis de momento. Confirme os distritos escolhidos e a disponibilidade.</section>'}</div>`
  );
}
function profile() {
  const u = S.user;
  return (
    head('O seu perfil, à sua medida.', 'Mantenha os seus contactos atualizados.') +
    `<div class="config-layout"><section class="panel"><form id="profile-form"><h3>Dados pessoais <span class="tiny">· #U-${u.id}</span></h3><label class="field">Nome completo<input name="name" required value="${esc(u.name)}"></label><div class="form-grid">${phoneField('phone', 'Telemóvel *', u.phone)}<label class="field">Email<input type="email" disabled value="${esc(u.email)}"></label></div><label class="field">Morada<input name="address" value="${esc(u.address)}"></label><label class="field">Localidade<input name="city" value="${esc(u.city)}"></label><button class="btn primary">Guardar alterações</button></form></section><section class="panel"><h3>${S.user.role === 'client' ? 'Moradas guardadas' : 'A sua conta'}</h3>${S.user.role === 'client' ? `${(S.addresses || []).map((a) => `<p class="detail-list"><strong>${esc(a.label)}</strong><br>${esc(a.address)}<br>${esc(a.city)}</p>`).join('') || '<p class="tiny">Use apenas moradas fictícias nesta demonstração.</p>'}<button class="btn" data-action="new-address">${icon('plus')} Adicionar morada</button>` : `<p class="detail-list">Perfil: <strong>${roleName()}</strong><br>O acesso aos dados é limitado às suas permissões.</p>`}</section></div>`
  );
}
function availability() {
  const p = S.professional;
  return (
    head(
      'O seu tempo, as suas zonas.',
      'Escolha quando está disponível para receber novos pedidos.',
    ) +
    `<section class="panel" style="padding:25px;max-width:650px"><form id="availability-form"><label class="field">Disponibilidade<select name="available"><option value="1" ${p.available ? 'selected' : ''}>Disponível para novos pedidos</option><option value="0" ${!p.available ? 'selected' : ''}>Indisponível</option></select></label><label class="field">Zonas de atendimento (separadas por vírgula)<input name="zones" value="${esc(JSON.parse(p.zones).join(', '))}" required></label><p class="detail-list">Especialidades: <strong>${JSON.parse(p.skills).map(esc).join(' · ')}</strong></p><div class="notice">Neste MVP, fica reservado o dia inteiro por cada pedido aceite. A gestão de horários por duração do serviço está prevista para a próxima fase.</div><button class="btn primary">Guardar disponibilidade</button></form></section>`
  );
}
function reviews() {
  return (
    head('O cuidado, nas suas palavras.', 'Cada avaliação ajuda a tornar a experiência melhor.') +
    `<section class="panel">${S.reviews.map((r) => `<article class="review"><span class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span><p>“${esc(r.comment)}”</p><strong style="font-size:11px">${esc(r.client_name)}</strong><span class="tiny"> · Marcação #${r.booking_id}</span></article>`).join('') || '<div class="empty">As avaliações dos serviços concluídos vão aparecer aqui.</div>'}</section>`
  );
}
function catalog() {
  return (
    head(
      'Cada serviço, infinitas possibilidades.',
      'Categorias e complementos configuráveis, sem alterar o código.',
      btn('Adicionar categoria', 'new-category', 'plus', true),
    ) +
    `<div class="cards">${S.catalog.map((c, i) => `<section class="category-card"><div class="category-art">${art(i)}</div><section><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p><div><span>Base: <strong>${euro(c.base_price)}</strong></span><button class="btn" data-add-option="${c.id}">${icon('plus')} Opção</button></div><p style="margin-top:15px">${S.options.filter((x) => x.category_id === c.id).length} opções configuradas</p></section></section>`).join('')}</div>`
  );
}
function settings() {
  const s = S.settings;
  return (
    head(
      'As regras do seu negócio.',
      'Configurações editáveis para acompanhar a evolução da Viquissil.',
    ) +
    `<div class="config-layout"><section class="panel"><form id="settings-form"><h3>Reservas e remarcações</h3><p>Pedidos sem expiração automática. Só a direção verifica o sinal recebido.</p><label class="field">Instagram para pagamentos (sem @)<input name="instagram_handle" maxlength="30" value="${esc(s.instagram_handle || '')}" placeholder="Nome de utilizador oficial"></label><p>As marcações apenas podem ser remarcadas, mantendo o valor pago. Reserva fixa de 10%.</p><div class="form-grid">${[
      ['approval_minimum', 'Critério mínimo de aprovação (%)'],
      ['beginner_price', 'Formação presencial (€)'],
      ['workshop_price', 'Workshop online (€)'],
    ]
      .map(
        ([k, l]) =>
          `<label class="field">${l}<input name="${k}" type="number" min="1" step="0.01" value="${s[k]}" required></label>`,
      )
      .join(
        '',
      )}</div><button class="btn primary">Guardar definições</button></form></section><aside class="panel"><h3>Ambiente de testes</h3><p class="detail-list">Pagamentos: <strong>por Instagram, verificados pela direção</strong><br>Notificações: <strong>apenas na aplicação</strong><br>Dados: <strong>guardados na sua conta</strong></p><div class="notice">Sem cobrança na aplicação. Configure acima o perfil oficial do Instagram para as clientes o contactarem.</div><button class="btn" data-action="audit">${icon('shield')} Registo de alterações</button></aside></div>`
  );
}
function detail(id) {
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  let opts = [];
  try {
    opts = JSON.parse(b.options);
  } catch {}
  const owner = b.client_id === S.user.id,
    pro = b.professional_id === S.user.id,
    role = S.user.role;
  modal(
    `<span class="eyebrow">MARCAÇÃO #VQ-${String(b.id).padStart(4, '0')}</span><h2 style="margin-top:12px">${esc(b.category)}</h2>${badge(b.status)}<p class="detail-list">${opts.map(esc).join(' · ')}<br><strong>${date(b.date)} · ${esc(b.time)}</strong><br>${esc(b.district || b.city)}${b.client_phone ? '<br>Telefone: ' + esc(b.client_phone) : ''}${b.client_instagram ? '<br>Instagram: ' + esc(b.client_instagram) : ''}${b.address ? '<br>' + esc(b.address) : '<br>Morada protegida até à confirmação.'}<br>Cliente: <strong>${esc(b.client_name)}</strong><br>Profissional: <strong>${esc(b.professional_name || 'Por atribuir')}</strong></p><div class="summary-row total"><span>Total</span><span>${euro(b.total)}</span></div><div class="summary-row"><span>${b.material_total ? 'A pagar agora (sinal + material)' : 'Reserva Viquissil'}</span><strong>${euro(dueNow(b))}</strong></div><div class="summary-row"><span>Diretamente à profissional</span><strong>${euro(remainingDue(b))}</strong></div><p>Pagamento: ${esc({ pending: 'Pendente', confirmed: 'Confirmado', failed: 'Falhado', refunded: 'Reembolsado', processing: 'Em processamento' }[b.payment_status])}</p><div class="buttons" style="flex-wrap:wrap">${role === 'professional' && b.status === 'pending' ? `<button class="btn" data-book-action="decline" data-id="${b.id}">Recusar</button><button class="btn primary" data-book-action="accept" data-id="${b.id}">Aceitar pedido</button>` : ''}${owner && ['pending', 'awaiting_payment', 'confirmed'].includes(b.status) ? `<button class="btn" data-book-action="reschedule" data-id="${b.id}">Remarcar</button>` : ''}${pro && b.status === 'confirmed' ? `<button class="btn primary" data-book-action="complete" data-id="${b.id}">Registar conclusão</button>` : ''}${owner && b.status === 'completed' && !S.reviews.some((r) => r.booking_id === b.id) ? `<button class="btn primary" data-book-action="review" data-id="${b.id}">Avaliar serviço</button>` : ''}<button class="btn" data-book-action="issue" data-id="${b.id}">Comunicar problema / atraso</button></div>`,
  );
}
function login(register = false) {
  $('#app').innerHTML =
    `<main class="login-wrap"><section class="login-brand"><div class="brand">viquissil<span>✳</span></div><h1>A beleza está<br>onde você está.</h1><p>Profissionais de confiança. Um cuidado à sua medida. Tudo no conforto da sua casa.</p></section><section class="login-form"><div><div class="eyebrow">BELEZA QUE VAI ATÉ SI</div><h2>${register ? 'O seu cuidado começa aqui.' : 'É bom tê-la por aqui.'}</h2><p>${register ? 'Crie a sua conta para reservar o seu momento.' : 'Entre no seu espaço e descubra um novo jeito de cuidar de si.'}</p><form id="${register ? 'register' : 'login'}-form">${register ? '<label class="field">Nome completo<input name="name" autocomplete="name" required></label><label class="field">Telefone<input name="phone" autocomplete="tel" required></label><label class="field">Morada<input name="address" autocomplete="street-address" required></label><label class="field">Localidade<input name="city" required></label>' : ''}<label class="field">Email<input name="email" type="email" autocomplete="email" required placeholder="O seu email"></label><label class="field">Palavra-passe<input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" ${register ? 'minlength="6"' : ''} required placeholder="${register ? 'Pelo menos 6 caracteres' : 'A sua palavra-passe'}"></label><div class="form-error" id="login-error"></div><button class="btn primary">${register ? 'Criar conta' : 'Entrar no meu espaço'} ${icon('arrow')}</button></form><button class="login-link" data-action="${register ? 'show-login' : 'show-register'}">${register ? 'Já tem conta? Entrar' : 'Primeira visita? Criar a minha conta'}</button><div class="demo-access"><p>EXPLORAR A DEMONSTRAÇÃO · DADOS FICTÍCIOS</p><div class="demo-roles">${[
      ['direcao', 'Direção'],
      ['cliente', 'Cliente'],
      ['profissional', 'Profissional'],
      ['equipa', 'Equipa'],
    ]
      .map(([r, t]) => `<button data-demo="${r}">${t}</button>`)
      .join(
        '',
      )}</div><p style="margin-top:12px">Pagamentos simulados. Sem mensagens para contactos reais.</p></div></div></section></main>`;
}
function exportRows(rows, name) {
  if (!rows?.length) return toast('Sem dados para exportar.');
  const safe = (v) => {
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
    return /^[=+@\-\t\r]/.test(s) ? "'" + s : s;
  };
  const keys = Object.keys(rows[0]),
    xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Viquissil"><Table>${[keys, ...rows.map((r) => keys.map((k) => r[k]))].map((row) => '<Row>' + row.map((v) => `<Cell><Data ss:Type="String">${esc(safe(v))}</Data></Cell>`).join('') + '</Row>').join('')}</Table></Worksheet></Workbook>`;
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.ms-excel' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `viquissil-${name}.xls`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Exportação Excel preparada.');
}
function formModal(title, fields, formId, extra = '') {
  modal(
    `<h2>${title}</h2>${extra}<form id="${formId}">${fields}<div class="buttons"><button type="button" class="btn" data-action="close">Voltar</button><button class="btn primary">Guardar</button></div></form>`,
  );
}
const input = (name, label, type = 'text', value = '', required = true) =>
  name === 'phone'
    ? phoneField(name, label, value, required)
    : `<label class="field">${label}${required && !label.includes('*') ? ' *' : ''}<input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} ${name === 'phone' ? 'inputmode="numeric" pattern="[0-9]{9}" minlength="9" maxlength="9" title="Introduza 9 dígitos, sem espaços nem indicativo"' : ''}></label>`;
function navigate(p) {
  page = p;
  tab = 'all';
  search = '';
  pageNumber = 1;
  render();
  window.scrollTo(0, 0);
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button,[data-page]');
  if (!el) return;
  run(async () => {
    if (el.dataset.page) {
      navigate(el.dataset.page);
      return;
    }
    if (el.dataset.demo) {
      el.disabled = true;
      try {
        await api('login', 'POST', {});
        page = 'dashboard';
        await refresh();
      } finally {
        el.disabled = false;
      }
      return;
    }
    if (el.dataset.period) {
      period = el.dataset.period;
      render();
      return;
    }
    if (el.dataset.tab) {
      tab = el.dataset.tab;
      pageNumber = 1;
      render();
      return;
    }
    if (el.dataset.pagination) {
      pageNumber = Number(el.dataset.pagination);
      render();
      return;
    }
    if (el.dataset.booking) {
      detail(el.dataset.booking);
      return;
    }
    if (el.dataset.client) {
      const u = S.clients.find((x) => x.id === Number(el.dataset.client));
      modal(
        `<h2>${esc(u.name)}</h2><p class="detail-list">${esc(u.email)}<br>${esc(u.phone)}<br>${esc(u.address)} · ${esc(u.city)}</p><h3>Histórico de marcações</h3>${
          S.bookings
            .filter((x) => x.client_id === u.id)
            .map(
              (x) =>
                `<button class="vq-agenda-row" data-booking="${x.id}"><strong>${date(x.date)} · ${esc(x.time)}</strong><span>${esc(x.category)} · ${esc(x.professional_name || 'Por atribuir')}</span>${badge(x.status)}</button>`,
            )
            .join('') || '<p>Sem marcações.</p>'
        }`,
      );
      return;
    }
    if (el.dataset.category) {
      draft = {
        category_id: Number(el.dataset.category),
        options: [],
        address: S.user.address || '',
        city: S.user.city || 'Lisboa',
      };
      for (const g of ['Espessura', 'Comprimento']) {
        let o = S.options.find((x) => x.category_id === draft.category_id && x.group_name === g);
        if (o) draft.options.push(o.id);
      }
      page = 'customize';
      render();
      return;
    }
    if (el.dataset.option) {
      const form = $('#booking-form');
      Object.assign(draft, Object.fromEntries(new FormData(form)));
      const id = Number(el.dataset.option),
        o = S.options.find((x) => x.id === id);
      if (['Espessura', 'Comprimento'].includes(o.group_name))
        draft.options = draft.options.filter(
          (x) => S.options.find((v) => v.id === x).group_name !== o.group_name,
        );
      else if (draft.options.includes(id)) {
        draft.options = draft.options.filter((x) => x !== id);
        render();
        return;
      }
      draft.options.push(id);
      render();
      return;
    }
    if (el.dataset.togglePro) {
      const id = Number(el.dataset.togglePro),
        p = S.professionals.find((x) => x.user_id === id);
      await api('professionals/' + id, 'PATCH', { active: !p.active });
      await refresh();
      toast('Estado atualizado.');
      return;
    }
    if (el.dataset.addOption) {
      formModal(
        'Nova opção de serviço',
        `<input type="hidden" name="category_id" value="${el.dataset.addOption}">${input('name', 'Nome da opção')}${input('group_name', 'Grupo (Espessura, Comprimento ou Complementos)', 'text', 'Complementos')}${input('price', 'Preço adicional (€)', 'number', '0')}`,
        'option-form',
      );
      return;
    }
    if (el.dataset.bookAction) {
      const id = Number(el.dataset.id),
        action = el.dataset.bookAction,
        b = S.bookings.find((x) => x.id === id);
      if (action === 'pay') {
        detail(id);
        return;
      }
      if (action === 'review') {
        formModal(
          'Como correu o seu cuidado?',
          `<input type="hidden" name="id" value="${id}"><label class="field">Avaliação<select name="rating">${[5, 4, 3, 2, 1].map((x) => `<option value="${x}">${'★'.repeat(x)}</option>`).join('')}</select></label><label class="field">O seu comentário<textarea name="comment" required></textarea></label>`,
          'review-form',
        );
        return;
      }
      if (action === 'issue') {
        formModal(
          'Estamos aqui para ajudar.',
          `<input type="hidden" name="id" value="${id}"><label class="field">Problema ou atraso<textarea name="message" required></textarea></label>`,
          'issue-form',
        );
        return;
      }
      if (action === 'reschedule') {
        formModal(
          'Escolher um novo momento.',
          `<input type="hidden" name="id" value="${id}">${input('date', 'Nova data', 'date')}${input('time', 'Nova hora', 'time', '10:00')}`,
          'reschedule-form',
        );
        return;
      }
      if (action === 'cancel') {
        modal(
          `<h2>Cancelar esta marcação?</h2><p>Reservas pagas são reembolsadas de acordo com o prazo de cancelamento configurado. Cancelamentos próximos do serviço precisam de análise da equipa.</p><div class="buttons"><button class="btn" data-action="close">Manter marcação</button><button class="btn primary" data-cancel="${id}">Confirmar cancelamento</button></div>`,
        );
        return;
      }
      await api(`bookings/${id}/${action}`, 'POST', {});
      close();
      await refresh();
      toast(
        action === 'accept'
          ? 'Pedido atribuído. Marcação confirmada.'
          : action === 'complete'
            ? 'Serviço concluído. A cliente pode agora avaliar.'
            : 'Pedido recusado.',
      );
      return;
    }
    if (el.dataset.cancel) {
      await api(`bookings/${el.dataset.cancel}/cancel`, 'POST', {});
      close();
      await refresh();
      toast('Marcação cancelada.');
      return;
    }
    const action = el.dataset.action;
    if (!action) return;
    if (action === 'close') return close();
    if (action === 'menu') return $('.sidebar').classList.toggle('open');
    if (action === 'show-register') return login(true);
    if (action === 'show-login') return login();
    if (action === 'logout') {
      await api('logout', 'POST', {});
      S = null;
      page = 'dashboard';
      login();
      return;
    }
    if (action === 'new-booking' || action === 'back-services') {
      navigate('services');
      return;
    }
    if (action === 'view-requests') {
      navigate('requests');
      return;
    }
    if (action === 'pending-payments') {
      page = 'bookings';
      tab = 'awaiting_payment';
      pageNumber = 1;
      render();
      return;
    }
    if (action === 'notifications') {
      modal(
        `<h2>O seu centro de notificações.</h2><p>As novidades dos seus pedidos, todas aqui.</p>${S.notifications.map((n) => `<article class="notification"><strong>${esc(n.kind)}</strong><p>${esc(n.message)}</p><span class="tiny">${new Date(n.created).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })} · #${n.booking_id}</span></article>`).join('') || '<p>Ainda não tem notificações.</p>'}`,
      );
      await api('notifications/read', 'POST', {});
      S.notifications.forEach((n) => (n.read = 1));
      return;
    }
    if (action === 'support') {
      modal(
        '<h2>Conte com a nossa equipa.</h2><p>Para um assunto sobre uma marcação, abra os respetivos detalhes e escolha “Comunicar problema / atraso”. O pedido fica registado para a direção.</p><p>Durante os testes, as mensagens ficam apenas na aplicação.</p>',
      );
      return;
    }
    if (action === 'report') {
      exportRows(
        selectedBookings().map((b) => ({
          ID: b.id,
          Data: b.date,
          Serviço: b.category,
          Localidade: b.city,
          Estado: labels[b.status],
          Total_EUR: b.total / 100,
          Comissão_EUR: b.commission / 100,
          Pagamento: b.payment_status,
        })),
        'relatorio-' + period,
      );
      return;
    }
    if (action.startsWith('export-')) {
      const kind = action.slice(7);
      const rows =
        kind === 'bookings'
          ? S.bookings.filter(
              (b) =>
                (tab === 'all' || b.status === tab) &&
                (!search || JSON.stringify(b).toLowerCase().includes(search.toLowerCase())),
            )
          : S[kind];
      exportRows(rows, kind);
      return;
    }
    if (action === 'new-address') {
      formModal(
        'Um lugar para cuidar de si.',
        `${input('label', 'Nome da morada', 'text', 'Casa')}${input('address', 'Morada completa')}${input('city', 'Localidade')}`,
        'address-form',
      );
      return;
    }
    if (action === 'new-category') {
      formModal(
        'Uma nova possibilidade.',
        `${input('name', 'Nome da categoria')}${input('description', 'Descrição')}${input('price', 'Preço base (€)', 'number', '0')}`,
        'category-form',
      );
      return;
    }
    if (action === 'new-application') {
      formModal(
        'Conhecer um novo talento.',
        `${input('name', 'Nome completo')}${input('phone', 'Telefone')}${input('city', 'Localidade')}<label class="field">Experiência<select name="level"><option>Iniciante</option><option>Com conhecimentos</option></select></label>`,
        'application-form',
      );
      return;
    }
    if (action === 'audit') {
      modal(
        `<h2>Registo de alterações.</h2><p>Operações registadas no servidor.</p>${S.audit.map((a) => `<div class="notification"><strong>${esc(a.action)}</strong><p>#U-${a.user_id} · Registo ${esc(a.record_id)} · ${new Date(a.created).toLocaleString('pt-PT')}</p></div>`).join('') || '<p>Ainda sem alterações.</p>'}`,
      );
    }
  });
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    const pos = e.target.selectionStart;
    search = e.target.value;
    pageNumber = 1;
    render();
    $('#search')?.focus();
    $('#search')?.setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', (e) =>
  run(async () => {
    if (e.target.dataset.application) {
      await api('applications/' + e.target.dataset.application, 'PATCH', {
        status: e.target.value,
      });
      await refresh();
      toast('Candidatura atualizada.');
    }
    if (e.target.id === 'saved-address') {
      const a = S.addresses.find((x) => x.id === Number(e.target.value));
      if (a) {
        Object.assign(draft, Object.fromEntries(new FormData($('#booking-form'))), {
          address: a.address,
          city: a.city,
        });
        render();
      }
    }
  }),
);
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target,
    d = Object.fromEntries(new FormData(f)),
    submit = f.querySelector('button[type="submit"],button:not([type])');
  run(async () => {
    if (submit) submit.disabled = true;
    try {
      switch (f.getAttribute('id')) {
        case 'login-form':
          await api('login', 'POST', d);
          page = 'dashboard';
          await refresh();
          break;
        case 'register-form':
          await api('register', 'POST', d);
          await api('login', 'POST', { email: d.email, password: d.password });
          await refresh();
          break;
        case 'booking-form': {
          const result = await api('bookings', 'POST', {
            ...d,
            category_id: draft.category_id,
            options: draft.options,
          });
          page = 'bookings';
          tab = 'all';
          pageNumber = 1;
          await refresh();
          toast(
            result.eligible
              ? `Pedido enviado a ${result.eligible} profissionais elegíveis.`
              : 'Pedido criado. A equipa vai procurar uma profissional para a sua zona.',
          );
          await startCheckout96('booking', result);
          break;
        }
        case 'profile-form':
          await api('profile', 'PATCH', d);
          await refresh();
          toast('Perfil atualizado.');
          break;
        case 'availability-form':
          await api('availability', 'PATCH', {
            available: d.available === '1',
            zones: d.zones
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean),
          });
          await refresh();
          toast('Disponibilidade guardada.');
          break;
        case 'settings-form':
          await api('settings', 'PATCH', d);
          await refresh();
          toast('Definições guardadas.');
          break;
        case 'address-form':
          await api('addresses', 'POST', d);
          close();
          await refresh();
          toast('Morada guardada.');
          break;
        case 'category-form':
        case 'option-form':
          await api('catalog', 'POST', { ...d, base_price: Math.round(Number(d.price) * 100) });
          close();
          await refresh();
          toast('Catálogo atualizado.');
          break;
        case 'application-form': {
          const beginner = d.level === 'Iniciante';
          await api('applications', 'POST', {
            ...d,
            training: beginner ? 'Presencial intensiva' : 'Workshop online',
            price: Math.round(
              (beginner ? S.settings?.beginner_price || 250 : S.settings?.workshop_price || 85) *
                100,
            ),
          });
          close();
          await refresh();
          toast('Candidatura registada.');
          break;
        }
        case 'review-form':
        case 'issue-form':
        case 'reschedule-form': {
          const action = f.getAttribute('id').split('-')[0];
          await api(`bookings/${d.id}/${action}`, 'POST', d);
          close();
          await refresh();
          toast(action === 'review' ? 'Obrigada pela sua avaliação.' : 'Pedido atualizado.');
          break;
        }
      }
    } catch (err) {
      if ($('#login-error')) $('#login-error').textContent = err.message;
      else throw err;
    } finally {
      if (submit) submit.disabled = false;
    }
  });
});
function showPortfolioPhoto(url, label) {
  if (!/^\/api\/uploads\//.test(url)) return;
  const viewer = document.createElement('dialog');
  viewer.setAttribute('aria-label', 'Fotografia do portefólio');
  viewer.style.cssText = 'width:min(95vw,1000px);max-width:95vw;max-height:90vh;padding:12px;background:#171717;color:white;box-sizing:border-box;overflow:auto;text-align:center';
  const closePhoto = document.createElement('button');
  closePhoto.type = 'button';
  closePhoto.setAttribute('aria-label', 'Fechar fotografia');
  closePhoto.textContent = '✕';
  closePhoto.style.cssText = 'display:block;position:sticky;top:0;margin:0 0 8px auto;width:48px;height:48px;border-radius:50%;border:0;background:white;color:#111;font-size:25px;cursor:pointer;z-index:1';
  closePhoto.addEventListener('click', (event) => {
    event.stopPropagation();
    viewer.close();
  });
  const photo = document.createElement('img');
  photo.src = url;
  photo.alt = label || 'Fotografia do portefólio';
  photo.style.cssText = 'display:block;max-width:100%;max-height:calc(85vh - 76px);object-fit:contain;margin:0 auto';
  viewer.append(closePhoto, photo);
  viewer.addEventListener('close', () => viewer.remove(), { once: true });
  document.body.append(viewer);
  viewer.showModal();
  closePhoto.focus();
}
$('#modal').addEventListener('click', (e) => {
  const portfolioPhoto = e.target.closest('[data-portfolio-photo]');
  if (portfolioPhoto) {
    e.preventDefault();
    e.stopPropagation();
    showPortfolioPhoto(portfolioPhoto.dataset.portfolioPhoto, portfolioPhoto.textContent.trim());
    return;
  }
  if (e.target === $('#modal')) {
    const r = $('#modal').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      close();
  }
});
const districts = ['Lisboa', 'Margem Sul'];
const selectDistrict = (name, value = 'Lisboa') =>
  `<select name="${name}">${districts.map((x) => `<option ${x === value ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
let entry = 0,
  entryRole = 'client',
  regStep = 0,
  reg = {},
  bookStep = 0,
  extraPage = 0;
const oldNav = navItems,
  oldContent = content,
  oldProfile = profile,
  oldDetail = detail;
navItems = () => {
  const n = oldNav();
  if (S.user.role === 'admin')
    n.splice(1, 0, ['regions', 'users', 'Comunidade'], ['marketing', 'chart', 'Marketing']);
  if (S.user.role === 'staff')
    return [
      ['marketing', 'chart', 'Relatórios de marketing'],
      ['profile', 'users', 'O meu perfil'],
    ];
  return n;
};
content = () =>
  page === 'regions' ? regions() : page === 'marketing' ? marketing() : oldContent();
const shell = (body, step = 0, total = 1) =>
  `<main class="journey"><a class="wordmark" href="/">VIQUISSIL<span>SERVIÇOS DE BELEZA</span></a><div class="progress"><i style="width:${(100 * step) / total}%"></i></div><section class="journey-body">${body}</section><p class="tiny">Dados guardados na Viquissil · ${S?.payments_online ? 'pagamento seguro com Stripe' : 'pagamento por Instagram'}</p></main>`;
login = () => {
  if (location.hash === '#direcao' || location.hash === '#equipa') {
    const admin = location.hash === '#direcao';
    $('#app').innerHTML = shell(
      `<span class="eyebrow">ACESSO ${admin ? 'DA DIREÇÃO' : 'POR CONVITE'}</span><h1>${admin ? 'O seu centro de decisão.' : 'Equipa técnica.'}</h1><p>Entrada de demonstração no espaço privado da Iliana.</p><button class="btn primary" data-demo="${admin ? 'direcao' : 'equipa'}">Explorar com registos da Viquissil →</button>`,
    );
    return;
  }
  if (entry === 0) {
    $('#app').innerHTML =
      `<main class="splash"><img src="/assets/logo.png?v=black-1" alt="Viquissil · Serviços de beleza"><button data-v="start" aria-label="Continuar">→</button><small>O seu momento. No seu espaço.</small></main>`;
    return;
  }
  if (entry === 1) {
    $('#app').innerHTML = shell(
      `<div class="eyebrow">BEM-VINDA À VIQUISSIL</div><h1>A beleza começa<br>com uma escolha.</h1><p>Serviços de beleza em Lisboa e na Margem Sul. Marcações, workshops e oportunidades na equipa.</p><p>Como quer fazer parte da nossa comunidade?</p><div class="choice-pair"><button class="choice" data-role="client"><span>01</span><h2>Sou cliente</h2><p>O seu cuidado, no conforto de casa.</p>→</button><button class="choice" data-role="professional"><span>02</span><h2>Sou profissional</h2><p>O seu talento, novas oportunidades.</p>→</button></div>`,
      1,
      3,
    );
    return;
  }
  if (entry === 3) return registration();
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-v="roles">← Voltar</button><div class="eyebrow">${entryRole === 'client' ? 'CLIENTE' : 'PROFISSIONAL'}</div><h1>O seu espaço espera por si.</h1><form id="login-form">${input('email', 'Email', 'email')}${input('password', 'Palavra-passe', 'password')}<div id="login-error"></div><button class="btn primary">Entrar →</button></form><button class="text-btn" data-v="register">Criar conta, passo a passo →</button><button class="text-btn" data-v="forgot">Esqueci-me da palavra-passe</button><hr><p class="tiny">EXPERIMENTAR SEM REGISTO</p><button class="btn" data-demo="${entryRole === 'client' ? 'cliente' : 'profissional'}">Explorar demonstração →</button>`,
    2,
    3,
  );
};
function registration() {
  let steps = [
    ['name', 'Como se chama?', input('name', 'Nome completo', 'text', reg.name || '')],
    [
      'phone',
      'Qual é o seu contacto?',
      input('phone', 'Número de telefone', 'tel', reg.phone || ''),
    ],
    [
      'email',
      'Qual é o seu email?',
      input('email', 'Email para entrar e recuperar a conta', 'email', reg.email || ''),
    ],
    ['city', 'Está em Lisboa ou na Margem Sul?', selectDistrict('city', reg.city)],
    [
      'address',
      'Onde vamos até si?',
      input('address', 'Morada completa e código postal', 'text', reg.address || ''),
    ],
    [
      'source',
      'Como soube da Viquissil?',
      `<select name="source">${['Amigos ou família', 'TikTok', 'Instagram', 'Facebook', 'Google', 'YouTube', 'Notícias ou artigo de blog', 'Vlog', 'App Store / Google Play', 'Email / notificações', 'Outros'].map((x) => `<option>${x}</option>`).join('')}</select>`,
    ],
  ];
  if (entryRole === 'professional')
    steps.push(
      [
        'skills',
        'O que quer aprender ou fazer?',
        `<div class="option-grid">${['Tranças', 'Locs', 'Sobrancelhas'].map((x) => `<label class="choice-small"><input type="checkbox" name="skills" value="${x}" ${reg.skills?.includes(x) ? 'checked' : ''}> ${x}</label>`).join('')}</div>`,
      ],
      [
        'experience',
        'O seu ponto de partida.',
        `<label class="field">Já tem alguma base?<select name="experience"><option>Sem experiência</option><option>Com experiência</option></select></label>${input('days', 'Dias disponíveis', 'text', reg.days || '')}${input('hours', 'Horário disponível', 'text', reg.hours || '')}`,
      ],
      [
        'investment',
        'Vamos investir no seu talento?',
        `<div class="training"><h2>Formação de integração</h2><strong>250 € <small>/ 1 dia</small></strong><p>Após a formação e a aprovação da direção, poderá integrar a equipa.</p></div><label class="field">Disponível para investir?<select name="investment"><option>Sim</option><option>Quero falar com a direção</option></select></label>`,
      ],
      [
        'materials',
        'Tudo pronto para começar?',
        `<p>Assinale os materiais e envie as fotografias para análise da direção.</p>${['Pentes e escovas', 'Material de higiene e desinfeção', 'Ferramentas da especialidade', 'Consumíveis e proteção'].map((x) => `<label class="choice-small"><input type="checkbox" name="materials" value="${x}"> ${x}</label>`).join('')}<label class="field">Fotos dos materiais<input type="file" name="photos" accept="image/*" multiple></label>`,
      ],
    );
  steps.push(
    [
      'password',
      'Proteja o seu espaço.',
      input('password', 'Crie uma palavra-passe (mínimo 6 caracteres)', 'password'),
    ],
    [
      'terms',
      'Estamos de acordo?',
      `<div class="notice">${terms(entryRole)}</div>${entryRole === 'professional' ? '<label class="choice-small"><input type="checkbox" name="eligibility" required> Sou mulher e tenho 16 anos ou mais.</label>' : ''}<label class="choice-small"><input type="checkbox" name="terms" required> Li e aceito os termos e as condições.</label>`,
    ],
  );
  const st = steps[regStep];
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-v="regback">← Voltar</button><span class="eyebrow">PASSO ${regStep + 1} DE ${steps.length}</span><h1>${st[1]}</h1><form id="journey-register">${st[2]}<input type="hidden" name="last" value="${regStep === steps.length - 1}"><p id="reg-error" role="alert"></p><button class="btn primary">${regStep === steps.length - 1 ? 'Concluir registo' : 'Continuar'} →</button></form>`,
    regStep + 1,
    steps.length,
  );
}
const terms = (role) =>
  role === 'client'
    ? (S?.payments_online
        ? 'O pedido é aprovado assim que o sinal de 10% for pago online, com segurança, através da Stripe.'
        : 'O pedido só é aprovado após a direção verificar o recebimento do sinal de 10%, combinado por Instagram.') +
      ' Não expira automaticamente. As marcações apenas podem ser remarcadas. O valor já pago mantém-se como saldo associado à marcação na aplicação. O sinal corresponde a 10% apenas do serviço. O material é pago na totalidade com o sinal. ' +
      (Number(draft?.category_id) === 3
        ? 'Manutenção de cílios: até 7 dias aplica-se a primeira tabela; 8–14 dias, a segunda; 15–21 dias, confirme com a direção; após 3 semanas, nova aplicação.'
        : '') +
      ''
    : 'A profissional é responsável por levar todos os materiais necessários e assegurar higiene e qualidade. Qualquer impedimento ou cancelamento tem de ser comunicado à direção. Três avaliações de 1–2 estrelas seguidas no atendimento originam cartão vermelho e workshop online com Iliana. Maus resultados são analisados pela direção; três consecutivos originam suspensão para revisão da expulsão. A integração depende da formação e aprovação dos materiais.';
function regions() {
  const m = S.business_summary || {},
    clients = S.clients.filter((c) => (m.client_ids || []).includes(c.id)),
    pros = S.professionals.filter((p) => (m.professional_ids || []).includes(p.user_id));
  const rows = [
    [
      'Número de clientes',
      m.clients || 0,
      'users',
      'Com marcações confirmadas ou concluídas',
      'clients',
    ],
    [
      'Número de profissionais',
      m.professionals || 0,
      'spark',
      'Registadas e aprovadas',
      'professionals',
    ],
    ['Zonas de atendimento', m.zones || 2, 'pin', 'Lisboa e Margem Sul', ''],
    ['Número de workshops', m.workshops || 0, 'calendar', 'Inscrições confirmadas', 'workshops'],
  ];
  return (
    head('Comunidade', '') +
    `<div class="stats">${rows.map(([label, value, ic, note, destination]) => `<${destination ? 'button' : 'div'} class="stat ${destination ? 'stat-link' : ''}" ${destination ? `data-page="${destination}"` : ''}><div class="stat-head">${label}<span class="bubble">${icon(ic)}</span></div><strong>${value}</strong><small>${note}</small></${destination ? 'button' : 'div'}>`).join('')}</div><section class="panel"><table><thead><tr><th>Zona de atendimento</th><th>Clientes confirmados</th><th>Profissionais aprovadas</th></tr></thead><tbody>${districts.map((d) => `<tr><td>${d}</td><td>${m.client_zones?.[d] || 0}</td><td>${pros.filter((p) => p.city === d).length}</td></tr>`).join('')}</tbody></table></section>`
  );
}
function marketing() {
  const reports = S.marketing || [];
  return (
    head(
      'Cada publicação, um resultado.',
      'Relatórios da equipa técnica e desempenho dos links de divulgação.',
      '',
      'MARKETING',
    ) +
    stats([
      [
        'Publicações',
        reports.reduce((n, r) => n + Number(r.posts), 0),
        'chart',
        'Total comunicado',
      ],
      ['Stories', reports.reduce((n, r) => n + Number(r.stories), 0), 'spark', 'Total comunicado'],
      ['Gostos', reports.reduce((n, r) => n + Number(r.likes), 0), 'heart', 'Total comunicado'],
      ['Instalações verificadas', '—', 'users', 'A medição automática ainda não está ligada'],
    ]) +
    `<section class="panel"><h2>Enviar relatório</h2><form id="marketing-form"><div class="form-grid">${input('date', 'Data', 'date', new Date().toISOString().slice(0, 10))}<label class="field">Rede<select name="network"><option>Instagram</option><option>TikTok</option><option>Facebook</option><option>YouTube</option></select></label>${input('stories', 'Stories', 'number', '0')}${input('posts', 'Publicações', 'number', '0')}${input('likes', 'Gostos', 'number', '0')}${input('views', 'Visualizações', 'number', '0')}${input('clicks', 'Cliques comunicados', 'number', '0')}${input('link', 'Link divulgado', 'url', '', false)}${input('sales', 'Vendas atribuídas', 'number', '0')}${input('notes', 'Observações', 'text', '', false)}</div><button class="btn primary">Guardar relatório →</button></form></section><section class="panel"><h2>Resultados da equipa</h2><p class="tiny">Comissões e prémios sujeitos à validação da direção. Instalações por link requerem integração de medição.</p><div class="table-scroll"><table><thead><tr><th>Pessoa / data</th><th>Rede</th><th>Stories / posts</th><th>Gostos / alcance</th><th>Cliques / vendas</th><th>Link</th></tr></thead><tbody>${reports.map((r) => `<tr><td>${esc(r.person)}<br>${esc(r.date)}</td><td>${esc(r.network)}</td><td>${r.stories} / ${r.posts}</td><td>${r.likes} / ${r.views}</td><td>${r.clicks} / ${r.sales}</td><td>${esc(r.link)}</td></tr>`).join('') || '<tr><td colspan="6">Ainda sem relatórios.</td></tr>'}</tbody></table></div></section>`
  );
}
function totalDraft() {
  const c = S.catalog.find((x) => x.id === draft.category_id);
  return (
    c.base_price +
    S.options.filter((x) => draft.options.includes(x.id)).reduce((n, x) => n + x.price, 0)
  );
}
customize = () => {
  const c = S.catalog.find((x) => x.id === draft.category_id),
    group =
      bookStep === 0
        ? c.id === 1
          ? 'Espessura'
          : c.id === 2
            ? 'Comprimento'
            : 'Volume'
        : bookStep === 1 && c.id === 1
          ? 'Comprimento'
          : null;
  let body = '';
  const stages = [
    'Escolha os detalhes.',
    'O comprimento ideal.',
    'Um toque seu.',
    'Quem leva o material?',
    'Quando e onde?',
    'O seu momento está quase.',
  ];
  if (group) {
    const opts = S.options.filter((x) => x.category_id === c.id && x.group_name === group);
    body = `<div class="option-grid">${opts.map((o, i) => `<button type="button" class="option ${draft.options.includes(o.id) ? 'selected' : ''}" data-option="${o.id}">${c.id === 1 && bookStep === 0 ? `<div class="braid-thumb braid-${i}" aria-label="Referência de tranças ${esc(o.label)}"></div>` : ''}<h3>${esc(o.label)}</h3><small>${o.price ? '+' + euro(o.price) : 'Incluído'}</small></button>`).join('')}</div>`;
  } else if (bookStep === 1) {
    body =
      '<p>Este serviço não precisa de outra escolha de comprimento. Continue para os extras.</p>';
  } else if (bookStep === 2) {
    const all = S.options.filter((x) => x.category_id === c.id && x.group_name === 'Complementos'),
      opts = all.slice(extraPage * 3, extraPage * 3 + 3);
    body = `<p>Adicione apenas o que faz sentido para si.</p><div class="option-grid">${opts.map((o) => `<button type="button" class="option ${draft.options.includes(o.id) ? 'selected' : ''}" data-option="${o.id}">${draft.options.includes(o.id) ? '✓ ' : ''}${esc(o.label)}<small>${euro(o.price)}</small></button>`).join('')}</div>${all.length > 3 ? `<button type="button" class="text-btn" data-v="extras">Ver ${extraPage ? 'primeiros' : 'mais'} extras →</button>` : ''}<div class="summary-row"><span>Deslocação</span><strong>0 €</strong></div>`;
  } else if (bookStep === 3) {
    body = `<div class="choice-pair"><button type="button" class="option ${draft.material !== 'brand' ? 'selected' : ''}" data-material="own">Sem o nosso material<small>A cliente fornece o material combinado</small></button><button type="button" class="option ${draft.material === 'brand' ? 'selected' : ''}" data-material="brand">Com o nosso material<small>Valor a confirmar pela direção</small></button></div>${draft.material === 'brand' ? '<p class="notice">Pode pedir uma proposta à direção. A reserva fica bloqueada até confirmar o preço do material.</p>' : ''}`;
  } else if (bookStep === 4) {
    body = `<div class="form-grid">${input('date', 'Data', 'date', draft.date || '')}${input('time', 'Hora', 'time', draft.time || '08:00')}</div><label class="field">Zona de atendimento${selectDistrict('city', draft.city)}</label>${input('address', 'Morada completa', 'text', draft.address)}<p class="tiny">Apenas profissionais compatíveis recebem o pedido. Lisboa e Margem Sul partilham os pedidos compatíveis com as especialidades da profissional.</p>`;
  } else {
    body = `<h3>${esc(c.name)}</h3>${S.options
      .filter((x) => draft.options.includes(x.id))
      .map(
        (o) =>
          `<div class="summary-row"><span>${esc(o.label)}</span><span>${euro(o.price)}</span></div>`,
      )
      .join(
        '',
      )}<p>${esc(draft.date)} · ${esc(draft.time)} · ${esc(draft.city)}</p><div class="summary-row"><span>Deslocação</span><span>0 €</span></div><div class="summary-row total"><span>Total</span><strong>${euro(totalDraft())}</strong></div><p>Reserva de 10%: <strong>${euro(window.VQPricing.serviceDeposit(totalDraft()))}</strong>. Restante no dia do serviço.</p><label class="field">Método de pagamento de teste<select name="payment"><option>MB WAY · simulação</option><option>Cartão · simulação</option></select></label><p class="notice">${terms('client')}</p><label class="choice-small"><input name="accept" type="checkbox" required> Li e aceito as condições de reserva.</label><p class="tiny">Nenhuma cobrança será efetuada. Depois da aceitação pode consultar a identidade e contactar a profissional.</p>`;
  }
  return (
    head(
      stages[bookStep],
      `${c.name} · Passo ${bookStep + 1} de 6`,
      btn('Serviços', 'back-services', 'arrow'),
      'RESERVAR, AO SEU RITMO',
    ) +
    `<div class="progress"><i style="width:${((bookStep + 1) / 6) * 100}%"></i></div><form id="step-booking"><section class="panel booking-step">${body}<div class="summary-row"><span>Total atual ${draft.material === 'brand' ? '(sem material)' : ''}</span><strong>${euro(totalDraft())}</strong></div><div class="buttons"><button type="button" class="btn" data-v="bookback">← Voltar</button><button class="btn primary" ${bookStep === 5 && draft.material === 'brand' ? 'disabled' : ''}>${bookStep === 5 ? 'Simular reserva de ' + euro(window.VQPricing.serviceDeposit(totalDraft())) : 'Continuar'} →</button></div><p class="tiny">Pode voltar e ajustar ao seu orçamento.</p></section></form>`
  );
};
profile = () =>
  oldProfile() +
  `<section class="panel"><h2>A sua identidade na comunidade</h2><div class="identity-photo">${S.user.photo ? `<img src="${esc(S.user.photo)}" alt="Fotografia de perfil">` : initials(S.user.name)}</div><label class="field">Fotografia de perfil<input type="file" id="profile-photo" accept="image/*"></label><p>ID: VQ-${S.user.id} · Na comunidade desde ${new Date(S.user.created).toLocaleDateString('pt-PT')}</p><p>${new Set(S.bookings.filter((b) => b.status === 'completed').map((b) => b.client_id)).size} clientes atendidas · ${S.professional ? JSON.parse(S.professional.skills).length : 0} especialidades · ${S.reviews.length} avaliações</p>${S.professional ? `<p>${JSON.parse(S.professional.skills).map(esc).join(' · ')}</p><p>${S.professional.red_card ? 'Cartão vermelho · workshop online obrigatório' : ''} ${S.professional.expel_review ? 'Suspensão · expulsão em revisão pela direção' : ''}</p>` : ''}<p class="notice">A cliente deve confirmar que a fotografia, o nome e o ID correspondem à pessoa que chega antes de abrir a porta.</p></section>`;
reviews = () =>
  head(
    'A qualidade começa por ouvir.',
    'Atendimento e resultado avaliados separadamente. Notas baixas: 1–2 estrelas.',
  ) +
  `<section class="panel"><div class="table-scroll"><table><thead><tr><th>Marcação</th><th>Cliente</th><th>Atendimento</th><th>Resultado do serviço</th><th>Avaliação da cliente</th><th>Comentário</th></tr></thead><tbody>${S.reviews.map((r) => `<tr><td>#${r.booking_id}</td><td>${esc(r.client_name)}</td><td>${r.rating} ★</td><td>${r.service_rating || r.rating} ★</td><td>${S.bookings.find((b) => b.id === r.booking_id)?.client_rating || 'Por avaliar'}</td><td>${r.punctuality_rating ? `<p>Pontualidade: ${r.punctuality_rating} ★</p>` : ''}${r.liked ? `<p>Gostou do resultado? ${esc(r.liked)}</p>` : ''}${esc(r.comment)}${r.improvements ? `<p><strong>Pontos a melhorar:</strong> ${esc(r.improvements)}</p>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="notice">3 notas baixas seguidas no atendimento → cartão vermelho e workshop online. Mau resultado → direção contacta as envolvidas. 3 maus resultados seguidos → suspensão para revisão da expulsão.</p></section>`;
const oldAvailability = availability;
availability = () =>
  oldAvailability() +
  `<section class="panel"><h3>Onde quer trabalhar?</h3><p>Lisboa e Setúbal partilham pedidos, mesmo que selecione apenas uma das duas. As restantes regiões respeitam as zonas escolhidas.</p><form id="zones-new"><div class="district-options">${['Todo o Portugal', ...districts].map((d) => `<label><input type="checkbox" name="zones" value="${d}" ${JSON.parse(S.professional.zones).includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}</div>${input('days', 'Dias disponíveis', 'text', S.user.days || '')}${input('hours', 'Horas disponíveis', 'text', S.user.hours || '')}<button class="btn primary">Guardar zonas e horários</button></form></section>`;
detail = (id) => {
  oldDetail(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  if (b.professional_id && ['confirmed', 'completed'].includes(b.status))
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="professional-id"><h3>A sua profissional</h3><div class="identity-photo">${b.professional_photo ? `<img alt="Foto da profissional" src="${esc(b.professional_photo)}">` : initials(b.professional_name || 'Profissional')}</div><p>${esc(b.professional_name)} · ID VQ-${b.professional_id}<br>${esc(b.professional_phone || 'Contacto por confirmar')}</p><p><strong>${Number(b.professional_completed || 0)}</strong> serviços concluídos · <strong>${b.professional_review_count ? Number(b.professional_rating).toFixed(1) + ' / 5' : 'Ainda sem avaliações'}</strong>${b.professional_review_count ? ' · ' + Number(b.professional_review_count) + ' avaliações' : ''}</p><p class="tiny">Confirme a identidade antes de abrir a porta. Fotografia ainda não enviada quando aparecem apenas iniciais.</p><button class="btn" data-chat="${b.id}">Enviar mensagem / comunicar atraso →</button></section>`,
    );
  if (S.user.role === 'professional' && b.status === 'completed' && !b.client_rating)
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<form id="client-rating"><input type="hidden" name="id" value="${b.id}"><label class="field">Avaliar a cliente<select name="rating">${[5, 4, 3, 2, 1].map((x) => `<option>${x}</option>`).join('')}</select></label><button class="btn">Guardar avaliação</button></form>`,
    );
};
document.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.category) {
      bookStep = 0;
      extraPage = 0;
    }
    if (el.dataset.option && page === 'customize') {
      e.stopImmediatePropagation();
      const id = Number(el.dataset.option),
        o = S.options.find((x) => x.id === id);
      if (o.group_name === 'Complementos') {
        draft.options = draft.options.includes(id)
          ? draft.options.filter((x) => x !== id)
          : [...draft.options, id];
      } else
        draft.options = [
          ...draft.options.filter(
            (x) => S.options.find((v) => v.id === x)?.group_name !== o.group_name,
          ),
          id,
        ];
      render();
      return;
    }
    if (el.dataset.bookAction === 'review') {
      e.stopImmediatePropagation();
      openServiceReview(el.dataset.id);
      return;
    }
    if (el.dataset.role) {
      entryRole = el.dataset.role;
      entry = 2;
      login();
    }
    if (el.dataset.material) {
      draft.material = el.dataset.material;
      render();
    }
    if (el.dataset.district) {
      const d = el.dataset.district;
      modal(
        `<h2>${esc(d)}</h2><h3>Clientes</h3>${
          S.clients
            .filter((x) => x.city === d)
            .map((x) => `<p>${esc(x.name)} · VQ-${x.id}</p>`)
            .join('') || '<p>Sem clientes.</p>'
        }<h3>Profissionais</h3>${
          S.professionals
            .filter((x) => x.city === d)
            .map((x) => `<p>${esc(x.name)} · VQ-${x.user_id}</p>`)
            .join('') || '<p>Sem profissionais.</p>'
        }`,
      );
    }
    if (el.dataset.chat) {
      const b = S.bookings.find((x) => x.id === Number(el.dataset.chat));
      modal(
        `<h2>Conversa da marcação #${b.id}</h2><p class="tiny">Mensagens guardadas na aplicação.</p><div id="chat-history">${(
          S.messages || []
        )
          .filter((x) => x.booking_id === b.id)
          .map((x) => `<p><strong>${esc(x.name)}</strong><br>${esc(x.text)}${receivedStamp(x)}</p>`)
          .join(
            '',
          )}</div><form id="chat-form"><input type="hidden" name="id" value="${b.id}"><label class="field">Mensagem<textarea name="text" required placeholder="Olá! Já está a caminho?"></textarea></label><button class="btn primary">Enviar mensagem de teste</button></form>`,
      );
    }
    const a = el.dataset.v;
    if (!a) return;
    if (a === 'start' || a === 'roles') {
      entry = 1;
      login();
    }
    if (a === 'register') {
      entry = 3;
      regStep = 0;
      reg = {};
      registration();
    }
    if (a === 'regback') {
      if (regStep) regStep--;
      else entry = 2;
      login();
    }
    if (a === 'forgot')
      modal(
        `<h2>Recuperar palavra-passe</h2><p>Na versão final, enviamos uma ligação temporária e de utilização única para o email associado à conta. O nome ou ID não substituem essa verificação.</p><form id="recover-form">${input('email', 'Email da conta', 'email')}<button class="btn primary">Recuperar acesso</button></form><p class="tiny">O envio de email ainda não está ligado nesta demonstração.</p>`,
      );
    if (a === 'extras') {
      extraPage = extraPage ? 0 : 1;
      render();
    }
    if (a === 'bookback') {
      if (bookStep) bookStep--;
      else page = 'services';
      render();
    }
  },
  true,
);
document.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (
      ![
        'journey-register',
        'step-booking',
        'marketing-form',
        'zones-new',
        'client-rating',
        'recover-form',
        'chat-form',
      ].includes(f.getAttribute('id'))
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      if (f.getAttribute('id') === 'journey-register') {
        if (d.password && d.password.length < 6) throw Error('Use pelo menos 6 caracteres.');
        if (fd.has('skills')) d.skills = fd.getAll('skills');
        if (fd.has('photos')) {
          const files = fd.getAll('photos').filter((x) => x.size);
          if (files.some((x) => x.size > 3e6)) throw Error('Cada foto deve ter até 3 MB.');
          d.materialPhotos = await Promise.all(files.map(readFileData));
        }
        Object.assign(reg, d);
        if (d.last === 'true') {
          await api('register', 'POST', { ...reg, role: entryRole });
          await api('login', 'POST', { email: reg.email, password: reg.password });
          await refresh();
          toast(
            entryRole === 'professional'
              ? 'Candidatura recebida. Formação e materiais aguardam análise.'
              : 'Bem-vinda à Viquissil!',
          );
        } else {
          regStep++;
          registration();
        }
      }
      if (f.getAttribute('id') === 'step-booking') {
        if (bookStep === 5) {
          d.eligibility = fd.has('eligibility');
          d.sms_consent = fd.has('sms_consent');
        }
        Object.assign(draft, d);
        if (draft.category_id !== 1) draft.material = 'brand';
        if (bookStep === 5) window.VQPricing.quote(draft, S.bookings, S.user.id);
        if (bookStep < 5) {
          bookStep++;
          if (bookStep === 3 && draft.category_id !== 1) bookStep = 4;
          render();
          return;
        }
        const result = await api('bookings', 'POST', {
          ...draft,
          category_id: draft.category_id,
          options: draft.options,
        });
        page = 'bookings';
        tab = 'all';
        pageNumber = 1;
        await refresh();
        detail(result.id);
        toast(
          S.payments_online
            ? 'Pedido recebido. Pague o sinal para confirmar a marcação.'
            : 'Pedido recebido. Contacte a direção no Instagram para combinar o sinal.',
        );
        await startCheckout96('booking', result);
      }
      if (f.getAttribute('id') === 'zones-new') {
        await api('availability', 'PATCH', { available: true, zones: fd.getAll('zones') });
        await api('profile', 'PATCH', { days: d.days, hours: d.hours });
        await refresh();
        toast('Distritos e horários atualizados.');
      }
      if (f.getAttribute('id') === 'client-rating') {
        await api('client-review', 'POST', d);
        close();
        await refresh();
      }
      if (f.getAttribute('id') === 'recover-form') {
        close();
        toast('Simulação: se a conta existir, receberá um link. Nenhum email enviado.');
      }
    });
  },
  true,
);
function readFileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'profile-photo')
    run(async () => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2e6) throw Error('Escolha uma foto até 2 MB.');
      await api('profile', 'PATCH', { photo: await readFileData(file) });
      await refresh();
      toast('Fotografia atualizada.');
    });
});

const oldRecruitment = recruitment;
recruitment = () =>
  oldRecruitment() +
  `<section class="panel"><h2>Materiais e candidatura</h2>${S.applications.map((a) => `<article class="review"><h3>${esc(a.name)}</h3><p>${esc(a.email || '')} · ${esc(a.address || '')} · ${esc(a.city)}</p><p>Áreas: ${esc((a.skills || []).join(' · '))} · ${esc(a.experience || a.level)} · ${esc(a.employment_status || 'Situação profissional por indicar')}<br>${a.weekly_availability ? 'Disponibilidade:<br>' + weeklySummary39(a.weekly_availability) : 'Disponibilidade: por indicar'}<br>Investimento: ${esc(a.investment || 'Por confirmar')}</p><p>Formação de integração: 250 € · 1 dia · pagamento por confirmar</p><div class="material-photos">${(a.materialPhotos || []).map((url) => `<img src="${esc(url)}" alt="Material enviado pela candidata">`).join('') || '<p class="tiny">Sem fotografias enviadas.</p>'}</div><p class="tiny">A integração deve ser aprovada após verificar os materiais e a conclusão da formação.</p></article>`).join('')}</section>`;

// Catálogo revisto e percursos progressivos.
const PN = window.VQPricing.names;
const colours = [
  ['Branco leitoso', '#f7f3e9'],
  ['Branco', '#ffffff'],
  ['Rosa leitoso', '#edccd6'],
  ['Nude', '#d6b6a1'],
  ['Bege', '#cfbc9d'],
  ['Rosa bebé', '#f4b9ce'],
  ['Rosa forte', '#df3b90'],
  ['Vermelho', '#c92537'],
  ['Bordeaux', '#70243c'],
  ['Castanho', '#745044'],
  ['Preto', '#171717'],
  ['Verde', '#228b55'],
  ['Verde azeitona', '#737b38'],
  ['Verde menta', '#a2dcc9'],
  ['Azul', '#2464cf'],
  ['Azul bebé', '#9fc8eb'],
  ['Azul-marinho', '#1d315d'],
  ['Laranja', '#ef7824'],
  ['Coral', '#ee8d83'],
  ['Amarelo', '#f1d348'],
  ['Lilás', '#bb9bd8'],
  ['Roxo', '#783ba0'],
  ['Cinzento', '#9b9b9b'],
  ['Prateado', '#c0c0c0'],
  ['Dourado', '#c8a348'],
];
function initConfig() {
  if (draft.configured) return;
  Object.assign(draft, {
    configured: true,
    action: 'new',
    kind: 'handsGel',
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
    material: draft.category_id === 1 ? 'own' : 'brand',
  });
}
const choose = (key, values) =>
  `<div class="option-grid">${values.map(([value, label, small]) => `<button type="button" class="option ${String(draft[key]) === String(value) ? 'selected' : ''}" data-config="${key}" data-value="${esc(value)}">${key === 'thickness' ? `<img class="braid-reference" src="/assets/braid-thickness-${value}.jpeg" alt="${esc(label)}" loading="lazy">` : ''}<h3>${esc(label)}</h3>${small ? `<small>${esc(small)}</small>` : ''}</button>`).join('')}</div>`;
function currentQuote() {
  initConfig();
  const q = window.VQPricing.quote(draft, S.bookings, S.user.id);
  return vipMode ? q : window.VQPricing.discountQuote(q, draft);
}
function summaryQuote() {
  try {
    return `<aside class="panel live-quote" role="status"><strong>TOTAL: ${euro(currentQuote().total)}</strong></aside>`;
  } catch {
    return '';
  }
}

totalDraft = () => currentQuote().total;
customize = () => {
  initConfig();
  const id = draft.category_id,
    c = S.catalog.find((x) => x.id === id),
    gel = String(draft.kind || 'handsGel').endsWith('Gel'),
    removal = draft.action === 'remove';
  let body = '',
    title = '';
  if (bookStep === 0) {
    title = 'Qual serviço pretende?';
    body =
      id === 1
        ? choose(
            'thickness',
            PN.thickness.map((n, i) => [
              i,
              n,
              euro(vipMode ? (3 + i) * 10000 : campaignServiceCents(3000 + i * 1000)) + ' · ' + (3 + i) + 'h',
            ]),
          )
        : id === 2
          ? choose(
              'kind',
              Object.entries(PN.kind).map(([v, l]) => [v, l]),
            ) +
            '<button type="button" class="option" data-nail-removal><h3>Remoção total</h3><small>' +
            (vipMode ? '100 €' : euro(campaignServiceCents(1500))) +
            ' · 1h · sem nova aplicação</small></button>'
          : choose(
              'action',
              Object.entries(PN.action).map(([v, l]) => [v, l]),
            );
  }
  if (bookStep === 1) {
    title = id === 1 ? 'Qual comprimento?' : id === 2 ? 'Qual tipo de marcação?' : 'Qual volume?';
    body =
      id === 1
        ? choose(
            'length',
            PN.length.map((n, i) => [
              i,
              n,
              euro(vipMode
                ? Math.round(((180 + Number(draft.thickness) * 60 + i * 30) * 10000) / 60)
                : campaignServiceCents(3000 + Number(draft.thickness) * 1000 + i * 500)) +
                ' · ' +
                window.VQPricing.duration(180 + Number(draft.thickness) * 60 + i * 30),
            ]),
          )
        : id === 2
          ? choose(
              'action',
              Object.entries(PN.action).map(([v, l]) => [v, l]),
            )
          : removal
            ? vipMode
              ? '<p>Remoção de cílios: duração e preço a confirmar com Iliana.</p>'
              : '<p>Remoção de cílios: ' + euro(campaignServiceCents(1000)) + '. Tempo médio por confirmar.</p>'
            : choose(
                'volume',
                PN.volume.map((n, i) => [
                  i,
                  n,
                  'Nova aplicação: ' + euro(vipMode ? 20000 : campaignServiceCents(2000 + i * 500)),
                ]),
              );
  }
  if (bookStep === 2) {
    title =
      id === 1 ? 'Um toque seu.' : id === 2 ? 'Personalize as suas unhas.' : 'A sua manutenção.';
    if (id === 1)
      body = `<div class="option-grid">${Object.entries(PN.extra)
        .map(
          ([v, l]) =>
            `<button type="button" class="option ${draft.extras.includes(v) ? 'selected' : ''}" data-extra="${v}">${esc(l)}<small>${vipMode && v !== 'tipCurls' ? '+ 50 €' : '<b class="vq-free-tag">GRÁTIS · 0 €</b>'} · + 30 min</small></button>`,
        )
        .join('')}</div>`;
    else if (id === 2) {
      body = removal
        ? '<p>Remoção total: ' + (vipMode ? '100 €' : '15 €') + ' · 1 hora.</p>'
        : `${
            gel && !draft.kind.startsWith('feet')
              ? choose('nailLength', [
                  [0, 'Curto', '25 € · 90 min'],
                  [1, 'Médio', '30 € · 120 min'],
                  [2, 'Comprido', '35 € · 150 min'],
                ])
              : !gel
                ? choose('finish', [
                    ['Verniz gel', 'Verniz gel', '15 € · 60 min'],
                    ['Base gel', 'Base gel', '15 € · 60 min'],
                  ])
                : '<p>Alongamento de gel nos pés: 20 € · 90 min.</p>'
          }<label class="field">Nail art simples · GRÁTIS · 0 € · 5 min por unha<input data-number="art" type="number" min="0" max="10" step="1" value="${draft.art}"></label><label class="field">Nail art elaborada / 3D · GRÁTIS · 0 € · 5 min por unha<input data-number="art3d" type="number" min="0" max="10" step="1" value="${draft.art3d}"></label><p class="tiny">Indique o número exato. Até 10 unhas no total, sem sobrepor os dois tipos.</p>${gel ? `<button type="button" class="option ${draft.shape ? 'selected' : ''}" data-shape="1">Mudança de formato · GRÁTIS · 0 € · + 20 min</button>` : ''}${draft.action !== 'remove' ? `<h3>Qual cor?</h3><div class="colour-palette">${colours.map(([n, h]) => `<button type="button" class="option ${draft.color === n ? 'selected' : ''}" data-config="color" data-value="${n}"><span style="display:inline-block;width:28px;height:28px;border-radius:50%;border:1px solid #ccc;background:${h}"></span> ${n}</button>`).join('')}</div>` : ''}<p class="tiny">Manutenção de unhas tem o mesmo preço da nova aplicação. Remoção para refazer: GRÁTIS · 0 € e + 60 min.</p>`;
    } else if (draft.action === 'maintenance') {
      const past = S.bookings.filter((b) => b.category_id === 3 && b.status === 'completed');
      body = `<p>Exclusivo de clientes Viquissil. A data registada determina o preço.</p><label class="field">Aplicação anterior<select data-source="1"><option value="">Escolha a marcação</option>${past.map((b) => `<option value="${b.id}" ${Number(draft.source) === b.id ? 'selected' : ''}>#${b.id} · ${esc(b.date)}</option>`).join('')}</select></label><p>Até 7 dias: 10 € / 15 € / 20 €.<br>8–14 dias: 15 € / 20 € / 25 €.<br>15–21 dias: preço a confirmar com a direção.<br>Mais de 3 semanas: nova aplicação.</p>${!past.length ? '<p class="notice">Ainda não tem uma aplicação Viquissil concluída registada.</p>' : ''}`;
    } else
      body =
        '<p>Remoção: 10 €. Remoção para refazer: GRÁTIS · 0 €.</p><p>Tempo médio de cílios: 2h.</p>';
  }
  if (bookStep === 3) {
    title = 'O material do seu serviço.';
    body =
      id === 1
        ? choose('material', [
            [
              'own',
              'Sem o nosso material',
              'Comprometo-me a trazer o postiço' +
                (draft.extras.includes('curls') ? ' e os cachos soltos.' : '.'),
            ],
            [
              'brand',
              'Com o nosso material',
              braidMaterialPreview(),
            ],
          ])
        : '<p class="notice">Unhas e cílios são sempre realizados com o nosso material, incluído no preço.</p>';
  }
  if (bookStep === 4) {
    title = 'Quando e onde?';
    body = `<div class="form-grid">${input('date', 'Data', 'date', draft.date || '')}${input('time', 'Hora', 'time', draft.time || '08:00')}</div><label class="field">Zona de atendimento${selectDistrict('city', draft.city)}</label>${input('address', 'Morada completa', 'text', draft.address)}<p class="tiny">Serviços disponíveis apenas em Lisboa e na Margem Sul. Indique a morada completa.</p>`;
  }
  if (bookStep === 5) {
    title = 'Confirme o seu momento.';
    try {
      const q = currentQuote();
      body = `${q.lines.map((l) => `<p>${esc(l)}</p>`).join('')}<p>${esc(draft.date)} · ${esc(draft.time)} · ${esc(draft.city)}</p>${paymentBreakdown(q)}<p class="notice">${S.payments_online ? 'Depois de enviar o pedido, é redirecionada para a página segura da Stripe para pagar o sinal.' : 'Pagamento combinado por mensagem no Instagram. Nenhum pagamento é feito neste site.'}</p><p class="notice">${terms('client')}</p><label class="choice-small"><input type="checkbox" name="accept" required> Aceito as condições de reserva e remarcação.</label><p class="tiny">Envie o resumo e o comprovativo por mensagem no Instagram. O pedido fica pendente até a direção verificar a receção do sinal; não expira automaticamente.</p>`;
    } catch (e) {
      body = `<p class="notice">${esc(e.message)} Volte atrás para ajustar.</p>`;
    }
  }
  let valid = true;
  try {
    if (bookStep === 5) currentQuote();
  } catch {
    valid = false;
  }
  return (
    head(
      title,
      c.name + ' · Passo ' + (bookStep + 1) + ' de 6',
      btn('Serviços', 'back-services', 'arrow'),
      'RESERVAR AO SEU RITMO',
    ) +
    `<div class="progress"><i style="width:${((bookStep + 1) / 6) * 100}%"></i></div><form id="step-booking"><section class="panel booking-step">${body}${summaryQuote()}<div class="buttons"><button type="button" class="btn" data-v="bookback">← Voltar</button><button class="btn primary" ${!valid ? 'disabled' : ''}>${bookStep === 5 ? 'Enviar pedido e obter resumo' : 'Continuar'} →</button></div></section></form>`
  );
};
availability = () =>
  head('Onde quer trabalhar?', 'Escolha Lisboa e/ou Margem Sul e os seus horários.') +
  `<section class="panel"><form id="district-form"><label class="field">Disponibilidade<select name="available"><option value="1" ${S.professional.available ? 'selected' : ''}>Disponível</option><option value="0" ${!S.professional.available ? 'selected' : ''}>Indisponível</option></select></label><div class="district-options">${districts.map((d) => `<label><input type="checkbox" name="districts" value="${d}" ${JSON.parse(S.professional.zones).includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}</div>${input('days', 'Dias disponíveis', 'text', S.user.days || '', false)}${input('hours', 'Horas disponíveis', 'text', S.user.hours || '', false)}<p class="tiny">Lisboa e Margem Sul partilham os pedidos compatíveis com as especialidades da profissional.</p><button class="btn primary">Guardar distritos e horários</button></form></section>`;
const previousLogin = login;
login = () => {
  previousLogin();
  if (!$('#direction-access'))
    $('#app').insertAdjacentHTML(
      'beforeend',
      '<div id="direction-access" style="text-align:center;padding:20px"><button class="text-btn" data-direction="1">Direção · entrar na versão de testes →</button></div>',
    );
};
async function enterDirection() {
  await api('login', 'POST', {});
  page = 'dashboard';
  await refresh();
}
window.addEventListener('click', event => {
  const link = event.target.closest?.('[data-action="new-booking"],[data-page="services"],[data-app-destination="services"]');
  if (!link || !S?.user) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  sessionStorage.setItem('vq-booking-return-panel', S.user.role);
  location.href = '/?reservar=1&marcar_trancas=1';
}, true);
window.addEventListener('hashchange', () => {
  if (location.hash === '#direcao') run(enterDirection);
  else if (!S) login();
});
const previousDetail = detail;
detail = (id) => {
  previousDetail(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  $('#modal').insertAdjacentHTML(
    'beforeend',
    `<p>Tempo médio: ${b.duration ? b.duration + ' min' : 'por confirmar'}</p>${b.credit ? `<p>Saldo associado à remarcação: ${euro(b.credit)} (já incluído na reserva).</p>` : ''}${S.user.role === 'client' ? `<p>O pedido permanece no histórico. Um pagamento já confirmado mantém-se associado à remarcação.</p>${b.status === 'completed' ? `<h3>Quer voltar a marcar?</h3><div class="buttons"><button class="btn primary" data-repeat-booking="${b.id}" data-repeat-same="1">Com esta profissional</button><button class="btn" data-repeat-booking="${b.id}">Com outra profissional</button></div><p class="tiny">Pode editar as respostas antes de enviar. É um novo pedido, sujeito a disponibilidade e aprovação.</p>` : ''}` : ''}`,
  );
};
const previousPersonal = personalDashboard;
personalDashboard = () =>
  previousPersonal() +
  (S.user.role === 'client'
    ? `<section class="panel"><h2>Reserve já as próximas marcações</h2><p>Nos cílios, a manutenção até 7 dias é mais barata. Apenas para aplicações Viquissil registadas.</p><button class="btn primary" data-next="3">Reservar próxima manutenção →</button><p>O valor pago mantém-se associado à marcação quando remarca.</p></section>`
    : '');
document.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.direction) {
      e.stopImmediatePropagation();
      run(enterDirection);
      return;
    }
    if (el.dataset.config) {
      e.stopImmediatePropagation();
      draft[el.dataset.config] = el.dataset.value;
      if (el.dataset.config === 'kind') {
        draft.action = 'new';
        draft.shape = false;
        draft.art = 0;
        draft.art3d = 0;
      }
      render();
      return;
    }
    if (el.dataset.shape) {
      e.stopImmediatePropagation();
      draft.shape = !draft.shape;
      render();
      return;
    }
    if (el.dataset.extra) {
      e.stopImmediatePropagation();
      const x = el.dataset.extra;
      draft.extras = draft.extras.includes(x)
        ? draft.extras.filter((v) => v !== x)
        : [...draft.extras, x];
      render();
      return;
    }
    if (el.dataset.next) {
      e.stopImmediatePropagation();
      close();
      draft = {
        category_id: Number(el.dataset.next),
        options: [],
        address: S.user.address || '',
        city: S.user.city || 'Lisboa',
      };
      initConfig();
      if (
        draft.category_id === 3 &&
        S.bookings.some((b) => b.category_id === 3 && b.status === 'completed')
      ) {
        draft.action = 'maintenance';
        draft.source = S.bookings.find((b) => b.category_id === 3 && b.status === 'completed').id;
      }
      bookStep = 0;
      page = 'customize';
      render();
      return;
    }
  },
  true,
);
document.addEventListener('change', (e) => {
  if (e.target.dataset.number) {
    draft[e.target.dataset.number] = e.target.value;
    render();
  }
  if (e.target.dataset.source) {
    draft.source = e.target.value;
    render();
  }
});
document.addEventListener(
  'submit',
  (e) => {
    if (e.target.id !== 'district-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(e.target);
    run(async () => {
      await api('availability', 'PATCH', {
        available: fd.get('available') === '1',
        zones: fd.getAll('districts'),
      });
      await api('profile', 'PATCH', { days: fd.get('days'), hours: fd.get('hours') });
      await refresh();
      toast('Distritos e horários guardados.');
    });
  },
  true,
);
catalog = () =>
  head(
    'Preços e tempos médios.',
    'Tabela atual de serviços. Os tempos são estimativas e podem variar.',
  ) +
  `<section class="panel"><h2>Tranças</h2><div class="table-scroll"><table><thead><tr><th>Grossura</th><th>Ombro</th><th>Costas</th><th>Cintura</th><th>Rabo</th></tr></thead><tbody>${PN.thickness.map((n, t) => `<tr><td>${n}</td>${[0, 1, 2, 3].map((l) => `<td>${campaignPriceHTML((30 + t * 10 + l * 5) * 100)} · ${180 + t * 60 + l * 30} min</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>Cachos soltos, queimar pontas, missangas ou trançar até à ponta: GRÁTIS · 0 € · + 30 min por extra. Material pago à parte quando escolhido.</p></section><section class="panel"><h2>Unhas · material incluído</h2><p>Gel nas mãos: curto ${campaignPriceHTML(2500)} / 90 min; médio ${campaignPriceHTML(3000)} / 120 min; comprido ${campaignPriceHTML(3500)} / 150 min.</p><p>Manicure ou pedicure sem alongamento, verniz gel ou base gel: ${campaignPriceHTML(1500)} / 60 min.<br>Alongamento de gel nos pés: ${campaignPriceHTML(2000)} / 90 min.</p><p>Nail art simples, elaborada ou 3D: GRÁTIS · 0 € por unha / 5 min.<br>Mudança de formato: GRÁTIS · 0 € / 20 min, apenas no alongamento em gel.</p><p>Remoção total: ${campaignPriceHTML(1500)} / 60 min. Remoção para refazer: GRÁTIS · 0 € / + 60 min.<br>Manutenção: o mesmo preço da nova aplicação.</p></section><section class="panel"><h2>Cílios · material incluído</h2><table><thead><tr><th>Serviço</th><th>Vazios</th><th>Não muito cheio</th><th>Cheio</th></tr></thead><tbody><tr><td>Nova aplicação</td><td>${campaignPriceHTML(2000)}</td><td>${campaignPriceHTML(2500)}</td><td>${campaignPriceHTML(3000)}</td></tr><tr><td>Manutenção até 7 dias</td><td>${campaignPriceHTML(1000)}</td><td>${campaignPriceHTML(1500)}</td><td>${campaignPriceHTML(2000)}</td></tr><tr><td>Manutenção 8–14 dias</td><td>${campaignPriceHTML(1500)}</td><td>${campaignPriceHTML(2000)}</td><td>${campaignPriceHTML(2500)}</td></tr></tbody></table><p>15–21 dias: confirmar preço com a direção. Mais de 3 semanas: nova aplicação. Apenas manutenção de aplicações Viquissil registadas.</p><p>Remoção: ${campaignPriceHTML(1000)}. Remoção para refazer: GRÁTIS · 0 €. Tempos médios por confirmar.</p></section>`;
// App shell: mobile navigation and home-screen installation.
const appNavIds = {
  client: ['dashboard', 'services', 'bookings', 'profile'],
  professional: ['dashboard', 'requests', 'agenda', 'profile'],
  admin: ['dashboard', 'agenda', 'viquissil-agenda'],
  staff: ['marketing', 'profile'],
};
let installEvent = null;
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const installControl = () =>
  standalone()
    ? ''
    : `<button class="app-install" data-app-install aria-label="Adicionar a Viquissil a este dispositivo">${icon('down')}<span>Instalar aplicação</span></button>`;
const desktopRender = render;
render = () => {
  desktopRender();
  if (!S) return;
  const nav = navItems(),
    ids = appNavIds[S.user.role] || ['dashboard', 'profile'];
  const selected = ids.map((id) => nav.find((n) => n[0] === id)).filter(Boolean);
  const short = {
    agenda: S.user.role === 'admin' ? 'Agenda pessoal' : 'Agenda',
    dashboard: 'Início',
    services: 'Reservar',
    bookings: 'Marcações',
    profile: 'Perfil',
    requests: 'Pedidos',
    regions: 'Comunidade',
    finance: 'Finanças',
    marketing: 'Relatórios',
  };
  $('#app').insertAdjacentHTML(
    'beforeend',
    `<nav class="app-tabs" aria-label="Navegação principal">${selected.map(([id, ic, label]) => `<button data-page="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${short[id] || label}</span></button>`).join('')}<button data-app-more ${!ids.includes(page) ? 'aria-current="page"' : ''}>${icon('menu')}<span>Mais</span></button></nav>`,
  );
  $('.top-actions')?.insertAdjacentHTML('afterbegin', installControl());
  document.body.classList.add('app-signed-in');
};
const entryLogin = login;
login = (...args) => {
  document.body.classList.remove('app-signed-in');
  entryLogin(...args);
  $('#app').insertAdjacentHTML('beforeend', `<div class="entry-install">${installControl()}</div>`);
};
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  document.querySelectorAll('.app-install').forEach((x) => x.remove());
  toast('Viquissil adicionada ao ecrã principal.');
});
window.matchMedia('(display-mode: standalone)').addEventListener('change', () => {
  if (standalone()) document.querySelectorAll('.app-install').forEach((x) => x.remove());
});
document.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-app-more')) {
      modal(
        `<span class="eyebrow">O SEU ESPAÇO</span><h2>Mais opções</h2><nav class="app-more">${navItems()
          .map(
            ([id, ic, label]) =>
              `<button data-app-destination="${id}">${icon(ic)}<span>${esc(label)}</span>${icon('chevron')}</button>`,
          )
          .join(
            '',
          )}<button data-app-install>${icon('down')}<span>Adicionar ao ecrã principal</span></button><button data-action="logout">${icon('logout')}<span>Terminar sessão</span></button></nav>`,
      );
      return;
    }
    if (b.dataset.appDestination) {
      close();
      navigate(b.dataset.appDestination);
      return;
    }
    if (b.dataset.action === 'logout' && $('#modal').open) close();
    if (b.hasAttribute('data-app-install')) {
      run(async () => {
        if (standalone()) {
          toast('Já está a utilizar a aplicação no ecrã principal.');
          return;
        }
        if (installEvent) {
          const prompt = installEvent;
          installEvent = null;
          await prompt.prompt();
          await prompt.userChoice;
          return;
        }
        const ios =
          /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        modal(
          `<span class="eyebrow">VIQUISSIL NO SEU DISPOSITIVO</span><h2>O seu cuidado, sempre à mão.</h2><p>Adicione a Viquissil ao ecrã principal para abrir numa janela própria.</p><ol class="install-steps">${ios ? '<li>Abra este endereço no Safari.</li><li>Toque em <strong>Partilhar</strong>.</li><li>Escolha <strong>Adicionar ao ecrã principal</strong> e confirme.</li>' : '<li>Abra este endereço no Chrome, Edge ou outro navegador compatível.</li><li>No menu do navegador, procure <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong>.</li><li>Confirme para criar o ícone da Viquissil.</li>'}</ol><p class="tiny">Esta é uma aplicação web; continua a precisar de ligação à internet e do acesso à versão de testes.</p><button class="btn primary" data-action="close">Entendido</button>`,
        );
      });
    }
  },
  true,
);
if ('serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* App remains available online if worker registration is restricted. */
    });
  });
window.addEventListener('offline', () =>
  toast('Está sem ligação. Volte a ligar-se para continuar.'),
);

let workshopEntry = false,
  workshopStep = 0,
  workshopPage = 0,
  workshopDraft = {};
const WQ = window.VQWorkshop,
  workshopStatus = (s) => `<span class="badge">${esc(s)}</span>`;
const workshopNav = navItems;
navItems = () => {
  const nav = workshopNav();
  if (['admin', 'client', 'professional'].includes(S.user.role))
    nav.push([
      'workshops',
      'spark',
      S.user.role === 'admin' ? 'Workshops e alunas' : 'Os meus workshops',
    ]);
  return nav;
};
const workshopContent = content;
content = () => (page === 'workshops' ? workshopPanel() : workshopContent());
const workshopLogin = login;
login = (...args) => {
  if (workshopEntry) {
    workshopJourney();
    return;
  }
  workshopLogin(...args);
  if (entry === 1 && !$('#workshop-entry'))
    $('.choice-pair')?.insertAdjacentHTML(
      'afterend',
      `<button id="workshop-entry" class="workshop-entry" data-workshop-start><span class="workshop-mark">03</span><div><h2>Quero fazer um workshop</h2><p>Aprenda com Iliana. Um dia para começar algo novo.</p></div>${icon('arrow')}</button>`,
    );
};
function workshopJourney() {
  const d = workshopDraft,
    fields = [
      [
        'O que quer aprender?',
        `<div class="choice-pair">${WQ.courses
          .slice(workshopPage * 2, workshopPage * 2 + 2)
          .map(
            (c, i) =>
              `<button type="button" class="choice ${d.course === c ? 'chosen' : ''}" data-workshop-course="${c}"><span>WORKSHOP ${workshopPage * 2 + i + 1}</span><h2>${c}</h2><p>250 € · 10 horas<br>Turma de 4 alunas</p></button>`,
          )
          .join(
            '',
          )}</div><button type="button" class="text-btn" data-workshop-courses>Ver ${workshopPage ? 'Unhas e Cílios' : 'Tissagem e Penteados'} →</button>`,
      ],
      ['Como se chama?', input('name', 'Nome completo', 'text', d.name || S?.user.name || '')],
      [
        'Qual é o seu contacto?',
        input('phone', 'Número de telefone', 'tel', d.phone || S?.user.phone || ''),
      ],
      [
        'Qual é o seu email?',
        input('email', 'Email de contacto e da conta', 'email', d.email || S?.user.email || ''),
      ],
      [
        'Qual é o seu ponto de partida?',
        `<label class="field">Experiência em ${esc(d.course)}<select name="experience">${['Sem experiência', 'Com alguma experiência', 'Já trabalho na área'].map((v) => `<option ${d.experience === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`,
      ],
      [
        'Como nos encontrou?',
        `<label class="field">Como soube da Viquissil?<select name="source">${['Amigos ou família', 'TikTok', 'Instagram', 'Facebook', 'Google', 'YouTube', 'Notícia ou blog', 'Outros'].map((v) => `<option ${d.source === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`,
      ],
      [
        'Reserve um dia inteiro para si.',
        `<p>Escolha os dias em que consegue estar disponível durante as <strong>10 horas</strong> do workshop.</p><div class="choice-pair">${['Sábado', 'Domingo'].map((v) => `<label class="choice-small"><input type="checkbox" name="days" value="${v}" ${d.days?.includes(v) ? 'checked' : ''}> ${v}</label>`).join('')}</div><label class="field">Ou indique datas específicas de sábado ou domingo (opcional)<input type="date" name="date1" min="${new Date().toISOString().slice(0, 10)}" value="${esc(d.dates?.[0] || '')}"><input type="date" name="date2" min="${new Date().toISOString().slice(0, 10)}" value="${esc(d.dates?.[1] || '')}"></label><label class="choice-small"><input type="checkbox" name="fullDay" required ${d.fullDay ? 'checked' : ''}> Confirmo que tenho disponibilidade para as 10 horas num único dia.</label><p class="notice">Só realizamos o workshop quando a turma tiver exatamente quatro alunas. A direção combina o local e o horário consigo após analisar a candidatura.</p>`,
      ],
      [
        'Está quase. Vamos rever?',
        `<div class="training"><h2>${esc(d.course)}</h2><strong>250 € <small>por aluna · 10 horas</small></strong><p>4 alunas por turma · sábado ou domingo</p></div><p>${esc(d.name)}<br>${esc(d.phone)} · ${esc(d.email)}<br>${esc(d.experience)}<br>Disponibilidade: ${esc([...(d.days || []), ...(d.dates || [])].join(' · '))}</p><label class="field">O que gostava de nos contar? (opcional)<textarea name="notes" maxlength="2000">${esc(d.notes || '')}</textarea></label>${!S ? `<label class="field">A sua conta para acompanhar a candidatura<select name="account"><option value="new">Criar conta</option><option value="existing">Já tenho conta</option></select></label><label class="field">Palavra-passe (mínimo 6 caracteres)<input name="password" type="password" minlength="6" required autocomplete="off"></label>` : ''}<p class="notice">Após o workshop terá oportunidade de se candidatar a trabalhar connosco, sujeita à aprovação da direção. Continuar na equipa é uma escolha sua.</p><label class="choice-small"><input type="checkbox" name="consent" required> Autorizo o contacto sobre a candidatura e compreendo que só é confirmada com quatro alunas.</label><p class="tiny">Não é pedido pagamento nesta candidatura. Candidaturas e notificações guardadas na sua conta. Sem cobrança nesta fase.</p>`,
      ],
    ];
  const [title, body] = fields[workshopStep];
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-workshop-back>← Voltar</button><span class="eyebrow">WORKSHOPS · PASSO ${workshopStep + 1} DE ${fields.length}</span><h1>${title}</h1><form id="workshop-journey">${body}<p id="workshop-error" class="form-error" role="alert"></p>${workshopStep ? `<button class="btn primary">${workshopStep === 7 ? 'Enviar candidatura' : 'Continuar'} →</button>` : ''}</form>`,
    workshopStep + 1,
    fields.length,
  );
}
function workshopPanel() {
  const admin = S.user.role === 'admin',
    apps = S.workshops || [],
    sessions = S.workshop_sessions || [],
    m = WQ.metrics(apps, sessions),
    fmt = (v) => new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 }).format(v);
  return (
    head(
      admin ? 'Aprender hoje. Crescer amanhã.' : 'O seu próximo passo começa aqui.',
      admin
        ? 'Candidaturas, turmas e resultados dos seus workshops.'
        : 'Acompanhe a análise da candidatura e as mensagens da direção.',
      `<button class="btn primary" data-workshop-start>Quero fazer um workshop →</button>`,
      'WORKSHOPS VIQUISSIL',
    ) +
    (admin
      ? stats([
          ['Candidaturas', apps.length, 'users', 'Inquéritos recebidos'],
          ['Alunas formadas', m.learned, 'spark', 'Inscrições em turmas concluídas'],
          ['Média por mês', fmt(m.month), 'calendar', 'Meses do período, incluindo sem formação'],
          ['Média por dia', fmt(m.day), 'chart', 'Dias corridos, incluindo sem formação'],
        ]) +
        `<section class="panel workshop-summary"><h3>Média por fim de semana: ${fmt(m.weekend)} alunas</h3><p class="tiny">${m.period ? 'Período: ' + esc(m.period) + ' até hoje.' : 'Ainda não há turmas concluídas.'} As médias contam apenas formações concluídas; a mesma aluna conta em cada workshop frequentado.</p><p>Capacidade: 4 alunas ao sábado e 4 ao domingo. Uma turma completa representa <strong>1 000 € de faturação prevista</strong> e 100 €/hora, antes dos custos. Não corresponde a pagamento recebido.</p></section><div class="two-col"><section class="panel"><h3>Workshops mais pedidos</h3>${WQ.courses
          .map((c) => [c, apps.filter((a) => a.course === c).length])
          .sort((a, b) => b[1] - a[1])
          .map(
            ([c, n]) =>
              `<div class="summary-row"><span>${c}</span><strong>${n} candidaturas</strong></div>`,
          )
          .join('')}</section><section class="panel"><h3>Serviços mais pedidos</h3>${S.catalog
          .map((c) => [
            c.name,
            S.bookings.filter(
              (b) =>
                b.category_id === c.id && !['cancelled', 'expired', 'rejected'].includes(b.status),
            ).length,
          ])
          .sort((a, b) => b[1] - a[1])
          .map(
            ([c, n]) =>
              `<div class="summary-row"><span>${esc(c)}</span><strong>${n} pedidos</strong></div>`,
          )
          .join('')}</section></div>`
      : '') +
    `<section class="panel"><h2>${admin ? 'Inquéritos recebidos' : 'As minhas candidaturas'}</h2><p class="tiny">250 € por workshop · 10 horas · turmas de quatro alunas.</p>${apps.map((a) => `<article class="workshop-application"><div class="summary-row"><h3>${esc(a.course)} · ${esc(a.name)}</h3>${receivedStamp(a)}${specificLocation(a)}${workshopStatus(a.status)}</div><p>${esc(a.phone)} · ${esc(a.email)}</p><p>Experiência: ${esc(a.experience)}<br>Encontrou-nos: ${esc(a.source)}<br>Disponibilidade: ${esc([...a.days, ...a.dates].join(' · '))} · dia completo</p>${a.notes ? `<p>Observações: ${esc(a.notes)}</p>` : ''}${a.decision_note ? `<p><strong>Direção:</strong> ${esc(a.decision_note)}</p>` : ''}${a.session_id ? `<p>Turma: ${esc(sessions.find((s) => s.id === a.session_id)?.date)} · ${esc(sessions.find((s) => s.id === a.session_id)?.status)}</p>` : ''}${admin && a.status === 'Recebida' ? `<form class="workshop-decision" data-wid="${a.id}"><label class="field">Mensagem para a aluna<textarea name="note" maxlength="2000" placeholder="Recebemos o seu inquérito. Entrarei em contacto consigo."></textarea></label><div class="buttons"><button class="btn" name="decision" value="reject">Recusar candidatura</button><button class="btn primary" name="decision" value="accept">Aceitar candidatura</button></div></form>` : ''}${admin && a.status === 'Aceite · aguarda turma' && !a.session_id ? `<form class="workshop-assign" data-wid="${a.id}"><label class="field">Propor turma ao sábado ou domingo<input type="date" name="date" required min="${new Date().toISOString().slice(0, 10)}"></label><button class="btn">Adicionar à turma</button></form>` : ''}${!admin && a.status === 'Recebida' ? '<p class="notice">Candidatura recebida. Iliana vai analisar o seu inquérito e entrar em contacto.</p>' : ''}</article>`).join('') || '<p class="empty">Ainda não há candidaturas a workshops.</p>'}</section>` +
    (admin
      ? `<section class="panel"><h2>Turmas e capacidade</h2>${
          sessions
            .map(
              (s) =>
                `<article class="workshop-application"><h3>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)} · 08h–18h</h3><p>${s.students.length}/4 alunas · ${esc(s.status)} · 10 horas</p><progress value="${s.students.length}" max="4"></progress><p>${s.students
                  .map((id) => {
                    const a = apps.find((a) => a.id === id);
                    return esc(a?.name || 'Aluna') + ' — ' + esc(a?.course || '');
                  })
                  .join(
                    '<br>',
                  )}</p><p class="tiny">${s.students.length < 4 ? 'Não realizar: aguarda quatro alunas.' : 'Turma completa · 1 000 € de faturação prevista.'}</p>${s.status === 'Confirmada' && s.date <= new Date().toISOString().slice(0, 10) ? `<button class="btn primary" data-workshop-complete="${s.id}">Registar workshop concluído pelas 4 alunas</button>` : ''}</article>`,
            )
            .join('') || '<p>Ainda não há turmas propostas.</p>'
        }</section>`
      : '')
  );
}
document.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-workshop-start')) {
      e.stopImmediatePropagation();
      workshopEntry = true;
      workshopStep = 0;
      workshopPage = 0;
      workshopDraft = {};
      close();
      workshopJourney();
      return;
    }
    if (b.dataset.workshopCourse) {
      workshopDraft.course = b.dataset.workshopCourse;
      workshopStep = 1;
      workshopJourney();
    }
    if (b.hasAttribute('data-workshop-courses')) {
      workshopPage = workshopPage ? 0 : 1;
      workshopJourney();
    }
    if (b.hasAttribute('data-workshop-back')) {
      if (workshopStep) {
        workshopStep--;
        workshopJourney();
      } else {
        workshopEntry = false;
        if (S) render();
        else {
          entry = 1;
          login();
        }
      }
    }
    if (b.dataset.workshopComplete)
      run(async () => {
        await api(`workshop-sessions/${b.dataset.workshopComplete}/complete`, 'POST', {});
        await refresh();
        toast('Conclusão registada nas estatísticas das alunas.');
      });
  },
  true,
);
document.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (
      f.getAttribute('id') !== 'workshop-journey' &&
      !f.matches('.workshop-decision,.workshop-assign')
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      if (f.getAttribute('id') === 'workshop-journey') {
        try {
          if (workshopStep === 6) {
            d.days = fd.getAll('days');
            d.dates = [d.date1, d.date2].filter(Boolean);
            d.fullDay = fd.has('fullDay');
            if (!d.days.length && !d.dates.length)
              throw Error('Escolha um dia ou uma data para o workshop.');
            if (d.dates.some((x) => !WQ.weekend(x) || x < new Date().toISOString().slice(0, 10)))
              throw Error('As datas devem ser futuras, ao sábado ou domingo.');
          }
          Object.assign(workshopDraft, d);
          if (workshopStep < 7) {
            workshopStep++;
            workshopJourney();
            return;
          }
          const submit = f.querySelector('button');
          submit.disabled = true;
          try {
            if (!S) {
              if (d.account === 'new')
                await api('register', 'POST', {
                  name: workshopDraft.name,
                  phone: workshopDraft.phone,
                  email: workshopDraft.email,
                  password: d.password,
                });
              await api('login', 'POST', { email: workshopDraft.email, password: d.password });
            }
            const { password, account, consent, ...application } = workshopDraft;
            const created96 = await api('workshops', 'POST', application);
            workshopEntry = false;
            workshopDraft = {};
            page = 'workshops';
            await refresh();
            toast('Candidatura recebida. Pode acompanhar a resposta da direção neste espaço.');
            await startCheckout96('workshop', created96);
          } finally {
            submit.disabled = false;
          }
        } catch (err) {
          const out = $('#workshop-error');
          if (out) out.textContent = err.message;
          else throw err;
        }
      } else {
        if (f.matches('.workshop-decision')) {
          const decision = e.submitter?.value;
          if (!['accept', 'reject'].includes(decision)) return;
          await api(`workshops/${f.dataset.wid}/${decision}`, 'POST', { note: d.note });
          toast('Decisão guardada e notificação criada para a aluna.');
        } else {
          await api(`workshops/${f.dataset.wid}/assign`, 'POST', { date: d.date });
          toast(
            'Turma atualizada. Máximo de cinco alunas no total por dia, mesmo com técnicas diferentes.',
          );
        }
        await refresh();
      }
    });
  },
  true,
);

const workshopDashboard = dashboard;
dashboard = () =>
  workshopDashboard() +
  `<section class="panel workshop-summary"><span class="eyebrow">FORMAÇÃO VIQUISSIL</span><h2>${(S.workshops || []).filter((a) => a.status === 'Recebida').length} candidaturas a workshops por analisar</h2><p>Consulte os inquéritos, responda às alunas e forme turmas de até cinco alunas.</p><button class="btn primary" data-page="workshops">Gerir workshops e alunas →</button></section>`;
const workshopPersonal = personalDashboard;
personalDashboard = () =>
  workshopPersonal() +
  `<section class="panel workshop-summary"><span class="eyebrow">APRENDA COM ILIANA</span><h2>Um dia. Uma nova competência.</h2><p>Unhas, cílios, tissagem ou penteados. Cada workshop: 250 € · 10 horas · turma de quatro alunas.</p><div class="buttons"><button class="btn primary" data-workshop-start>Quero fazer um workshop →</button><button class="btn" data-page="workshops">Acompanhar candidatura</button></div></section>`;
// Shared database, with identity supplied and verified by the hosting platform.
let cloudIdentity = null;
const cloudLogin = login;
login = (...args) => {
  if (workshopEntry) {
    workshopJourney();
    return;
  }
  if (entry <= 1) {
    cloudLogin(...args);
    $('#direction-access')?.remove();
    return;
  }
  const destination = '/?onboard=' + entryRole;
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-v="roles">← Voltar</button><span class="eyebrow">${entryRole === 'professional' ? 'QUERO TRABALHAR COM A VIQUISSIL' : 'O SEU MOMENTO DE BELEZA'}</span><h1>O seu espaço, em qualquer dispositivo.</h1><p>${entryRole === 'professional' ? 'Candidate-se, indique as suas especialidades e acompanhe a análise da direção.' : 'Entre para criar o seu perfil, enviar uma marcação e acompanhar os seus pedidos.'}</p><p>Entre com o seu e-mail e palavra-passe. Cada pessoa tem acesso apenas aos seus próprios dados.</p><div class="buttons">${cloudIdentity?.authenticated ? '<button class="btn primary" data-cloud-register>Completar o meu perfil →</button>' : `<a class="btn primary" href="${signInFor(destination)}" target="_top">Entrar na Viquissil →</a>`}<button class="btn" data-public-prices>Ver serviços e preços</button></div><p class="notice">Crie um pedido e envie o resumo pelo Instagram. Nenhum pagamento é feito no site; a direção confirma o sinal recebido.</p>`,
    2,
    3,
  );
};
const cloudRegistration = registration;
registration = () => {
  cloudRegistration();
  // The account password belongs to the sign-in provider; never collect or store it in Viquissil.
  const pass = document.querySelector('#journey-register input[name=password]');
  if (pass) {
    pass.closest('label').outerHTML =
      '<p class="notice">O perfil fica associado à conta com que entrou. Não precisa de criar outra palavra-passe.</p>';
    document.querySelector('.journey-body h1').textContent = 'A sua conta está protegida.';
  }
};
const cloudWorkshopJourney = workshopJourney;
workshopJourney = () => {
  cloudWorkshopJourney();
  const form = $('#workshop-journey');
  if (workshopStep === 7 && form) {
    if (!form.querySelector('[name=eligibility]'))
      form.insertAdjacentHTML(
        'afterbegin',
        `<label class="field">Zona${selectDistrict('city', workshopDraft.city)}</label><label class="choice-small"><input type="checkbox" name="eligibility" required> Sou mulher, tenho 16 anos ou mais e estou em Lisboa ou na Margem Sul.</label>`,
      );
    form.querySelector('select[name=account]')?.closest('label')?.remove();
    form.querySelector('input[name=password]')?.closest('label')?.remove();
    form.insertAdjacentHTML(
      'afterbegin',
      '<p class="notice">A candidatura fica associada à conta autenticada. Pode acompanhar a resposta noutro dispositivo usando a mesma conta.</p>',
    );
  }
};
enterDirection = async () => {
  await refresh();
  if (S.user.role !== 'admin') throw Error('Este espaço está reservado à direção.');
  page = 'dashboard';
  render();
};
function cloudChat(id) {
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  modal(
    `<h2>Conversa da marcação #${b.id}</h2><p class="tiny">Mensagens guardadas na aplicação.</p><div id="chat-history">${
      (S.messages || [])
        .filter((x) => x.booking_id === b.id)
        .map((x) => `<p><strong>${esc(x.name)}</strong><br>${esc(x.text)}${receivedStamp(x)}</p>`)
        .join('') || '<p>Ainda sem mensagens.</p>'
    }</div><form id="cloud-chat"><input type="hidden" name="id" value="${b.id}"><label class="field">Mensagem<textarea name="text" maxlength="2000" required></textarea></label><button class="btn primary">Enviar mensagem</button><button type="button" class="btn" data-cloud-refresh-chat="${b.id}">Atualizar conversa</button></form>`,
  );
}
window.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('[data-workshop-start]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = cloudIdentity?.authenticated
      ? '/?inscrever_workshop=1'
      : signInFor('/?inscrever_workshop=1');
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-cloud-register')) {
      e.stopImmediatePropagation();
      if (!cloudIdentity?.authenticated) {
        window.location.assign(signInFor('/?onboard=' + entryRole));
        return;
      }
      entry = 3;
      regStep = 0;
      reg = {};
      registration();
      return;
    }
    if (b.dataset.action === 'logout') {
      e.stopImmediatePropagation();
      window.location.assign('/sair?return_to=/');
      return;
    }
    if (b.dataset.demo || b.dataset.direction) {
      e.stopImmediatePropagation();
      window.location.assign('/entrar?return_to=/');
      return;
    }
    if (b.dataset.chat) {
      e.stopImmediatePropagation();
      cloudChat(b.dataset.chat);
      return;
    }
    if (b.dataset.cloudRefreshChat) {
      e.stopImmediatePropagation();
      run(async () => {
        await refresh();
        cloudChat(b.dataset.cloudRefreshChat);
      });
      return;
    }
    if (b.dataset.v === 'forgot') {
      e.stopImmediatePropagation();
      modal(
        '<h2>Acesso à sua conta</h2><p>Pode definir uma nova palavra-passe na página de entrada, em «Esqueci-me da palavra-passe».</p><a class="btn primary" href="/entrar?return_to=/" target="_top">Entrar com a minha conta</a>',
      );
      return;
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (
      !['journey-register', 'marketing-form', 'cloud-chat', 'workshop-journey'].includes(
        f.getAttribute('id'),
      )
    )
      return;
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    if (f.getAttribute('id') === 'workshop-journey' && workshopStep !== 7) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const submit = e.submitter || f.querySelector('button[type=submit],button:not([type])');
      if (submit) submit.disabled = true;
      try {
        if (f.getAttribute('id') === 'journey-register') {
          if (fd.has('skills')) d.skills = fd.getAll('skills');
          if (fd.has('photos')) {
            const files = fd.getAll('photos').filter((x) => x.size);
            if (files.length > 10) throw Error('Envie até dez fotografias.');
            d.materialPhotos = await Promise.all(files.map(readFileData));
          }
          if (fd.has('eligibility')) d.eligibility = true;
          delete d.password;
          Object.assign(reg, d);
          if (d.last === 'true') {
            await api('register', 'POST', { ...reg, role: entryRole });
            page = 'dashboard';
            await refresh();
            toast(
              entryRole === 'professional'
                ? 'Candidatura recebida e guardada na base de dados.'
                : 'Perfil guardado. Bem-vinda à Viquissil!',
            );
          } else {
            regStep++;
            registration();
          }
        }
        if (f.getAttribute('id') === 'marketing-form') {
          await api('marketing', 'POST', d);
          await refresh();
          toast('Relatório guardado na base de dados.');
        }
        if (f.getAttribute('id') === 'cloud-chat') {
          await api('messages', 'POST', d);
          await refresh();
          cloudChat(d.id);
        }
        if (f.getAttribute('id') === 'workshop-journey') {
          d.eligibility = fd.has('eligibility');
          Object.assign(workshopDraft, d);
          if (!S) {
            const identity = await api('identity');
            if (!identity.registered)
              await api('register', 'POST', {
                name: workshopDraft.name,
                phone: workshopDraft.phone,
                email: workshopDraft.email,
                role: 'client',
                city: workshopDraft.city,
                eligibility: workshopDraft.eligibility,
              });
          }
          const { password, account, consent, ...application } = workshopDraft;
          const created96 = await api('workshops', 'POST', application);
          workshopEntry = false;
          workshopDraft = {};
          page = 'workshops';
          await refresh();
          toast('Candidatura enviada à direção e guardada na base de dados.');
          await startCheckout96('workshop', created96);
        }
      } catch (error) {
        const output = $('#workshop-error') || $('#reg-error');
        if (output) output.textContent = error.message;
        else throw error;
      } finally {
        if (submit) submit.disabled = false;
      }
    });
  },
  true,
);
readFileData = async (file) => {
  if (!file || file.size > 3000000) throw Error('Escolha uma fotografia até 3 MB.');
  const response = await fetch('/api/uploads', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Não foi possível guardar a fotografia.');
  return result.url;
};
const cloudRender = render;
render = () => {
  cloudRender();
  if (!S) return;
  $('.top-actions')?.insertAdjacentHTML(
    'afterbegin',
    '<span class="cloud-status">● Base de dados ligada</span>',
  );
  const footer = $('.footer');
  if (footer)
    footer.innerHTML =
      '<span>© Viquissil · Serviços de beleza</span><span>Dados sincronizados · sinal verificado pela direção</span>';
};
function signInFor(returnTo) {
  return '/entrar?return_to=' + encodeURIComponent(returnTo);
}
function showPublicPrices() {
  modal(
    `<span class="eyebrow">VIQUISSIL · SERVIÇOS DE BELEZA</span><h2>Escolha o seu próximo cuidado.</h2><div class="public-price-list"><article><h3>Tranças <span>desde ${campaignPriceHTML(3000)}</span></h3><p>Escolha grossura, comprimento e extras. Deslocação GRÁTIS · 0 €. Extras GRÁTIS. Material pago integralmente com o sinal.</p></article><article><h3>Unhas <span>desde ${campaignPriceHTML(1500)}</span></h3><p>Manicure e pedicure, com ou sem alongamento em gel. Material incluído. Nail art GRÁTIS · 0 € por unha.</p></article><article><h3>Cílios <span>desde ${campaignPriceHTML(2000)}</span></h3><p>Nova aplicação, manutenção de serviços Viquissil e remoção. Material incluído.</p></article><article><h3>Workshops <span>${workshopPrice()}</span></h3><p>Unhas, locs, twist, tranças soltas com postiço, corridas / viradas com postiço, penteado simples e aplicação de tissagem. 10h; até 5 alunas, sem mínimo. Inscrição até 10/11/2026: uma técnica gratuita.</p></article></div><p class="notice">O sinal (10% do serviço + material) é pago online, em segurança, com a Stripe. Para enviar um pedido, entre ou crie a sua conta.</p><button class="btn primary" data-action="close">Continuar a explorar →</button>`,
  );
}
function publicWorkshops() {
  workshopEntry = false;
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-v="roles">← Voltar</button><span class="eyebrow">APRENDA COM ILIANA</span><h1>Uma nova competência começa aqui.</h1><p>250 € por workshop · 10 horas · turmas de quatro alunas. Escolha a sua área e entre para enviar a candidatura.</p><div class="choice-pair">${WQ.courses
      .slice(workshopPage * 2, workshopPage * 2 + 2)
      .map(
        (c) =>
          `<a class="choice" href="${signInFor('/?workshop=' + encodeURIComponent(c))}" target="_top"><span>WORKSHOP</span><h2>${c}</h2><p>250 € · 10 horas<br>Entrar para me candidatar →</p></a>`,
      )
      .join(
        '',
      )}</div><button class="text-btn" data-public-workshop-page>Ver ${workshopPage ? 'Unhas e Cílios' : 'Tissagem e Penteados'} →</button><p class="notice">Fase de testes: a candidatura não cobra qualquer valor. A data só será confirmada pela direção quando a turma tiver quatro alunas.</p>`,
    1,
    2,
  );
}
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-public-prices')) {
      e.stopImmediatePropagation();
      showPublicPrices();
    }
    if (b.hasAttribute('data-workshop-start') && !cloudIdentity?.authenticated) {
      e.stopImmediatePropagation();
      workshopPage = 0;
      publicWorkshops();
    }
    if (b.hasAttribute('data-public-workshop-page')) {
      e.stopImmediatePropagation();
      workshopPage = workshopPage ? 0 : 1;
      publicWorkshops();
    }
  },
  true,
);
const publicLogin = login;
login = (...args) => {
  publicLogin(...args);
  if (!S && entry === 1 && !$('#public-prices'))
    $('.journey-body')?.insertAdjacentHTML(
      'beforeend',
      '<button id="public-prices" class="text-btn" data-public-prices>Ver serviços e preços →</button><p class="public-test-note">Pagamento do sinal seguro com Stripe. Entre ou crie a sua conta para enviar um pedido.</p>',
    );
};
async function startCloud() {
  try {
    cloudIdentity = await api('identity');
    const params = new URLSearchParams(location.search);
    if (params.has('convite_vip') || params.has('vip')) { location.replace('/?reservar=1'); return; }
    const onboard = params.get('onboard'),
      workshop = params.get('workshop'),
      portfolio = params.get('portfolio');
    if (
      new URLSearchParams(location.search).has('inscrever_workshop') ||
      new URLSearchParams(location.search).has('materiais') ||
      new URLSearchParams(location.search).has('reservar') ||
      new URLSearchParams(location.search).has('profissional') ||
      new URLSearchParams(location.search).has('finalizar_reserva') ||
      new URLSearchParams(location.search).has('pagamento')
    ) {
      S = null;
      login();
      return;
    }
    if (cloudIdentity.registered && params.has('meu_painel')) {
      const panel = sessionStorage.getItem('vq-booking-return-panel');
      sessionStorage.removeItem('vq-booking-return-panel');
      if (['professional','client','mentor','coordinator','staff'].includes(panel)) selectedPanel = panel;
      try { S = await api('state'); } catch (error) {
        if (!selectedPanel || error.status !== 403) throw error;
        selectedPanel = ''; S = await api('state');
      }
      page = S.user.role === 'staff' ? 'marketing' : 'dashboard';
      render();
      return;
    }
    if (cloudIdentity.registered && params.has('painel_cliente')) {
      selectedPanel = 'client';
      personalMode = true;
      managementMode = false;
      S = await api('client-state');
      page = 'bookings';
      render();
      return;
    }
    if (cloudIdentity.registered) {
      S = await api('state');
      render();
      if (onboard === 'professional' && S.user.role === 'client') {
        entryRole = 'professional';
        registration();
      } else if (location.hash === '#direcao') await enterDirection();
    } else if (cloudIdentity.authenticated && ['client', 'professional'].includes(onboard)) {
      entryRole = onboard;
      entry = 3;
      regStep = 0;
      reg = {};
      registration();
    } else {
      entry = 0;
      login();
    }
    if (cloudIdentity.authenticated && portfolio === '1') {
      portfolioOnly = true;
      entryRole = 'professional';
      registration();
    }
    if (cloudIdentity.authenticated && WQ.courses.includes(workshop)) {
      workshopEntry = true;
      workshopDraft = { course: workshop };
      workshopStep = 1;
      workshopJourney();
    }
    if (onboard || workshop || portfolio)
      history.replaceState(null, '', location.pathname + location.hash);
  } catch (error) {
    $('#app').innerHTML = shell(
      `<h1>Vamos ligar o seu espaço.</h1><p>${esc(error.message)}</p><a class="btn primary" href="/entrar?return_to=/" target="_top">Entrar com a minha conta →</a><button class="btn" data-cloud-retry>Tentar novamente</button>`,
    );
  }
}
window.addEventListener(
  'click',
  (e) => {
    if (e.target.closest('[data-cloud-retry]')) startCloud();
  },
  true,
);
// Manual payment requests: only the direction verifies funds received outside the app.
const beforeManualDetail = detail;
const requestRef = (b) => 'VQ-' + String(b.id).padStart(4, '0');
const clientRef = (b) => 'C-' + String(b.client_id).padStart(4, '0');
function durationText(text) {
  return String(text).replace(/\b(\d+)\s*min(?:utos)?\b/g, (_, n) =>
    window.VQPricing.duration(Number(n)),
  );
}
function requestMessage(b) {
  let lines = [];
  try {
    lines = JSON.parse(b.options);
  } catch {}
  return `Olá! Eu sou o(a) ${b.client_name}, do Pedido #${requestRef(b)}\n${b.category}: ${durationText(lines.join(' · '))}\n${b.date} às ${b.time} · ${b.city}\nTotal: ${euro(b.total)}${b.material_total ? ' · Serviço: ' + euro(b.service_total) + ' · Material: ' + euro(b.material_total) : ''} · Sinal sobre o serviço: ${euro(b.commission)} · A pagar agora: ${euro(dueNow(b))}\nNúmero: ${b.client_phone || (b.client_id === S.user.id ? S.user.phone : '') || 'Por indicar'}\nGostaria de fazer o pagamento e enviar o comprovativo para confirmar a marcação.\nO restante (${euro(remainingDue(b))}) será entregue em mãos, em numerário e com o valor certo (trocado), no final do serviço.`;
}

detail = (id) => {
  beforeManualDetail(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b || !['client', 'admin', 'coordinator'].includes(S.user.role)) return;
  const pending =
    (['awaiting_payment', 'pending'].includes(b.status) ||
      (b.manual_custom && b.status === 'confirmed')) &&
    b.payment_status !== 'confirmed';
  $('#modal').insertAdjacentHTML(
    'beforeend',
    `<section class="manual-payment"><h3>Pedido #${requestRef(b)} · Cliente #${clientRef(b)}</h3><p>Recebido em ${esc(new Date(b.created).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }))}. Sem expiração automática.</p>${b.decision_note ? `<p class="notice">Direção: ${esc(b.decision_note)}</p>` : ''}${pending && !S.payments_online ? '<p class="notice">Aguarda verificação da direção. Combine o sinal pelo Instagram e envie o resumo e o comprovativo. A marcação só fica confirmada após aprovação da direção e aceitação de uma profissional.</p>' : ''}<div class="buttons" style="flex-wrap:wrap"><button class="btn" data-request-print="${b.id}">Imprimir / guardar resumo em PDF</button>${S.payments_online ? '' : `<button class="btn" data-request-copy="${b.id}">Copiar pedido para Instagram</button>${S.payment_contact ? `<a class="btn" href="https://www.instagram.com/${encodeURIComponent(S.payment_contact)}/" target="_blank" rel="noopener noreferrer">Mensagem no Instagram @${esc(S.payment_contact)}</a>` : '<p class="tiny">Envie o resumo por mensagem ao perfil oficial da Viquissil no Instagram. A direção pode configurar a ligação em Definições.</p>'}`}</div>${b.preferred_professional_id ? `<p class="notice">Preferência: ${esc(b.preferred_professional_name || 'a profissional anterior')}. Aguarda a sua disponibilidade.${S.user.role === 'client' && ['awaiting_payment', 'pending'].includes(b.status) ? ` <button class="text-btn" data-other-professional="${b.id}">Procurar outra profissional</button>` : ''}</p>` : ''}${['admin', 'coordinator'].includes(S.user.role) && pending ? `<form id="manual-payment-decision"><p id="payment-decision-error" class="form-error" role="alert"></p><input type="hidden" name="id" value="${b.id}"><label class="field">Nota para a cliente / motivo da recusa<textarea name="note" maxlength="2000" placeholder="Se não recebeu o sinal, indique-o aqui."></textarea></label>${S.payments_online ? '<p class="tiny">Os pagamentos online são confirmados automaticamente pela Stripe. Use esta confirmação apenas para valores recebidos fora da Stripe (ex.: transferência).</p>' : ''}<label class="choice-small"><input type="checkbox" name="verified"> Verifiquei na minha conta a receção de ${euro(dueNow(b))}. Um comprovativo, por si só, não confirma o recebimento.</label><div class="buttons"><button type="submit" class="btn primary confirmation-main" name="decision" value="confirm_payment">✓ CONFIRMAR SINAL RECEBIDO E APROVAR PEDIDO</button><button class="btn" name="decision" value="reject_payment">Recusar pedido</button></div></form>` : ''}</section>`,
  );
};
function printRequest(b) {
  let lines = [];
  try {
    lines = JSON.parse(b.options);
  } catch {}
  modal(
    `<div class="receipt-controls"><button type="button" class="btn" data-receipt-close="${b.id}" aria-label="Fechar resumo e voltar">✕ Voltar ao pedido</button><button type="button" class="btn primary" data-print-receipt>Imprimir / guardar em PDF</button></div><article class="receipt-print"><h1>VIQUISSIL</h1><h2>Resumo do pedido #${requestRef(b)}</h2><p>${esc(b.client_name)} · Cliente #${clientRef(b)}<br>Número: ${esc(b.client_phone || (b.client_id === S.user.id ? S.user.phone : '') || 'Por indicar')}<br>Recebido: ${esc(new Date(b.created).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }))}</p><h3>${esc(b.category)}</h3>${receivedStamp(b)}${specificLocation(b)}<ul>${lines.map((l) => `<li>${esc(durationText(l))}</li>`).join('')}</ul><p>${esc(b.date)} às ${esc(b.time)} · ${esc(b.city)}<br>${esc(b.address || '')}</p><div class="summary-row"><span>Total do pedido</span><strong>${euro(b.total)}</strong></div><div class="receipt-signal"><strong>SINAL DE 10% SOBRE O SERVIÇO: ${euro(b.commission)}</strong>${b.material_total ? `<p>Material pago na totalidade: <strong>${euro(b.material_total)}</strong></p><strong>TOTAL A PAGAR AGORA: ${euro(dueNow(b))}</strong>` : ''}<p>Pagamento por transferência bancária para o IBAN indicado abaixo. Envie o comprovativo por mensagem no Instagram para confirmação pela gestão.</p></div><p><strong>RESTANTE: ${euro(remainingDue(b))}</strong> — entregar em mãos, em numerário e com o valor certo (trocado), no final do serviço.</p><p>Estado: ${esc(labels[b.status] || b.status)} · Pagamento: ${b.payment_status === 'confirmed' ? 'Verificado pela gestão' : 'Não confirmado'}</p><p class="notice">Documento informativo. Não é uma fatura fiscal nem um comprovativo de pagamento. O pedido não expira automaticamente e depende da confirmação da gestão e da disponibilidade de uma profissional.</p></article>`,
  );
  $('#modal').classList?.add('receipt-dialog');
}
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest(
      '[data-request-print],[data-request-copy],[data-receipt-close],[data-print-receipt]',
    );
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (el.hasAttribute('data-print-receipt')) {
      window.print();
      return;
    }
    if (el.dataset.receiptClose) {
      $('#modal').classList?.remove('receipt-dialog');
      detail(Number(el.dataset.receiptClose));
      return;
    }
    const b = S.bookings.find(
      (b) => b.id === Number(el.dataset.requestPrint || el.dataset.requestCopy),
    );
    if (!b) return;
    if (el.dataset.requestPrint) printRequest(b);
    else
      run(async () => {
        try {
          await navigator.clipboard.writeText(requestMessage(b));
          el.textContent = '✓ Copiado!';
          el.setAttribute('aria-live', 'polite');
          toast('Copiado! Cole a mensagem no Instagram.');
        } catch {
          modal(
            `<h2>Mensagem para o Instagram</h2><label class="field">Copie este texto<textarea rows="12" readonly>${esc(requestMessage(b))}</textarea></label>`,
          );
        }
      });
  },
  true,
);

window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.getAttribute('id') !== 'manual-payment-decision') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      decision = e.submitter?.value || f.dataset.decision || 'confirm_payment';
    if (!['confirm_payment', 'reject_payment'].includes(decision)) return;
    run(async () => {
      const buttons = [...f.querySelectorAll('button')],
        out = f.querySelector('[role=alert]');
      if (out) out.textContent = '';
      try {
        if (decision === 'confirm_payment' && !fd.has('verified'))
          throw Error(
            S.bookings.find((b) => b.id === Number(fd.get('id')))?.vip
              ? 'Assinale a caixa depois de verificar o pagamento integral à Iliana.'
              : 'Assinale a caixa depois de verificar que o sinal foi recebido.',
          );
        if (decision === 'reject_payment' && !String(fd.get('note') || '').trim())
          throw Error('Escreva o motivo da recusa para a cliente.');
        buttons.forEach((b) => (b.disabled = true));
        await api(`bookings/${fd.get('id')}/${decision}`, 'POST', {
          note: fd.get('note'),
          verified: fd.has('verified'),
        });
        close();
        await refresh();
        detail(Number(fd.get('id')));
        toast(
          decision === 'confirm_payment'
            ? S.bookings.find((b) => b.id === Number(fd.get('id')))?.vip
              ? 'Pagamento integral à Iliana verificado.'
              : S.bookings.find((b) => b.id === Number(fd.get('id')))?.status === 'confirmed'
                ? 'Sinal verificado. Marcação confirmada automaticamente.'
                : 'Sinal verificado. Escolha agora a profissional para confirmar a marcação.'
            : 'Pedido recusado; motivo comunicado à cliente.',
        );
      } catch (error) {
        if (out) out.textContent = error.message;
        else throw error;
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    });
  },
  true,
);

// Paper brief: booking management, professional identity, feedback and repeat bookings.
function openServiceReview(id) {
  const scores = [
    ['punctuality_rating', 'A profissional foi pontual?'],
    ['service_rating', 'Qualidade e resultado do serviço'],
    ['rating', 'Como foi o atendimento?'],
  ];
  formModal(
    'Como correu o seu serviço?',
    `<input type="hidden" name="id" value="${Number(id)}">${scores.map(([name, label]) => `<label class="field">${label}<select name="${name}" required><option value="">Escolha de 1 a 5</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} estrelas</option>`).join('')}</select></label>`).join('')}<label class="field">Gostou do resultado?<select name="liked" required><option value="">Escolha uma resposta</option><option>Sim</option><option>Em parte</option><option>Não</option></select></label><label class="field">Conte-nos como foi<textarea name="comment" maxlength="2000"></textarea></label><label class="field">Pontos a melhorar<textarea name="improvements" maxlength="2000" placeholder="O que podemos fazer melhor na próxima vez?"></textarea></label>`,
    'review-form',
  );
}
const paperServices = services;
services = () =>
  paperServices() +
  `<section class="panel"><h2>Como funciona a sua marcação?</h2><ol class="booking-flow"><li>Escolha o serviço e personalize o seu pedido.</li>${S?.payments_online ? '<li>Pague o sinal de 10% (e o material, se aplicável) online, em segurança, com a Stripe.</li><li>O pagamento é confirmado automaticamente; acompanhe aqui a aceitação da profissional.</li>' : '<li>Guarde o resumo com o ID e envie-o pelo Instagram para combinar o sinal de 10%.</li><li>Acompanhe aqui a verificação do pagamento e a aceitação da profissional.</li>'}<li>Após a confirmação, consulte o nome, contacto, avaliação e serviços concluídos da profissional.</li><li>No final, avalie a experiência. Pode voltar a pedir a mesma profissional.</li></ol><p class="tiny">Serviços em Lisboa e Margem Sul. Os pedidos não expiram automaticamente.</p></section>`;
const paperCustomize = customize;
customize = () =>
  paperCustomize() +
  (draft?.repeat_from
    ? `<section class="panel"><h3>Nova marcação a partir do pedido #${requestRef({ id: draft.repeat_from })}</h3><p>${draft.same_professional ? 'Com a mesma profissional, sujeito à sua disponibilidade.' : 'Vamos procurar outra profissional compatível.'} As respostas anteriores foram preenchidas para poder editá-las. Escolha uma nova data.</p></section>`
    : '');
const paperDetail = detail;
detail = (id) => {
  paperDetail(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b || S.user.role !== 'client') return;
  const phase = ['awaiting_payment', 'rejected'].includes(b.status)
    ? 0
    : b.status === 'pending'
      ? 1
      : b.status === 'confirmed'
        ? 2
        : 3;
  const steps = [
    'Pedido recebido · sinal por verificar',
    'Sinal verificado · aguarda profissional',
    'Marcação confirmada',
    'Serviço concluído',
  ];
  $('#modal').insertAdjacentHTML(
    'beforeend',
    `<section class="booking-tracking"><h3>Acompanhar pedido</h3><ol class="booking-flow">${steps.map((label, i) => `<li ${i === phase ? 'aria-current="step"' : ''}>${i < phase ? '✓ ' : i === phase ? '● ' : ''}${label}</li>`).join('')}</ol>${b.status === 'rejected' ? `<p class="notice">Pedido recusado. ${esc(b.decision_note || 'Consulte a mensagem da direção.')}</p>` : ''}<button class="btn" data-track-refresh="${b.id}">Atualizar estado do pedido</button><p class="tiny">A confirmação aparece neste espaço. Nenhum pagamento é feito no site.</p></section>`,
  );
};
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest(
      '[data-repeat-booking],[data-other-professional],[data-track-refresh]',
    );
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (el.dataset.repeatBooking) {
      const b = S.bookings.find((x) => x.id === Number(el.dataset.repeatBooking));
      if (!b || S.user.role !== 'client' || b.client_id !== S.user.id || b.status !== 'completed')
        return;
      draft = {
        ...(b.service_config || {}),
        category_id: b.category_id,
        options: [],
        configured: !!b.service_config,
        address: b.address || S.user.address || '',
        city: ['Lisboa', 'Margem Sul'].includes(b.city) ? b.city : 'Margem Sul',
        date: '',
        time: '',
        repeat_from: b.id,
        same_professional: el.dataset.repeatSame === '1',
        eligibility: false,
      };
      delete draft.accept;
      initConfig();
      bookStep = 0;
      extraPage = 0;
      page = 'customize';
      close();
      render();
      return;
    }
    run(async () => {
      el.disabled = true;
      try {
        if (el.dataset.otherProfessional)
          await api(`bookings/${el.dataset.otherProfessional}/other_professional`, 'POST', {});
        await refresh();
        detail(Number(el.dataset.otherProfessional || el.dataset.trackRefresh));
      } finally {
        el.disabled = false;
      }
    });
  },
  true,
);

// Updated booking, recruitment and workshop journeys.
function workshopPrice() {
  return WQ.promotion() ? '<del>200 €</del> <strong>Gratuito</strong>' : '<strong>200 €</strong>';
}
function workshopCampaign() {
  return `<p class="notice">${WQ.promotion() ? 'Inscreva-se até 10 de novembro de 2026, inclusive: uma técnica gratuita por pessoa. Pode escolher uma data posterior, ao sábado ou domingo.' : 'Workshops pagos · 200 € por técnica.'} De 2 a 5 alunas por turma. A entrada na equipa depende de seleção; a inscrição não garante contratação.</p>`;
}
function techniqueCards(selected = '', publicLinks = false) {
  return `<div class="technique-grid">${WQ.courses.map((c) => (publicLinks ? `<a class="choice" href="${signInFor('/?workshop=' + encodeURIComponent(c))}" target="_top"><h2>${esc(c)}</h2><p>${workshopPrice()} · 10h</p><span>Escolher esta técnica →</span></a>` : `<label class="choice technique-choice"><input type="radio" name="course" value="${esc(c)}" ${selected === c ? 'checked' : ''} required><h2>${esc(c)}</h2><p>${workshopPrice()} · 10h</p></label>`)).join('')}</div>`;
}
publicWorkshops = () => {
  workshopEntry = false;
  $('#app').innerHTML = shell(
    `<button type="button" class="text-btn" data-v="roles">← Voltar</button><h1>Escolha a sua técnica.</h1><p>Todas as técnicas, no mesmo ecrã. Quem pretende apenas aprender não tem condição de idade.</p>${workshopCampaign()}${techniqueCards('', true)}`,
    1,
    2,
  );
};
workshopJourney = () => {
  const d = workshopDraft,
    team = d.intent === 'team';
  $('#app').innerHTML = shell(
    `<button type="button" class="text-btn back-visible" data-modern-workshop-back>← Voltar ao meu espaço</button><span class="eyebrow">APRENDA COM A VIQUISSIL</span><h1>Escolha a sua técnica.</h1>${workshopCampaign()}<form id="modern-workshop">${techniqueCards(d.course)}<div class="form-grid">${input('name', 'Nome completo', 'text', d.name || S?.user.name || '')}${input('phone', 'Número de telefone', 'tel', d.phone || S?.user.phone || '')}</div><label class="field">Zona${selectDistrict('city', d.city || S?.user.city)}</label><h3>Disponibilidade ao fim de semana</h3><div class="choice-pair">${['Sábado', 'Domingo'].map((day) => `<label class="choice-small"><input type="checkbox" name="days" value="${day}" ${d.days?.includes(day) ? 'checked' : ''}> ${day}</label>`).join('')}</div><label class="field">Data pretendida (opcional)<input type="date" name="date1" min="${new Date().toISOString().slice(0, 10)}" value="${esc(d.date1 || '')}"></label><label class="choice-small"><input type="checkbox" name="fullDay" required ${d.fullDay ? 'checked' : ''}> Comprometo-me a dedicar 10 horas seguidas, das 08h às 18h, ao sábado ou domingo.</label><label class="field">Observações (opcional)<textarea name="notes" maxlength="2000">${esc(d.notes || '')}</textarea></label><p>A gestão combina a data e o local consigo. A oferta é fixada pela data da inscrição, mesmo que a formação ocorra depois de 10 de novembro.</p><section class="workshop-purpose"><h2>Para que fim pretende fazer o workshop?</h2><label class="field">Finalidade<select name="intent" data-workshop-mode><option value="workshop" ${!team ? 'selected' : ''}>Para efeito pessoal — quero apenas aprender</option><option value="team" ${team ? 'selected' : ''}>Quero também fazer parte da equipa VIQUISSIL</option></select></label>${team ? `<label class="choice-small"><input type="checkbox" name="eligibility" required ${d.eligibility ? 'checked' : ''}> Sou mulher e tenho 16 anos ou mais.</label><label class="field">Fale sobre si / currículo<textarea name="about" maxlength="2000" required>${esc(d.about || '')}</textarea></label><label class="field">Porque quer fazer parte da equipa VIQUISSIL?<textarea name="motivation" maxlength="2000" required>${esc(d.motivation || '')}</textarea></label><p>A candidatura será analisada pela gestão. A formação não garante entrada na equipa.</p>` : '<p>Para frequentar apenas o workshop não existe condição de idade nem candidatura à equipa.</p>'}</section><label class="choice-small"><input type="checkbox" name="consent" required> Confirmo os dados e autorizo o contacto sobre este pedido.</label><p id="workshop-error" role="alert"></p><button class="btn primary confirmation-main" type="submit">Enviar inscrição →</button></form>`,
    1,
    1,
  );
};

function professionalPortfolioFields(d = {}) {
  return `<div class="field"><span>Especialidades</span>${['Tranças e Twist soltas com postiço', 'Locs', 'Sobrancelhas', 'Tranças de homem', 'Corridas / viradas com postiço'].map((skill) => `<label class="choice-small"><input type="checkbox" name="skills" value="${skill}" ${(d.skills || []).includes(skill) ? 'checked' : ''}> ${skill}</label>`).join('')}</div><label class="field">Ligação para os trabalhos / portefólio<input type="url" name="portfolio" placeholder="https://www.instagram.com/..." value="${esc(d.portfolio || '')}"></label><label class="field">Ou envie fotografias dos seus trabalhos (até 10)<input type="file" name="portfolioPhotos" accept="image/jpeg,image/png,image/webp" multiple></label><p class="tiny">Se já tem experiência, indique uma ligação ou envie fotografias. Não é obrigatório frequentar um workshop para pedir seleção por portefólio.</p>`;
}
const registrationBeforeRecruitment = registration;
registration = () => {
  if (entryRole !== 'professional') {
    registrationBeforeRecruitment();
    return;
  }
  $('#app').innerHTML = shell(
    `<button class="text-btn" data-v="roles">← Voltar</button><h1>Candidatar-me à equipa.</h1><p>O acesso aos clientes só é concedido após aprovação pela gestão.</p><form id="professional-onboarding">${input('name', 'Nome completo', 'text', S?.user.name || '')}${input('phone', 'Número de telefone', 'tel', S?.user.phone || '')}<label class="field">Zona${selectDistrict('city', S?.user.city)}</label><label class="field">Experiência<select name="experienced"><option value="yes">Já tenho experiência</option><option value="no">Estou a começar</option></select></label><label class="field">Fale sobre si / currículo<textarea name="about" required maxlength="2000"></textarea></label><label class="field">Porque quer trabalhar connosco?<textarea name="motivation" required maxlength="2000"></textarea></label>${professionalPortfolioFields()}<label class="choice-small"><input type="checkbox" name="eligibility" required> Sou mulher e tenho 16 anos ou mais.</label><p>Se mudar de conta ou perder o acesso, contacte a gestão para revogar o perfil antigo e analisar um novo pedido.</p><p id="reg-error" role="alert"></p><button class="btn primary" type="submit">Pedir acesso profissional →</button></form>`,
  );
};
const updatedPersonal = personalDashboard;
personalDashboard = () => {
  let html = updatedPersonal();
  html = html.replace(
    /<p>Unhas, cílios, tissagem ou penteados\. Cada workshop:[\s\S]*?<\/p>/,
    '<p>Unhas, locs, twist, tranças soltas, corridas / viradas, penteado simples e tissagem. Até 5 alunas por turma.</p>' +
      workshopCampaign(),
  );
  return (
    html +
    `<section class="panel"><h2>Quer trabalhar com a Viquissil?</h2><p>Candidate-se para seleção. Os dados das clientes só ficam disponíveis após aprovação.</p><button class="btn" data-apply-professional>Enviar candidatura / portefólio</button></section>`
  );
};
workshopPanel = () => {
  const admin = S.user.role === 'admin',
    apps = S.workshops || [],
    sessions = S.workshop_sessions || [];
  return (
    head(
      'Workshops Viquissil.',
      'Uma técnica à sua escolha. De 2 a 5 alunas por turma.',
      `<button class="btn primary" data-workshop-start>Quero fazer um workshop</button>`,
    ) +
    workshopCampaign() +
    `<section class="panel"><h2>${admin ? 'Inscrições recebidas' : 'As minhas inscrições'}</h2>${apps.map((a) => `<article class="workshop-application"><h3>${esc(a.course)} · ${esc(a.name)}</h3>${receivedStamp(a)}${specificLocation(a)}${workshopStatus(a.status)}${['Aceite · aguarda turma', 'Confirmada', 'Concluída'].includes(a.status) ? attendanceBlock() : ''}${a.session_id ? workshopDateInfo(a) : ''}<p>${esc(a.phone)} · ${esc(a.email)}</p><p>${a.price === 0 ? 'Gratuito · oferta de uma técnica' : euro(a.price)} · ${a.intent === 'team' ? 'Candidatura à equipa' : 'Apenas workshop'}</p>${a.about ? `<p><strong>Apresentação:</strong> ${esc(a.about)}</p><p><strong>Motivação:</strong> ${esc(a.motivation)}</p>` : ''}<p>Disponibilidade: ${esc([...(a.days || []), ...(a.dates || [])].join(' · '))}</p>${a.notes ? `<p>${esc(a.notes)}</p>` : ''}${a.decision_note ? `<p>Gestão: ${esc(a.decision_note)}</p>` : ''}${admin && a.status === 'Recebida' ? `<form class="new-workshop-decision" data-id="${a.id}"><label class="field">Mensagem<textarea name="note" maxlength="2000"></textarea></label><button type="submit" class="btn primary" name="decision" value="accept">Aceitar inscrição</button><button type="submit" class="btn" name="decision" value="reject">Recusar</button></form>` : ''}${admin && a.status === 'Aceite · aguarda turma' ? `<form class="new-workshop-assign" data-id="${a.id}"><label class="field">Data ao sábado ou domingo<input type="date" name="date" min="${new Date().toISOString().slice(0, 10)}" required></label><button class="btn primary" type="submit">Confirmar turma e data</button></form>` : ''}</article>`).join('') || '<p>Ainda sem inscrições.</p>'}</section>` +
    (admin
      ? `<section class="panel"><h2>Turmas · até 5 alunas de workshop por dia</h2><p>Os testes presenciais têm mais 5 vagas independentes e podem decorrer no mesmo dia.</p>${
          sessions
            .map(
              (s) =>
                `<article class="workshop-application"><h3>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)} · 08h–18h</h3><p>${s.students.length}/5 alunas · ${esc(s.status)}</p><p>${s.students
                  .map((id) => {
                    const a = apps.find((a) => a.id === id);
                    return esc(a?.name || 'Aluna') + ' — ' + esc(a?.course || '');
                  })
                  .join(
                    '<br>',
                  )}</p>${s.status === 'Confirmada' && s.date <= new Date().toISOString().slice(0, 10) ? `<button class="btn primary" data-workshop-complete="${s.id}">Registar workshop concluído</button>` : ''}</article>`,
            )
            .join('') || '<p>Sem turmas.</p>'
        }</section>`
      : '')
  );
};
const accessNav = navItems;
navItems = () => {
  if (S.user.role === 'coordinator')
    return [
      ['operations', 'bag', 'Gerir marcações'],
      ['recruitment', 'users', 'Aprovar profissionais'],
      ['profile', 'users', 'O meu perfil'],
    ];
  const nav = accessNav();
  if (S.user.role === 'admin') nav.splice(1, 0, ['operations', 'bag', 'Confirmar marcações']);
  return nav;
};
const accessContent = content;
content = () => (page === 'operations' ? operationsPanel() : accessContent());
function operationsPanel() {
  const rows = [...S.bookings].sort((a, b) => (a.created || '').localeCompare(b.created || ''));
  return (
    head(
      'Marcações por tratar',
      '1. Verifique o sinal. 2. Escolha a profissional e confirme a marcação.',
    ) +
    `<section class="panel"><h2>Pedidos a tratar</h2>${
      rows
        .filter((b) => ['awaiting_payment', 'pending'].includes(b.status))
        .map(
          (b) =>
            `<article class="workshop-application"><h3>${esc(b.client_name)} · #${requestRef(b)}</h3>${receivedStamp(b)}${specificLocation(b)}<p>${esc(b.client_phone || 'Sem telefone')} · ${esc(b.date)} às ${esc(b.time)} · ${esc(b.city)}</p><p>${b.payment_status === 'confirmed' ? '✓ Sinal verificado · falta atribuir profissional' : 'Sinal por verificar: ' + euro(dueNow(b))}</p><button class="btn primary confirmation-main" data-booking="${b.id}">${b.payment_status === 'confirmed' ? 'Atribuir profissional' : 'Ver pagamento'} →</button></article>`,
        )
        .join('') || '<p>Não há pedidos pendentes.</p>'
    }</section><section class="panel"><h2>Histórico de pedidos</h2>${
      rows
        .filter((b) => !['awaiting_payment', 'pending'].includes(b.status))
        .map(
          (b) =>
            `<p><button class="text-btn" data-booking="${b.id}">#${requestRef(b)} · ${esc(b.client_name)} · ${esc(labels[b.status] || b.status)}</button></p>`,
        )
        .join('') || '<p>Sem histórico.</p>'
    }</section>`
  );
}
recruitment = () =>
  head(
    'Seleção da equipa.',
    'Aprove apenas após analisar a apresentação e os trabalhos. O acesso mantém-se até ser revogado.',
  ) +
  `<section class="panel">${(S.applications || []).map((a) => `<article class="workshop-application"><h3>${esc(a.name)} · ${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</h3>${techniqueInfo(a)}${receivedStamp(a)}${specificLocation(a)}<p>${esc(a.email)} · ${esc(a.phone)} · ${esc(a.city)}</p><p>${esc(a.experience || '')} · ${esc((a.skills || []).join(' · '))}${a.age ? ' · ' + Number(a.age) + ' anos' : ''}</p><p><strong>Situação profissional:</strong> ${esc(a.employment_status || 'Por indicar')}</p><p><strong>Disponibilidade:</strong><br>${a.weekly_availability ? weeklySummary39(a.weekly_availability) : 'Por indicar'}</p><p><strong>Sobre si:</strong> ${esc(a.about || 'Por indicar')}</p><p><strong>Motivação:</strong> ${esc(a.motivation || 'Por indicar')}</p>${a.portfolio ? `<p><a href="${esc(a.portfolio)}" target="_blank" rel="noopener noreferrer">Abrir portefólio ↗</a></p>` : ''}<div class="material-photos">${[...(a.portfolioPhotos || []), ...(a.materialPhotos || [])].map((url) => (a.portfolioFiles?.find((f) => f.url === url)?.type === 'application/pdf' ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${esc(a.portfolioFiles.find((f) => f.url === url).name || 'Abrir PDF')}</a>` : `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="Trabalho da candidata"></a>`)).join('')}</div><label class="field">Mensagem para a candidata<textarea data-decision-note maxlength="2000" placeholder="Explique o que recomenda ou os pontos a alinhar."></textarea></label><div class="buttons"><button class="btn" data-application-id="${a.id}" data-application-status="Workshop recomendado">Recomendar workshop presencial</button>${a.practical_required ? practicalApplication40(a) : hasExperience38(a) ? (!a.interview_required && a.status !== 'Integrada' ? `<button class="btn primary" data-review-portfolio="${a.id}">Aprovar portefólio e pedir videochamada</button>` : interviewApplication38(a)) : `<button class="btn primary" data-application-id="${a.id}" data-application-status="Aguarda workshop online curto">Qualidade alinhada · workshop online curto</button>`}${a.status === 'Aguarda workshop online curto' ? `<button class="btn primary" data-application-id="${a.id}" data-application-status="Integrada" data-training-completed="1">Confirmar workshop online concluído e aprovar acesso</button>` : ''}<button class="btn" data-application-id="${a.id}" data-application-status="Recusada">Recusar / remover acesso</button></div>${a.decision_note ? `<p>${esc(a.decision_note)}</p>` : ''}</article>`).join('') || '<p>Sem candidaturas.</p>'}</section>`;
const operationsDashboard = dashboard;
dashboard = () =>
  `<section class="panel confirmation-panel"><h2>Marcações por confirmar</h2><p>Verifique os sinais e atribua uma profissional aprovada.</p><button class="btn primary confirmation-main" data-page="operations">ABRIR CONFIRMAÇÃO DE MARCAÇÕES →</button></section>` +
  operationsDashboard();
const accessSettings = settings;
settings = () =>
  accessSettings() +
  `<section class="panel"><h2>Apoio à gestão</h2><p>A pessoa precisa primeiro de criar uma conta de cliente. Depois, indique o e-mail dessa conta. Terá acesso a pedidos, contactos das clientes; não verá finanças, faturação, despesas nem as suas definições.</p><form id="team-access-form">${input('email', 'E-mail da conta', 'email')}<button type="submit" class="btn primary">Dar acesso de apoio à gestão</button></form><h3>Acessos atuais</h3>${(S.team || []).map((u) => `<p>${esc(u.name)} · ${esc(u.email)} <button class="btn" data-revoke-team="${esc(u.email)}">Revogar acesso</button></p>`).join('') || '<p>Ainda sem assistentes.</p>'}</section>`;
const operationDetail = detail;
detail = (id) => {
  operationDetail(id);
  $('#modal').classList?.remove('receipt-dialog');
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  if (
    !b.vip &&
    ['admin', 'coordinator'].includes(S.user.role) &&
    b.status === 'pending' &&
    b.payment_status === 'confirmed'
  ) {
    const options = (S.professionals || []).filter(
      (p) =>
        p.active &&
        p.available &&
        p.user_id !== b.excluded_professional_id &&
        (!b.preferred_professional_id || p.user_id === b.preferred_professional_id) &&
        JSON.parse(p.skills || '[]').includes(b.category),
    );
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="confirmation-panel"><h2>Confirmar a marcação</h2><p>O sinal já foi verificado. Falta atribuir uma profissional aprovada.</p>${options.length ? `<form id="confirm-booking-form"><input type="hidden" name="id" value="${b.id}"><label class="field">Profissional<select name="professional_id" required><option value="">Escolha a profissional</option>${options.map((p) => `<option value="${p.user_id}">${esc(p.name)}</option>`).join('')}</select></label><label class="choice-small"><input type="checkbox" name="verified" required> Combinei a disponibilidade e o horário com esta profissional.</label><button class="btn primary confirmation-main" type="submit">✓ CONFIRMAR MARCAÇÃO</button></form>` : '<p class="notice">Ainda não há uma profissional aprovada e disponível para este pedido. Aprove uma profissional desta especialidade. Se já estiver ocupada neste dia, combine outra data.</p>'}</section>`,
    );
  }
  $('#modal').innerHTML = durationText($('#modal').innerHTML);
};
const accessRender = render;
render = () => {
  if (S?.professional_pending) {
    $('#app').innerHTML = shell(
      `<h1>${S.application?.status === 'Em análise' ? 'Enviado — aguarde a resposta.' : 'Acesso profissional em análise.'}</h1><p>${esc(S.application?.status || 'Aguarda aprovação da gestão')}. Ainda não tem acesso aos dados das clientes.</p>${S.application?.status === 'Aguarda workshop online curto' ? '<p>A qualidade do seu trabalho está alinhada com a Viquissil. A gestão irá combinar consigo um workshop online mais curto antes de aprovar o acesso aos clientes.</p>' : S.application?.status === 'Workshop recomendado' ? '<p>A gestão recomenda o nosso workshop para alinhar a técnica e a qualidade antes de uma nova análise.</p>' : ''}${S.application?.decision_note ? `<p>${esc(S.application.decision_note)}</p>` : ''}<button class="btn" data-apply-professional>Enviar / atualizar candidatura</button><button class="btn" data-workshop-start>Quero fazer um workshop</button><button class="btn back-visible" type="button" data-return-panel>← Voltar ao painel principal</button><button class="btn" data-page="materials">Confirmar materiais básicos</button>`,
    );
    return;
  }
  accessRender();
  if (S?.user.role === 'coordinator' && page === 'dashboard') {
    page = 'operations';
    accessRender();
  }
  if ($('#app')) $('#app').innerHTML = durationText($('#app').innerHTML);
};
const repeatDashboard = personalDashboard;
personalDashboard = () => {
  const previous =
    S.user.role === 'client'
      ? S.bookings.find((b) => b.status === 'completed' && b.professional_id)
      : null;
  return (
    repeatDashboard() +
    (previous
      ? `<section class="panel"><h2>Voltar a reservar</h2><p>Último serviço: ${esc(previous.category)} com ${esc(previous.professional_name || 'a sua profissional')}.</p><div class="buttons"><button class="btn primary" data-repeat-booking="${previous.id}" data-repeat-same="1">Reservar com a mesma profissional</button><button class="btn" data-repeat-booking="${previous.id}">Reservar com outra profissional</button></div></section>`
      : '')
  );
};
const modernCustomize = customize;
customize = () => durationText(modernCustomize());
function saveWorkshopForm(form) {
  const fd = new FormData(form);
  Object.assign(workshopDraft, Object.fromEntries(fd), {
    experienced: fd.get('experienced') === 'yes',
    days: fd.getAll('days'),
    fullDay: fd.has('fullDay'),
    eligibility: fd.has('eligibility'),
  });
}
window.addEventListener(
  'change',
  (e) => {
    if (e.target.hasAttribute?.('data-workshop-mode')) {
      saveWorkshopForm(e.target.form);
      workshopJourney();
      document.querySelector('.workshop-purpose')?.scrollIntoView({ block: 'start' });
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.name === 'decision' && el.form?.getAttribute('id') === 'manual-payment-decision')
      el.form.dataset.decision = el.value;
    if (el.hasAttribute('data-nail-removal')) {
      e.stopImmediatePropagation();
      initConfig();
      Object.assign(draft, { kind: 'hands', action: 'remove', material: 'brand' });
      bookStep = 4;
      render();
      return;
    }
    if (el.dataset.v === 'bookback' && bookStep === 4 && draft?.category_id !== 1) {
      e.stopImmediatePropagation();
      bookStep = 2;
      render();
      return;
    }
    if (el.hasAttribute('data-modern-workshop-back')) {
      e.stopImmediatePropagation();
      workshopEntry = false;
      if (S) render();
      else {
        entry = 1;
        login();
      }
      return;
    }
    if (el.hasAttribute('data-workshop-start')) {
      e.stopImmediatePropagation();
      if (!cloudIdentity?.authenticated) {
        publicWorkshops();
        return;
      }
      workshopEntry = true;
      workshopDraft = { intent: 'workshop' };
      workshopJourney();
      return;
    }
    if (el.hasAttribute('data-apply-professional')) {
      e.stopImmediatePropagation();
      entryRole = 'professional';
      registration();
      return;
    }
    if (el.dataset.applicationId) {
      e.stopImmediatePropagation();
      run(async () => {
        await api('applications/' + el.dataset.applicationId, 'PATCH', {
          status: el.dataset.applicationStatus,
          training_completed: el.dataset.trainingCompleted === '1',
          note: el.closest('article')?.querySelector('[data-decision-note]')?.value || '',
        });
        await refresh();
        toast('Decisão guardada. Acesso atualizado.');
      });
      return;
    }
    if (el.dataset.revokeTeam) {
      e.stopImmediatePropagation();
      run(async () => {
        await api('team-access', 'POST', { email: el.dataset.revokeTeam, grant: false });
        await refresh();
        toast('Acesso de apoio revogado.');
      });
      return;
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (
      ![
        'modern-workshop',
        'professional-onboarding',
        'confirm-booking-form',
        'team-access-form',
      ].includes(f.getAttribute('id')) &&
      !f.matches('.new-workshop-decision,.new-workshop-assign')
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const fd = new FormData(f),
        d = Object.fromEntries(fd),
        buttons = [...f.querySelectorAll('button')];
      buttons.forEach((b) => (b.disabled = true));
      try {
        if (
          f.getAttribute('id') === 'professional-onboarding' ||
          f.getAttribute('id') === 'modern-workshop'
        ) {
          if (f.getAttribute('id') === 'modern-workshop') saveWorkshopForm(f);
          const team = f.getAttribute('id') === 'professional-onboarding' || d.intent === 'team',
            experienced = d.experienced === 'yes';
          d.experienced = experienced;
          d.eligibility = fd.has('eligibility');
          d.skills = fd.getAll('skills');
          const files = fd.getAll('portfolioPhotos').filter((x) => x?.size);
          if (files.length > 10) throw Error('Envie no máximo 10 fotografias.');
          d.portfolioPhotos = await Promise.all(files.map(readFileData));
          if (f.getAttribute('id') === 'professional-onboarding' || (team && experienced)) {
            if (!cloudIdentity?.registered) {
              await api('register', 'POST', { ...d, role: 'professional' });
              cloudIdentity.registered = true;
            } else await api('professional-application', 'POST', d);
            workshopEntry = false;
            page = 'dashboard';
            await refresh();
            toast('Candidatura enviada. Aguarde a aprovação da gestão.');
            return;
          }
          if (!cloudIdentity?.registered) {
            await api('register', 'POST', {
              name: d.name,
              phone: d.phone,
              city: d.city,
              role: 'client',
            });
            cloudIdentity.registered = true;
          }
          d.email = cloudIdentity?.email || S?.user.email;
          d.days = fd.getAll('days');
          d.dates = [d.date1].filter(Boolean);
          d.fullDay = fd.has('fullDay');
          d.intent = team ? 'team' : 'workshop';
          const created96 = await api('workshops', 'POST', d);
          workshopEntry = false;
          workshopDraft = {};
          page = 'workshops';
          await refresh();
          toast('Inscrição recebida. Pode acompanhar a decisão neste painel.');
          await startCheckout96('workshop', created96);
        } else if (f.getAttribute('id') === 'confirm-booking-form') {
          await api(`bookings/${d.id}/confirm_booking`, 'POST', {
            professional_id: d.professional_id,
            verified: fd.has('verified'),
          });
          close();
          await refresh();
          detail(Number(d.id));
          toast('Marcação confirmada e cliente notificada.');
        } else if (f.getAttribute('id') === 'team-access-form') {
          await api('team-access', 'POST', { email: d.email, grant: true });
          await refresh();
          toast('Acesso de apoio à gestão concedido.');
        } else if (f.matches('.new-workshop-decision')) {
          const decision = e.submitter?.value;
          if (!['accept', 'reject'].includes(decision)) return;
          await api(`workshops/${f.dataset.id}/${decision}`, 'POST', { note: d.note });
          await refresh();
        } else {
          await api(`workshops/${f.dataset.id}/assign`, 'POST', { date: d.date });
          await refresh();
        }
      } catch (err) {
        const out = f.querySelector('[role=alert]');
        if (out) out.textContent = err.message;
        else toast(err.message);
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    });
  },
  true,
);

// Separate experienced applicants from the workshop enrolment journey.
let portfolioOnly = false;
const entryBeforePortfolio = login;
login = (...args) => {
  if (workshopEntry) {
    workshopJourney();
    return;
  }
  entryBeforePortfolio(...args);
  $('#public-prices')?.remove();
  $('.public-test-note')?.remove();
  if (entry === 2 && !S) {
    const destination = portfolioOnly ? '/?portfolio=1' : '/?onboard=' + entryRole;
    $('#app').innerHTML = shell(
      `<button type="button" class="text-btn back-visible" data-v="roles">← Voltar</button><span class="eyebrow">VIQUISSIL · O SEU ESPAÇO</span><h1>Entre para continuar.</h1><p>${portfolioOnly ? 'Envie o seu portefólio e a carta de motivação para análise da gestão.' : 'Use a sua conta para entrar na Viquissil.'}</p>${cloudIdentity?.authenticated ? '<button type="button" class="btn primary confirmation-main" data-cloud-register>Entrar na Viquissil</button>' : `<a class="btn primary confirmation-main" href="${signInFor(destination)}" target="_top">Entrar na Viquissil</a>`}`,
      2,
      3,
    );
    return;
  }
  if (entry === 1 && !$('#portfolio-entry'))
    $('.journey-body')?.insertAdjacentHTML(
      'beforeend',
      `<button type="button" id="portfolio-entry" class="workshop-entry" data-portfolio-start><span class="workshop-mark">04</span><div><h2>Já tenho experiência</h2><p>Quero enviar o meu portefólio e carta de motivação.</p></div>${icon('arrow')}</button>`,
    );
};
const portfolioRegistration = registration;
registration = () => {
  portfolioRegistration();
  if (entryRole === 'professional' && portfolioOnly) {
    const heading = $('.journey-body h1');
    if (heading) heading.textContent = 'Portefólio e carta de motivação.';
    const experience = document.querySelector('#professional-onboarding select[name=experienced]');
    if (experience)
      experience.closest('label').outerHTML =
        '<input type="hidden" name="experienced" value="yes"><p>Já tenho experiência na área e pretendo candidatar-me à equipa VIQUISSIL.</p>';
  }
};
window.addEventListener(
  'click',
  (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.role) portfolioOnly = false;
    if (!button.hasAttribute('data-portfolio-start')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    portfolioOnly = true;
    entryRole = 'professional';
    if (cloudIdentity?.authenticated) registration();
    else {
      entry = 2;
      login();
    }
  },
  true,
);

// Guided enrolment: one question per screen, without hidden select menus.
const TEAM_SKILLS = [
  'Tranças e Twist soltas com postiço',
  'Locs',
  'Sobrancelhas',
  'Tranças de homem',
  'Corridas / viradas com postiço',
];
let guided = null;
const calendarMonths = {};
const todayLocal = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
function monthDate(month, day = 1) {
  return new Date(month + '-' + String(day).padStart(2, '0') + 'T12:00:00');
}
function inlineCalendar(context, selected = [], weekendsOnly = false) {
  const today = todayLocal(),
    month = calendarMonths[context] || selected[0]?.slice(0, 7) || today.slice(0, 7);
  calendarMonths[context] = month;
  const first = monthDate(month),
    offset = (first.getDay() + 6) % 7,
    count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(),
    heading = first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  return `<section class="inline-calendar" aria-label="Calendário de datas"><div class="calendar-heading"><button type="button" class="btn" data-calendar-month="${context}" data-calendar-offset="-1" aria-label="Mês anterior" ${month <= today.slice(0, 7) ? 'disabled' : ''}>←</button><h3>${esc(heading)}</h3><button type="button" class="btn" data-calendar-month="${context}" data-calendar-offset="1" aria-label="Mês seguinte">→</button></div><div class="calendar-grid">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((x) => `<span class="weekday">${x}</span>`).join('')}${Array.from({ length: offset }, () => '<span></span>').join('')}${Array.from(
    { length: count },
    (_, i) => {
      const day = month + '-' + String(i + 1).padStart(2, '0'),
        disabled =
          day < today ||
          (context === 'workshop' &&
            (!WQ.bookable(day) ||
              (S?.workshop_availability || []).some((r) => r.date === day && r.full))) ||
          (weekendsOnly && ![0, 6].includes(monthDate(month, i + 1).getDay())),
        chosen = selected.includes(day);
      return `<button type="button" class="calendar-day ${chosen ? 'chosen' : ''}" data-calendar-context="${context}" data-calendar-date="${day}" ${disabled ? 'disabled' : ''} aria-pressed="${chosen}" aria-label="${esc(monthDate(month, i + 1).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' }))}">${i + 1}</button>`;
    },
  ).join(
    '',
  )}</div><p class="calendar-selection" aria-live="polite">${selected.length ? 'Data' + (selected.length > 1 ? 's' : '') + ' escolhida' + (selected.length > 1 ? 's' : '') + ': <strong>' + selected.map((d) => esc(monthDate(d.slice(0, 7), Number(d.slice(-2))).toLocaleDateString('pt-PT'))).join(' · ') + '</strong>' : weekendsOnly ? 'Escolha sábado ou domingo no calendário, se já tem uma data em mente.' : '<strong>Escolha um dia no calendário.</strong>'}</p></section>`;
}
function wizardSteps() {
  if (guided.kind === 'professional')
    return [
      'name',
      'age',
      'phone',
      'email',
      'city',
      ...(portfolioOnly ? [] : ['experienced']),
      'skills',
      'about',
      'motivation',
      'portfolio',
      'review',
    ];
  return [
    'course',
    'name',
    'age',
    'phone',
    'email',
    'city',
    'availability',
    'intent',
    ...(guided.data.intent === 'team' ? ['about', 'motivation'] : []),
    'review',
  ];
}
function startGuided(kind, data = {}) {
  guided = {
    kind,
    step: 0,
    data: {
      name: S?.user.name || '',
      age: S?.user.age || '',
      phone: S?.user.phone || '',
      email: cloudIdentity?.email || S?.user.email || '',
      city: S?.user.city === 'Margem Sul' ? 'Margem Sul' : 'Lisboa',
      intent: 'workshop',
      experienced: portfolioOnly ? 'yes' : 'no',
      skills: [],
      days: [],
      dates: [],
      ...data,
    },
    files: [],
    uploaded: null,
  };
  if (kind === 'workshop' && WQ.courses.includes(data.course)) guided.step = 1;
  showGuided();
}
function guidedChoices(key, options) {
  return `<div class="guided-choices">${options.map(([value, label, description]) => `<button type="button" class="guided-option ${String(guided.data[key]) === String(value) ? 'selected' : ''}" data-guided-choice="${key}" data-value="${esc(value)}"><strong>${esc(label)}</strong>${description ? `<small>${esc(description)}</small>` : ''}</button>`).join('')}</div>`;
}
function collectGuided(form) {
  if (!guided || !form) return;
  const fd = new FormData(form),
    data = Object.fromEntries(fd);
  delete data.portfolioPhotos;
  delete data.guided;
  Object.assign(guided.data, data);
  if (form.querySelector('[name=days]')) guided.data.days = fd.getAll('days');
  if (form.querySelector('[name=fullDay]')) guided.data.fullDay = fd.has('fullDay');
  if (form.querySelector('[name=skills]')) guided.data.skills = fd.getAll('skills');
  if (form.querySelector('[name=eligibility]')) guided.data.eligibility = fd.has('eligibility');
  if (form.querySelector('[name=consent]')) guided.data.consent = fd.has('consent');
}
function guidedError(message) {
  const el = $('#guided-error');
  if (el) {
    el.textContent = message;
    el.focus?.();
  }
}
function validateGuidedStep() {
  const d = guided.data,
    key = wizardSteps()[guided.step];
  if (key === 'course' && !WQ.courses.includes(d.course)) throw Error('Escolha uma técnica.');
  if (
    key === 'name' &&
    (!String(d.name || '').trim() ||
      (guided.kind === 'professional' && String(d.name).trim().split(/\s+/).length < 2))
  )
    throw Error('Indique o seu nome completo.');
  if (
    key === 'age' &&
    (!Number.isInteger(Number(d.age)) ||
      Number(d.age) < 1 ||
      Number(d.age) > 120 ||
      (guided.kind === 'professional' && Number(d.age) < 16))
  )
    throw Error(
      guided.kind === 'professional'
        ? 'A candidatura à equipa é para mulheres com 16 anos ou mais.'
        : 'Indique a sua idade em anos.',
    );
  if (key === 'phone' && !window.VQPhone.valid(d.phone))
    throw Error('Verifique o indicativo e o número de telemóvel.');
  if (key === 'email' && !/^\S+@\S+\.\S+$/.test(d.email || ''))
    throw Error('É necessário um e-mail válido para acompanhar o pedido.');
  if (key === 'city' && !['Lisboa', 'Margem Sul'].includes(d.city))
    throw Error('Escolha a sua zona.');
  if (key === 'availability' && ((!(d.days || []).length && !(d.dates || []).length) || !d.fullDay))
    throw Error('Escolha sábado ou domingo e confirme as 10 horas, das 08h às 18h.');
  if (key === 'intent' && d.intent === 'team' && Number(d.age) < 16)
    throw Error(
      'Para entrar na equipa precisa de ter 16 anos ou mais. Pode escolher o workshop para efeito pessoal.',
    );
  if (key === 'skills' && !(d.skills || []).length)
    throw Error('Escolha pelo menos uma especialidade.');
  if (['about', 'motivation'].includes(key) && !String(d[key] || '').trim())
    throw Error('Escreva uma breve resposta para podermos conhecer a sua candidatura.');
  if (key === 'portfolio') {
    if (d.portfolio && !/^https:\/\//.test(d.portfolio))
      throw Error('A ligação deve começar por https://.');
    if (d.experienced === 'yes' && !d.portfolio && !guided.files.length)
      throw Error('Envie uma ligação ou fotografias dos seus trabalhos.');
    if (guided.files.length > 30 || guided.files.some((f) => f.size > 3000000))
      throw Error('Envie até 30 ficheiros, com no máximo 3 MB cada.');
  }
  if (key === 'review') {
    if (!d.consent) throw Error('Confirme os dados antes de enviar.');
    if ((guided.kind === 'professional' || d.intent === 'team') && !d.eligibility)
      throw Error('Confirme que é mulher e tem 16 anos ou mais.');
  }
}
function showGuided() {
  const d = guided.data,
    steps = wizardSteps(),
    key = steps[guided.step],
    professional = guided.kind === 'professional',
    team = professional || d.intent === 'team';
  let title = '',
    body = '',
    required = true;
  switch (key) {
    case 'course':
      title = 'O que quer aprender?';
      body = `<p class="guided-lead">Escolha uma técnica para continuar.</p><div class="compact-techniques">${WQ.courses.map((c) => `<button type="button" class="guided-option ${d.course === c ? 'selected' : ''}" data-guided-choice="course" data-value="${esc(c)}"><strong>${esc(c)}</strong></button>`).join('')}</div><p class="tiny">${WQ.promotion() ? '<del>200 €</del> · Uma técnica gratuita por pessoa para inscrições até 10/11/2026.' : '200 € por técnica.'}</p>`;
      break;
    case 'name':
      title = 'Qual é o seu nome completo?';
      body = input('name', 'Nome completo *', 'text', d.name || '');
      break;
    case 'age':
      title = 'Quantos anos tem?';
      body = `<label class="field">Idade em anos *<input name="age" type="number" inputmode="numeric" min="${professional ? 16 : 1}" max="120" step="1" required value="${esc(d.age || '')}" autocomplete="off"></label><p class="tiny">${professional ? 'Para trabalhar com a equipa é necessário ter 16 anos ou mais.' : 'Não há idade mínima para frequentar apenas o workshop.'}</p>`;
      break;
    case 'phone':
      title = 'Qual é o seu telemóvel?';
      body =
        input('phone', 'Telemóvel *', 'tel', d.phone || '') +
        '<p class="tiny">Selecione o indicativo do seu número de telemóvel.</p>';
      break;
    case 'email':
      title = 'Confirme o seu e-mail.';
      body = `<label class="field">E-mail da sua conta *<input name="email" type="email" required readonly value="${esc(d.email)}"></label><p>Este pedido ficará ligado à conta com que entrou.</p>`;
      break;
    case 'city':
      title = 'Onde estás?';
      body = guidedChoices('city', [
        ['Lisboa', 'Lisboa'],
        ['Margem Sul', 'Margem Sul'],
      ]);
      break;
    case 'experienced':
      title = 'Já tem experiência?';
      body = guidedChoices('experienced', [
        ['yes', 'Sim, já trabalho na área', 'Vou enviar os meus trabalhos para análise.'],
        ['no', 'Estou a começar', 'Quero aprender e candidatar-me à equipa.'],
      ]);
      break;
    case 'skills':
      title = 'Quais são as suas especialidades?';
      body = `<p>Pode escolher mais do que uma. *</p><div class="guided-choices skills-grid">${TEAM_SKILLS.map((skill) => `<label class="guided-option"><input type="checkbox" name="skills" value="${skill}" ${d.skills?.includes(skill) ? 'checked' : ''}><strong>${skill}</strong></label>`).join('')}</div>`;
      break;
    case 'about':
      title = 'Fale-nos um pouco sobre si.';
      body = `<label class="field">Apresentação / currículo *<textarea name="about" maxlength="2000" required rows="5">${esc(d.about || '')}</textarea></label>`;
      break;
    case 'motivation':
      title = 'Porque quer fazer parte da VIQUISSIL?';
      body = `<label class="field">Carta de motivação *<textarea name="motivation" maxlength="2000" required rows="5">${esc(d.motivation || '')}</textarea></label>`;
      break;
    case 'portfolio':
      title = 'Mostre-nos os seus trabalhos.';
      required = d.experienced === 'yes';
      body = `<p>${required ? 'Envie uma ligação ou fotografias. Escolha a forma mais fácil para si.' : 'Esta parte é opcional se ainda está a começar.'}</p><label class="field">Ligação para o portefólio<input type="url" name="portfolio" value="${esc(d.portfolio || '')}" placeholder="https://www.instagram.com/..."></label><p class="alternative">OU</p><label class="field">Fotografias dos seus trabalhos<input type="file" name="portfolioPhotos" multiple accept="image/jpeg,image/png,image/webp"></label>${guided.files.length ? `<p>${guided.files.length} fotografias selecionadas. <button type="button" class="text-btn" data-guided-clear-files>Remover seleção</button></p>` : ''}<p class="tiny">Não precisa de preencher as duas opções. Até 30 ficheiros, 3 MB cada.</p>`;
      break;
    case 'availability':
      title = 'Quando pode fazer o workshop?';
      body = `<p><strong>Escolha os dias em que pode vir. *</strong></p><div class="guided-choices">${['Sábado', 'Domingo'].map((day) => `<label class="guided-option"><input type="checkbox" name="days" value="${day}" ${d.days?.includes(day) ? 'checked' : ''}><strong>${day}</strong></label>`).join('')}</div><h3>Já tem uma data em mente? <small>(opcional)</small></h3>${inlineCalendar('workshop', d.dates || [], true)}<label class="choice-small"><input type="checkbox" name="fullDay" required ${d.fullDay ? 'checked' : ''}> Responsabilizo-me e comprometo-me a dedicar 10 horas seguidas ao workshop, das 08h às 18h, ao sábado ou domingo. *</label>`;
      break;
    case 'intent':
      title = 'Para que fim quer fazer o workshop?';
      body = guidedChoices('intent', [
        ['workshop', 'Para efeito pessoal', 'Quero apenas aprender esta técnica.'],
        [
          'team',
          'Para fazer parte da equipa VIQUISSIL',
          'Quero aprender e candidatar-me à equipa.',
        ],
      ]);
      break;
    case 'review':
      title = 'Está tudo certo?';
      body = `<section class="guided-review"><h2>${professional ? 'Candidatura à equipa' : esc(d.course)}</h2><p><strong>${esc(d.name)}</strong> · ${Number(d.age)} anos<br>${esc(d.phone)}<br>${esc(d.email)}</p><p>${professional ? esc((d.skills || []).join(' · ')) : esc([...(d.days || []), ...(d.dates || [])].join(' · '))}</p>${!professional ? `<p>Finalidade: ${d.intent === 'team' ? 'Fazer parte da equipa VIQUISSIL' : 'Efeito pessoal'}</p><p>${workshopPrice()}</p>` : ''}<p>Pode usar <strong>← Voltar</strong> para corrigir qualquer resposta.</p></section>${team ? `<label class="choice-small"><input type="checkbox" name="eligibility" required ${d.eligibility ? 'checked' : ''}> Sou mulher e tenho 16 anos ou mais. *</label>` : ''}<label class="choice-small"><input type="checkbox" name="consent" required ${d.consent ? 'checked' : ''}> Confirmo os dados e autorizo o contacto sobre este pedido. *</label>`;
      break;
  }
  const auto = ['course', 'city', 'source', 'experienced', 'intent'].includes(key);
  $('#app').innerHTML =
    `<main class="guided-shell"><a class="wordmark" href="/">VIQUISSIL<span>SERVIÇOS DE BELEZA</span></a>${S ? '<button type="button" class="btn back-visible" data-return-panel>← Voltar ao painel principal</button>' : ''}<div class="guided-top"><button type="button" class="text-btn back-visible" data-guided-back>← Voltar</button><span>Passo ${guided.step + 1} de ${steps.length}</span></div><div class="progress"><i style="width:${((guided.step + 1) / steps.length) * 100}%"></i></div><section class="guided-question"><h1>${title}${required ? ' <span class="required-mark" aria-label="obrigatório">*</span>' : ''}</h1><form id="guided-form">${body}<p id="guided-error" class="form-error" tabindex="-1" role="alert"></p>${auto ? '' : `<button type="submit" class="btn primary confirmation-main">${key === 'review' ? 'Enviar' : 'Continuar →'}</button>`}</form></section><p class="tiny guided-foot">* Campo obrigatório · As suas respostas são guardadas enquanto avança.</p></main>`;
  window.scrollTo?.(0, 0);
}
function guidedBack() {
  collectGuided($('#guided-form'));
  if (guided.step) {
    guided.step--;
    showGuided();
  } else {
    guided = null;
    workshopEntry = false;
    if (S) render();
    else {
      entry = 1;
      login();
    }
  }
}
async function sendGuided() {
  const d = { ...guided.data },
    professional = guided.kind === 'professional';
  d.age = Number(d.age);
  d.experienced = d.experienced === 'yes';
  d.portfolioPhotos =
    guided.uploaded ||
    (await Promise.all(
      guided.files.map(async (f) => {
        guided.fileUrls ||= new Map();
        const key = f.name + ':' + f.size + ':' + f.lastModified;
        if (!guided.fileUrls.has(key)) guided.fileUrls.set(key, await readFileData(f));
        return guided.fileUrls.get(key);
      }),
    ));
  guided.uploaded = d.portfolioPhotos;
  d.portfolioFiles = guided.files.map((f, i) => ({
    url: d.portfolioPhotos[i],
    name: f.name,
    type: f.type,
  }));
  if (professional) {
    if (!cloudIdentity?.registered) {
      await api('register', 'POST', { ...d, role: 'professional' });
      cloudIdentity.registered = true;
    } else await api('professional-application', 'POST', d);
    S = await api('state');
    workshopEntry = false;
    showSent(true);
    return;
  }
  if (!cloudIdentity?.registered) {
    await api('register', 'POST', {
      name: d.name,
      phone: d.phone,
      city: d.city || 'Lisboa',
      role: 'client',
    });
    cloudIdentity.registered = true;
  }
  const created96 = await api('workshops', 'POST', d);
  S = await api('state');
  workshopEntry = false;
  workshopDraft = {};
  showSent(false);
  await startCheckout96('workshop', created96);
}
function showSent(professional) {
  $('#app').innerHTML =
    `<main class="guided-shell sent-screen"><span class="sent-check" aria-hidden="true">✓</span><h1>Enviado — aguarde a resposta.</h1><p>${professional ? 'Recebemos a sua candidatura. A gestão vai analisar os dados e os trabalhos enviados ou o pedido de teste presencial.' : 'Recebemos a sua inscrição no workshop. A gestão vai analisar os dados e confirmar a data consigo.'}</p><p>Não precisa de enviar novamente. Pode consultar a resposta no seu painel.</p><button class="btn primary confirmation-main" type="button" data-guided-status="${professional ? 'application-status' : 'workshops'}">Acompanhar o pedido</button><button class="btn back-visible" type="button" data-return-panel>← Voltar ao painel principal</button></main>`;
  window.scrollTo?.(0, 0);
}
workshopJourney = () => startGuided('workshop', workshopDraft || {});
const beforeGuidedRegistration = registration;
registration = () => {
  if (entryRole === 'professional') {
    startGuided('professional');
    return;
  }
  beforeGuidedRegistration();
};
publicWorkshops = () => {
  workshopEntry = false;
  $('#app').innerHTML =
    `<main class="guided-shell"><a class="wordmark" href="/">VIQUISSIL<span>SERVIÇOS DE BELEZA</span></a><button class="text-btn back-visible" data-v="roles">← Voltar</button><h1>O que quer aprender?</h1><p>Escolha uma técnica.</p><div class="compact-techniques">${WQ.courses.map((c) => `<a class="guided-option" href="${signInFor('/?workshop=' + encodeURIComponent(c))}" target="_top"><strong>${esc(c)}</strong></a>`).join('')}</div><p class="tiny">${WQ.promotion() ? '<del>200 €</del> · Uma técnica gratuita por pessoa para inscrições até 10/11/2026.' : '200 € por técnica.'}</p></main>`;
};
const bookingBeforeCalendar = customize;
customize = () => {
  if (bookStep !== 4) return bookingBeforeCalendar();
  const times = [
    ...new Set(
      ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '18:00', draft.time].filter(
        Boolean,
      ),
    ),
  ].sort();
  return (
    head(
      'Escolha a data e a hora.',
      'Toque num dia no calendário. A marcação depende da confirmação da gestão.',
    ) +
    `<form id="step-booking"><section class="panel booking-step"><h2>Data da marcação *</h2>${inlineCalendar('booking', draft.date ? [draft.date] : [])}<input type="hidden" name="date" value="${esc(draft.date || '')}"><h2>Hora pretendida *</h2><div class="time-options">${times.map((t) => `<label class="guided-option"><input type="radio" name="time" value="${t}" required ${t === (draft.time || '08:00') ? 'checked' : ''}><strong>${t}</strong></label>`).join('')}</div><h2>Onde será o serviço? *</h2><div class="guided-choices">${['Lisboa', 'Margem Sul'].map((city) => `<label class="guided-option"><input type="radio" name="city" value="${city}" required ${city === draft.city ? 'checked' : ''}>${city}</label>`).join('')}</div>${input('address', 'Morada completa *', 'text', draft.address || '')}${input('phone', 'Telemóvel *', 'tel', draft.phone || S.user.phone || '')}<p class="tiny">O horário é um pedido, sujeito à disponibilidade da profissional.</p><p id="booking-date-error" class="form-error" role="alert"></p><div class="buttons"><button type="button" class="btn" data-v="bookback">← Voltar</button><button type="submit" class="btn primary">Continuar →</button></div></section></form>`
  );
};
function retainBooking() {
  const form = $('#step-booking');
  if (form) Object.assign(draft, Object.fromEntries(new FormData(form)));
}
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.hasAttribute('data-guided-back')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      guidedBack();
      return;
    }
    if (el.dataset.guidedChoice) {
      e.preventDefault();
      e.stopImmediatePropagation();
      collectGuided($('#guided-form'));
      guided.data[el.dataset.guidedChoice] = el.dataset.value;
      try {
        validateGuidedStep();
        guided.step++;
        showGuided();
      } catch (err) {
        guidedError(err.message);
      }
      return;
    }
    if (el.hasAttribute('data-guided-clear-files')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      collectGuided($('#guided-form'));
      guided.files = [];
      guided.uploaded = null;
      showGuided();
      return;
    }
    if (el.dataset.guidedStatus) {
      e.preventDefault();
      e.stopImmediatePropagation();
      guided = null;
      if (el.dataset.guidedStatus === 'application-status') {
        personalMode = false;
        page = 'dashboard';
      } else page = el.dataset.guidedStatus;
      run(refresh);
      return;
    }
    if (el.dataset.calendarMonth) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const context = el.dataset.calendarMonth;
      context === 'booking' ? retainBooking() : collectGuided($('#guided-form'));
      const d = monthDate(calendarMonths[context]);
      d.setMonth(d.getMonth() + Number(el.dataset.calendarOffset));
      calendarMonths[context] = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      if (context === 'booking') render();
      else showGuided();
      return;
    }
    if (el.dataset.calendarDate) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const context = el.dataset.calendarContext,
        date = el.dataset.calendarDate;
      if (
        date < todayLocal() ||
        (context === 'workshop' &&
          (!WQ.bookable(date) ||
            (S?.workshop_availability || []).some((r) => r.date === date && r.full)))
      )
        return;
      if (context === 'booking') {
        retainBooking();
        draft.date = date;
        render();
      } else {
        collectGuided($('#guided-form'));
        const dates = guided.data.dates || [];
        guided.data.dates = dates.includes(date)
          ? dates.filter((d) => d !== date)
          : [...dates, date];
        showGuided();
      }
      return;
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const form = e.target;
    if (form.getAttribute('id') === 'step-booking' && bookStep === 4) {
      retainBooking();
      if (!draft.date || !window.VQPhone.valid(draft.phone)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const out = $('#booking-date-error');
        if (out)
          out.textContent = !draft.date
            ? 'Escolha a data no calendário.'
            : 'Verifique o indicativo e o número de telemóvel.';
      }
      return;
    }
    if (form.getAttribute('id') !== 'guided-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    collectGuided(form);
    run(async () => {
      try {
        validateGuidedStep();
        if (wizardSteps()[guided.step] !== 'review') {
          guided.step++;
          showGuided();
          return;
        }
        const button = form.querySelector('[type=submit]');
        if (button) button.disabled = true;
        try {
          await sendGuided();
        } finally {
          if (button) button.disabled = false;
        }
      } catch (err) {
        guidedError(err.message);
      }
    });
  },
  true,
);

// Return to the signed-in space without ending the session.
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b?.hasAttribute('data-return-panel')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    guided = null;
    workshopEntry = false;
    page = 'dashboard';
    run(returnToMain);
  },
  true,
);
const permissionsNav = navItems;
navItems = () => {
  const nav = permissionsNav();
  if (S.user.role === 'admin') {
    const item = nav.find((x) => x[0] === 'recruitment');
    if (item) item[2] = 'Aprovar profissionais';
    const settingsItem = nav.find((x) => x[0] === 'settings');
    if (settingsItem) settingsItem[2] = 'Assistente e definições';
  }
  return nav;
};
const accessHome = dashboard;
dashboard = () =>
  `<section class="panel"><h2>Acessos e permissões</h2><p>Só a direção pode aprovar profissionais. Escolher «Sou profissional» não dá acesso aos pedidos das clientes.</p><div class="buttons"><button class="btn primary confirmation-main" data-page="recruitment">APROVAR OU RECUSAR PROFISSIONAIS →</button><button class="btn" data-page="settings">DAR / REMOVER ACESSO AO ASSISTENTE →</button></div><p>O assistente pode verificar sinais de 10%, confirmar marcações. Não tem acesso às finanças.</p></section>` +
  accessHome();
const workshopWithReturn = workshopPanel;
workshopPanel = () =>
  `<button class="btn back-visible" data-page="dashboard">← Voltar ao painel principal</button>${S.user.role === 'client' ? '<button class="btn primary" data-page="services">Marcar um serviço →</button>' : ''}` +
  workshopWithReturn();
const pendingWithWorkshops = render;
render = () => {
  if (S?.professional_pending && page === 'workshops') {
    $('#app').innerHTML = shell(workshopPanel());
    return;
  }
  pendingWithWorkshops();
};
const recruitmentWithApproval = recruitment;
recruitment = () =>
  recruitmentWithApproval() +
  `<section class="panel"><h2>Aprovar acesso profissional</h2><p>Iniciantes: é obrigatório concluir o nosso workshop. Candidatas com experiência: analise o portefólio e aprove a candidatura; se recomendar formação, registe a sua conclusão antes de aprovar.</p>${(
    S.applications || []
  )
    .filter((a) => !['Integrada', 'Recusada', 'Suspensa'].includes(a.status))
    .map(
      (a) =>
        `<article class="workshop-application"><h3>${esc(a.name)}</h3><button class="btn primary confirmation-main" data-application-id="${a.id}" data-application-status="Integrada">APROVAR ACESSO PROFISSIONAL →</button><p class="tiny">A conclusão da formação exigida é verificada pelo servidor.</p></article>`,
    )
    .join('')}</section>`;
// Booking availability and business tools.
let liveSlotRevision = 0,
  reportFrom = '',
  reportTo = '';
const scheduleBeforeGrowth = availability;
availability = () => {
  const p = S.professional,
    a = p.schedule || {
      instant: true,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      start: '08:00',
      end: '20:00',
      breakStart: '',
      breakEnd: '',
      daysOff: [],
    };
  return (
    head(
      'A sua agenda disponível.',
      'Só os horários que autorizar podem ser confirmados automaticamente após verificação do sinal.',
    ) +
    `<section class="panel"><form id="live-schedule-form"><label class="choice-small"><input name="available" type="checkbox" ${p.available ? 'checked' : ''}> Estou disponível para novos pedidos</label><h2>Zonas de atendimento</h2><p>Lisboa e Margem Sul. Podes aceitar ou recusar cada pedido.</p><input type="hidden" name="zones" value="Lisboa"><input type="hidden" name="zones" value="Margem Sul"><label class="choice-small"><input name="instant" type="checkbox" ${a.instant ? 'checked' : ''}> Autorizo a confirmação automática nestes horários, apenas depois de a direção verificar o sinal de 10%.</label><h2>Dias de trabalho *</h2><div class="time-options">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d, i) => `<label class="guided-option"><input name="weekdays" type="checkbox" value="${i}" ${a.weekdays.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div><div class="form-grid">${input('start', 'Início *', 'time', a.start)}${input('end', 'Fim *', 'time', a.end)}${input('breakStart', 'Início da pausa (opcional)', 'time', a.breakStart, false)}${input('breakEnd', 'Fim da pausa (opcional)', 'time', a.breakEnd, false)}${input('fallbackMinutes', 'Duração para serviços sem tempo definido (minutos; 0 desativa)', 'number', a.fallbackMinutes || '0')}</div><label class="field">Dias de ausência (opcional, AAAA-MM-DD separados por vírgulas)<textarea name="daysOff">${esc(a.daysOff.join(', '))}</textarea></label><p>Limite atual: ${S.daily_limit || 1} cliente por dia. Intervalo mínimo de 2h entre serviços quando a direção ativar duas clientes por dia. Só aparecem vagas dentro da sua agenda.</p><p class="form-error" role="alert"></p><button class="btn primary confirmation-main" type="submit">GUARDAR AGENDA E AUTORIZAÇÃO →</button></form></section>`
  );
};
const customizeBeforeLive = customize;
customize = () => {
  const html = customizeBeforeLive();
  return bookStep === 4
    ? html.replace(
        '<h2>Hora pretendida *</h2>',
        `<section class="panel"><h2>Vagas disponíveis agora</h2><p>Escolha primeiro a data e a zona. A vaga é confirmada quando a direção verifica o sinal, se ainda estiver livre. Enviar o pedido não bloqueia o horário.</p><input type="hidden" name="slot_professional_id" value="${esc(draft.slot_professional_id || '')}"><div id="live-slot-options" role="status">A consultar a agenda…</div></section><h2>Ou pedir outro horário *</h2>`,
      )
    : html;
};
async function loadLiveSlots() {
  const box = $('#live-slot-options');
  if (!box || !S) return;
  const revision = ++liveSlotRevision;
  retainBooking();
  if (!draft.date || !draft.city) {
    box.innerHTML = '<p>Selecione a data no calendário e Lisboa ou Margem Sul.</p>';
    return;
  }
  try {
    const result = await api('slots', 'POST', { ...draft, category_id: draft.category_id });
    if (revision !== liveSlotRevision || !$('#live-slot-options')) return;
    box.innerHTML =
      (draft.slot_professional_id
        ? '<p class="notice"><strong>Vaga selecionada: ' +
          esc(draft.time) +
          ' · ' +
          esc(
            result.slots.find(
              (s) =>
                s.professional_id === Number(draft.slot_professional_id) && s.time === draft.time,
            )?.name || 'profissional',
          ) +
          '</strong></p>'
        : '') +
      (result.slots.length
        ? `<p>Atualizado agora · ${result.slots.length} opções</p><div class="time-options">${result.slots.map((s) => `<button type="button" class="guided-option ${Number(draft.slot_professional_id) === s.professional_id && draft.time === s.time ? 'selected' : ''}" data-live-slot="${s.professional_id}" data-slot-time="${s.time}"><strong>${esc(s.time)}</strong><span>${esc(s.name)}</span></button>`).join('')}</div>`
        : '<p>Sem vagas nesta data. Escolha outro dia.</p>');
    if (
      draft.slot_professional_id &&
      !result.slots.some(
        (s) => s.professional_id === Number(draft.slot_professional_id) && s.time === draft.time,
      )
    ) {
      draft.slot_professional_id = '';
      const hidden = $('#step-booking [name=slot_professional_id]');
      if (hidden) hidden.value = '';
      box.insertAdjacentHTML(
        'afterbegin',
        '<p class="form-error">A vaga escolhida já não está disponível. Escolha outra.</p>',
      );
    }
  } catch (e) {
    if (revision === liveSlotRevision)
      box.innerHTML = `<p class="form-error">${esc(e.message)} Pode continuar com um pedido sujeito a confirmação manual.</p>`;
  }
}
const renderBeforeLive = render;
render = () => {
  renderBeforeLive();
  if ($('#live-slot-options')) loadLiveSlots();
};
window.setInterval?.(() => {
  if ($('#live-slot-options')) loadLiveSlots();
}, 30000);
window.addEventListener(
  'change',
  (e) => {
    if (
      e.target.closest('#step-booking') &&
      bookStep === 4 &&
      ['city', 'time'].includes(e.target.name)
    ) {
      retainBooking();
      draft.slot_professional_id = '';
      const h = $('#step-booking [name=slot_professional_id]');
      if (h) h.value = '';
      loadLiveSlots();
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b?.dataset.liveSlot) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    retainBooking();
    draft.slot_professional_id = Number(b.dataset.liveSlot);
    draft.time = b.dataset.slotTime;
    render();
  },
  true,
);
function downloadText(text, name, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function bookingCalendar(b) {
  const clean = (v) =>
      String(v || '')
        .replace(/\\/g, '\\\\')
        .replace(/\r?\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;'),
    dt = (date, time) => date.replaceAll('-', '') + 'T' + time.replace(':', '') + '00';
  const end = new Date(b.date + 'T' + b.time + ':00Z');
  end.setUTCMinutes(end.getUTCMinutes() + (b.duration || 60));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Viquissil//Marcações//PT',
    'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Lisbon',
    'BEGIN:DAYLIGHT',
    'DTSTART:19700329T010000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'TZOFFSETFROM:+0000',
    'TZOFFSETTO:+0100',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'DTSTART:19701025T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0000',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    'UID:viquissil-' + b.id + '@viquissil.eu',
    'DTSTAMP:' +
      new Date()
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d+Z/, 'Z'),
    'DTSTART;TZID=Europe/Lisbon:' + dt(b.date, b.time),
    'DTEND;TZID=Europe/Lisbon:' +
      dt(end.toISOString().slice(0, 10), end.toISOString().slice(11, 16)),
    'SUMMARY:' + clean('Viquissil · ' + b.category),
    'LOCATION:' + clean(b.address || b.city),
    'DESCRIPTION:' +
      clean(
        'Pedido #' +
          requestRef(b) +
          '. Consulte o painel Viquissil para alterações. ' +
          (!b.duration ? 'Duração por confirmar; fim no calendário meramente indicativo.' : ''),
      ),
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    'DESCRIPTION:Marcação Viquissil amanhã',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
const detailBeforeGrowth = detail;
detail = (id) => {
  detailBeforeGrowth(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  if (b.status === 'confirmed' && ['client', 'professional'].includes(S.user.role))
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="panel"><h2>Lembrete no dia anterior</h2><button class="btn primary" data-calendar-booking="${b.id}">Guardar no calendário com alerta →</button><p>Adicione o evento ao calendário e autorize os alertas no seu telemóvel. Se remarcar, atualize também este evento.</p></section>`,
    );
  if (b.slot_professional_id)
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<p class="notice">${b.status === 'confirmed' ? '✓ Horário confirmado após verificação do sinal.' : b.slot_unavailable ? 'O horário deixou de estar disponível. O sinal continua registado; a gestão vai combinar uma alternativa.' : 'Vaga escolhida na agenda. Confirmação após a gestão verificar o sinal, se o horário continuar livre.'}</p>`,
    );
};
function rebookAfterReview(id) {
  modal(
    `<h2>Obrigada pela sua avaliação!</h2><p>Quer agendar o próximo serviço?</p><div class="buttons"><button class="btn primary confirmation-main" data-repeat-booking="${id}" data-repeat-same="1">AGENDAR COM A MESMA PROFISSIONAL →</button><button class="btn confirmation-main" data-repeat-booking="${id}">AGENDAR COM OUTRA PROFISSIONAL →</button><button class="btn" data-action="close">Mais tarde</button></div>`,
  );
}
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.getAttribute('id') !== 'review-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const data = Object.fromEntries(new FormData(f));
    run(async () => {
      const b = f.querySelector('[type=submit]');
      if (b) b.disabled = true;
      try {
        await api(`bookings/${data.id}/review`, 'POST', data);
        close();
        await refresh();
        rebookAfterReview(Number(data.id));
      } catch (err) {
        let p = f.querySelector('[role=alert]');
        if (!p) {
          p = document.createElement('p');
          p.setAttribute('role', 'alert');
          f.append(p);
        }
        p.textContent = err.message;
      } finally {
        if (b) b.disabled = false;
      }
    });
  },
  true,
);
const adminRemindersHome = dashboard;
dashboard = () =>
  adminRemindersHome() +
  `<section class="panel"><h2>Lembretes das marcações</h2><p>Os avisos no painel são preparados para o dia anterior. Nas marcações confirmadas, a cliente pode guardar um alerta de 24h no calendário do telemóvel.</p><p>${(S.reminder_runs || []).length} marcações com lembrete interno registado.</p></section>`;
const growthNav = navItems;
navItems = () => {
  const n = growthNav();
  if (S.user.role === 'admin')
    n.push(['inventory', 'bag', 'Inventário'], ['reports', 'chart', 'Relatórios']);
  return n;
};
const growthContent = content;
content = () =>
  page === 'inventory' ? inventoryPanel() : page === 'reports' ? reportsPanel() : growthContent();
function inventoryPanel() {
  const items = S.inventory || [],
    moves = S.stock_movements || [];
  return (
    head(
      'Produtos e materiais em stock.',
      'Registe entradas, consumo e correções. Estas quantidades não alteram automaticamente as finanças.',
    ) +
    stats([
      ['Produtos', items.length, 'bag', 'Referências registadas'],
      [
        'Stock baixo',
        items.filter((i) => i.quantity <= i.minimum).length,
        'bell',
        'No mínimo ou abaixo',
      ],
      [
        'Valor estimado',
        euro(items.reduce((n, i) => n + i.quantity * i.cost, 0)),
        'wallet',
        'Quantidade × custo unitário; não é receita',
      ],
    ]) +
    `<section class="panel"><h2>Adicionar produto ou material</h2><form id="inventory-item-form"><div class="form-grid">${input('name', 'Nome *', 'text', '')}${input('unit', 'Unidade *', 'text', 'unidades')}${input('minimum', 'Stock mínimo *', 'number', '0')}<label class="field">Custo por unidade (€) *<input name="cost" type="number" min="0" step="0.01" value="0" required></label></div><button class="btn primary" type="submit">Guardar produto</button><p role="alert" class="form-error"></p></form></section><section class="panel"><h2>O seu inventário</h2>${items.map((i) => `<article class="workshop-application"><h3>${esc(i.name)}</h3><p><strong>${i.quantity} ${esc(i.unit)}</strong> · mínimo ${i.minimum} · custo ${euro(i.cost)}${i.quantity <= i.minimum ? ' · ⚠ Repor stock' : ''}</p><form class="stock-movement-form" data-item="${i.id}"><div class="form-grid"><label class="field">Movimento<select name="kind"><option value="in">Entrada / compra</option><option value="out">Saída / consumo</option><option value="adjust">Corrigir quantidade total</option></select></label><label class="field">Quantidade *<input name="quantity" type="number" min="0" step="0.001" required></label>${input('reason', 'Motivo *', 'text', '')}</div><button type="submit" class="btn">Registar movimento</button><p role="alert" class="form-error"></p></form></article>`).join('') || '<p>Ainda sem produtos. Pode começar por vernizes, postiços, cola de cílios ou luvas.</p>'}</section><section class="panel"><h2>Últimos movimentos</h2>${
      moves
        .slice(-30)
        .reverse()
        .map(
          (m) =>
            `<p>${esc(new Date(m.created).toLocaleString('pt-PT'))} · ${esc(items.find((i) => i.id === m.item_id)?.name)} · ${m.delta > 0 ? '+' : ''}${m.delta} · ${esc(m.reason)}</p>`,
        )
        .join('') || '<p>Sem movimentos.</p>'
    }<button class="btn" data-export-stock>Exportar inventário CSV</button></section>`
  );
}
function reportRows() {
  return S.bookings.filter(
    (b) => (!reportFrom || b.date >= reportFrom) && (!reportTo || b.date <= reportTo),
  );
}
function reportsPanel() {
  const rows = reportRows(),
    done = rows.filter((b) => b.status === 'completed'),
    clients = new Set(done.map((b) => b.client_id)),
    repeat = [...clients].filter((id) => done.filter((b) => b.client_id === id).length > 1),
    ledger = (S.finance || []).filter(
      (r) =>
        (!reportFrom || r.created.slice(0, 10) >= reportFrom) &&
        (!reportTo || r.created.slice(0, 10) <= reportTo),
    ),
    incoming = ledger.reduce((n, r) => n + r.incoming, 0),
    outgoing = ledger.reduce((n, r) => n + r.outgoing, 0),
    value = done.reduce((n, b) => n + b.total, 0);
  return (
    head(
      'Os resultados da Viquissil.',
      'Serviços por data de atendimento; movimentos financeiros pela data do registo. Só a direção tem acesso.',
    ) +
    `<form id="report-filter" class="panel"><div class="form-grid">${input('from', 'Desde', 'date', reportFrom, false)}${input('to', 'Até', 'date', reportTo, false)}</div><button class="btn primary" type="submit">Aplicar período</button><button class="btn" type="button" data-export-reports>Exportar marcações CSV</button><p role="alert" class="form-error"></p></form>` +
    stats([
      ['Serviços concluídos', done.length, 'check', rows.length + ' pedidos no período'],
      [
        'Valor dos serviços',
        euro(value),
        'wallet',
        'Serviços concluídos; não é receita da direção',
      ],
      [
        'Ticket médio',
        euro(done.length ? Math.round(value / done.length) : 0),
        'chart',
        'Valor médio por serviço concluído',
      ],
      [
        'Clientes que repetiram',
        clients.size ? Math.round((repeat.length / clients.size) * 100) + '%' : '—',
        'heart',
        repeat.length + ' de ' + clients.size + ' clientes com ≥2 serviços no período',
      ],
    ]) +
    `<div class="two-col"><section class="panel"><h2>Movimentos registados</h2><p>Entradas: <strong>${euro(incoming)}</strong></p><p>Saídas: <strong>${euro(outgoing)}</strong></p><p>Saldo dos movimentos: <strong>${euro(incoming - outgoing)}</strong></p><p>Estes valores só incluem o que foi registado. O restante pago em mãos à profissional não é automaticamente receita da Viquissil. Este saldo não representa lucro líquido.</p><button class="btn" data-export-ledger>Exportar movimentos CSV</button></section><section class="panel"><h2>Pedidos e avaliações</h2>${['awaiting_payment', 'pending', 'confirmed', 'completed', 'rejected'].map((status) => `<p>${esc(labels[status] || status)}: <strong>${rows.filter((b) => b.status === status).length}</strong></p>`).join('')}<p>Média de atendimento: <strong>${(() => {
      const r = S.reviews.filter((r) => rows.some((b) => b.id === r.booking_id));
      return r.length
        ? (r.reduce((n, r) => n + r.rating, 0) / r.length).toFixed(1) + '/5'
        : 'Sem avaliações';
    })()}</strong></p></section></div><section class="panel"><h2>Serviços e profissionais</h2><div class="table-scroll"><table><thead><tr><th>Serviço / profissional</th><th>Concluídos</th><th>Valor dos serviços</th></tr></thead><tbody>${S.catalog
      .map((c) => {
        const b = done.filter((b) => b.category_id === c.id);
        return `<tr><td>${esc(c.name)}</td><td>${b.length}</td><td>${euro(b.reduce((n, x) => n + x.total, 0))}</td></tr>`;
      })
      .join('')}${(S.professionals || [])
      .map((p) => {
        const b = done.filter((b) => b.professional_id === p.user_id);
        return `<tr><td>${esc(p.name)}</td><td>${b.length}</td><td>${euro(b.reduce((n, x) => n + x.total, 0))}</td></tr>`;
      })
      .join('')}</tbody></table></div></section>`
  );
}
const marketingBeforeGrowth = marketing;
marketing = () =>
  `<section class="panel"><h2>Planear campanhas</h2><p>Crie textos para as redes sociais, escolha o público e acompanhe os resultados. Guardar uma campanha não envia mensagens nem publica nas redes.</p><form id="campaign-form"><div class="form-grid">${input('title', 'Nome da campanha *', 'text', '')}${input('date', 'Data prevista *', 'date', todayLocal())}<label class="field">Canal<select name="channel">${['Instagram', 'TikTok', 'Facebook', 'YouTube'].map((x) => `<option>${x}</option>`).join('')}</select></label><label class="field">Público<select name="segment">${['Todas', 'Novas clientes', 'Clientes habituais', 'Sem visita há 60 dias'].map((x) => `<option>${x}</option>`).join('')}</select></label></div><label class="field">Texto da publicação *<textarea name="text" maxlength="3000" required></textarea></label><button class="btn primary" type="submit">Guardar campanha</button><p role="alert" class="form-error"></p></form></section><section class="panel"><h2>Campanhas</h2>${(S.campaigns || []).map((c) => `<article class="workshop-application"><h3>${esc(c.title)}</h3><p>${esc(c.date)} · ${esc(c.channel)} · ${esc(c.segment)} · ${esc(c.status)}</p><p style="white-space:pre-wrap">${esc(c.text)}</p><button class="btn" data-copy-campaign="${c.id}">Copiar texto</button><button class="btn" data-campaign-status="${c.id}" data-status="${c.status === 'Publicada' ? 'Arquivada' : 'Publicada'}">${c.status === 'Publicada' ? 'Arquivar' : 'Marcar como publicada'}</button></article>`).join('') || '<p>Ainda sem campanhas.</p>'}</section>` +
  (S.user.role === 'admin' ? marketingAudience() : '') +
  marketingBeforeGrowth();
function marketingAudience() {
  const clients = S.clients || [],
    done = S.bookings.filter((b) => b.status === 'completed'),
    old = new Date();
  old.setDate(old.getDate() - 60);
  const cutoff = old.toISOString().slice(0, 10);
  return `<section class="panel"><h2>Conhecer o seu público</h2><p>Informação exclusiva da direção. Estes grupos ajudam a planear campanhas; não são listas de envio automático.</p>${[
    ['Novas clientes', clients.filter((c) => !done.some((b) => b.client_id === c.id))],
    [
      'Clientes habituais',
      clients.filter((c) => done.filter((b) => b.client_id === c.id).length >= 2),
    ],
    [
      'Sem visita há 60 dias',
      clients.filter((c) => {
        const dates = done
          .filter((b) => b.client_id === c.id)
          .map((b) => b.date)
          .sort();
        return dates.length && dates.at(-1) < cutoff;
      }),
    ],
  ]
    .map(
      ([name, group]) =>
        `<h3>${name} · ${group.length}</h3><p>${group.map((c) => esc(c.name)).join(' · ') || 'Sem clientes neste grupo'}</p>`,
    )
    .join('')}</section>`;
}
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      id = f.getAttribute('id');
    if (
      !['live-schedule-form', 'inventory-item-form', 'campaign-form', 'report-filter'].includes(
        id,
      ) &&
      !f.classList?.contains('stock-movement-form')
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        button = f.querySelector('[type=submit]');
      try {
        if (button) button.disabled = true;
        if (id === 'report-filter') {
          if (d.from && d.to && d.from > d.to)
            throw Error('A data final deve ser igual ou posterior à inicial.');
          reportFrom = d.from;
          reportTo = d.to;
          render();
          return;
        }
        if (id === 'live-schedule-form')
          await api('availability', 'PATCH', {
            available: fd.has('available'),
            zones: fd.getAll('zones'),
            schedule: {
              instant: fd.has('instant'),
              weekdays: fd.getAll('weekdays').map(Number),
              start: d.start,
              end: d.end,
              breakStart: d.breakStart,
              breakEnd: d.breakEnd,
              fallbackMinutes: Number(d.fallbackMinutes),
              daysOff: d.daysOff
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            },
          });
        else if (id === 'inventory-item-form')
          await api('inventory/item', 'POST', { ...d, cost: Math.round(Number(d.cost) * 100) });
        else if (id === 'campaign-form') await api('campaigns', 'POST', d);
        else await api('inventory/movement', 'POST', { ...d, id: Number(f.dataset.item) });
        await refresh();
        toast('Guardado com sucesso.');
      } catch (err) {
        if (out) out.textContent = err.message;
        else throw err;
      } finally {
        if (button) button.disabled = false;
      }
    });
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.calendarBooking) {
      const booking = S.bookings.find((x) => x.id === Number(b.dataset.calendarBooking));
      if (booking?.status === 'confirmed')
        downloadText(bookingCalendar(booking), 'viquissil-' + booking.id + '.ics', 'text/calendar');
    }
    if (b.hasAttribute('data-export-stock'))
      exportRows(
        (S.inventory || []).map((i) => ({
          Produto: i.name,
          Quantidade: i.quantity,
          Unidade: i.unit,
          Mínimo: i.minimum,
          Custo_EUR: i.cost / 100,
        })),
        'inventario',
      );
    if (b.hasAttribute('data-export-reports'))
      exportRows(
        reportRows().map((b) => ({
          Pedido: requestRef(b),
          Data: b.date,
          Serviço: b.category,
          Profissional: b.professional_name || '',
          Estado: labels[b.status] || b.status,
          Valor_serviço_EUR: b.total / 100,
          Sinal_EUR: b.commission / 100,
          Pagamento: b.payment_status,
        })),
        'relatorio-marcacoes',
      );
    if (b.hasAttribute('data-export-ledger'))
      exportRows(
        (S.finance || [])
          .filter(
            (r) =>
              (!reportFrom || r.created.slice(0, 10) >= reportFrom) &&
              (!reportTo || r.created.slice(0, 10) <= reportTo),
          )
          .map((r) => ({
            Data: r.created,
            Descrição: r.description,
            Entradas_EUR: r.incoming / 100,
            Saídas_EUR: r.outgoing / 100,
          })),
        'movimentos',
      );
    if (b.dataset.copyCampaign)
      run(async () => {
        const c = S.campaigns.find((c) => c.id === Number(b.dataset.copyCampaign));
        await navigator.clipboard.writeText(c.text);
        b.textContent = '✓ Copiado!';
      });
    if (b.dataset.campaignStatus)
      run(async () => {
        await api('campaigns/' + b.dataset.campaignStatus, 'PATCH', { status: b.dataset.status });
        await refresh();
      });
  },
  true,
);

// Locs, natural-hair men's styles, quotations and the private Iliana space.
const vipRequested = new URLSearchParams(location.search).get('vip') === '1';
let vipMode = vipRequested,
  serviceStep = 0;
const servicePrices = new Map();
let priceLoading = '';
const locCounts = [
  ['under60', 'Menos de 60'],
  ['under120', '60 a 119'],
  ['under200', '120 a 199'],
  ['200plus', '200 ou mais'],
];
const hairLengths = [
  ['shoulder', 'Não passa do ombro'],
  ['back', 'Passa do ombro, não passa das costas'],
  ['pastBack', 'Passa das costas'],
];
function specialStages() {
  const id = Number(draft.category_id);
  if (id === 4)
    return [
      ['locCount', 'Quantas locs / rastas tem?', locCounts],
      ['hairLength', 'Qual é o comprimento?', hairLengths],
      [
        'locStyle',
        'Que serviço pretende?',
        [
          ['maintenance', 'Só manutenção', '1h'],
          ['twist', 'Manutenção + twist', '3h'],
          ['barrel', 'Manutenção + barrel twist', '3h'],
          ['frontBarrelTwist', 'Manutenção + barrel à frente e twist atrás', '3h'],
        ],
      ],
    ];
  if (id === 5) {
    const stages = [
      [
        'texture',
        'Como é o seu cabelo?',
        [
          ['cacheado', 'Cacheado'],
          ['crespo', 'Crespo'],
          ['liso', 'Liso'],
        ],
      ],
      [
        'menLength',
        'Qual é o comprimento?',
        [
          ['short', 'Não passa do ombro'],
          ['long', 'Passa do ombro'],
        ],
      ],
      [
        'menStyle',
        'Que penteado pretende?',
        [
          ['twist', 'Twist', '3h'],
          ['braids', 'Tranças', '3h'],
          ['barrel', 'Barrel twist', '3h'],
          ['barrelTwist', 'Barrel + twist', '3h'],
          ['cornrowsTwist', 'Corridas / viradas + twist', '3h'],
          ['cornrowsBraids', 'Corridas / viradas + trança', '3h'],
          ['cornrows', 'Corridas / viradas'],
        ],
      ],
    ];
    if (draft.menStyle === 'cornrows')
      stages.push([
        'cornrowCount',
        'Quantas corridas / viradas?',
        [
          ['4-6', '4 a 6', '3h · ' + euro(vipMode ? 30000 : campaignServiceCents(3000))],
          ['8-10', '8 a 10', '3h · ' + euro(vipMode ? 30000 : campaignServiceCents(3000))],
          ['12-16', '12 a 16', '3h · ' + euro(vipMode ? 30000 : campaignServiceCents(3500))],
        ],
      ]);
    stages.push([
      'stretch',
      'Quer esticar o cabelo antes do penteado?',
      [
        ['no', 'Vou esticar o meu cabelo', 'GRÁTIS · 0 €'],
        ['yes', 'Quero que estiquem o meu cabelo', 'GRÁTIS · 0 € · 30 min'],
      ],
    ]);
    return stages;
  }
  return [
    ['hairLength', 'Qual é o comprimento?', hairLengths],
    [
      'stretch',
      'Quer esticar o cabelo antes do penteado?',
      [
        ['no', 'Vou esticar o meu cabelo', 'GRÁTIS · 0 €'],
        ['yes', 'Quero que estiquem o meu cabelo', 'GRÁTIS · 0 € · 30 min'],
      ],
    ],
  ];
}
function priceKey() {
  return JSON.stringify({
    category_id: draft.category_id,
    stretch: draft.stretch,
    locCount: draft.locCount,
    hairLength: draft.hairLength,
    locStyle: draft.locStyle,
    texture: draft.texture,
    menLength: draft.menLength,
    menStyle: draft.menStyle,
    cornrowCount: draft.cornrowCount,
    vip: vipMode,
    city: draft.city,
    quote_id: draft.quote_id,
    kind: draft.kind,
    action: draft.action,
    nailLength: draft.nailLength,
    art: draft.art,
    art3d: draft.art3d,
    finish: draft.finish,
    color: draft.color,
    shape: draft.shape,
    volume: draft.volume,
    thickness: draft.thickness,
    length: draft.length,
    extras: draft.extras,
    material: draft.material,
    date: draft.date,
    source: draft.source,
  });
}
const quoteBeforeSpecial = currentQuote;
currentQuote = () => {
  if (Number(draft?.category_id) >= 4 || vipMode) {
    const q = servicePrices.get(priceKey());
    if (!q) throw Error('A calcular o orçamento final…');
    if (q.total === null) throw Error('Preço e duração por confirmar pela direção.');
    return q;
  }
  return quoteBeforeSpecial();
};
async function loadServicePrice() {
  if (!draft || !(Number(draft.category_id) >= 4 || vipMode) || bookStep < 4) return;
  const key = priceKey();
  if (servicePrices.has(key) || priceLoading === key) return;
  priceLoading = key;
  try {
    const q = await api('service-quote', 'POST', { ...draft, vip: vipMode });
    servicePrices.set(key, q);
    if (draft && priceKey() === key && bookStep === 5) render();
  } catch (e) {
    if ($('#service-price-error')) $('#service-price-error').textContent = e.message;
  } finally {
    if (priceLoading === key) priceLoading = '';
  }
}
function startSpecialService(id) {
  draft = {
    category_id: Number(id),
    options: [],
    journey_version: 25,
    time: '08:00',
    material: 'brand',
    city: vipMode ? 'Lisboa' : S.user.city || 'Lisboa',
    address: S.user.address || '',
    phone: S.user.phone || '',
    extras: [],
  };
  bookStep = 0;
  serviceStep = 0;
  page = 'customize';
  if (id < 4) initConfig();
  render();
}
const servicesBeforeSpecial = services;
services = () =>
  head(
    vipMode ? 'Marcar com Iliana.' : 'Escolha o seu serviço.',
    'Responda uma etapa de cada vez. O total é apresentado antes de enviar o pedido.',
  ) +
  `<div class="cards">${S.catalog.map((c, i) => `<button type="button" class="category-card" data-special-service="${c.id}"><div class="category-art">${art(i)}</div><section><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p><div><span>${vipMode ? '100 €/h + deslocação' : c.id === 4 || c.base_price === null ? 'Preço após as suas respostas' : 'Desde ' + campaignPriceHTML(c.base_price)}</span>${icon('arrow')}</div></section></button>`).join('')}</div>`;
const customizeBeforeSpecial = customize;
customize = () => {
  if (!draft) return customizeBeforeSpecial();
  const id = Number(draft.category_id);
  if (id >= 4 && bookStep < 4 && !draft.quote_id) {
    const steps = specialStages();
    if (serviceStep >= steps.length) serviceStep = steps.length - 1;
    const [key, title, options] = steps[serviceStep];
    return (
      head(
        title,
        'Passo ' + (serviceStep + 1) + ' de ' + steps.length,
        '',
        'PERSONALIZAR O SEU SERVIÇO',
      ) +
      `<div class="progress"><i style="width:${((serviceStep + 1) / steps.length) * 100}%"></i></div><section class="panel guided-question"><div class="compact-techniques">${options.map(([value, label, small]) => `<button class="guided-option" type="button" data-special-field="${key}" data-value="${value}"><strong>${esc(label)}</strong>${small ? '<span>' + esc(small) + '</span>' : ''}</button>`).join('')}</div><button class="btn back-visible" type="button" data-special-back>← Voltar</button></section>`
    );
  }
  if (vipMode && bookStep === 4)
    return (
      head(
        'Quando quer marcar com Iliana?',
        'O horário será confirmado após a verificação do sinal, sujeito à agenda de Iliana.',
      ) +
      `<form id="step-booking"><section class="panel"><h2>Data *</h2>${inlineCalendar('booking', draft.date ? [draft.date] : [])}<input type="hidden" name="date" value="${esc(draft.date || '')}"><h2>Hora *</h2><div class="time-options">${Array.from(
        { length: 12 },
        (_, i) => String(i + 8).padStart(2, '0') + ':00',
      )
        .map(
          (t) =>
            `<label class="guided-option"><input type="radio" name="time" value="${t}" ${t === (draft.time || '08:00') ? 'checked' : ''} required>${t}</label>`,
        )
        .join('')}</div><h2>Deslocação *</h2><div class="guided-choices">${[
        ['Lisboa', 'Lisboa · 25 €'],
        ['Setúbal', 'Setúbal / Margem Sul · 25 €'],
        ['Portugal continental', 'Restante Portugal continental · 50 €'],
      ]
        .map(
          ([v, label]) =>
            `<label class="guided-option"><input name="city" type="radio" value="${v}" ${v === draft.city ? 'checked' : ''} required>${label}</label>`,
        )
        .join(
          '',
        )}</div>${input('address', 'Morada *', 'text', draft.address || '')}${input('phone', 'Telemóvel *', 'tel', draft.phone || S.user.phone || '')}<p id="booking-date-error" class="form-error" role="alert"></p><button class="btn" type="button" data-special-back>← Voltar</button><button class="btn primary" type="submit">Continuar →</button></section></form>`
    );
  if ((id >= 4 || vipMode) && bookStep === 5) {
    const q = servicePrices.get(priceKey());
    return (
      head(
        'Confirme o seu pedido.',
        S.payments_online
          ? 'Depois de enviar, paga online, em segurança, na página da Stripe.'
          : 'O pagamento é combinado por Instagram. Nenhuma cobrança é feita no site.',
      ) +
      `<section class="panel"><p>${esc(S.catalog.find((c) => c.id === id)?.name)} · ${esc(draft.date)} às ${esc(draft.time)} · ${esc(draft.city)}</p><div id="service-price-error" class="form-error" role="alert"></div>${q && q.total !== null ? `${q.lines.map((l) => '<p>' + esc(l) + '</p>').join('')}<p>Tempo médio: <strong>${q.minutes ? window.VQPricing.duration(q.minutes) : 'Por confirmar'}</strong></p>${vipMode ? `<p>Atendimento com Iliana: ${euro(q.service)} · deslocação: ${euro(q.travel)}</p>` : ''}<h2>Total: ${euro(q.total)}</h2>${paymentBreakdown(q)}<p>Restante ${euro(q.remaining_due ?? q.total - window.VQPricing.serviceDeposit(q.service_total ?? q.total))}, em mãos, em numerário e trocado, no final do serviço.</p>` : q ? '<h2>Orçamento por confirmar</h2><p>A direção vai indicar o preço e a duração. Só depois de aceitar o orçamento poderá reservar e combinar o sinal.</p>' : '<p>A calcular o preço final…</p>'}<form id="special-final-form"><label class="field">Informações adicionais${q?.total === null ? ' *' : ' (opcional)'}<textarea name="notes" maxlength="2000" ${q?.total === null ? 'required' : ''}>${esc(draft.notes || '')}</textarea></label><label class="choice-small"><input type="checkbox" name="accept" required> Confirmo as respostas e aceito as condições de reserva e remarcação.</label><p class="form-error" role="alert"></p><button class="btn back-visible" type="button" data-special-back>← Voltar</button><button class="btn primary confirmation-main" type="submit" ${q ? '' : 'disabled'}>${q?.total === null ? 'PEDIR ORÇAMENTO' : 'ENVIAR PEDIDO E OBTER RESUMO'} →</button></form></section>`
    );
  }
  const original = customizeBeforeSpecial();
  return vipMode && bookStep < 4
    ? original.replace(/<p class="notice">A calcular o orçamento final…<\/p>/g, '')
    : original;
};
const renderBeforeSpecial = render;
render = () => {
  if (vipMode && S?.vip_access && page === 'dashboard') page = 'vip';
  renderBeforeSpecial();
  loadServicePrice();
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.specialService) {
      e.preventDefault();
      e.stopImmediatePropagation();
      startSpecialService(Number(b.dataset.specialService));
      return;
    }
    if (b.dataset.specialField) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft[b.dataset.specialField] =
        b.dataset.specialField === 'stretch' ? b.dataset.value === 'yes' : b.dataset.value;
      serviceStep++;
      if (serviceStep >= specialStages().length) bookStep = 4;
      render();
      return;
    }
    if (b.hasAttribute('data-special-back')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      retainBooking();
      if (bookStep === 5) bookStep = 4;
      else if (bookStep === 4 && Number(draft.category_id) < 4) {
        if (Number(draft.category_id) === 2) {
          bookStep = 2;
          nailQuestionIndex = nailQuestions().length - 1;
        } else bookStep = Number(draft.category_id) === 1 ? 3 : 2;
      } else if (bookStep === 4) {
        bookStep = 0;
        serviceStep = Math.max(0, specialStages().length - 1);
      } else if (serviceStep) serviceStep--;
      else page = vipMode ? 'vip' : 'services';
      render();
      return;
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.getAttribute('id') !== 'special-final-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = Object.fromEntries(new FormData(f));
    draft.notes = d.notes;
    draft.sms_consent = new FormData(f).has('sms_consent');
    const q = servicePrices.get(priceKey());
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        b = f.querySelector('[type=submit]');
      try {
        b.disabled = true;
        if (!q) throw Error('Aguarde o cálculo do preço.');
        if (q.total === null) {
          await api('service-quotes', 'POST', {
            category_id: draft.category_id,
            stretch: draft.stretch,
            notes: [d.notes, draft.date + ' às ' + draft.time, draft.city, draft.address].join(
              ' · ',
            ),
            vip: vipMode,
          });
          page = vipMode ? 'vip' : 'dashboard';
          await refresh();
          toast('Pedido de orçamento enviado. Aguarde a resposta no seu painel.');
          return;
        }
        const result = await api(vipMode ? 'vip/bookings' : 'bookings', 'POST', draft);
        page = vipMode ? 'vip' : 'bookings';
        await refresh();
        detail(result.id);
        await startCheckout96('booking', result);
      } catch (err) {
        out.textContent = err.message;
      } finally {
        b.disabled = false;
      }
    });
  },
  true,
);
// Optional SMS consent for the existing services too.
const customizeWithSMS = customize;
customize = () => {
  const html = customizeWithSMS();
  return bookStep === 5 && Number(draft?.category_id) < 4 && !vipMode
    ? html
        .replace('name="accept" required>', 'name="accept" required>')
        .replace('<p class="tiny">Envie o resumo', '<p class="tiny">Envie o resumo')
    : html;
};
window.addEventListener(
  'submit',
  (e) => {
    if (e.target.getAttribute('id') === 'step-booking' && bookStep === 5)
      draft.sms_consent = new FormData(e.target).has('sms_consent');
  },
  true,
);
const extraNav = navItems;
navItems = () => {
  if (vipMode && S?.vip_access && S.user.role === 'client')
    return [
      ['vip', 'star', 'O meu espaço VIP'],
      ['bookings', 'calendar', 'As minhas marcações'],
      ['profile', 'users', 'O meu perfil'],
    ];
  const n = extraNav();
  if (S.user.role === 'admin')
    n.push(['vip', 'star', 'Marcações da Iliana'], ['servicequotes', 'bag', 'Orçamentos']);
  return n;
};
const extraContent = content;
content = () =>
  page === 'vip' ? vipPanel() : page === 'servicequotes' ? quotesPanel() : extraContent();
function vipPanel() {
  if (S.user.role !== 'admin')
    return (
      head(
        'O seu espaço VIP com Iliana.',
        'Atendimento a 100 €/h. Deslocação: 25 € em Lisboa / Setúbal; 50 € no restante Portugal continental.',
      ) +
      `<section class="panel"><button class="btn primary confirmation-main" data-page="services">MARCAR UM SERVIÇO COM ILIANA →</button></section>` +
      quotesPanel(false) +
      `<section class="panel"><h2>As minhas marcações VIP</h2>${
        S.bookings
          .filter((b) => b.vip)
          .map(
            (b) =>
              `<p><button class="btn" data-booking="${b.id}">${esc(b.category)} · ${esc(b.date)} · ${esc(labels[b.status])}</button></p>`,
          )
          .join('') || '<p>Ainda sem marcações.</p>'
      }</section>`
    );
  return (
    head(
      'Marcações da Iliana.',
      'Espaço privado da direção. Todos os serviços a 100 €/h, acrescidos da deslocação.',
    ) +
    `<section class="panel"><h2>Marcar pela cliente</h2><form id="vip-manual-form"><div class="form-grid">${input('name', 'Nome da cliente *')}${input('phone', 'Telemóvel *', 'tel')}${input('email', 'E-mail (se já tem conta, associa a marcação)', 'email', '', false)}<label class="field">Serviço *<select name="category_id">${S.catalog.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><label class="field">Horas previstas *<input name="hours" type="number" step="0.25" min="0.25" max="12" required value="1"></label>${input('date', 'Data *', 'date')}${input('time', 'Hora *', 'time', '10:00')}</div><h3>Deslocação *</h3>${[
      ['Lisboa', 'Lisboa · 25 €'],
      ['Setúbal', 'Setúbal / Margem Sul · 25 €'],
      ['Portugal continental', 'Restante Portugal continental · 50 €'],
    ]
      .map(
        ([v, l]) =>
          `<label class="choice-small"><input name="city" type="radio" value="${v}" ${v === 'Lisboa' ? 'checked' : ''} required>${l}</label>`,
      )
      .join(
        '',
      )}${input('address', 'Morada *')}<label class="field">Serviço combinado / observações<textarea name="notes" maxlength="1000"></textarea></label><p id="vip-preview">Total previsto: 75,00 € · pagamento integral: 75,00 €</p><p role="alert" class="form-error"></p><button class="btn primary confirmation-main" type="submit">CRIAR MARCAÇÃO DA ILIANA →</button></form></section><section class="panel"><h2>Dar acesso a uma cliente VIP</h2><p>O acesso fica associado ao e-mail verificado da cliente. Partilhar o link não autoriza outras pessoas.</p><form id="vip-access-form">${input('email', 'E-mail da cliente *', 'email')}<button class="btn primary" type="submit">Autorizar acesso VIP</button><p role="alert" class="form-error"></p></form><button class="btn" data-copy-vip-link>Copiar link do espaço VIP</button>${(S.vip_accounts || []).map((a) => `<p>${esc(a.email)} · ${a.active ? 'Autorizada' : 'Revogada'} ${a.active ? `<button class="btn" data-revoke-vip="${esc(a.email)}">Revogar</button>` : ''}</p>`).join('')}</section><section class="panel"><h2>Agenda privada da Iliana</h2>${
      S.bookings
        .filter((b) => b.vip)
        .map(
          (b) =>
            `<article class="workshop-application"><h3>${esc(b.client_name)} · ${esc(b.category)}</h3><p>${esc(b.date)} às ${esc(b.time)} · ${window.VQPricing.duration(b.duration)} · ${euro(b.total)}</p>${badge(b.status)}<button class="btn" data-booking="${b.id}">Abrir e verificar sinal</button>${b.status === 'pending' && b.payment_status === 'confirmed' ? `<button class="btn primary" data-vip-confirm="${b.id}">Confirmar horário com Iliana</button>` : ''}${b.status === 'confirmed' ? `<button class="btn" data-vip-complete="${b.id}">Registar conclusão</button>` : ''}</article>`,
        )
        .join('') || '<p>Sem marcações.</p>'
    }</section>`
  );
}
function quotesPanel(admin = S.user.role === 'admin') {
  const rows = S.service_quotes || [];
  return `<section class="panel"><h2>${admin ? 'Pedidos de orçamento' : 'Os meus pedidos de orçamento'}</h2>${rows.map((q) => `<article class="workshop-application"><h3>${esc(S.catalog.find((c) => c.id === q.category_id)?.name)} · ${esc(q.name)}</h3>${receivedStamp(q)}${specificLocation(q)}<p>${esc(q.notes)}</p><p>${esc(q.status)}${q.vip ? ' · VIP com Iliana' : ''}</p>${q.stretch ? '<p>Inclui preparação: esticar o cabelo, mais 30 min. Preparação gratuita nos serviços normais (no VIP, aplica-se a tarifa horária de Iliana).</p>' : ''}${q.total ? `<p><strong>${euro(q.total)}</strong> · ${window.VQPricing.duration(q.duration)}</p>` : ''}${admin && q.status !== 'Aceite' ? `<form class="service-quote-price" data-id="${q.id}"><label class="field">Preço total (€)${q.vip ? ' (calculado automaticamente a 100 €/h + deslocação)' : ''}<input name="total" type="number" step="0.01" min="0.01" value="${q.total ? q.total / 100 : 1}" required></label><label class="field">Duração prevista (horas) *<input name="hours" type="number" step="0.25" min="0.25" max="12" required></label>${q.vip ? '<label class="field">Deslocação<select name="city"><option>Lisboa</option><option>Setúbal</option><option>Portugal continental</option></select></label>' : ''}<button class="btn primary" type="submit">Enviar orçamento</button><p role="alert" class="form-error"></p></form>` : !admin && q.status === 'Orçamento enviado' ? `<button class="btn primary" data-accept-quote="${q.id}">Aceitar orçamento e escolher data →</button>` : ''}</article>`).join('') || '<p>Sem pedidos.</p>'}</section>`;
}
const personalBeforeQuotes = personalDashboard;
personalDashboard = () => personalBeforeQuotes() + quotesPanel(false);
window.addEventListener('input', (e) => {
  const f = e.target.closest('#vip-manual-form');
  if (!f) return;
  const d = Object.fromEntries(new FormData(f)),
    service = Number(d.hours) * 100,
    travel = d.city === 'Portugal continental' ? 50 : 25;
  $('#vip-preview').textContent =
    'Total previsto: ' +
    euro(Math.round((service + travel) * 100)) +
    ' · pagamento integral: ' +
    euro(Math.round((service + travel) * 100));
});
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      id = f.getAttribute('id');
    if (
      !['vip-access-form', 'vip-manual-form'].includes(id) &&
      !f.classList?.contains('service-quote-price')
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        b = f.querySelector('[type=submit]');
      try {
        b.disabled = true;
        if (id === 'vip-access-form')
          await api('vip/access', 'POST', { email: d.email, grant: true });
        else if (id === 'vip-manual-form') {
          const result = await api('vip/bookings', 'POST', {
            ...d,
            minutes: Math.round(Number(d.hours) * 60),
            sms_consent: fd.has('sms_consent'),
          });
          await refresh();
          detail(result.id);
          return;
        } else
          await api('service-quotes/' + f.dataset.id + '/price', 'POST', {
            ...d,
            total: Math.round(Number(d.total) * 100),
            duration: Math.round(Number(d.hours) * 60),
          });
        await refresh();
        toast('Guardado com sucesso.');
      } catch (err) {
        out.textContent = err.message;
      } finally {
        b.disabled = false;
      }
    });
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-open-vip')) {
      vipMode = true;
      page = 'vip';
      render();
    }
    if (b.dataset.revokeVip)
      run(async () => {
        await api('vip/access', 'POST', { email: b.dataset.revokeVip, grant: false });
        await refresh();
      });
    if (b.hasAttribute('data-copy-vip-link'))
      run(async () => {
        await copyVipInvitation74(b);
      });
    if (b.dataset.vipConfirm)
      run(async () => {
        await api('vip/bookings/' + b.dataset.vipConfirm + '/confirm', 'POST', {});
        await refresh();
      });
    if (b.dataset.vipComplete)
      run(async () => {
        await api('vip/bookings/' + b.dataset.vipComplete + '/complete', 'POST', {});
        await refresh();
      });
    if (b.dataset.acceptQuote) {
      const q = S.service_quotes.find((q) => q.id === Number(b.dataset.acceptQuote));
      vipMode = !!q.vip;
      draft = {
        category_id: q.category_id,
        quote_id: q.id,
        options: [],
        material: 'brand',
        city: q.city || S.user.city || 'Lisboa',
        phone: S.user.phone,
        address: S.user.address || '',
        notes: q.notes,
      };
      bookStep = 4;
      page = 'customize';
      render();
    }
  },
  true,
);
const startBeforeVIP = startCloud;
startCloud = async () => {
  await startBeforeVIP();
  if (!vipRequested) return;
  if (!cloudIdentity?.authenticated) {
    $('#app').innerHTML = shell(
      `<h1>O seu espaço VIP com Iliana.</h1><p>Entre com o e-mail que Iliana autorizou.</p><a class="btn primary" href="${signInFor('/?vip=1&onboard=client')}" target="_top">Entrar na Viquissil</a>`,
    );
    return;
  }
  if (cloudIdentity.registered) {
    if (S?.vip_access || S?.user.role === 'admin') {
      page = 'vip';
      render();
    } else
      $('#app').innerHTML = shell(
        '<h1>Acesso VIP por convite.</h1><p>Peça a Iliana para autorizar o e-mail desta conta.</p><button class="btn" data-return-panel>Voltar ao painel principal</button>',
      );
  }
};

// A professional application never replaces the person's own client space.
let personalMode = false;
refresh = async () => {
  S = await api(personalMode ? 'client-state' : 'state');
  render();
};
async function returnToMain() {
  personalMode = S?.user.role === 'professional' || S?.user.account_role === 'professional';
  vipMode = false;
  guided = null;
  workshopEntry = false;
  page = 'dashboard';
  await refresh();
}
const carePersonal = personalDashboard;
personalDashboard = () =>
  carePersonal() +
  (S.user.account_role === 'professional'
    ? `<section class="panel"><h2>A sua candidatura profissional</h2><p>${esc(S.application?.status || 'Aguarda análise')}. Esta área mostra apenas os seus próprios pedidos.</p><button class="btn" data-professional-status>Ver estado da candidatura</button><button class="btn" data-page="materials">Confirmar os meus materiais</button></section>`
    : '');
const careNav = navItems;
navItems = () => {
  if (S.user.role === 'mentor')
    return [
      ['dashboard', 'users', 'As minhas turmas'],
      ['profile', 'users', 'O meu perfil'],
    ];
  const n = careNav();
  if (S.user.role === 'professional' || S.user.account_role === 'professional')
    n.push(['materials', 'bag', 'Materiais por serviço']);
  if (S.user.role === 'admin') n.push(['mentors', 'users', 'Mentora Africana e workshops']);
  return n;
};
const careContent = content;
content = () =>
  S.user.role === 'mentor'
    ? page === 'profile'
      ? profile()
      : mentorPanel()
    : page === 'materials'
      ? materialsPanel()
      : page === 'mentors'
        ? mentorAdmin()
        : careContent();
const careRender = render;
render = () => {
  if (S?.professional_pending && page === 'materials') {
    $('#app').innerHTML = shell(materialsPanel());
    return;
  }
  careRender();
};
function materialsPanel() {
  const p = S.professional,
    skills = JSON.parse(p?.skills || '[]'),
    categories = S.catalog.filter((c) => skills.includes(c.name) && S.service_guides?.[c.id]);
  return (
    head(
      'Materiais para começar a trabalhar.',
      'Confirme que tem todos os materiais básicos de cada uma das suas especialidades. A direção verifica esta confirmação antes de aprovar o acesso.',
    ) +
    `<button class="btn back-visible" data-return-panel>← Voltar ao painel principal</button>${
      categories
        .map((c) => {
          const guide = S.service_guides[c.id],
            checked = p.materials?.[c.id]?.confirmed;
          return `<section class="panel"><h2>${esc(c.name)}</h2><p>${esc(guide.info)}</p>${checked ? '<p class="notice">✓ Materiais confirmados por si.</p>' : ''}<form class="materials-confirm-form" data-category="${c.id}"><button class="btn" type="button" data-material-all><strong>Selecionar tudo</strong></button>${guide.materials.map((text, i) => `<label class="choice-small"><input type="checkbox" name="items" value="${i}" required ${checked ? 'checked' : ''}> ${esc(text)}</label>`).join('')}<p>Confirme os detalhes e os materiais específicos da marcação antes do atendimento. Se faltar algum material, informe a direção.</p><p role="alert" class="form-error"></p><button class="btn primary" type="submit">Confirmar materiais de ${esc(c.name)}</button></form></section>`;
        })
        .join('') || '<p>Indique as especialidades na sua candidatura para consultar as listas.</p>'
    }`
  );
}
const careCustomize = customize;
customize = () => {
  const html = careCustomize(),
    id = Number(draft?.category_id),
    guide = S.service_guides?.[id];
  const stretch = false
    ? `<section class="panel"><h2>Preparação do cabelo</h2><button type="button" class="guided-option ${draft.stretch ? 'selected' : ''}" data-toggle-stretch>${draft.stretch ? '✓ ' : ''}Esticar o cabelo · GRÁTIS · 0 € · 30 min</button><p>Opcional. Se não precisar, continue sem selecionar.</p></section>`
    : '';
  return (
    (guide && bookStep === 0
      ? `<section class="panel"><h2>Sobre este serviço</h2><p>${esc(guide.info)}</p></section>`
      : '') +
    html +
    stretch
  );
};
const careDetail = detail;
detail = (id) => {
  careDetail(id);
  const b = S.bookings.find((b) => b.id === Number(id)),
    g = S.service_guides?.[b?.category_id];
  if (g)
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="panel"><h3>Informações do serviço</h3><p>${esc(g.info)}</p></section>`,
    );
};
const careRecruitment = recruitment;
recruitment = () =>
  careRecruitment() +
  `<section class="panel"><h2>Confirmação dos materiais</h2>${(S.professionals || [])
    .map(
      (p) =>
        `<p><strong>${esc(p.name)}</strong>: ${S.catalog
          .filter((c) => JSON.parse(p.skills || '[]').includes(c.name) && S.service_guides?.[c.id])
          .map(
            (c) =>
              esc(c.name) +
              ': ' +
              (p.materials?.[c.id]?.confirmed ? '✓ confirmado' : 'por confirmar'),
          )
          .join(' · ')}</p>`,
    )
    .join('')}</section>`;
function mentorPanel() {
  return (
    head(
      'As suas turmas de workshop.',
      'Acesso exclusivo às turmas que a direção lhe atribuiu. Remuneração: 40 € por aluna que concluir um workshop pago.',
    ) +
    `<section class="panel"><h2>Turmas atribuídas</h2>${
      (S.workshop_sessions || [])
        .map(
          (s) =>
            `<article class="workshop-application"><h3>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)} · 08h–18h</h3><p>${esc(s.status)} · ${s.students.length}/5 alunas</p><form class="mentor-attendance" data-session="${s.id}"><h4>Presenças</h4>${s.students
              .map((id) => {
                const a = S.workshops.find((a) => a.id === id);
                return `<label class="choice-small"><input type="checkbox" name="students" value="${id}" ${(s.attendance || s.students).includes(id) ? 'checked' : ''} ${s.status === 'Concluída' ? 'disabled' : ''}>${esc(a?.name || 'Aluna')} · ${esc(a?.course || '')} · ${esc(a?.phone || '')}</label>`;
              })
              .join(
                '',
              )}<label class="field">Nota sobre a formação<textarea name="note" maxlength="2000" ${s.status === 'Concluída' ? 'disabled' : ''}>${esc(s.training_note || '')}</textarea></label>${s.status !== 'Concluída' ? '<button class="btn primary" type="submit">Guardar presenças e nota</button>' : ''}<p role="alert" class="form-error"></p></form></article>`,
        )
        .join('') || '<p>A direção ainda não lhe atribuiu turmas.</p>'
    }</section><section class="panel"><h2>Os meus valores a receber</h2>${(S.mentor_earnings || []).map((e) => `<p>${esc(e.date)} · ${e.students} alunas × ${euro(e.rate)} = <strong>${euro(e.total)}</strong> · ${esc(e.status)}</p>`).join('') || '<p>Os valores são registados quando a direção conclui a turma. Não são efetuadas transferências pelo site.</p>'}</section>`
  );
}
function mentorAdmin() {
  const sessions = S.workshop_sessions || [],
    apps = S.workshops || [];
  return (
    head(
      'Mentora Africana · workshops.',
      'As inscrições gratuitas ficam com Iliana. Nas turmas pagas, atribua uma mentora autorizada. A remuneração é registada na conclusão da turma.',
    ) +
    `<section class="panel"><h2>Autorizar a mentora</h2><p>Indique o e-mail a autorizar. Pode atribuir outras funções em Acessos por e-mail.</p><form id="mentor-access-form">${input('email', 'E-mail a autorizar', 'email')}<button class="btn primary" type="submit">Dar acesso ao painel da mentora</button><p role="alert" class="form-error"></p></form>${(S.mentors || []).map((m) => `<p>${esc(m.name)} · ${esc(m.email)} <button class="btn" data-revoke-mentor="${esc(m.email)}">Revogar acesso</button></p>`).join('')}</section><section class="panel"><h2>Formadoras por turma</h2>${
      sessions
        .map((s) => {
          const paid =
            s.students.length && s.students.every((id) => apps.find((a) => a.id === id)?.price > 0);
          return `<article class="workshop-application"><h3>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)} · 08h–18h</h3><p>${paid ? 'Turma paga' : 'Turma gratuita · Iliana'} · ${s.students.length}/5 alunas · ${esc(s.status)}</p><p>Formadora: ${s.mentor_id ? esc(S.mentors.find((m) => m.id === s.mentor_id)?.name || 'Acesso revogado') : 'Iliana / por atribuir nas turmas pagas'}</p>${paid && s.status !== 'Concluída' ? `<form class="assign-mentor-form" data-session="${s.id}"><label class="field">Mentora<select name="mentor_id" required><option value="">Escolha uma mentora autorizada</option>${(S.mentors || []).map((m) => `<option value="${m.id}" ${m.id === s.mentor_id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label><button class="btn primary" type="submit">Atribuir mentora · 40 € por aluna</button><p role="alert" class="form-error"></p></form>` : ''}</article>`;
        })
        .join('') || '<p>Crie e confirme turmas em Workshops e alunas.</p>'
    }</section><section class="panel"><h2>Remuneração da mentora</h2>${(S.mentor_earnings || []).map((e) => `<article><p>${esc(e.date)} · ${e.students} alunas × 40 € = <strong>${euro(e.total)}</strong> · ${esc(e.status)}</p>${e.status !== 'Pago' ? `<form class="mentor-payment-form" data-earning="${e.id}"><label class="choice-small"><input name="verified" type="checkbox" required> Já efetuei este pagamento fora do site.</label><button class="btn" type="submit">Registar como pago</button><p role="alert" class="form-error"></p></form>` : ''}</article>`).join('') || '<p>Sem valores apurados. Os valores são registados na conclusão da turma e não são uma transferência automática.</p>'}</section>`
  );
}
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-professional-status')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      personalMode = false;
      managementMode = false;
      selectedPanel = 'professional';
      page = 'dashboard';
      run(refresh);
    }
    if (b.hasAttribute('data-toggle-stretch')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft.stretch = !draft.stretch;
      render();
    }
    if (b.dataset.revokeMentor)
      run(async () => {
        await api('mentor-access', 'POST', { email: b.dataset.revokeMentor, grant: false });
        await refresh();
      });
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      id = f.getAttribute('id'),
      classes = [
        'materials-confirm-form',
        'mentor-attendance',
        'assign-mentor-form',
        'mentor-payment-form',
      ];
    if (id !== 'mentor-access-form' && !classes.some((c) => f.classList?.contains(c))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      data = Object.fromEntries(fd);
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        button = f.querySelector('[type=submit]');
      try {
        button.disabled = true;
        if (id === 'mentor-access-form')
          await api('mentor-access', 'POST', { email: data.email, grant: true });
        else if (f.classList.contains('materials-confirm-form'))
          await api('materials', 'POST', {
            category_id: Number(f.dataset.category),
            items: fd.getAll('items').map(Number),
          });
        else if (f.classList.contains('assign-mentor-form'))
          await api('workshop-sessions/' + f.dataset.session + '/mentor', 'POST', {
            mentor_id: Number(data.mentor_id),
          });
        else if (f.classList.contains('mentor-attendance'))
          await api('workshop-sessions/' + f.dataset.session + '/attendance', 'POST', {
            students: fd.getAll('students').map(Number),
            note: data.note,
          });
        else
          await api('mentor-earnings/' + f.dataset.earning + '/paid', 'POST', {
            verified: fd.has('verified'),
          });
        await refresh();
        toast('Guardado com sucesso.');
      } catch (err) {
        out.textContent = err.message;
      } finally {
        button.disabled = false;
      }
    });
  },
  true,
);

function phoneField(name, label, value = '', required = true) {
  const p = window.VQPhone.split(value),
    code = p.code === 'other' ? 'other' : p.code,
    full = p.full || window.VQPhone.join(code, p.national);
  return `<div class="phone-field"><label class="field">Indicativo do país<select data-phone-code aria-label="Indicativo do país">${window.VQPhone.countries.map(([c, n]) => `<option value="${c}" ${c === code ? 'selected' : ''}>${esc(n)} +${c}</option>`).join('')}<option value="other" ${code === 'other' ? 'selected' : ''}>Outro indicativo</option></select></label><label class="field" data-custom-code-label ${code === 'other' ? '' : 'hidden'}>Indicativo internacional (ex.: +44)<input data-phone-custom inputmode="tel" value="${esc(p.full || '')}" placeholder="+..."></label><label class="field">${esc(label.replace(/— 9 dígitos|— 9 números/g, ''))}${required && !label.includes('*') ? ' *' : ''}<input data-phone-national type="tel" autocomplete="tel-national" inputmode="tel" maxlength="18" value="${esc(p.national)}" ${required ? 'required' : ''} placeholder="Número de telemóvel"></label><input type="hidden" name="${name}" value="${esc(full)}"><p class="tiny">Selecione o indicativo do número. Portugal: +351 e 9 dígitos; noutros países, o comprimento pode variar.</p></div>`;
}
function updatePhone(field) {
  if (!field) return;
  const code = field.querySelector('[data-phone-code]'),
    national = field.querySelector('[data-phone-national]'),
    custom = field.querySelector('[data-phone-custom]'),
    label = field.querySelector('[data-custom-code-label]'),
    hidden = field.querySelector('input[type=hidden]');
  label.hidden = code.value !== 'other';
  let full;
  if (code.value === 'other') {
    const text = custom.value.trim();
    full = national.value.trim().startsWith('+')
      ? national.value.trim()
      : national.value
        ? window.VQPhone.join(text, national.value)
        : text;
  } else full = window.VQPhone.join(code.value, national.value);
  hidden.value = full;
  national.setCustomValidity(
    national.value && !window.VQPhone.valid(full)
      ? 'Verifique o indicativo e o número de telemóvel.'
      : '',
  );
}
window.addEventListener(
  'input',
  (e) => {
    const field = e.target.closest('.phone-field');
    if (field) updatePhone(field);
  },
  true,
);
window.addEventListener(
  'change',
  (e) => {
    const field = e.target.closest('.phone-field');
    if (field) updatePhone(field);
  },
  true,
);
const ORIGINS = ['TikTok', 'Instagram', 'YouTube', 'Amigos ou família', 'Facebook'];
const stepsBeforeOrigins = wizardSteps;
wizardSteps = () =>
  guided.kind === 'client'
    ? ['name', 'phone', 'city', 'source', 'review']
    : (() => {
        const s = stepsBeforeOrigins();
        s.splice(s.indexOf('city') + 1, 0, 'source');
        return s;
      })();
const validateBeforeOrigins = validateGuidedStep;
validateGuidedStep = () => {
  const key = wizardSteps()[guided.step];
  if (key === 'source') {
    if (!ORIGINS.includes(guided.data.source)) throw Error('Escolha como soube da Viquissil.');
    return;
  }
  validateBeforeOrigins();
};
const showBeforeOrigins = showGuided;
showGuided = () => {
  const key = wizardSteps()[guided.step],
    d = guided.data;
  if (key === 'source' || guided.kind === 'client') {
    let title = '',
      body = '',
      auto = false;
    if (key === 'name') {
      title = 'Qual é o seu nome?';
      body = input('name', 'Nome completo', 'text', d.name || '');
    }
    if (key === 'phone') {
      title = 'Qual é o seu telemóvel?';
      body = phoneField('phone', 'Telemóvel', d.phone || '');
    }
    if (key === 'city') {
      title = 'Onde estás?';
      body = guidedChoices('city', [
        ['Lisboa', 'Lisboa'],
        ['Margem Sul', 'Margem Sul'],
      ]);
      auto = true;
    }
    if (key === 'source') {
      title = 'Como soube da Viquissil?';
      body =
        '<div class="source-options">' +
        guidedChoices(
          'source',
          ORIGINS.map((x) => [x, x]),
        ) +
        '</div>';
      auto = true;
    }
    if (key === 'review') {
      title = 'Está tudo certo?';
      body = `<p><strong>${esc(d.name)}</strong></p><p>${esc(d.phone)} · ${esc(d.city)}</p><p>Conheceu-nos: ${esc(d.source)}</p><label class="choice-small"><input name="consent" type="checkbox" required> Confirmo os dados e autorizo o contacto sobre os meus pedidos.</label>`;
    }
    $('#app').innerHTML =
      `<main class="guided-shell"><a class="wordmark" href="/">VIQUISSIL<span>SERVIÇOS DE BELEZA</span></a><button class="text-btn back-visible" type="button" data-guided-back>← Voltar</button><p>Passo ${guided.step + 1} de ${wizardSteps().length}</p><div class="progress"><i style="width:${((guided.step + 1) / wizardSteps().length) * 100}%"></i></div><h1>${title}</h1><form id="guided-form">${body}<p id="guided-error" class="form-error" role="alert"></p>${auto ? '' : `<button type="submit" class="btn primary confirmation-main">${key === 'review' ? 'Criar o meu perfil' : 'Continuar →'}</button>`}</form></main>`;
    window.scrollTo?.(0, 0);
    return;
  }
  showBeforeOrigins();
};
const sendBeforeClient = sendGuided;
sendGuided = async () => {
  if (guided.kind !== 'client') return sendBeforeClient();
  const d = guided.data;
  await api('register', 'POST', {
    name: d.name,
    phone: d.phone,
    city: d.city,
    source: d.source,
    role: 'client',
  });
  cloudIdentity.registered = true;
  guided = null;
  page = 'dashboard';
  await refresh();
};
const registrationBeforeClient = registration;
registration = () => {
  if (entryRole === 'client') {
    startGuided('client', {});
    return;
  }
  registrationBeforeClient();
};
// Four techniques share the braid booking journey. Mixed techniques have their own duration schedule.
const withHairChoices = customize;
customize = () => {
  if (Number(draft?.category_id) === 1 && !draft.quote_id) {
    if (!draft.hairTechnique && bookStep === 0)
      return (
        head('Que técnica com postiço pretende?', 'Escolha uma opção para continuar.') +
        `<section class="panel"><div class="compact-techniques">${[
          ['braids', 'Trança com postiço'],
          ['cornrowsTwist', 'Corridas / viradas + twist'],
          ['cornrowsBraids', 'Corridas / viradas + trança'],
        ]
          .map(
            ([v, l]) =>
              `<button class="guided-option" type="button" data-hair-technique="${v}"><strong>${l}</strong></button>`,
          )
          .join(
            '',
          )}</div><button class="btn back-visible" data-page="services">← Voltar aos serviços</button></section>`
      );
    if (bookStep === 1 && ['cornrowsTwist', 'cornrowsBraids'].includes(draft.hairTechnique))
      return (
        head('Qual é o comprimento?', 'O tempo médio depende do comprimento escolhido.') +
        `<form id="step-booking"><section class="panel">${choose('length', [
          ['0', 'Até ao ombro', vipMode ? '5h · 500 €' : '5h · ' + euro(campaignServiceCents(5000))],
          ['1', 'Até às costas', vipMode ? '5h30 · 550 €' : '5h30 · ' + euro(campaignServiceCents(5500))],
          ['2', 'Até à cintura', vipMode ? '6h · 600 €' : '6h · ' + euro(campaignServiceCents(6000))],
          ['3', 'Até ao rabo', vipMode ? '6h30 · 650 €' : '6h30 · ' + euro(campaignServiceCents(6500))],
        ])}<button class="btn" type="button" data-hair-reset>← Voltar</button><button class="btn primary" type="submit">Continuar →</button></section></form>`
      );
  }
  return withHairChoices();
};
const oldSpecialStages = specialStages;
specialStages = () => {
  if (Number(draft.category_id) !== 9) return oldSpecialStages();
  const stages = [
    [
      'weaveMaterial',
      'É com o nosso material ou com o seu?',
      [
        ['own', 'Com o meu material', 'Aplicação: ' + euro(campaignServiceCents(4000))],
        ['brand', 'Com material Viquissil', 'Aplicação: ' + euro(campaignServiceCents(4000)) + ' · material: 30 €'],
      ],
    ],
  ];
  if (draft.weaveMaterial === 'brand')
    stages.push(
      [
        'weaveSize',
        'Qual é o tamanho que quer?',
        [
          ['short', 'Curto'],
          ['medium', 'Médio'],
          ['long', 'Comprido'],
        ],
      ],
      [
        'weaveTexture',
        'Cacheado ou liso?',
        [
          ['curly', 'Cacheado'],
          ['straight', 'Liso'],
        ],
      ],
      [
        'weaveColor',
        'Qual é a cor?',
        [
          ['black', 'Preto'],
          ['darkBrown', 'Castanho escuro'],
          ['darkRed', 'Vermelho escuro'],
          ['caramel', 'Caramelo'],
        ],
      ],
      [
        'weavePart',
        'Como quer o risco?',
        [
          ['middle', 'No meio'],
          ['side', 'De lado'],
        ],
      ],
      [
        'weaveLeaveBack',
        'Quer deixar cabelo atrás?',
        [
          ['yes', 'Sim'],
          ['no', 'Vou esticar o meu cabelo', 'GRÁTIS · 0 €'],
        ],
      ],
    );
  stages.push([
    'stretch',
    'Quer esticar o cabelo antes da aplicação?',
    [
      ['no', 'Vou esticar o meu cabelo', 'GRÁTIS · 0 €'],
      ['yes', 'Quero que estiquem o meu cabelo', 'GRÁTIS · 0 € · 30 min'],
    ],
  ]);
  return stages;
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hairTechnique) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft.hairTechnique = b.dataset.hairTechnique;
      bookStep = ['cornrowsTwist', 'cornrowsBraids'].includes(draft.hairTechnique) ? 1 : 0;
      render();
    }
    if (b.hasAttribute('data-hair-reset')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      delete draft.hairTechnique;
      bookStep = 0;
      render();
    }
  },
  true,
);
const beforeQuoteKey = priceKey;
priceKey = () =>
  beforeQuoteKey() +
  JSON.stringify([
    draft.hairTechnique,
    draft.weaveMaterial,
    draft.weaveSize,
    draft.weaveTexture,
    draft.weaveColor,
    draft.weavePart,
    draft.weaveLeaveBack,
  ]);
const servicesWithoutDuplicateTwist = services;
services = () => {
  const all = S.catalog;
  S = { ...S, catalog: all.filter((c) => c.id !== 6) };
  try {
    return servicesWithoutDuplicateTwist();
  } finally {
    S = { ...S, catalog: all };
  }
};
function dueNow(b) {
  return b.upfront_total ?? b.commission;
}
function remainingDue(b) {
  return b.remaining_due ?? b.total - dueNow(b);
}
function paymentBreakdown(q) {
  if (q.service_total === undefined)
    return `<p><strong>Valor da reserva: ${euro(q.service_deposit ?? window.VQPricing.serviceDeposit(q.service_total ?? q.total))}</strong></p>`;
  return `<section class="payment-breakdown"><p>Serviço: ${q.campaign_discount ? `<del>${euro(q.original_service_total)}</del> <small>−40% no preço base</small> ` : ''}<strong class="vq-new-price">${euro(q.service_total)}</strong></p><p>Material: <strong>${euro(q.material_total)}</strong> · pago na totalidade agora</p><p>Sinal de ${q.deposit_percent ?? 10}% sobre o serviço: <strong>${euro(q.service_deposit)}</strong></p><h2>A pagar agora: ${euro(q.upfront_total)}</h2><p>Restante no final: <strong>${euro(q.remaining_due)}</strong></p></section>`;
}
const detailBeforeMaterial = detail;
detail = (id) => {
  detailBeforeMaterial(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (b?.material_total)
    $('#modal').insertAdjacentHTML(
      'beforeend',
      paymentBreakdown({
        service_total: b.service_total,
        material_total: b.material_total,
        service_deposit: b.commission,
        deposit_percent: b.deposit_percent ?? 10,
        upfront_total: dueNow(b),
        remaining_due: remainingDue(b),
      }),
    );
};

// Short operational dashboards and recoverable deletion.
const canBin = () =>
  ['admin', 'coordinator', 'mentor'].includes(S.user.role) ||
  (S.user.role === 'professional' && S.user.mentor_enabled === true);
const binButton = (kind, id) =>
  canBin() &&
  (!['mentor', 'professional'].includes(S.user.role) ||
    ['workshops', 'workshop_sessions'].includes(kind))
    ? `<button type="button" class="btn trash-button" data-bin-kind="${kind}" data-bin-id="${id}" aria-label="Mover para o lixo" title="Mover para o lixo">${icon('trash')} Lixo</button>`
    : '';
let trashHistory = [];
const shortHead = head;
head = (title, subtitle, actions = '', eyebrow = '') => shortHead(title, '', actions, '');
const binNav = navItems;
navItems = () => {
  const n = binNav();
  if (canBin()) n.push(['cleanup', 'trash', 'Limpar registos']);
  if (S.user.role === 'admin') n.push(['trash', 'trash', 'Lixeira e histórico']);
  return n;
};
function peopleDecisions() {
  return (
    (S.applications || [])
      .filter((a) =>
        ['Em análise', 'Workshop recomendado', 'Aguarda workshop online curto'].includes(a.status),
      )
      .map(
        (a) =>
          `<article class="decision-row"><div><strong>${esc(a.name)}</strong><p>${esc((a.skills || []).join(' · '))} · ${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</p></div><div class="buttons"><button class="btn primary" data-person-decision="Integrada" data-person-id="${a.id}">Aceitar</button><button class="btn" data-person-decision="Recusada" data-person-id="${a.id}">Recusar</button><button class="btn" data-page="recruitment">Ver candidatura</button>${binButton('applications', a.id)}</div></article>`,
      )
      .join('') || '<p>Sem pessoas por analisar.</p>'
  );
}
dashboard = () =>
  head('Direção', '') +
  `<div class="quick-actions">${[
    ['viquissil-agenda', 'Agenda Viquissil'],
    ['recruitment', 'Profissionais'],
    ['workshops', 'Workshops'],
    ['clients', 'Clientes'],
    ['settings', 'Acessos'],
    ['regions', 'Comunidade'],
    ['finance', 'Finanças'],
    ['cleanup', 'Limpar testes'],
    ['trash', 'Lixeira e histórico'],
  ]
    .map(([p, l]) => `<button class="btn" data-page="${p}">${l}</button>`)
    .join('')}</div>`;
const shortContent = content;
content = () => {
  if (page === 'trash' && S.user.role === 'admin') return trashPanel();
  if (page === 'cleanup' && canBin()) return cleanupPanel();
  if (S.user.role === 'coordinator' && page === 'dashboard')
    return (
      head('Gestão', '') +
      `<div class="quick-actions"><button class="btn primary" data-page="operations">Marcações</button><button class="btn" data-page="cleanup">Limpar registos</button></div><section class="panel"><h2>Pessoas por aceitar</h2>${peopleDecisions()}</section>`
    );
  return shortContent();
};
function cleanupPanel() {
  const rows = [];
  if (S.user.role !== 'mentor') {
    for (const b of S.bookings || [])
      rows.push(['bookings', b.id, 'Pedido #' + b.id + ' · ' + b.client_name + ' · ' + b.category]);
    for (const u of S.clients || []) rows.push(['users', u.id, 'Cliente · ' + u.name]);
    for (const a of S.applications || [])
      rows.push(['applications', a.id, 'Candidatura · ' + a.name]);
  }
  for (const a of S.workshops || [])
    rows.push(['workshops', a.id, 'Workshop · ' + a.name + ' · ' + a.course]);
  for (const a of S.workshop_sessions || [])
    rows.push(['workshop_sessions', a.id, 'Turma · ' + a.course + ' · ' + a.date]);
  return (
    head('Limpar registos', '') +
    `<section class="panel"><p>Os registos vão para a lixeira. Só a direção pode restaurar.</p><label class="field">Procurar<input id="cleanup-search" type="search" placeholder="Nome ou pedido"></label><div id="cleanup-list">${rows.map(([k, id, label]) => `<article class="decision-row" data-cleanup-row><strong>${esc(label)}</strong>${binButton(k, id)}</article>`).join('') || '<p>Sem registos.</p>'}</div></section>`
  );
}
function trashPanel() {
  return (
    head('Lixeira e histórico', '') +
    `<button class="btn" data-load-trash>Atualizar histórico</button><section class="panel">${trashHistory.map((t) => `<article class="decision-row"><div><strong>${esc(t.label)}</strong><p>${esc(t.deleted_name)} · ${esc(new Date(t.deleted_at).toLocaleString('pt-PT'))}</p>${t.restored_at ? '<p>Restaurado</p>' : ''}</div>${!t.restored_at ? `<button class="btn primary" data-bin-restore="${t.id}">Restaurar</button>` : ''}</article>`).join('') || '<p>Carregue o histórico para consultar os registos.</p>'}</section>`
  );
}
const binTable = bookingTable;
bookingTable = (...args) =>
  binTable(...args).replace(
    /(<button data-booking="(\d+)"[^>]*>.*?<\/button>)/g,
    (m, button, id) => button + binButton('bookings', id),
  );
const binDetail = detail;
detail = (id) => {
  binDetail(id);
  if (canBin()) $('#modal').insertAdjacentHTML('beforeend', binButton('bookings', id));
};
const binDirectory = directory;
directory = (kind) =>
  binDirectory(kind).replace(
    /(<button[^>]*data-(?:client|toggle-pro)="(\d+)"[^>]*>.*?<\/button>)/g,
    (m, button, id) => button + binButton('users', id),
  );
const binRecruitment = recruitment;
recruitment = () => {
  const raw = binRecruitment();
  return `<section class="panel"><h2>Pessoas por aceitar</h2>${peopleDecisions()}</section><details class="panel"><summary>Ver candidaturas e materiais</summary>${raw}</details>`;
};
window.addEventListener(
  'input',
  (e) => {
    if (e.target.id === 'cleanup-search') {
      const term = e.target.value.toLocaleLowerCase();
      document
        .querySelectorAll('[data-cleanup-row]')
        .forEach((row) => (row.hidden = !row.textContent.toLocaleLowerCase().includes(term)));
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.binKind) {
      e.preventDefault();
      e.stopImmediatePropagation();
      modal(
        `<h2>Mover para a lixeira?</h2><p>O registo e os pedidos associados deixam de aparecer. Só a direção pode restaurar. Não há reembolsos nem mensagens automáticas.</p><div class="buttons"><button class="btn primary" data-bin-confirm="${b.dataset.binKind}" data-bin-id="${b.dataset.binId}">Mover para a lixeira</button><button class="btn" data-close>Voltar</button></div>`,
      );
      return;
    }
    if (b.dataset.binConfirm) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('trash/delete', 'POST', {
          kind: b.dataset.binConfirm,
          id: Number(b.dataset.binId),
        });
        close();
        await refresh();
        toast('Movido para a lixeira.');
      });
      return;
    }
    if (b.dataset.binRestore) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('trash/restore', 'POST', { id: Number(b.dataset.binRestore) });
        trashHistory = (await api('trash')).items;
        await refresh();
        toast('Restaurado. Marcações regressam à gestão para confirmar disponibilidade.');
      });
      return;
    }
    if (b.hasAttribute('data-load-trash') || b.dataset.page === 'trash') {
      run(async () => {
        trashHistory = (await api('trash')).items;
        render();
      });
    }
    if (b.dataset.personDecision) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('applications/' + b.dataset.personId, 'PATCH', {
          status: b.dataset.personDecision,
        });
        await refresh();
        toast('Decisão guardada.');
      });
    }
  },
  true,
);

personalDashboard = () => {
  const pro = S.user.role === 'professional';
  const rows = (S.bookings || []).filter((b) => !pro || b.professional_id === S.user.id);
  return (
    head('Olá, ' + esc(S.user.name.split(' ')[0]), '') +
    `<div class="quick-actions"><button class="btn primary" data-page="${pro ? 'requests' : 'services'}">${pro ? 'Aceitar ou recusar pedidos' : 'Marcar serviço'}</button><button class="btn" data-page="bookings">As minhas marcações</button>${!pro ? '<button class="btn" data-page="workshops">Fazer um workshop</button><button class="btn" data-page="workshops">Os meus workshops</button>' : '<button class="btn" data-page="availability">Disponibilidade</button>'}</div><section class="panel"><h2>Marcações</h2><div class="book-cards">${
      rows
        .filter((b) => !['completed', 'rejected', 'cancelled'].includes(b.status))
        .map(bookingCard)
        .join('') || '<p>Sem marcações.</p>'
    }</div></section>`
  );
};
const shortCard = bookingCard;
bookingCard = (b) =>
  shortCard(b) +
  (S.user.role === 'professional' && b.status === 'pending'
    ? `<button class="btn" data-book-action="decline" data-id="${b.id}">Recusar pedido</button>`
    : '');
const shortOperations = operationsPanel;
operationsPanel = () =>
  shortOperations().replace(
    /(<button[^>]*data-booking="(\d+)"[^>]*>.*?<\/button>)/g,
    (m, button, id) => button + binButton('bookings', id),
  );
const shortMentor = mentorPanel;
mentorPanel = () =>
  shortMentor().replace(
    'Os valores são registados quando a direção conclui a turma. Não são efetuadas transferências pelo site.',
    'Sem valores por receber.',
  ) + `<button class="btn" data-page="cleanup">Limpar registos</button>`;

// The teaching permission is independent of the approved professional profile.
const isTrainer = () =>
  S.user.role === 'mentor' || (S.user.role === 'professional' && S.user.mentor_enabled === true);
const teaching = () =>
  S.mentoring || {
    workshops: S.workshops || [],
    workshop_sessions: S.workshop_sessions || [],
    mentor_earnings: S.mentor_earnings || [],
  };
function teachingSection(limit = 0) {
  const m = teaching(),
    sessions = limit
      ? m.workshop_sessions.filter((s) => s.status !== 'Concluída').slice(0, limit)
      : m.workshop_sessions;
  return `<section class="panel"><h2>Workshops que vou dar</h2>${
    sessions
      .map(
        (s) =>
          `<article class="workshop-application"><h3>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)} · 08h–18h</h3><p>${esc(s.status)} · ${s.students.length}/5 alunas</p><form class="mentor-attendance" data-session="${s.id}"><h4>Presenças</h4>${s.students
            .map((id) => {
              const a = m.workshops.find((a) => a.id === id);
              return `<label class="choice-small"><input type="checkbox" name="students" value="${id}" ${(s.attendance || s.students).includes(id) ? 'checked' : ''} ${s.status === 'Concluída' ? 'disabled' : ''}>${esc(a?.name || 'Aluna')} · ${esc(a?.course || '')} · ${esc(a?.phone || '')}</label>`;
            })
            .join(
              '',
            )}<label class="field">Nota (opcional)<textarea name="note" maxlength="2000" ${s.status === 'Concluída' ? 'disabled' : ''}>${esc(s.training_note || '')}</textarea></label>${s.status !== 'Concluída' ? '<button class="btn primary" type="submit">Guardar presenças</button>' : ''}<p role="alert" class="form-error"></p></form></article>`,
      )
      .join('') || '<p>Sem workshops atribuídos.</p>'
  }${limit ? '<button class="btn" data-page="mentoring">Ver todos os workshops</button>' : ''}</section>`;
}
function trainerHome() {
  const approved = S.user.role === 'professional' && S.professional?.active,
    own = (S.bookings || []).filter(
      (b) => b.professional_id === S.user.id && b.status === 'confirmed',
    );
  return (
    head('Profissional e formadora', '') +
    `<div class="quick-actions">${approved ? '<button class="btn primary" data-page="requests">Aceitar ou recusar atendimentos</button><button class="btn" data-page="bookings">Os meus atendimentos</button><button class="btn" data-page="availability">Disponibilidade</button><button class="btn" data-page="materials">Materiais</button>' : '<button class="btn" data-trainer-apply>Quero também atender clientes</button>'}<button class="btn" data-page="mentoring">Os meus workshops</button><button class="btn" data-page="cleanup">Limpar inscrições</button></div>${!approved ? '<p class="notice">Atendimentos: aguardam aprovação da direção.</p>' : ''}<section class="panel"><h2>Próximos atendimentos</h2><div class="book-cards">${own.slice(0, 3).map(bookingCard).join('') || '<p>Sem atendimentos confirmados.</p>'}</div></section>${teachingSection(2)}`
  );
}
function trainerTrash() {
  const m = teaching();
  return (
    head('Limpar inscrições', '') +
    `<section class="panel"><p>Só a direção pode restaurar.</p>${m.workshops.map((a) => `<article class="decision-row"><strong>${esc(a.name)} · ${esc(a.course)}</strong>${binButton('workshops', a.id)}</article>`).join('')}${m.workshop_sessions.map((s) => `<article class="decision-row"><strong>${esc((s.courses || [s.course]).join(' · '))} · ${esc(s.date)}</strong>${binButton('workshop_sessions', s.id)}</article>`).join('')}</section>`
  );
}
const trainerNav = navItems;
navItems = () =>
  isTrainer()
    ? [
        ['dashboard', 'users', 'O meu painel'],
        ...(S.professional?.active
          ? [
              ['requests', 'bag', 'Novos pedidos'],
              ['bookings', 'calendar', 'Atendimentos'],
              ['availability', 'clock', 'Disponibilidade'],
              ['materials', 'bag', 'Materiais'],
            ]
          : []),
        ['mentoring', 'spark', 'Workshops que dou'],
        ['cleanup', 'trash', 'Limpar inscrições'],
        ['profile', 'users', 'O meu perfil'],
      ]
    : trainerNav();
const trainerContent = content;
content = () => {
  if (isTrainer()) {
    if (page === 'dashboard') return trainerHome();
    if (page === 'mentoring')
      return (
        head('Os meus workshops', '') +
        teachingSection() +
        `<section class="panel"><h2>Valores dos workshops</h2>${
          teaching()
            .mentor_earnings.map(
              (e) => `<p>${esc(e.date)} · ${euro(e.total)} · ${esc(e.status)}</p>`,
            )
            .join('') || '<p>Sem valores por receber.</p>'
        }</section>`
      );
    if (page === 'cleanup') return trainerTrash();
  }
  return trainerContent();
};
const trainerRender = render;
render = () => {
  if (
    S?.professional_pending &&
    isTrainer() &&
    ['dashboard', 'mentoring', 'cleanup', 'profile'].includes(page)
  ) {
    $('#app').innerHTML = shell(content());
    return;
  }
  trainerRender();
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-trainer-apply]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    portfolioOnly = false;
    startGuided('professional');
  },
  true,
);
// Availability, materials, profiles and operational controls.
let managementMode = false,
  marketingNetwork = 'Instagram',
  agendaMonth = todayLocal().slice(0, 7),
  agendaDay = todayLocal();
const profileComplete = (u) =>
  !!u.photo && u.face_confirmed === true && Number(u.age) > 0 && !!u.language;
const profileLanguages = ['Português', 'Inglês', 'Espanhol', 'Francês', 'Outro'];
const newApi = api;
api = async (path, method = 'GET', d) => {
  if (path === 'state' && managementMode) path = 'management-state';
  if (path === 'register' && guided) {
    d = {
      ...d,
      age: Number(guided.data.age),
      language: guided.data.language,
      photo: guided.data.photo,
      face_confirmed: guided.data.face_confirmed === true,
    };
  }
  const result = await newApi(path, method, d);
  if (['state', 'client-state', 'management-state'].includes(path))
    window.VQPricingRules = result.pricing_rules || [];
  return result;
};
const newSteps = wizardSteps;
wizardSteps = () => {
  const steps = newSteps();
  if (!steps.includes('age')) steps.splice(steps.indexOf('name') + 1, 0, 'age');
  steps.splice(steps.indexOf('city'), 0, 'language', 'face');
  return steps;
};
const profileCollect = collectGuided;
collectGuided = (form) => {
  profileCollect(form);
  if (!form || !guided) return;
  delete guided.data.facePhoto;
  if (form.querySelector('[name=face_confirmed]'))
    guided.data.face_confirmed = new FormData(form).has('face_confirmed');
};
const profileValidate = validateGuidedStep;
validateGuidedStep = () => {
  const key = wizardSteps()[guided.step];
  if (key === 'language' && !profileLanguages.includes(guided.data.language))
    throw Error('Escolha o idioma principal.');
  if (key === 'face' && (!guided.data.photo || !guided.data.face_confirmed))
    throw Error('Envie uma fotografia do seu rosto e confirme que é sua.');
  profileValidate();
};
const profileGuided = showGuided;
showGuided = () => {
  const key = wizardSteps()[guided.step];
  if (!['language', 'face'].includes(key) && !(key === 'age' && guided.kind === 'client'))
    return profileGuided();
  const d = guided.data,
    body =
      key === 'language'
        ? `<label class="field">Idioma principal *<select name="language" required><option value="">Escolha</option>${profileLanguages.map((l) => `<option ${d.language === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
        : key === 'age'
          ? `<label class="field">Idade *<input name="age" type="number" min="1" max="120" required value="${esc(d.age || '')}"></label>`
          : `${d.photo ? `<img class="face-preview" src="${esc(d.photo)}" alt="A minha fotografia">` : ''}<label class="field">Fotografia do rosto *<input type="file" data-guided-face accept="image/jpeg,image/png,image/webp"></label><label class="choice-small"><input name="face_confirmed" type="checkbox" required ${d.face_confirmed ? 'checked' : ''}> Esta fotografia mostra claramente o meu rosto.</label><p class="tiny">Até 3 MB. Sem óculos escuros nem imagens de outras pessoas. A fotografia será visível à pessoa com quem tiver uma marcação confirmada.</p>`;
  $('#app').innerHTML =
    `<main class="guided-shell"><button class="btn" data-guided-back>← Voltar</button><p>Passo ${guided.step + 1} de ${wizardSteps().length}</p><h1>${key === 'language' ? 'Qual é o seu idioma principal?' : key === 'age' ? 'Quantos anos tem?' : 'Mostre-nos o seu rosto.'}</h1><form id="guided-form">${body}<p id="guided-error" class="form-error" role="alert"></p><button class="btn primary" type="submit">Continuar →</button></form></main>`;
};
window.addEventListener(
  'change',
  (e) => {
    if (!e.target.hasAttribute('data-guided-face')) return;
    const file = e.target.files?.[0];
    if (!file) return;
    run(async () => {
      guided.data.photo = await readFileData(file);
      showGuided();
    });
  },
  true,
);
services = () =>
  head('Escolha o serviço.', '') +
  `<div class="service-title-grid">${S.catalog
    .filter((c) => c.id !== 6)
    .map((c) => {
      const ready =
        (vipMode && (S.user.role === 'admin' || S.vip_access)) ||
        S.service_availability?.[c.id] === true;
      return `<button class="service-title-card ${ready ? '' : 'locked'}" data-special-service="${c.id}" ${ready ? '' : 'disabled'}><h2>${esc(c.name)}</h2>${ready ? '<span>Escolher</span>' : '<span aria-label="Serviço bloqueado">🔒 Indisponível de momento</span>'}</button>`;
    })
    .join('')}</div>`;
const readyStart = startSpecialService;
startSpecialService = (id) => {
  if (!(vipMode && (S.user.role === 'admin' || S.vip_access)) && !S.service_availability?.[id]) {
    toast('Serviço sem profissionais disponíveis.');
    return;
  }
  if (!profileComplete(S.user) && S.user.role !== 'admin') {
    page = 'profile';
    render();
    toast('Complete a idade, o idioma e a fotografia do rosto.');
    return;
  }
  readyStart(id);
};
profile = () =>
  head('O meu perfil', '') +
  `<section class="panel"><form id="complete-profile"><div class="profile-face">${S.user.photo ? `<img src="${esc(S.user.photo)}" class="face-preview" alt="A minha fotografia">` : '<p>Adicione a sua fotografia.</p>'}<label class="field">Fotografia do rosto *<input name="facePhoto" type="file" accept="image/jpeg,image/png,image/webp" ${S.user.photo ? '' : 'required'}></label><label class="choice-small"><input type="checkbox" name="face_confirmed" required ${S.user.face_confirmed ? 'checked' : ''}> Esta fotografia é do meu rosto.</label></div>${input('name', 'Nome completo *', 'text', S.user.name)}${input('age', 'Idade *', 'number', S.user.age || '')}<label class="field">Idioma principal *<select name="language" required><option value="">Escolha</option>${profileLanguages.map((l) => `<option ${S.user.language === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${phoneField('phone', 'Telemóvel *', S.user.phone)}<label class="field">Zona *<select name="city"><option ${S.user.city === 'Lisboa' ? 'selected' : ''}>Lisboa</option><option ${S.user.city === 'Margem Sul' ? 'selected' : ''}>Margem Sul</option></select></label>${input('address', 'Morada', 'text', S.user.address || '', false)}<p>${esc(S.user.email || '')}</p><button class="btn primary" type="submit">Guardar perfil</button><p role="alert" class="form-error"></p></form></section><button class="btn" data-action="logout">Terminar sessão</button>`;
function bankInfo() {
  return S.payment_iban
    ? `<section class="payment-bank"><h3>Transferência bancária</h3><strong>${esc(S.payment_iban)}</strong><p>${esc(S.payment_name || '')} · Referência: indique o número do pedido.</p></section>`
    : '<p class="notice">Dados bancários por configurar pela direção. Confirme-os com a gestão antes de pagar.</p>';
}
const clearDetail = detail;
detail = (id) => {
  clearDetail(id);
  const b = S.bookings.find((x) => x.id === Number(id));
  if (!b) return;
  const box = $('#modal'),
    manual = box.querySelector('.manual-payment');
  if (manual) {
    manual.insertAdjacentHTML(
      'afterbegin',
      `<h2 class="request-heading">PEDIDO #${requestRef(b)}</h2><p>Cliente #${clientRef(b)} · ${esc(labels[b.status] || b.status)}</p><div class="signal-highlight">${b.deposit_percent ?? 10}% VIQUISSIL: <strong>${euro(b.commission)}</strong></div>${b.material_total ? `<p>Material: ${euro(b.material_total)} · <strong>A pagar agora: ${euro(dueNow(b))}</strong></p>` : ''}${bankInfo()}`,
    );
    box.insertBefore(manual, box.children[1] || null);
  }
  const actions = box.querySelectorAll(
    '[data-book-action="reschedule"],[data-book-action="issue"],[data-chat]',
  );
  const bottom = document.createElement('section');
  bottom.className = 'detail-bottom-actions';
  actions.forEach((a) => bottom.append(a));
  box.append(bottom);
  if (
    ['awaiting_payment', 'pending', 'confirmed'].includes(b.status) &&
    (b.client_id === S.user.id || S.user.role === 'professional')
  ) {
    const p = b.time_proposal;
    bottom.insertAdjacentHTML(
      'beforebegin',
      `<section class="panel"><h3>Ajustar data ou hora</h3>${p ? `<p>Proposta: ${esc(p.date)} às ${esc(p.time)} · ${p.status === 'accepted' ? 'Combinação perfeita' : p.status === 'rejected' ? 'Recusada' : 'Aguarda resposta'}</p>${p.status === 'pending' && p.by !== S.user.id ? `<button class="btn primary" data-answer-time="${b.id}" data-proposal="${p.id}" data-accept="yes">Aceitar horário</button><button class="btn" data-answer-time="${b.id}" data-proposal="${p.id}" data-accept="no">Recusar</button>` : ''}` : ''}<form class="time-proposal-form" data-booking-id="${b.id}">${input('date', 'Propor dia *', 'date', b.date)}${input('time', 'Propor hora *', 'time', b.time)}<button type="submit" class="btn">Enviar proposta</button><p role="alert" class="form-error"></p></form><p class="tiny">Só altera a marcação depois de ambas aceitarem. O sinal continua sujeito à verificação da gestão.</p></section>`,
    );
  }
};
const clearPrint = printRequest;
printRequest = (b) => {
  clearPrint(b);
  const receipt = $('#modal .receipt-print');
  receipt.insertAdjacentHTML(
    'afterbegin',
    `<div class="receipt-key"><strong>PEDIDO #${requestRef(b)}</strong><strong>${b.vip ? '100% ILIANA' : (b.deposit_percent ?? 10) + '% VIQUISSIL'}: ${euro(b.commission)}</strong></div>`,
  );
  receipt.querySelector('.receipt-signal')?.insertAdjacentHTML('beforeend', bankInfo());
};
let marketingAccount = '';
let marketingDate = todayLocal();
const dailyFields = [
  ['stories', 'Stories publicados'],
  ['posts', 'Publicações publicadas'],
  ['story_likes', 'Gostos dos stories'],
  ['post_likes', 'Gostos das publicações'],
  ['story_views', 'Visualizações dos stories'],
  ['post_views', 'Visualizações das publicações'],
  ['new_followers', 'Novos seguidores no dia'],
  ['non_followers', 'Visitas ao perfil de não seguidores'],
];
marketing = () => {
  if (!marketingAccount)
    return (
      head('Relatórios diários', 'Escolha a conta') +
      `<section class="panel"><button class="btn primary" data-report-account="viquissil">Viquissil</button>${S.user.role === 'admin' ? '<button class="btn" data-report-account="iliana">Iliana Quissanga</button>' : ''}</section>`
    );
  const records = (S.daily_marketing || []).filter(
      (r) => (r.account || 'viquissil') === marketingAccount,
    ),
    r = records.find((r) => r.date === marketingDate && r.network === marketingNetwork) || {};
  return (
    head(
      'Relatório diário · ' + (marketingAccount === 'iliana' ? 'Iliana Quissanga' : 'Viquissil'),
      '',
    ) +
    '<button class="btn back-visible" data-report-back>← Voltar às contas</button>' +
    `<section class="panel"><label class="field">Data<input id="daily-marketing-date" type="date" max="${todayLocal()}" value="${marketingDate}"></label><div class="buttons">${['Instagram', 'TikTok'].map((n) => `<button class="btn ${n === marketingNetwork ? 'primary' : ''}" data-marketing-network="${n}">${n}</button>`).join('')}</div><form id="daily-marketing-form"><h2>${marketingNetwork}</h2><div class="form-grid">${dailyFields.map(([k, l]) => `<label class="field">${l}<input name="${k}" type="number" min="0" step="1" required value="${r[k] ?? 0}"></label>`).join('')}</div><p class="tiny">Preencha os valores mostrados nas estatísticas da rede. Se não estiverem disponíveis, registe essa limitação nas observações.</p><label class="field">Conteúdos do dia e o que resultou<textarea name="notes" maxlength="2000" placeholder="Tema, formato, início do vídeo, publicação com mais visualizações e o que repetir.">${esc(r.notes || '')}</textarea></label><button type="submit" class="btn primary">Guardar relatório</button><p role="alert" class="form-error"></p></form></section><section class="panel"><h2>Balanço de ${marketingDate.slice(0, 7)}</h2>${[
      'Instagram',
      'TikTok',
    ]
      .map((n) => {
        const rows = records.filter(
          (r) => r.date.startsWith(marketingDate.slice(0, 7)) && r.network === n,
        );
        return `<h3>${n}</h3><p>${rows.length} dias · ${rows.reduce((s, r) => s + r.posts, 0)} publicações · ${rows.reduce((s, r) => s + r.new_followers, 0)} novos seguidores · ${rows.reduce((s, r) => s + r.non_followers, 0)} visitas de não seguidores</p>`;
      })
      .join('')}</section>`
  );
};
function audiencePanel() {
  return (
    head('Conhecer o público', '') +
    `<section class="panel">${Object.entries(S.audience || {})
      .map(
        ([kind, data]) =>
          `<h2>${kind === 'clients' ? 'Clientes' : 'Profissionais'} · ${data.total}</h2>${Object.entries(
            data,
          )
            .filter(([k]) => k !== 'total')
            .map(
              ([k, v]) =>
                `<h3>${{ ages: 'Idades', zones: 'Localização', languages: 'Idioma principal', employment: 'Situação profissional' }[k] || k}</h3>${Object.entries(
                  v,
                )
                  .map(([l, n]) => `<p>${esc(l)}: <strong>${n}</strong></p>`)
                  .join('')}`,
            )
            .join('')}`,
      )
      .join('')}</section>`
  );
}
function adminSettingsExtras() {
  return `<section class="panel"><h2>Dados bancários para os pedidos</h2><form id="payment-details-form">${input('iban', 'IBAN', 'text', S.payment_iban || '', false)}${input('name', 'Titular', 'text', S.payment_name || '', false)}<button type="submit" class="btn primary">Guardar dados bancários</button><p role="alert" class="form-error"></p></form></section><section class="panel"><h2>Acesso ao marketing</h2><form id="marketing-access-form">${input('email', 'E-mail da pessoa *', 'email')}<button class="btn primary" type="submit">Dar acesso ao marketing</button><p role="alert" class="form-error"></p></form>${(S.marketing_team || []).map((u) => `<p>${esc(u.name)} · ${esc(u.email)} <button class="btn" data-revoke-marketer="${esc(u.email)}">Remover acesso</button></p>`).join('')}</section><section class="panel"><h2>Capacidade diária</h2><form id="work-policy-form"><label class="field">Clientes por profissional por dia<select name="daily_limit"><option value="1" ${(S.daily_limit || 1) === 1 ? 'selected' : ''}>1 cliente (atual)</option><option value="2" ${S.daily_limit === 2 ? 'selected' : ''}>2 clientes (ativar futuramente)</option></select></label><p>Intervalo mínimo entre serviços: 2 horas.</p><button class="btn" type="submit">Guardar limite</button><p role="alert" class="form-error"></p></form></section>`;
}
const operationalSettings = settings;
settings = () => operationalSettings() + (S.user.role === 'admin' ? adminSettingsExtras() : '');
function priceEditor() {
  return (
    head('Preços e tempos dos serviços', '') +
    `<section class="panel"><p>As alterações aplicam-se a novos pedidos. Os pedidos existentes mantêm os valores guardados. Nas tranças, os extras e a deslocação são grátis. O material é cobrado separadamente.</p>${S.catalog
      .filter((c) => c.id !== 6)
      .map((c) => {
        const rows =
          c.id === 1
            ? ['braids', 'twist', 'cornrowsTwist', 'cornrowsBraids'].flatMap((hairTechnique) =>
                [0, 1, 2].flatMap((thickness) =>
                  [0, 1, 2, 3].map((length) => ({ hairTechnique, thickness, length })),
                ),
              )
            : [{}];
        return `<details class="panel"><summary>${esc(c.name)}</summary>${rows
          .map((match) => {
            const r = (S.pricing_rules || []).find(
              (r) => r.category_id === c.id && JSON.stringify(r.match) === JSON.stringify(match),
            );
            let q = null;
            try {
              q = window.VQPricing.quote({ category_id: 1, ...match, material: 'own', extras: [] });
            } catch {}
            return `<form class="catalogue-rule-form" data-category-id="${c.id}" data-match="${esc(JSON.stringify(match))}"><h4>${c.id === 1 ? esc({ braids: 'Trança', twist: 'Twist', cornrowsTwist: 'Corridas/viradas + twist', cornrowsBraids: 'Corridas/viradas + trança' }[match.hairTechnique] + ' · ' + PN.thickness[match.thickness] + ' · ' + PN.length[match.length]) : esc(c.name)}</h4><div class="form-grid"><label class="field">Preço do serviço (€)<input name="price" type="number" min="0" step="0.01" value="${r?.price !== undefined && r?.price !== null ? r.price / 100 : c.id === 1 ? q.service_total / 100 : ''}" placeholder="Manter cálculo atual"></label><label class="field">Tempo base (minutos)<input name="minutes" type="number" min="1" max="1440" value="${r?.minutes ?? (c.id === 1 ? q.minutes : '')}" placeholder="Manter cálculo atual"></label></div><button class="btn" type="submit">Guardar preço e tempo</button><p role="alert" class="form-error"></p></form>`;
          })
          .join('')}</details>`;
      })
      .join('')}</section>`
  );
}
const catalogueContent = content;
content = () =>
  page === 'audience' && ['admin', 'coordinator'].includes(S.user.role)
    ? audiencePanel()
    : page === 'catalog' && S.user.role === 'admin'
      ? priceEditor()
      : catalogueContent();
const extendedNav = navItems;
navItems = () => {
  const n = extendedNav();
  if (['admin', 'coordinator'].includes(S.user.role))
    n.push(['audience', 'users', 'Conhecer o público']);
  if (S.user.role === 'admin' && !n.some((x) => x[0] === 'marketing'))
    n.push(['marketing', 'chart', 'Marketing']);
  return n;
};
function scheduleCalendar() {
  const first = monthDate(agendaMonth),
    offset = (first.getDay() + 6) % 7,
    last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const jobs = S.bookings.filter(
    (b) => b.professional_id === S.user.id && ['confirmed', 'completed'].includes(b.status),
  );
  const dayJobs = jobs.filter((b) => b.date === agendaDay);
  return (
    head('Agenda pessoal', '') +
    `<section class="panel"><div class="calendar-heading"><button class="btn" data-agenda-shift="-1" aria-label="Mês anterior">←</button><h2>${esc(first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }))}</h2><button class="btn" data-agenda-shift="1" aria-label="Mês seguinte">→</button></div><div class="calendar-grid">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((x) => `<strong>${x}</strong>`).join('')}${'<span></span>'.repeat(offset)}${Array.from(
      { length: last },
      (_, i) => {
        const d = agendaMonth + '-' + String(i + 1).padStart(2, '0');
        return `<button class="calendar-day ${agendaDay === d ? 'chosen' : ''}" data-agenda-day="${d}">${i + 1}${jobs.some((b) => b.date === d) ? ' ●' : ''}</button>`;
      },
    ).join(
      '',
    )}</div></section><section class="panel"><h2>${esc(agendaDay)}</h2><div class="day-agenda"><div class="day-track">${Array.from({ length: 24 }, (_, h) => `<div class="hour-line" style="top:${h * 60}px">${String(h).padStart(2, '0')}:00</div>`).join('')}${dayJobs
      .map((b) => {
        const top = Number(b.time.slice(0, 2)) * 60 + Number(b.time.slice(3)),
          height = b.duration || 120;
        return `<button class="agenda-event" style="top:${top}px;height:${Math.max(height, 45)}px" data-booking="${b.id}"><strong>${esc(b.time)} · ${esc(b.category)}</strong><span>${esc(b.client_name)} · ${esc(b.city)} · ${window.VQPricing.duration(height)}</span></button><div class="agenda-buffer" style="top:${top + height}px;height:180px">Intervalo de 3h</div>`;
      })
      .join('')}</div></div></section>`
  );
}
const calendarBookings = bookingsPage;
bookingsPage = () => (S.user.role === 'professional' ? scheduleCalendar() : calendarBookings());
window.addEventListener(
  'change',
  (e) => {
    if (e.target.id === 'daily-marketing-date') {
      marketingDate = e.target.value;
      render();
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.marketingNetwork) {
      marketingNetwork = b.dataset.marketingNetwork;
      render();
    }
    if (b.dataset.agendaDay) {
      agendaDay = b.dataset.agendaDay;
      render();
    }
    if (b.dataset.agendaShift) {
      const d = monthDate(agendaMonth);
      d.setMonth(d.getMonth() + Number(b.dataset.agendaShift));
      agendaMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      agendaDay = agendaMonth + '-01';
      render();
    }
    if (b.dataset.answerTime) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('bookings/' + b.dataset.answerTime + '/answer_time', 'POST', {
          proposal_id: b.dataset.proposal,
          accept: b.dataset.accept === 'yes',
        });
        await refresh();
        detail(Number(b.dataset.answerTime));
      });
    }
    if (b.dataset.revokeMarketer)
      run(async () => {
        await api('marketing-access', 'POST', { email: b.dataset.revokeMarketer, grant: false });
        await refresh();
      });
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      id = f.getAttribute('id'),
      supported = [
        'complete-profile',
        'daily-marketing-form',
        'payment-details-form',
        'marketing-access-form',
        'work-policy-form',
      ];
    if (
      !supported.includes(id) &&
      !f.classList?.contains('catalogue-rule-form') &&
      !f.classList?.contains('time-proposal-form')
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        button = f.querySelector('[type=submit]');
      try {
        button.disabled = true;
        if (id === 'complete-profile') {
          const file = fd.get('facePhoto');
          const photo = file?.size ? await readFileData(file) : S.user.photo;
          delete d.facePhoto;
          await api('profile', 'PATCH', {
            ...d,
            age: String(d.age),
            photo,
            face_confirmed: fd.has('face_confirmed'),
          });
        } else if (id === 'daily-marketing-form')
          await api('daily-marketing', 'POST', {
            ...d,
            date: marketingDate,
            network: marketingNetwork,
            account: marketingAccount || 'viquissil',
          });
        else if (id === 'payment-details-form') await api('payment-details', 'POST', d);
        else if (id === 'marketing-access-form')
          await api('marketing-access', 'POST', { email: d.email, grant: true });
        else if (id === 'work-policy-form') await api('work-policy', 'POST', d);
        else if (f.classList.contains('catalogue-rule-form'))
          await api('catalogue-rule', 'POST', {
            category_id: Number(f.dataset.categoryId),
            match: JSON.parse(f.dataset.match),
            price: d.price === '' ? null : Math.round(Number(d.price) * 100),
            minutes: d.minutes === '' ? null : Number(d.minutes),
          });
        else await api('bookings/' + f.dataset.bookingId + '/propose_time', 'POST', d);
        await refresh();
        toast('Guardado.');
      } catch (err) {
        out.textContent = err.message;
      } finally {
        button.disabled = false;
      }
    });
  },
  true,
);
const profileRender = render;
render = () => {
  window.VQPricingRules = S?.pricing_rules || [];
  profileRender();
  if (!S) return;
  document.querySelectorAll('button.avatar[data-page="profile"]').forEach((b) => {
    if (S.user.photo)
      b.innerHTML = `<img class="avatar-photo" src="${esc(S.user.photo)}" alt="O meu perfil">`;
  });
  if (!profileComplete(S.user) && page !== 'profile')
    $('.content')?.insertAdjacentHTML(
      'afterbegin',
      '<p class="notice">Complete o seu perfil com idade, idioma e fotografia do rosto. <button class="btn" data-page="profile">Completar perfil</button></p>',
    );
};

// Keep management permission separate from the approved service role.
const managerAccount = () =>
  S &&
  S.user.role !== 'admin' &&
  (S.user.role === 'coordinator' || S.user.coordinator_enabled === true);
function roleOptions() {
  return `<section class="panel"><h2>Também quero atender</h2><div class="quick-actions"><button class="btn" data-dual-apply>Tenho experiência · enviar portefólio</button><button class="btn" data-workshop-start>Quero fazer um workshop</button></div><p class="tiny">O acesso profissional exige aprovação da direção.</p></section>`;
}
function managerHome() {
  return (
    head('Gestão e atendimentos', '') +
    `<div class="quick-actions"><button class="btn primary" data-page="operations">Gerir marcações da equipa</button><button class="btn" data-page="recruitment">Aprovar profissionais</button><button class="btn" data-page="audience">Conhecer o público</button><button class="btn" data-page="cleanup">Limpar registos</button></div><section class="panel"><h2>Os meus atendimentos</h2>${S.professional?.active ? '<button class="btn primary" data-own-professional>Gerir as minhas marcações</button><button class="btn" data-own-professional="requests">Aceitar os meus pedidos</button>' : roleOptions()}</section>`
  );
}
const managedNav = navItems;
navItems = () => {
  if (managerAccount() && (managementMode || S.user.role === 'coordinator'))
    return [
      ['dashboard', 'grid', 'O meu painel'],
      ['operations', 'bag', 'Marcações da equipa'],
      ['recruitment', 'users', 'Aprovar profissionais'],
      ['audience', 'users', 'Conhecer o público'],
      ['cleanup', 'trash', 'Limpar registos'],
      ['workshops', 'spark', 'Fazer um workshop'],
      ['profile', 'users', 'O meu perfil'],
    ];
  if (S.user.role === 'staff')
    return [
      ['marketing', 'chart', 'Relatório diário'],
      ['profile', 'users', 'O meu perfil'],
    ];
  const n = managedNav();
  return n;
};
const managedContent = content;
content = () =>
  managerAccount() && page === 'dashboard' && (managementMode || S.user.role === 'coordinator')
    ? managerHome()
    : managedContent();
const managedTrainerHome = trainerHome;
trainerHome = () => managedTrainerHome() + roleOptions();
const managedRender = render;
render = () => {
  if (S && managerAccount() && (managementMode || S.user.role === 'coordinator')) {
    const n = navItems();
    if (!n.some((x) => x[0] === page)) page = 'dashboard';
    $('#app').innerHTML = shell(
      `<div class="quick-actions manager-nav">${n.map(([id, ic, label]) => `<button class="btn ${page === id ? 'primary' : ''}" data-page="${id}">${label}</button>`).join('')}${S.professional ? '<button class="btn" data-own-professional>Os meus atendimentos</button>' : ''}</div>${content()}`,
    );
    return;
  }
  if (S?.professional_pending && ['profile', 'materials', 'workshops'].includes(page)) {
    $('#app').innerHTML = shell(content());
    return;
  }
  managedRender();
  if (managerAccount())
    $('.content,.journey-body')?.insertAdjacentHTML(
      'afterbegin',
      '<button class="btn primary" data-management-mode>Gerir marcações e candidaturas da equipa</button>',
    );
  if (S?.user.role === 'staff' && page === 'dashboard') {
    page = 'marketing';
    managedRender();
  }
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-management-mode') || b.hasAttribute('data-own-professional')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      managementMode = b.hasAttribute('data-management-mode');
      selectedPanel = managementMode ? 'coordinator' : 'professional';
      personalMode = false;
      page = managementMode ? 'dashboard' : b.dataset.ownProfessional || 'dashboard';
      run(refresh);
    }
    if (b.hasAttribute('data-dual-apply')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      portfolioOnly = true;
      startGuided('professional');
    }
  },
  true,
);
const profileSeed = startGuided;
startGuided = (kind, data = {}) =>
  profileSeed(kind, {
    language: S?.user.language || '',
    photo: S?.user.photo || '',
    face_confirmed: S?.user.face_confirmed === true,
    ...data,
  });
const profileSend = sendGuided;
sendGuided = async () => {
  if (cloudIdentity?.registered && guided) {
    await api('profile', 'PATCH', {
      age: String(guided.data.age),
      language: guided.data.language,
      photo: guided.data.photo,
      face_confirmed: guided.data.face_confirmed === true,
    });
  }
  return profileSend();
};
const faceDetail = detail;
detail = (id) => {
  faceDetail(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (!b || !['confirmed', 'completed'].includes(b.status)) return;
  const src = S.user.role === 'professional' ? b.client_photo : b.professional_photo;
  const name = S.user.role === 'professional' ? b.client_name : b.professional_name;
  if (src) {
    const bottom = $('#modal .detail-bottom-actions');
    bottom?.insertAdjacentHTML(
      'beforebegin',
      `<section class="panel counterpart-profile"><img class="face-preview" src="${esc(src)}" alt="Fotografia de ${esc(name)}"><strong>${esc(name)}</strong></section>`,
    );
  }
};

const agendaRender = render;
render = () => {
  agendaRender();
  const agenda = document.querySelector('.day-agenda');
  if (agenda) agenda.scrollTop = 420;
};
const managedReturn = returnToMain;
returnToMain = async () => {
  managementMode = false;
  return managedReturn();
};
// Email-bound independent panel permissions.
let selectedPanel = '',
  vipCustomer = null;
const panelLabels = {
  professional: 'Profissional',
  mentor: 'Mentora',
  coordinator: 'Gestor',
  staff: 'Marketing',
};
const accessApi = api;
api = async (path, method = 'GET', data) => {
  if (path === 'state' && selectedPanel) {
    const paths = {
      client: 'client-state',
      professional: 'professional-state',
      mentor: 'mentor-state',
      coordinator: 'management-state',
      staff: 'marketing-state',
    };
    path = paths[selectedPanel];
  }
  return accessApi(path, method, data);
};
function accessPanel() {
  return (
    head(
      'Acessos por e-mail',
      'Escolha uma ou várias funções. A pessoa entra com o mesmo e-mail, mesmo sem registo anterior.',
    ) +
    `<section class="panel"><form id="panel-access-form">${input('email', 'E-mail da pessoa *', 'email')}<h2>Painéis autorizados</h2><div class="guided-choices">${Object.entries(
      panelLabels,
    )
      .map(
        ([role, label]) =>
          `<label class="guided-option"><input type="checkbox" name="roles" value="${role}">${label}</label>`,
      )
      .join(
        '',
      )}</div><h3>Especialidades de atendimento</h3><p class="tiny">Aplicam-se ao painel profissional. Só estas especialidades recebem pedidos.</p><div class="guided-choices">${TEAM_SKILLS.map((s) => `<label class="choice-small"><input type="checkbox" name="skills" value="${esc(s)}">${esc(s)}</label>`).join('')}</div><div class="guided-choices">${['Lisboa', 'Margem Sul'].map((z) => `<label class="choice-small"><input type="checkbox" name="zones" value="${z}" checked>${z}</label>`).join('')}</div><button class="btn primary" type="submit">Guardar acessos</button><p role="alert" class="form-error"></p></form></section><section class="panel"><h2>Pessoas e painéis</h2>${
      (S.panel_access || [])
        .filter((a) => a.roles.length)
        .map(
          (a) =>
            `<article class="decision-row"><div><strong>${esc(a.name || a.email)}</strong><p>${esc(a.email)} · ${a.roles.map((r) => panelLabels[r]).join(', ')}</p><p>${a.pending ? 'Aguarda primeira entrada com este e-mail' : 'Conta associada'}</p></div><button class="btn" data-edit-panels="${esc(a.email)}">Editar / remover funções</button><button class="btn" type="button" data-remove-access="${esc(a.email)}">Remover todos os acessos</button></article>`,
        )
        .join('') || '<p>Ainda não atribuiu acessos.</p>'
    }</section>`
  );
}
const vq30_accessNav = navItems;
navItems = () => {
  const n = vq30_accessNav();
  if (S.user.role === 'admin') n.push(['viquissil-agenda', 'calendar', 'Agenda Viquissil']);
  if (S.user.role === 'admin') n.push(['panel-access', 'users', 'Acessos por e-mail']);
  if (vipMode && S.user.role === 'admin') n.push(['vip-client', 'users', 'Cliente VIP']);
  return n;
};
const vq30_accessContent = content;
content = () =>
  page === 'panel-access' && S.user.role === 'admin'
    ? accessPanel()
    : page === 'vip-client' && S.user.role === 'admin'
      ? vipClientForm()
      : vq30_accessContent();
const vq30_accessRender = render;
render = () => {
  vq30_accessRender();
  if (!S) return;
  const roles = (S.panel_roles || []).filter(role => S.user.role !== 'admin' || role !== 'mentor');
  if (roles.length > 1) {
    const html = `<section class="panel panel-switcher"><h2>Os meus painéis</h2><div class="quick-actions">${roles.map((r) => `<button class="btn ${r === (selectedPanel || S.user.role) ? 'primary' : ''}" data-switch-panel="${r}">${panelLabels[r]}</button>`).join('')}</div></section>`;
    $('.content,.journey-body')?.insertAdjacentHTML('afterbegin', html);
  }
};
// All materials are acknowledged before an application or enrolment can be sent.
const M = window.VQMaterials;
const kitSteps = wizardSteps;
wizardSteps = () => {
  const steps = kitSteps();
  if (guided.kind === 'professional') steps.splice(steps.indexOf('portfolio') + 1, 0, 'materials');
  else if (guided.kind === 'workshop') steps.splice(steps.indexOf('course') + 1, 0, 'materials');
  return steps;
};
const kitCollect = collectGuided;
collectGuided = (f) => {
  kitCollect(f);
  if (!f || !guided || !f.querySelector('[name=kit_commit]')) return;
  const fd = new FormData(f),
    values = guided.kind === 'professional' ? guided.data.skills || [] : [guided.data.course];
  guided.data.materials_commitment = {
    version: M.version,
    committed: fd.has('kit_commit'),
    groups: Object.fromEntries(
      M.groupsFor(values).map((key) => [key, fd.getAll('kit_' + key).map(Number)]),
    ),
  };
  delete guided.data.kit_commit;
  for (const key of Object.keys(M.lists)) delete guided.data['kit_' + key];
};
const kitValidate = validateGuidedStep;
validateGuidedStep = () => {
  if (wizardSteps()[guided.step] === 'materials') {
    M.validate(
      guided.kind === 'professional' ? guided.data.skills || [] : [guided.data.course],
      guided.data.materials_commitment,
    );
    return;
  }
  kitValidate();
};
const kitShow = showGuided;
showGuided = () => {
  const key = wizardSteps()[guided.step],
    d = guided.data;
  if (!['materials', 'portfolio'].includes(key)) return kitShow();
  let body, title;
  if (key === 'materials') {
    title = 'Tem todos os materiais necessários?';
    const groups = M.groupsFor(guided.kind === 'professional' ? d.skills || [] : [d.course]);
    body = `<p class="materials-required55"><strong>É obrigatório ter e trazer TODOS os materiais desta lista. Sem o kit completo, o workshop não se realiza.</strong></p><button class="btn" type="button" data-kit-all><strong>Selecionar tudo</strong></button>${groups.map((k) => `<section class="panel"><h2>${esc(M.titles[k])}</h2>${M.lists[k].map((v, i) => `<label class="choice-small"><input type="checkbox" name="kit_${k}" value="${i}" required ${d.materials_commitment?.groups?.[k]?.includes(i) ? 'checked' : ''}>${esc(v)}</label>`).join('')}</section>`).join('')}<label class="choice-small"><input type="checkbox" name="kit_commit" required ${d.materials_commitment?.committed ? 'checked' : ''}> Comprometo-me a trazer todos estes materiais no dia do workshop e a ter o kit necessário para exercer esta especialidade.</label>`;
  } else {
    title = 'Mostre os seus trabalhos';
    body = `<p>Pode juntar fotografias e PDFs em várias seleções, e acrescentar o seu Instagram.</p><label class="field">Instagram ou portefólio<input type="url" name="portfolio" placeholder="https://www.instagram.com/..." value="${esc(d.portfolio || '')}"></label><label class="field">Adicionar fotografias ou PDFs<input type="file" data-portfolio-batch multiple accept="image/jpeg,image/png,image/webp,application/pdf"></label><p>Até 30 ficheiros, 3 MB por ficheiro.</p><div class="portfolio-files">${guided.files.map((f, i) => `<div class="decision-row"><span>${esc(f.name)}</span><button type="button" class="btn" data-remove-portfolio="${i}">Remover</button></div>`).join('')}</div><p>${guided.files.length} ficheiros adicionados</p>`;
  }
  $('#app').innerHTML =
    `<main class="guided-shell"><button class="btn back-visible" data-guided-back>← Voltar</button><p>Passo ${guided.step + 1} de ${wizardSteps().length}</p><h1>${title}</h1><form id="guided-form">${body}<p id="guided-error" role="alert" class="form-error"></p><button class="btn primary" type="submit">Continuar →</button></form></main>`;
};
window.addEventListener(
  'change',
  (e) => {
    if (!e.target.hasAttribute('data-portfolio-batch')) return;
    const next = [...e.target.files];
    if (
      next.some(
        (f) =>
          f.size > 3000000 ||
          !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.type),
      )
    ) {
      guidedError('Use imagens ou PDFs até 3 MB cada.');
      return;
    }
    collectGuided($('#guided-form'));
    const combined = [...guided.files, ...next].filter(
      (f, i, a) =>
        a.findIndex(
          (g) => g.name === f.name && g.size === f.size && g.lastModified === f.lastModified,
        ) === i,
    );
    if (combined.length > 30) {
      guidedError('Pode adicionar até 30 ficheiros.');
      return;
    }
    guided.files = combined;
    guided.uploaded = null;
    showGuided();
  },
  true,
);
// The owner uses the same service journey as a client, with Iliana's rate.
function vipClientForm() {
  return (
    head(
      'Para quem vai marcar com Iliana?',
      'Depois destes dados, escolhe o serviço e personaliza cada detalhe como uma cliente normal.',
    ) +
    `<section class="panel"><form id="vip-client-form">${input('name', 'Nome completo da cliente *', 'text', vipCustomer?.name || '')}${phoneField('phone', 'Telemóvel *', vipCustomer?.phone || '')}<details><summary>E-mail da cliente (opcional)</summary>${input('email', 'E-mail (opcional)', 'email', vipCustomer?.email || '', false)}</details>${input('address', 'Morada', 'text', vipCustomer?.address || '', false)}<button class="btn primary" type="submit">Escolher serviço →</button><p role="alert" class="form-error"></p></form></section>`
  );
}
const oldVipPanel = vipPanel;
vipPanel = () => {
  if (S.user.role !== 'admin') return oldVipPanel();
  return (
    head(
      'As marcações da Iliana',
      '100 €/h de atendimento. Deslocação: 25 € em Lisboa / Setúbal ou 50 € no restante Portugal continental.',
    ) +
    `<div class="quick-actions"><button class="btn primary" data-vip-new>Marcar um serviço para uma cliente</button><button class="btn" data-copy-vip-link>Copiar ligação VIP</button></div><section class="panel"><h2>Marcações VIP</h2><div class="book-cards">${
      S.bookings
        .filter((b) => b.vip)
        .map(bookingCard)
        .join('') || '<p>Sem marcações.</p>'
    }</div></section>${quotesPanel()}`
  );
};
const vipStart = startSpecialService;
startSpecialService = (id) => {
  vipStart(id);
  if (vipMode && S.user.role === 'admin' && vipCustomer) {
    Object.assign(draft, vipCustomer, { guided: true });
    render();
  }
};
const vipKey = priceKey;
priceKey = () => vipKey() + JSON.stringify([draft?.vip_minutes, draft?.guided]);
const vipJourney = customize;
customize = () => {
  let html = vipJourney();
  if (vipMode && S.user.role === 'admin' && bookStep === 5) {
    html = html.replace(
      '<form id="special-final-form">',
      `<form id="special-final-form">${servicePrices.get(priceKey())?.minutes ? '' : `<label class="field">Duração prevista com Iliana (horas) *<input type="number" name="vip_hours" min="0.25" max="12" step="0.25" data-vip-hours value="${draft.vip_minutes ? draft.vip_minutes / 60 : ''}" required></label><button class="btn" type="button" data-vip-recalculate>Calcular a 100 €/h</button>`}`,
    );
  }
  return html;
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.switchPanel) {
      e.preventDefault();
      e.stopImmediatePropagation();
      selectedPanel = b.dataset.switchPanel;
      managementMode = false;
      personalMode = false;
      page = selectedPanel === 'staff' ? 'marketing' : 'dashboard';
      run(refresh);
    }
    if (b.dataset.editPanels) {
      const a = S.panel_access.find((x) => x.email === b.dataset.editPanels),
        f = $('#panel-access-form');
      f.querySelector('[name=email]').value = a.email;
      for (const c of f.querySelectorAll('[name=roles]')) c.checked = a.roles.includes(c.value);
      for (const c of f.querySelectorAll('[name=skills]')) c.checked = a.skills.includes(c.value);
      for (const c of f.querySelectorAll('[name=zones]')) c.checked = a.zones.includes(c.value);
      f.scrollIntoView({ behavior: 'smooth' });
    }
    if (b.dataset.removePortfolio !== undefined) {
      e.preventDefault();
      e.stopImmediatePropagation();
      collectGuided($('#guided-form'));
      guided.files.splice(Number(b.dataset.removePortfolio), 1);
      guided.uploaded = null;
      showGuided();
    }
    if (b.hasAttribute('data-vip-new')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      vipMode = true;
      page = 'vip-client';
      render();
    }
    if (b.hasAttribute('data-vip-recalculate')) {
      draft.vip_minutes = Math.round(Number(document.querySelector('[data-vip-hours]').value) * 60);
      servicePrices.delete(priceKey());
      run(loadServicePrice);
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      id = f.id;
    if (!['panel-access-form', 'vip-client-form'].includes(id)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fd = new FormData(f),
      d = Object.fromEntries(fd);
    run(async () => {
      try {
        if (id === 'panel-access-form') {
          await api('panel-access', 'POST', {
            email: d.email,
            roles: fd.getAll('roles'),
            skills: fd.getAll('skills'),
            zones: fd.getAll('zones'),
          });
          await refresh();
          toast('Acessos guardados. A pessoa entra com este e-mail.');
        } else {
          if (!window.VQPhone.valid(d.phone)) throw Error('Verifique o telemóvel.');
          vipCustomer = { name: d.name, phone: d.phone, email: d.email, address: d.address };
          vipMode = true;
          page = 'services';
          render();
        }
      } catch (err) {
        f.querySelector('[role=alert]').textContent = err.message;
      }
    });
  },
  true,
);

const panelVipNav = navItems;
navItems = () => {
  const n = panelVipNav();
  if (vipMode && (S.user.role === 'admin' || S.vip_access) && !n.some((x) => x[0] === 'services'))
    n.push(['services', 'spark', 'Escolher serviço VIP']);
  return n;
};
const vipCurrent = currentQuote;
currentQuote = () => {
  if (vipMode && draft && Number(draft.category_id) < 4 && !draft.quote_id) {
    initConfig();
    const q = window.VQPricing.quote(draft, S.bookings, S.user.id);
    if (!q.minutes) throw Error('Tempo por confirmar com Iliana.');
    const hourly = Math.round(((q.minutes - (q.free_minutes || 0)) * 10000) / 60),
      travel =
        {
          'Portugal continental': 5000,
          'União Europeia (fora de Portugal)': 10000,
          'Fora da União Europeia': 20000,
        }[draft.city] || 2500,
      service = hourly + travel,
      material = q.material_total || 0,
      deposit = service;
    return {
      ...q,
      total: service + material,
      service_total: service,
      service_deposit: deposit,
      upfront_total: deposit + material,
      remaining_due: 0,
      vip: true,
      payment_policy: 'full',
    };
  }
  return vipCurrent();
};
const visibleVipQuiz = customize;
customize = () => {
  const html = visibleVipQuiz();
  return html;
};

// October booking refinement: shared regular/VIP organisation, concise materials and early availability.
const extensionColors = ['Preto', 'Castanho escuro', 'Caramelo', 'Loiro'];
const naturalTextures = [
  ['liso', 'Liso'],
  ['crespo', 'Crespo'],
  ['cacheado', 'Cacheado'],
];
const straightOptions = () => [
  ['no', 'Vou esticar o meu cabelo', 'GRÁTIS · 0 €'],
  ['yes', 'Quero que estiquem o meu cabelo', (vipMode ? '+50 €' : 'GRÁTIS · 0 €') + ' · 30 min'],
];
const extensionColorsStep = () => [
  'materialColor',
  'Qual é a cor do postiço?',
  extensionColors.map((c) => [c, c]),
];
const curlExtraOptions = () =>
  Object.entries(PN.extra).map(([v, label]) => [
    v,
    label,
    (vipMode && v !== 'tipCurls' ? '+50 €' : 'GRÁTIS · 0 €') + ' · 30 min',
  ]);
function braidMaterialPreview() {
  const q = window.VQPricing.quote(
    { ...draft, journey_version: undefined, material: 'brand' },
    S.bookings,
    S.user.id,
  );
  const curls = (draft.extras || []).includes('curls');
  return q.packages + ' pacotes × 3 €' +
    (curls ? ' + 1 pacote de cachos × 6 €' : '') +
    ' = ' + euro(q.material_total);
}
function cornrowMaterialAmount() {
  return (
    [1, 2, 2, 3][Math.max(0, ['4-6', '8-10', '12-14', '16-20'].indexOf(draft.cornrowCount))] * 300 +
    (draft.extras.includes('curls') ? 600 : 0)
  );
}
function cornrowMaterialBreakdown() {
  const packages = [1, 2, 2, 3][Math.max(0, ['4-6', '8-10', '12-14', '16-20'].indexOf(draft.cornrowCount))];
  return packages + ' pacotes × 3 €' +
    ((draft.extras || []).includes('curls') ? ' + 1 pacote de cachos × 6 €' : '') +
    ' = ' + euro(cornrowMaterialAmount());
}
const specialStages31 = specialStages;
specialStages = () => {
  const id = Number(draft.category_id),
    prefix = [
      ['texture', 'Qual é a curvatura natural do seu cabelo?', naturalTextures],
      ['stretch', 'Quer esticar o cabelo connosco?', straightOptions()],
    ];
  if (id === 4) {
    return specialStages31().map((s) =>
      s[0] === 'locStyle'
        ? [
            s[0],
            s[1],
            s[2].map(([v, l, t]) => [
              v,
              l,
              t +
                ' · ' +
                euro(
                  vipMode
                    ? v === 'maintenance'
                      ? 10000
                      : 30000
                    : campaignServiceCents((v === 'maintenance' ? 2000 : 3000) +
                        (['under200', '200plus'].includes(draft.locCount) ? 500 : 0) +
                        (draft.hairLength === 'pastBack' ? 500 : 0)),
                ),
            ]),
          ]
        : s,
    );
  }
  if (id === 5) {
    const stages = specialStages31().filter((s) => !['texture', 'stretch'].includes(s[0]));
    return [...prefix, ...stages];
  }
  if (id === 7) {
    const stages = [
      ...prefix,
      [
        'cornrowCount',
        'Quantas corridas / viradas com postiço?',
        [
          ['4-6', '4 a 6 tranças', `2h · ${vipMode ? '200 €' : euro(campaignServiceCents(2000))}`],
          ['8-10', '8 a 10 tranças', `3h · ${vipMode ? '300 €' : euro(campaignServiceCents(2500))}`],
          ['12-14', '12 a 14 tranças', `4h · ${vipMode ? '400 €' : euro(campaignServiceCents(3000))}`],
          ['16-20', '16 a 20 tranças', `5h · ${vipMode ? '500 €' : euro(campaignServiceCents(3500))}`],
        ],
      ],
      [
        'hairLength',
        'Qual é o comprimento?',
        ['Até ao ombro', 'Até às costas', 'Até à cintura', 'Até ao rabo'].map((l, i) => [
          ['shoulder', 'back', 'waist', 'bottom'][i],
          l,
          i
            ? '+' + euro(vipMode ? i * 5000 : campaignServiceCents(i * 500)) + ' · +' + window.VQPricing.duration(i * 30)
            : 'Sem acréscimo',
        ]),
      ],
      ['cornExtras', 'Que acabamento pretende?', curlExtraOptions()],
      [
        'material',
        'Quer usar o nosso material?',
        [
          [
            'own',
            'Sem o nosso material',
            'Comprometo-me a trazer o postiço' +
              (draft.extras.includes('curls') ? ' e os cachos.' : '.'),
          ],
          ['brand', 'Com o nosso material', cornrowMaterialBreakdown()],
        ],
      ],
    ];
    if (draft.material === 'brand') stages.push(extensionColorsStep());
    return stages;
  }
  if (id === 8) {
    return [
      [
        'stylingLength',
        'Qual é o tamanho do seu cabelo natural?',
        [
          ['short', 'Não passa do ombro'],
          ['long', 'Passa do ombro'],
        ],
      ],
      ...prefix,
      ['references', 'Que penteado elaborado pretende?', []],
      [
        'material',
        'Quer usar o nosso material?',
        [
          ['own', 'Com o meu material'],
          ['brand', 'Com o nosso material', '+30 €'],
        ],
      ],
    ];
  }
  if (id === 9) {
    const stages = specialStages31().filter((s) => s[0] !== 'stretch');
    stages[0][2] = [
      ['own', 'Com o meu material', vipMode ? 'Aplicação: 300 € · 3h' : 'Aplicação: ' + euro(campaignServiceCents(4000)) + ' · 3h'],
      [
        'brand',
        'Com o nosso material',
        (vipMode ? 'Aplicação: 300 €' : 'Aplicação: ' + euro(campaignServiceCents(4000))) + ' · material: +30 €',
      ],
    ];
    return [...prefix, ...stages];
  }
  return specialStages31();
};
function estimate31() {
  if (!draft) return null;
  const id = Number(draft.category_id),
    extra = (draft.extras || []).length * 30,
    stretch = draft.stretch === true ? 30 : 0;
  let minutes,
    service,
    material = 0;
  if (id === 1) {
    try {
      return currentQuote();
    } catch {
      return null;
    }
  }
  if (id === 3) {
    minutes = draft.action === 'remove' ? 60 : 120;
    service = draft.action === 'remove' ? 1000 : 2000 + 500 * Number(draft.volume || 0);
  }
  if (id === 4) {
    minutes = draft.locStyle === 'maintenance' || !draft.locStyle ? 60 : 180;
    service =
      (minutes === 60 ? 2000 : 3000) +
      (['under200', '200plus'].includes(draft.locCount) ? 500 : 0) +
      (draft.hairLength === 'pastBack' ? 500 : 0);
  }
  if (id === 5) {
    minutes = 180;
    service =
      (draft.menStyle === 'cornrows' && draft.cornrowCount !== '12-16' ? 3000 : 3500) +
      (draft.menLength === 'long' ? 500 : 0);
    minutes += stretch;
    service += 0; // Preparação gratuita na Viquissil.
  }
  if (id === 7) {
    const n = Math.max(0, ['4-6', '8-10', '12-14', '16-20'].indexOf(draft.cornrowCount)),
      l = Math.max(0, ['shoulder', 'back', 'waist', 'bottom'].indexOf(draft.hairLength));
    minutes = 120 + n * 60 + l * 30 + extra + stretch;
    service =
      2000 +
      n * 500 +
      l * 500 +
      0; // Extras e preparação gratuitos.
    material = draft.material === 'brand' ? cornrowMaterialAmount() : 0;
  }
  if (id === 8 || id === 9) {
    minutes = 180 + stretch;
    service = id === 8 ? 3000 : 4000;
    material = (id === 8 ? draft.material : draft.weaveMaterial) === 'brand' ? 3000 : 0;
  }
  if (!minutes) return null;
  const travel = vipMode
    ? {
        'Portugal continental': 5000,
        'União Europeia (fora de Portugal)': 10000,
        'Fora da União Europeia': 20000,
      }[draft.city] || 2500
    : 0;
  service = vipMode
    ? Math.round(
        ((minutes - ([1, 7].includes(id) && (draft.extras || []).includes('tipCurls') ? 30 : 0)) *
          10000) /
          60,
      ) + travel
    : service;
  if (!vipMode) {
    const base = window.VQPricing.applyRules({total: service + material, service_total: service,
      material_total: material, minutes, lines: []}, draft, S?.pricing_rules || []);
    return window.VQPricing.discountQuote(base, draft);
  }
  return {
    minutes,
    total: service + material,
    service_total: service,
    material_total: material,
    travel,
    vip: vipMode,
  };
}
function inlinePrice31() {
  const q = estimate31();
  return q
    ? `<aside class="panel live-quote" role="status"><strong>TOTAL: ${euro(q.total)}</strong></aside>`
    : '';
}

const key31 = priceKey;
priceKey = () =>
  key31() + JSON.stringify([draft?.materialColor, draft?.stylingLength, draft?.referenceFiles]);
const start31 = startSpecialService;
startSpecialService = (id) => {
  start31(id);
  draft.journey_version = 25;
  draft.time = '08:00';
  if ([1, 5, 7, 8, 9].includes(Number(id))) {
    delete draft.texture;
    delete draft.stretch;
  }
  draft.hair_type_optional = true;
  delete draft.texture;
  draft.referenceFiles = [];
  draft.extras ||= [];
  render();
};
const customize31 = customize;
customize = () => {
  if (!draft) return customize31();
  const id = Number(draft.category_id);
  if (id === 1 && bookStep < 4) {
    if ((!draft.hair_type_optional && !draft.texture) || typeof draft.stretch !== 'boolean') {
      const field = !draft.hair_type_optional && !draft.texture ? 'texture' : 'stretch',
        opts = field === 'texture' ? naturalTextures : straightOptions();
      return (
        head(
          field === 'texture'
            ? 'Qual é a curvatura natural do seu cabelo?'
            : 'Quer esticar o cabelo connosco?',
          '',
        ) +
        `<section class="panel"><div class="compact-techniques">${opts.map(([v, l, t]) => `<button class="guided-option" type="button" data-hair-prefix="${field}" data-value="${v}"><strong>${l}</strong>${t ? '<span>' + t + '</span>' : ''}</button>`).join('')}</div><button class="btn back-visible" data-page="services">← Voltar aos serviços</button></section>`
      );
    }
    if (bookStep === 3 && draft.material === 'brand' && !draft.materialColor) {
      return (
        head('Qual é a cor do postiço?', '') +
        `<section class="panel"><div class="compact-techniques">${extensionColors.map((c) => `<button class="guided-option" data-material-color="${c}"><strong>${c}</strong></button>`).join('')}</div><p>Estas são as cores disponíveis. Se procura outra cor, volte atrás e escolha trazer o seu material.</p><button class="btn back-visible" data-own-material>← Voltar ao material</button></section>`
      );
    }
  }
  if (id >= 4 && bookStep < 4) {
    const [key, title, opts] = specialStages()[serviceStep] || [];
    if (key === 'cornExtras')
      return (
        head(title, '') +
        `<section class="panel"><div class="compact-techniques">${opts.map(([v, l, t]) => `<button class="guided-option ${draft.extras.includes(v) ? 'selected' : ''}" type="button" data-extra="${v}"><strong>${l}</strong><span>${t}</span></button>`).join('')}</div><button class="btn back-visible" data-special-back>← Voltar</button><button class="btn primary" data-next-corn-extra>Continuar →</button></section>` +
        inlinePrice31()
      );
    if (key === 'references')
      return (
        head('Envie as referências do penteado elaborado', '') +
        `<section class="panel"><p>O resultado varia consoante o comprimento e a curvatura natural do cabelo.</p><p>Pode adicionar várias imagens ou PDFs, em várias seleções.</p><input type="file" data-service-references multiple accept="application/pdf,image/jpeg,image/png,image/webp"><p>Até 30 ficheiros, 3 MB por ficheiro.</p><div>${(draft.referenceFiles || []).map((f, i) => `<p>${esc(f.name)} <button class="btn" data-remove-reference="${i}">Remover</button></p>`).join('')}</div><p id="reference-error" role="alert"></p><button class="btn back-visible" data-special-back>← Voltar</button><button class="btn primary" data-next-reference>Continuar →</button></section>` +
        inlinePrice31()
      );
  }
  if (bookStep === 4) {
    return (
      head(vipMode ? 'Quando quer marcar com Iliana?' : 'Escolha a data e a hora', '') +
      `<form id="step-booking"><section class="panel booking-step"><label class="field">Fotos de referência (opcional)<input type="file" data-service-references multiple accept="image/jpeg,image/png,image/webp"></label><p>Até 3 MB por foto.</p><p id="reference-error" role="alert"></p>${(draft.referenceFiles || []).map((f,i) => `<p>${esc(f.name)} <button type="button" data-remove-reference="${i}">Remover</button></p>`).join('')}<h2>Data da marcação *</h2>${inlineCalendar('booking', draft.date ? [draft.date] : [])}<input type="hidden" name="date" value="${esc(draft.date || '')}"><h2>Hora *</h2><div class="time-options">${Array.from(
        { length: vipMode ? 24 : 25 },
        (_, i) => {
          const n = vipMode ? i * 60 : 480 + i * 30,
            t = String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
          return `<label class="guided-option"><input name="time" type="radio" value="${t}" ${t === (draft.time || '08:00') ? 'checked' : ''} required>${t}</label>`;
        },
      ).join(
        '',
      )}</div><h2>${vipMode ? 'Deslocação' : 'Onde será o serviço?'} *</h2><div class="guided-choices">${(vipMode
        ? [
            ['Lisboa', 'Lisboa / Setúbal · 25 €'],
            ['Portugal continental', 'Todo Portugal · 50 €'],
            ['União Europeia (fora de Portugal)', 'Dentro da União Europeia · 100 €'],
            ['Fora da União Europeia', 'Fora da União Europeia · 200 €'],
          ]
        : [
            ['Lisboa', 'Lisboa'],
            ['Margem Sul', 'Margem Sul'],
          ]
      )
        .map(
          ([v, l]) =>
            `<label class="guided-option"><input name="city" type="radio" value="${v}" ${draft.city === v ? 'checked' : ''} required>${l}</label>`,
        )
        .join(
          '',
        )}</div>${phoneField('phone', 'Telemóvel', draft.phone || S.user.phone || '')}${input('address', 'Morada completa *', 'text', draft.address || '')}<div id="live-slot-options" role="status">Escolha uma data para consultar a disponibilidade.</div><p id="booking-date-error" class="form-error" role="alert"></p>${inlinePrice31()}<button class="btn back-visible" type="button" data-special-back>← Voltar</button><button class="btn primary" type="submit" data-availability-continue disabled>Continuar →</button></section></form>`
    );
  }
  let html = customize31();
  if (id >= 4 && bookStep < 4) {
    html += inlinePrice31();
    const key = specialStages()[serviceStep]?.[0];
    if (key === 'materialColor')
      html +=
        '<p>Estas são as cores disponíveis. Se procura outra cor, volte atrás e escolha trazer o seu material.</p>';
    if (key === 'material') html += '<p>Pode ficar com o material que sobrar do atendimento.</p>';
  }
  if (id === 1 && vipMode && bookStep < 4 && !html.includes('live-quote')) html += inlinePrice31();
  if (id === 1 && bookStep === 3)
    html = html.replace(
      '</section></form>',
      '<p>Pode ficar com o material que sobrar do atendimento.</p></section></form>',
    );
  if (bookStep === 5 && vipMode)
    html = html.replace(
      /<p>Restante [\s\S]*?no final do serviço\.<\/p>/,
      '<p>O VIP é pago integralmente à Iliana antes do atendimento. Não há valor a entregar em mãos.</p>',
    );
  if (id === 3 && bookStep === 2)
    html = html.replace(
      '</section>',
      '<label class="field">Referências (PDFs ou imagens)<input type="file" data-service-references multiple accept="application/pdf,image/jpeg,image/png,image/webp"></label><p id="reference-error" role="alert"></p><p>' +
        (draft.referenceFiles || []).length +
        ' referências adicionadas</p></section>',
    );
  return html;
};
// Current availability is checked while choosing a date/time, before the review step.
let slots31 = null,
  checking31 = false;
loadLiveSlots = async () => {
  const box = $('#live-slot-options');
  if (!box || !draft) return;
  const rev = ++liveSlotRevision;
  retainBooking();
  slots31 = null;
  checking31 = true;
  const next = $('[data-availability-continue]');
  if (next) next.disabled = true;
  if (!draft.date) {
    box.innerHTML = '<p>Escolha uma data no calendário.</p>';
    checking31 = false;
    return;
  }
  try {
    const r = await api('slots', 'POST', { ...draft, vip: vipMode });
    if (rev !== liveSlotRevision || !$('#live-slot-options')) return;
    slots31 = r.slots;
    const valid = r.slots.filter((s) => s.time === draft.time);
    if (valid.length && !vipMode) {
      draft.slot_professional_id = valid[0].professional_id;
    } else delete draft.slot_professional_id;
    for (const input of document.querySelectorAll('#step-booking [name=time]')) {
      const free = r.slots.some((s) => s.time === input.value);
      input.disabled = !free;
      input.closest('label')?.classList.toggle('unavailable', !free);
    }
    const ok = valid.length > 0;
    box.innerHTML = ok
      ? r.manual_confirmation
        ? '<p><strong>Horário pretendido: ' +
          esc(draft.time) +
          '</strong><br>A direção confirma a profissional e o horário por mensagem.</p>'
        : '<p><strong>Horário disponível: ' + esc(draft.time) + '</strong></p>'
      : r.slots.length
        ? '<p class="form-error"><strong>Este horário não tem vaga.</strong> Escolha um dos horários disponíveis ou outra data.</p>'
        : '<p class="form-error"><strong>Não há vagas nesta data.</strong> Escolha outro dia no calendário.</p>';
    if (next) next.disabled = !ok;
  } catch (err) {
    if (rev === liveSlotRevision)
      box.innerHTML =
        '<p class="form-error">' +
        esc(err.message) +
        ' Não foi possível verificar a agenda. Tente novamente.</p>';
  } finally {
    if (rev === liveSlotRevision) checking31 = false;
  }
};
window.addEventListener(
  'submit',
  (e) => {
    if (e.target.id === 'step-booking' && bookStep === 4) {
      if (checking31 || !slots31?.some((s) => s.time === draft.time)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        $('#booking-date-error').textContent =
          'Escolha uma data e um horário com disponibilidade antes de continuar.';
      }
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hairPrefix) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft[b.dataset.hairPrefix] =
        b.dataset.hairPrefix === 'stretch' ? b.dataset.value === 'yes' : b.dataset.value;
      render();
    }
    if (b.dataset.materialColor) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft.materialColor = b.dataset.materialColor;
      bookStep = 4;
      render();
    }
    if (b.hasAttribute('data-own-material')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft.material = 'own';
      delete draft.materialColor;
      render();
    }
    if (b.hasAttribute('data-next-corn-extra') || b.hasAttribute('data-next-reference')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      serviceStep++;
      if (serviceStep >= specialStages().length) bookStep = 4;
      render();
    }
    if (b.dataset.removeReference !== undefined) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft.referenceFiles.splice(Number(b.dataset.removeReference), 1);
      render();
    }
    if (b.hasAttribute('data-material-all')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      b.closest('form')
        .querySelectorAll('[name=items]')
        .forEach((c) => (c.checked = true));
    }
    if (b.hasAttribute('data-kit-all')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.querySelectorAll('#guided-form input[type=checkbox][name^=kit_]').forEach((c) => {
        if (c.name !== 'kit_commit') {
          c.checked = true;
          window.VQFeedback?.clear(c);
        }
      });
    }
    if (b.dataset.removeAccess) {
      e.preventDefault();
      e.stopImmediatePropagation();
      modal(
        '<h2>Remover todos os acessos?</h2><p>' +
          esc(b.dataset.removeAccess) +
          '</p><button class="btn primary" data-confirm-remove-access="' +
          esc(b.dataset.removeAccess) +
          '">Remover acessos</button><button class="btn" data-close>Voltar</button>',
      );
    }
    if (b.dataset.confirmRemoveAccess) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('panel-access', 'POST', { email: b.dataset.confirmRemoveAccess, roles: [] });
        close();
        await refresh();
        toast('Acessos removidos.');
      });
    }
  },
  true,
);
window.addEventListener(
  'change',
  (e) => {
    if (e.target.closest('#step-booking') && bookStep === 4 && e.target.name === 'city') {
      const old = $('.live-quote');
      if (old) old.outerHTML = inlinePrice31();
    }
    if (!e.target.hasAttribute('data-service-references')) return;
    const files = [...e.target.files];
    run(async () => {
      const out = $('#reference-error');
      try {
        if (
          files.some(
            (f) =>
              f.size > 3000000 ||
              !['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(f.type),
          )
        )
          throw Error('Use imagens ou PDFs até 3 MB.');
        if ((draft.referenceFiles?.length || 0) + files.length > 30)
          throw Error('Pode adicionar até 30 referências.');
        draft.referenceFiles ||= [];
        for (const f of files) {
          const url = await readFileData(f);
          draft.referenceFiles.push({ url, type: f.type, name: f.name });
        }
        render();
      } catch (err) {
        if (out) out.textContent = err.message;
      }
    });
  },
  true,
);
const pb31 = paymentBreakdown;
paymentBreakdown = (q) =>
  q.vip || q.payment_policy === 'full'
    ? `<section class="payment-breakdown"><p>Atendimento e deslocação: <strong>${euro(q.service_total)}</strong></p>${q.material_total ? '<p>Material: <strong>' + euro(q.material_total) + '</strong></p>' : ''}<h2>100% ILIANA: ${euro(q.total)}</h2><p>100% pagos à Iliana antes do atendimento.</p></section>`
    : pb31(q);
const show31 = showGuided;
showGuided = () => {
  show31();
  if (guided && wizardSteps()[guided.step] === 'availability')
    $('#guided-form')?.insertAdjacentHTML(
      'afterbegin',
      '<p class="notice">Workshops apenas ao sábado e domingo, das 08h às 18h. Um dos dias escolhidos será confirmado pela direção ou pela mentora.</p>',
    );
};
const msg31 = requestMessage;
requestMessage = (b) =>
  !b.vip
    ? msg31(b)
    : `Olá! Eu sou ${b.client_name}, do Pedido #${requestRef(b)}.\n${b.category}\n${b.date} às ${b.time} · ${b.city}\nTotal: ${euro(b.total)} · Pagamento 100% à Iliana: ${euro(dueNow(b))}\nNúmero: ${b.client_phone || b.vip_phone || ''}\nGostaria de fazer o pagamento integral e enviar o comprovativo para confirmar a marcação com Iliana.`;
const print31 = printRequest;
printRequest = (b) => {
  print31(b);
  if (b.vip) {
    const receipt = $('#modal .receipt-print');
    if (receipt)
      receipt.innerHTML = receipt.innerHTML
        .replace(/SINAL DE 10% SOBRE O SERVIÇO:/g, 'PAGAMENTO 100% À ILIANA:')
        .replace(
          /<p><strong>RESTANTE:[\s\S]*?no final do serviço\.<\/p>/,
          '<p>Pagamento 100% à Iliana antes do atendimento.</p>',
        );
  }
};
const detail31 = detail;
detail = (id) => {
  detail31(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (!b) return;
  const config = b.service_config || {};
  if (['professional', 'admin'].includes(S.user.role) && [1, 7].includes(b.category_id)) {
    let q;
    try {
      q =
        b.category_id === 1
          ? window.VQPricing.quote({ ...config, journey_version: undefined }, [], S.user.id)
          : {
              packages: [1, 2, 2, 3][
                ['4-6', '8-10', '12-14', '16-20'].indexOf(config.cornrowCount)
              ],
              curl_packages: (config.extras || []).includes('curls') ? 1 : 0,
            };
    } catch {}
    if (q?.packages)
      $('#modal').insertAdjacentHTML(
        'beforeend',
        `<section class="panel"><h2>Material para preparar</h2><p>${q.packages} pacote(s) de postiço${q.curl_packages ? ' · 1 pacote de cachos soltos' : ''}${config.materialColor ? ' · ' + esc(config.materialColor) : ''}</p><p>${config.material === 'brand' ? 'Material da Viquissil' : 'Material trazido pela cliente'}. A cliente pode ficar com as sobras.</p></section>`,
      );
  }
  if (b.referenceFiles?.length)
    $('#modal').insertAdjacentHTML(
      'beforeend',
      '<section class="panel"><h2>Referências</h2>' +
        b.referenceFiles
          .map(
            (f) =>
              '<p><a target="_blank" rel="noopener" href="' +
              esc(f.url) +
              '">' +
              esc(f.name) +
              '</a></p>',
          )
          .join('') +
        '</section>',
    );
  if (b.vip) {
    const m = $('#modal');
    m.innerHTML = m.innerHTML
      .replace(/Sinal de 10% sobre o serviço:/gi, 'Pagamento integral VIP:')
      .replace(/Sinal de 10%/gi, 'Pagamento integral VIP')
      .replace(/sinal de 10%/g, 'pagamento integral VIP')
      .replace(
        /<p>Restante[^<]*no final do serviço\.<\/p>/g,
        '<p>VIP: 100% pagos à Iliana antes do atendimento.</p>',
      );
  }
};

const freeTravelBanner = () => '<p class="free-travel"><strong>DESLOCAÇÃO GRÁTIS · 0 €</strong></p>';
const travelServices = services;
services = () => (vipMode ? '' : freeTravelBanner()) + travelServices();
const travelCustomize = customize;
customize = () => (vipMode ? '' : freeTravelBanner()) + travelCustomize();
const travelDetail = detail;
detail = (id) => {
  travelDetail(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (b && !b.vip) $('#modal').insertAdjacentHTML('afterbegin', freeTravelBanner());
};
const travelPrint = printRequest;
printRequest = (b) => {
  travelPrint(b);
  if (!b.vip) $('#modal .receipt-print')?.insertAdjacentHTML('afterbegin', freeTravelBanner());
};

// Single-choice cards advance immediately. Text inputs, multiple choices and final submission remain explicit.
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b || !draft || page !== 'customize') return;
    const id = Number(draft.category_id),
      field = b.dataset.config;
    if (field) {
      e.preventDefault();
      e.stopImmediatePropagation();
      draft[field] = b.dataset.value;
      if (field === 'kind') {
        nailQuestionIndex = 0;
        draft.action = 'new';
        draft.shape = false;
        draft.art = 0;
        draft.art3d = 0;
        bookStep = 1;
      } else if (id === 1) {
        if (field === 'thickness') bookStep = 1;
        else if (field === 'length') bookStep = 2;
        else if (field === 'material') {
          if (draft.material === 'brand') {
            delete draft.materialColor;
            bookStep = 3;
          } else bookStep = 4;
        }
      } else if (id === 2) {
        if (field === 'action') {
          nailQuestionIndex = 0;
          bookStep = draft.action === 'remove' ? 4 : 2;
        } else if (field === 'color') bookStep = 4;
      } else if (id === 3) {
        if (field === 'action') bookStep = draft.action === 'remove' ? 4 : 1;
        else if (field === 'volume') bookStep = 2;
      }
      render();
      return;
    }
    if (b.dataset.extra) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const x = b.dataset.extra;
      draft.extras = draft.extras.includes(x)
        ? draft.extras.filter((v) => v !== x)
        : [...draft.extras, x];
      render();
      return;
    }
    if (b.hasAttribute('data-no-extras')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (id === 1) bookStep = 3;
      else {
        serviceStep++;
        if (serviceStep >= specialStages().length) bookStep = 4;
      }
      render();
    }
  },
  true,
);
const autoCustomize = customize;
customize = () => {
  let html = autoCustomize();
  if (!draft) return html;
  const id = Number(draft.category_id);
  if (
    ((id === 1 && [0, 1, 3].includes(bookStep)) ||
      ([2, 3].includes(id) && [0, 1].includes(bookStep))) &&
    (id !== 1 || !(!draft.texture || typeof draft.stretch !== 'boolean'))
  )
    html = html.replace(/<button class="btn primary"[^>]*>Continuar →<\/button>/g, '');
  if (id === 1 && bookStep === 2)
    html = html.replace(
      /<button class="btn primary"[^>]*>Continuar →<\/button>/g,
      '<button class="btn" type="button" data-no-extras>Confirmar extras</button>',
    );
  if (id === 7 && bookStep < 4 && specialStages()[serviceStep]?.[0] === 'cornExtras')
    html = html.replace(
      /<button class="btn primary" data-next-corn-extra>Continuar →<\/button>/g,
      '<button class="btn" type="button" data-no-extras>Confirmar extras</button>',
    );
  return html;
};

let nailQuestionIndex = 0;
function nailQuestions() {
  const gel = String(draft.kind).endsWith('Gel'),
    feet = String(draft.kind).startsWith('feet'),
    qs = [];
  if (gel && !feet)
    qs.push([
      'nailLength',
      'Qual é o comprimento?',
      [
        [0, 'Curto'],
        [1, 'Médio'],
        [2, 'Comprido'],
      ],
    ]);
  if (!gel)
    qs.push([
      'finish',
      'Que acabamento pretende?',
      [
        ['Verniz gel', 'Verniz gel'],
        ['Base gel', 'Base gel'],
      ],
    ]);
  if (gel)
    qs.push([
      'shape',
      'Quer mudar o formato?',
      [
        [false, 'Não'],
        [true, 'Sim', vipMode ? '+33,33 € · 20 min' : 'GRÁTIS · 0 € · 20 min'],
      ],
    ]);
  qs.push(
    [
      'art',
      'Quantas unhas com nail art simples?',
      Array.from({ length: 11 }, (_, i) => [
        i,
        i === 0 ? 'Sem nail art simples' : String(i) + ' unha(s)',
        i ? (vipMode ? euro(Math.round((i * 5 * 10000) / 60)) : 'GRÁTIS · 0 €') : '',
      ]),
    ],
    [
      'art3d',
      'Quantas unhas com nail art elaborada / 3D?',
      Array.from({ length: 11 - Number(draft.art || 0) }, (_, i) => [
        i,
        i === 0 ? 'Sem nail art elaborada' : String(i) + ' unha(s)',
        i ? (vipMode ? euro(Math.round((i * 5 * 10000) / 60)) : 'GRÁTIS · 0 €') : '',
      ]),
    ],
  );
  if (gel || draft.finish === 'Verniz gel')
    qs.push(['color', 'Qual é a cor?', colours.map(([n, c]) => [n, n, c])]);
  return qs;
}
const nailAutoCustomize = customize;
customize = () => {
  if (Number(draft?.category_id) !== 2 || bookStep !== 2 || draft.action === 'remove')
    return nailAutoCustomize();
  const qs = nailQuestions();
  nailQuestionIndex = Math.min(nailQuestionIndex, qs.length - 1);
  const [key, title, values] = qs[nailQuestionIndex];
  return (
    (vipMode ? '' : freeTravelBanner()) +
    head(title, '') +
    `<section class="panel"><div class="compact-techniques">${values.map(([v, l, t]) => `<button type="button" class="guided-option" data-nail-choice="${key}" data-value="${esc(v)}">${key === 'color' ? '<span style="display:block;width:25px;height:25px;border:1px solid #ccc;border-radius:50%;background:' + t + '"></span>' : ''}<strong>${esc(l)}</strong>${t && key !== 'color' ? '<span>' + esc(t) + '</span>' : ''}</button>`).join('')}</div>${summaryQuote()}<button class="btn back-visible" type="button" data-nail-question-back>← Voltar</button></section>`
  );
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.nailChoice) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const key = b.dataset.nailChoice;
      draft[key] = ['nailLength', 'art', 'art3d'].includes(key)
        ? Number(b.dataset.value)
        : key === 'shape'
          ? b.dataset.value === 'true'
          : b.dataset.value;
      nailQuestionIndex++;
      if (nailQuestionIndex >= nailQuestions().length) bookStep = 4;
      render();
    }
    if (b.hasAttribute('data-nail-question-back')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (nailQuestionIndex) nailQuestionIndex--;
      else bookStep = 1;
      render();
    }
  },
  true,
);
const nailStart33 = startSpecialService;
startSpecialService = (id) => {
  nailQuestionIndex = 0;
  nailStart33(id);
};

// The running order shows one total; full itemisation belongs in the final review and receipt.
const vipTravelNotice =
  'O total inclui o serviço, o material escolhido e a taxa fixa de deslocação da Iliana. Dependendo do horário e do local, pode haver despesas adicionais de alojamento, alimentação e bilhetes/passagens, a cargo da cliente. Os valores serão informados e combinados por mensagem pela Iliana antes da confirmação.';
function dateTimeHighlight(b) {
  return `<p class="booking-datetime"><strong>${esc(new Date(b.date + 'T12:00:00').toLocaleDateString('pt-PT'))} · ${esc(b.time)}</strong></p>`;
}
function ilianaBankBlock() {
  const p = S.vip_payment;
  if (!p) return '<p>Contacte a Iliana para confirmar os dados de pagamento.</p>';
  return `<section class="iliana-bank"><h2>Pagamento à Iliana</h2><p>Titular</p><strong class="payment-owner">${esc(p.name)}</strong><p>IBAN</p><strong class="payment-account">${esc(p.iban)}</strong><button class="btn no-print" data-copy-iliana="iban">Copiar IBAN</button><p>MB WAY</p><strong class="payment-account">${esc(p.mbway)}</strong><button class="btn no-print" data-copy-iliana="mbway">Copiar MB WAY</button><button class="btn no-print" data-copy-iliana="name">Copiar nome do titular</button></section>`;
}
const totalOnlyCustomize = customize;
customize = () => {
  let html = totalOnlyCustomize();
  if (bookStep === 5) {
    html = dateTimeHighlight(draft) + html;
    if (vipMode)
      html += `<section class="panel vip-travel-note"><h2>Despesas de deslocação</h2><p>${vipTravelNotice}</p></section>`;
  }
  return html;
};
function vipPreparation34(b, owner) {
  const d = b.service_config || {};
  let html = '';
  if (owner && [1, 7].includes(Number(b.category_id))) {
    try {
      const q =
        Number(b.category_id) === 1
          ? window.VQPricing.quote({ ...d, journey_version: undefined }, [], S.user.id)
          : {
              packages: [1, 2, 2, 3][['4-6', '8-10', '12-14', '16-20'].indexOf(d.cornrowCount)],
              curl_packages: (d.extras || []).includes('curls') ? 1 : 0,
            };
      if (q.packages)
        html += `<section class="panel"><h2>Material para preparar</h2><p>${q.packages} pacote(s) de postiço${q.curl_packages ? ' · 1 pacote de cachos soltos' : ''}${d.materialColor ? ' · ' + esc(d.materialColor) : ''}</p><p>${d.material === 'brand' ? 'Material da Iliana' : 'Material trazido pela cliente'}. A cliente pode ficar com as sobras.</p></section>`;
    } catch {}
  }
  if (b.referenceFiles?.length)
    html +=
      '<section class="panel"><h2>Referências</h2>' +
      b.referenceFiles
        .map(
          (f) =>
            '<p><a target="_blank" rel="noopener" href="' +
            esc(f.url) +
            '">' +
            esc(f.name) +
            '</a></p>',
        )
        .join('') +
      '</section>';
  return html;
}
const regularDetail34 = detail;
detail = (id) => {
  const b = S.bookings.find((b) => b.id === Number(id));
  if (!b) return;
  if (!b.vip) {
    regularDetail34(id);
    $('#modal').insertAdjacentHTML('afterbegin', dateTimeHighlight(b));
    return;
  }
  let lines = [];
  try {
    lines = JSON.parse(b.options);
  } catch {}
  const owner = S.user.role === 'admin',
    pending =
      ['awaiting_payment', 'pending'].includes(b.status) && b.payment_status !== 'confirmed';
  modal(
    `<h1>PEDIDO #${requestRef(b)}</h1>${dateTimeHighlight(b)}<p>${esc(b.client_name || b.vip_name || 'Cliente')} · ${esc(b.client_phone || b.vip_phone || '')}</p><p>${esc(b.city)} · ${esc(b.address || '')}</p>${badge(b.status).replace(/direção/g, 'Iliana')}<section class="signal-highlight"><strong>100% ILIANA: ${euro(b.total)}</strong></section><p>${b.payment_status === 'confirmed' ? 'Pagamento verificado pela Iliana.' : 'Pagamento integral por verificar pela Iliana.'}</p>${ilianaBankBlock()}<section class="panel"><h2>O seu serviço</h2><strong>${esc(b.category || '')}</strong><ul>${lines.map((l) => '<li>' + esc(durationText(l)) + '</li>').join('')}</ul></section>${vipPreparation34(b, owner)}<section class="panel vip-travel-note"><h2>Despesas de deslocação</h2><p>${vipTravelNotice}</p></section><div class="buttons"><button class="btn primary" data-request-print="${b.id}">Imprimir / guardar resumo em PDF</button><button class="btn" data-request-copy="${b.id}">Copiar pedido</button></div>${owner && pending ? `<form id="manual-payment-decision"><input type="hidden" name="id" value="${b.id}"><label class="field">Nota / motivo da recusa<textarea name="note" maxlength="2000"></textarea></label><label class="choice-small"><input name="verified" type="checkbox"> Verifiquei a receção de ${euro(b.total)} na conta da Iliana.</label><p id="payment-decision-error" role="alert" class="form-error"></p><button class="btn primary confirmation-main" name="decision" value="confirm_payment" type="submit">CONFIRMAR PAGAMENTO 100% ILIANA</button><button class="btn" name="decision" value="reject_payment" type="submit">Recusar pedido</button></form>` : ''}${owner && b.status === 'pending' && b.payment_status === 'confirmed' ? `<button class="btn primary" data-vip-confirm="${b.id}">Confirmar horário com Iliana</button>` : ''}${owner && b.status === 'confirmed' ? `<button class="btn" data-vip-complete="${b.id}">Registar conclusão</button>` : ''}${!owner && b.client_id === S.user.id && ['awaiting_payment', 'pending', 'confirmed'].includes(b.status) ? `<button class="btn" data-book-action="reschedule" data-id="${b.id}">Pedir outra data / hora</button>` : ''}${owner ? binButton('bookings', b.id) : ''}`,
  );
  $('#modal').scrollTop = 0;
};
const regularPrint34 = printRequest;
printRequest = (b) => {
  if (!b.vip) {
    regularPrint34(b);
    $('#modal .receipt-print')?.insertAdjacentHTML('afterbegin', dateTimeHighlight(b));
    return;
  }
  let lines = [];
  try {
    lines = JSON.parse(b.options);
  } catch {}
  modal(
    `<div class="receipt-controls"><button type="button" class="btn" data-receipt-close="${b.id}">✕ Voltar ao pedido</button><button class="btn primary" data-print-receipt>Imprimir / guardar em PDF</button></div><article class="receipt-print"><h1>ILIANA</h1><h2>PEDIDO #${requestRef(b)}</h2>${dateTimeHighlight(b)}<p>${esc(b.client_name || b.vip_name || 'Cliente')} · ${esc(b.client_phone || b.vip_phone || '')}</p><p>${esc(b.city)} · ${esc(b.address || '')}</p><section class="signal-highlight"><strong>100% ILIANA: ${euro(b.total)}</strong></section><h3>${esc(b.category || 'Serviço')}</h3><ul>${lines.map((l) => '<li>' + esc(durationText(l)) + '</li>').join('')}</ul>${ilianaBankBlock()}<section class="vip-travel-note"><h2>Despesas de deslocação</h2><p>${vipTravelNotice}</p></section><p>Pagamento: ${b.payment_status === 'confirmed' ? 'verificado pela Iliana' : 'por verificar pela Iliana'}. ${esc((labels[b.status] || b.status).replace(/direção/g, 'Iliana'))}</p><p>Documento informativo. Não é uma fatura fiscal nem um comprovativo de pagamento.</p></article>`,
  );
  $('#modal').classList?.add('receipt-dialog');
  $('#modal').scrollTop = 0;
};
const request34 = requestMessage;
requestMessage = (b) =>
  !b.vip
    ? request34(b)
    : `Olá! Eu sou ${b.client_name || b.vip_name}, do pedido #${requestRef(b)}.\n${b.category}\n${b.date} às ${b.time} · ${b.city}\n100% ILIANA: ${euro(b.total)}\nNúmero: ${b.client_phone || b.vip_phone || ''}\nGostaria de fazer o pagamento integral e enviar o comprovativo para confirmar a marcação com Iliana.\n${vipTravelNotice}`;
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-copy-iliana]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const key = b.dataset.copyIliana,
      value = S.vip_payment?.[key];
    if (!value) return;
    run(async () => {
      let copied = false;
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        const t = document.createElement('textarea');
        t.value = value;
        t.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(t);
        t.focus();
        t.select();
        try {
          copied = document.execCommand('copy');
        } catch {}
        t.remove();
        b.focus();
      }
      if (copied) {
        b.textContent = '✓ Copiado!';
        b.setAttribute('aria-live', 'polite');
        toast('Copiado!');
      } else {
        b.insertAdjacentHTML(
          'afterend',
          '<label class="field">Selecione e copie<input class="payment-manual-copy" value="' +
            esc(value) +
            '" readonly></label>',
        );
        const input = b.nextElementSibling.querySelector('input');
        input.focus();
        input.select();
        toast('Selecione o dado para copiar.');
      }
    });
  },
  true,
);

window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.reportAccount) {
      marketingAccount = b.dataset.reportAccount;
      render();
    }
    if (b.hasAttribute('data-report-back')) {
      marketingAccount = '';
      render();
    }
  },
  true,
);
function teamWelcomeCard(w) {
  return `<article class="team-welcome-card"><div class="team-welcome-brand">VIQUISSIL<span>✳</span></div><p class="team-welcome-kicker">A NOSSA REDE ACABA DE CRESCER</p><h1>Parabéns!</h1><p class="team-welcome-intro">Bem-vinda à Rede Viquissil.</p>${w.photo ? `<img class="team-welcome-photo" src="${esc(w.photo)}" alt="Fotografia de ${esc(w.name)}">` : '<div class="team-welcome-photo team-welcome-initial">' + esc(w.name.slice(0, 1)) + '</div>'}<h2>${esc(w.name)}</h2><p class="team-welcome-id">PROFISSIONAL #P-${String(w.professional_id).padStart(4, '0')}</p><div class="team-welcome-skills">${w.skills.map((s) => '<span>' + esc(s) + '</span>').join('')}</div><p class="team-welcome-message">O teu talento faz parte deste movimento.</p><div class="team-welcome-rule"></div><p class="team-welcome-footer">NÃO ESPERAMOS QUE VENHAM ATÉ NÓS.<br><strong>NÓS VAMOS ATÉ SI.</strong></p><p class="team-welcome-site">viquissil.eu</p></article>`;
}
const closeBeforeWelcome = close;
close = () => {
  closeBeforeWelcome();
  $('#modal').classList?.remove('team-welcome-dialog');
};
let teamWelcomeShowing = '';
const renderBeforeWelcome = render;
render = () => {
  renderBeforeWelcome();
  const w = S?.team_welcome;
  if (w && teamWelcomeShowing !== w.id) {
    teamWelcomeShowing = w.id;
    modal(
      teamWelcomeCard(w) +
        '<div class="team-welcome-actions"><button class="btn primary" data-welcome-continue>Entrar no meu painel →</button></div>',
    );
    $('#modal').classList.add('team-welcome-dialog');
    $('#modal').scrollTop = 0;
  }
};
window.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('[data-welcome-continue]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      await api('professional-welcome/seen', 'POST', { id: S.team_welcome.id });
      delete S.team_welcome;
      close();
      $('#modal').classList?.remove('team-welcome-dialog');
    });
  },
  true,
);
function receivedStamp(r) {
  const value = r.created || r.submitted_at;
  if (!value || !Number.isFinite(Date.parse(value)))
    return '<p class="submission-stamp">Envio: data não registada</p>';
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000)),
    elapsed =
      minutes < 60
        ? minutes + ' min'
        : minutes < 1440
          ? Math.floor(minutes / 60) + 'h ' + (minutes % 60) + ' min'
          : Math.floor(minutes / 1440) + ' dia(s)';
  const waiting = [
    'awaiting_payment',
    'pending',
    'Em análise',
    'Recebida',
    'Recebido',
    'Aceite · aguarda turma',
  ].includes(r.status);
  return `<p class="submission-stamp">Enviado: ${esc(new Date(value).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'medium' }))}${waiting ? ' · À espera há ' + elapsed : ''}</p>`;
}
function specificLocation(r) {
  return r.municipality ? `<p class="specific-location">${esc(r.municipality)}</p>` : '';
}
function locationFields(r = {}) {
  return `<label class="field">Município *<select name="municipality" required><option value="">Escolha o município</option>${Object.entries(
    VQMunicipalities,
  )
    .map(
      ([district, names]) =>
        `<optgroup label="Distrito de ${esc(district)}">${names.map((name) => `<option value="${esc(name)}" ${r.municipality === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}</optgroup>`,
    )
    .join('')}</select></label>`;
}
const geoWizard = wizardSteps;
wizardSteps = () => {
  const steps = geoWizard();
  const i = steps.indexOf('city');
  if (i >= 0) steps.splice(i + 1, 0, 'municipality');
  return steps;
};
const geoValidate = validateGuidedStep;
validateGuidedStep = () => {
  const key = wizardSteps()[guided.step];
  if (key === 'municipality') {
    if (!Object.values(VQMunicipalities).flat().includes(guided.data.municipality))
      throw Error('Escolha o seu município.');
    return;
  }
  return geoValidate();
};
const geoShow = showGuided;
showGuided = () => {
  if (wizardSteps()[guided.step] !== 'municipality') return geoShow();
  $('#app').innerHTML =
    `<main class="guided-shell"><button type="button" class="btn back-visible" data-guided-back>← Voltar</button><p>Passo ${guided.step + 1} de ${wizardSteps().length}</p><h1>Qual é o seu município?</h1><form id="guided-form">${locationFields(guided.data)}<p id="guided-error" role="alert" class="form-error"></p><button class="btn primary" type="submit">Continuar →</button></form></main>`;
};
const geoProfile = profile;
profile = () =>
  geoProfile().replace(
    '<p>' + esc(S.user.email || '') + '</p>',
    locationFields(S.user) + '<p>' + esc(S.user.email || '') + '</p>',
  );
const geoCustomize = customize;
customize = () => {
  const html = geoCustomize();
  if (bookStep !== 4) return html;
  return html.replace(
    '<div id="live-slot-options"',
    locationFields({
      municipality: draft.municipality ?? S.user.municipality,
      locality: draft.locality ?? S.user.locality,
    }) + '<div id="live-slot-options"',
  );
};
for (const event of ['input', 'change'])
  window.addEventListener(
    event,
    (e) => {
      if (draft && page === 'customize' && e.target.name === 'municipality')
        draft.municipality = e.target.value;
    },
    true,
  );
const geoApi = api;
api = async (path, method = 'GET', data) => {
  if (
    method !== 'GET' &&
    [
      'register',
      'profile',
      'professional-application',
      'workshops',
      'bookings',
      'vip/bookings',
      'service-quotes',
    ].includes(path)
  ) {
    const r = ['bookings', 'vip/bookings', 'service-quotes'].includes(path)
      ? draft
      : guided?.data || S?.user || {};
    data = { ...data, municipality: data?.municipality ?? r?.municipality ?? '', locality: '' };
    data.location_version = 2;
  }
  return geoApi(path, method, data);
};
const receivedDetail = detail;
detail = (id) => {
  receivedDetail(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (b) $('#modal').insertAdjacentHTML('afterbegin', receivedStamp(b) + specificLocation(b));
};
const geoPersonal = personalDashboard;
personalDashboard = () => {
  const html = geoPersonal();
  return S?.professional?.active && !html.includes('data-workshop-start')
    ? '<section class="panel"><button class="btn primary" data-workshop-start>Eu quero fazer o workshop</button><p>Inscrições na oferta até 10 de novembro, inclusive. Uma técnica por pessoa.</p></section>' +
        html
    : html;
};
const geoRender = render;
render = () => {
  geoRender();
  if (
    S?.professional?.active &&
    ['dashboard', 'requests', 'mentoring'].includes(page) &&
    !document.querySelector('[data-workshop-start]')
  )
    $('#app').insertAdjacentHTML(
      'beforeend',
      '<section class="panel"><button class="btn primary" data-workshop-start>Eu quero fazer o workshop</button><p>Oferta para inscrições até 10 de novembro, inclusive. Uma técnica por pessoa.</p></section>',
    );
};
const CALL_REVIEW = 'Portefólio aprovado · agendar videochamada',
  CALL_SCHEDULED = 'Videochamada marcada',
  CALL_FINISHED = 'Videochamada concluída · aguarda aprovação';
const hasExperience38 = (a) =>
  /experi|conhec/i.test(a.experience || a.level || '') &&
  !/^Sem/i.test(a.experience || a.level || '');
function interviewApplication38(a) {
  const r = (S.interviews || [])
    .filter((r) => r.application_id === a.id && r.status !== 'cancelled')
    .at(-1);
  return `<div class="call-application"><p><strong>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</strong></p>${r ? '<p>' + esc(date(r.date)) + ' às <strong>' + esc(r.time) + '</strong> · 30 min · WhatsApp</p>' : ''}${S.user.role === 'admin' && r?.status === 'booked' ? `<button class="btn" data-call-complete="${esc(r.id)}">Registar videochamada realizada</button><button class="btn" data-call-cancel="${esc(r.id)}">Cancelar horário</button>` : ''}${a.interview_completed_at ? `<button class="btn primary" data-application-id="${a.id}" data-application-status="Integrada">Aprovar acesso profissional</button>` : ''}</div>`;
}
peopleDecisions = () => {
  const apps = (S.applications || []).filter((a) =>
    [
      'Em análise',
      'Workshop recomendado',
      'Aguarda workshop online curto',
      CALL_REVIEW,
      CALL_SCHEDULED,
      CALL_FINISHED,
    ].includes(a.status),
  );
  return (
    apps
      .map(
        (a) =>
          `<article class="decision-row"><div><strong>${esc(a.name)}</strong>${receivedStamp(a)}<p>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</p>${techniqueInfo(a)}</div><div class="buttons">${hasExperience38(a) ? (!a.interview_required ? `<button class="btn primary" data-review-portfolio="${a.id}">Aprovar portefólio · videochamada</button>` : interviewApplication38(a)) : `<button class="btn primary" data-person-decision="Integrada" data-person-id="${a.id}">Aceitar</button>`}<button class="btn" data-person-decision="Recusada" data-person-id="${a.id}">Recusar</button><button class="btn" data-page="recruitment">Ver candidatura</button></div></article>`,
      )
      .join('') || '<p>Sem pessoas por analisar.</p>'
  );
};
let callDate38 = '',
  callSlots38 = [],
  callBusy38 = false,
  callError38 = '',
  callRequest38 = 0,
  callChanging38 = false;
function callDateChoices38() {
  const days = [];
  let n = new Date(todayLocal() + 'T12:00:00');
  while (days.length < 10) {
    if (![0, 6].includes(n.getDay())) {
      const v =
        n.getFullYear() +
        '-' +
        String(n.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(n.getDate()).padStart(2, '0');
      days.push([
        v,
        n.toLocaleDateString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit' }),
      ]);
    }
    n.setDate(n.getDate() + 1);
  }
  return days;
}
function interviewCandidate38() {
  const r = S.interview;
  let html =
    head(
      'Vamos conversar.',
      'Portefólio aprovado. O acesso profissional aguarda a videochamada e a decisão final da direção.',
    ) +
    `<section class="panel"><h2>Videochamada com Iliana</h2><p class="notice"><strong>Portefólio aprovado.</strong> Ainda sem acesso aos dados das clientes.</p><p><strong>WhatsApp · 30 minutos · hora de Lisboa</strong></p><p>De segunda a sexta, das 17h às 21h. Último início às 20h30.</p><p>A chamada será feita para o seu telemóvel: <strong>${esc(S.user.phone || 'Atualize o seu perfil')}</strong>.</p>`;
  if (r?.status === 'completed')
    return (
      html +
      '<p class="notice"><strong>Videochamada concluída.</strong> Aguarde a aprovação final da direção.</p></section>'
    );
  if (r?.status === 'booked') {
    html += `<p class="call-confirmed"><strong>Marcada: ${esc(new Date(r.date + 'T12:00').toLocaleDateString('pt-PT'))} às ${esc(r.time)}</strong><br>Compromisso de 30 minutos confirmado.</p><button class="btn" data-call-change>Alterar horário</button><button class="btn" data-call-cancel="${esc(r.id)}">Cancelar horário</button>`;
    if (!callChanging38) return html + '</section>';
  }
  html += `<h3>Escolha o dia</h3><div class="call-days">${callDateChoices38()
    .map(
      ([v, l]) =>
        `<button type="button" class="guided-option ${callDate38 === v ? 'selected' : ''}" data-call-date="${v}">${esc(l)}</button>`,
    )
    .join(
      '',
    )}</div><label class="field">Outra data (segunda a sexta)<input type="date" data-call-date-input min="${todayLocal()}" value="${esc(callDate38)}"></label>${callBusy38 ? '<p role="status">A consultar a agenda…</p>' : ''}<p class="form-error" role="alert">${esc(callError38)}</p>`;
  if (callDate38 && callSlots38.length && !callBusy38)
    html += `<form id="call-book-form"><h3>Escolha a hora</h3><p class="tiny">Branco: disponível. Cinzento com cadeado: indisponível.</p><div class="call-times">${callSlots38.map((s) => `<label class="call-slot ${s.available ? '' : 'unavailable'}"><input type="radio" name="time" value="${s.time}" required ${s.available ? '' : 'disabled'}><strong>${s.time}</strong>${s.available ? '' : '<span>🔒 ' + esc(s.reason || 'Ocupado') + '</span>'}</label>`).join('')}</div><label class="choice-small"><input type="checkbox" name="commitment" required> Responsabilizo-me e comprometo-me a reservar estes 30 minutos para a videochamada pelo WhatsApp. Estarei disponível no horário escolhido.</label><p role="alert" class="form-error"></p><button class="btn primary confirmation-main" type="submit">Confirmar videochamada</button></form>`;
  return (
    html +
    '</section><button class="btn back-visible" data-return-panel>← Voltar ao painel principal</button><button class="btn" data-page="profile">Atualizar telemóvel</button>'
  );
}
async function loadCalls38(value) {
  const rev = ++callRequest38;
  callDate38 = value;
  callSlots38 = [];
  callError38 = '';
  callBusy38 = true;
  render();
  try {
    const r = await api('interviews/slots', 'POST', { date: value });
    if (rev === callRequest38) callSlots38 = r.slots;
  } catch (err) {
    if (rev === callRequest38) callError38 = err.message;
  } finally {
    if (rev === callRequest38) {
      callBusy38 = false;
      render();
    }
  }
}
const renderBeforeCalls38 = render;
render = () => {
  if (
    S?.professional_pending &&
    S.interview_eligible &&
    !['profile', 'materials', 'workshops'].includes(page)
  ) {
    $('#app').innerHTML = shell(interviewCandidate38()).replace(
      /Dados guardados na Viquissil · pagamento (por Instagram|seguro com Stripe)/,
      'Videochamada pelo WhatsApp · acesso profissional sujeito à aprovação final',
    );
    return;
  }
  renderBeforeCalls38();
};
const dashBeforeCalls38 = dashboard;
dashboard = () => dashBeforeCalls38();
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.callDate) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(() => loadCalls38(b.dataset.callDate));
    }
    if (b.hasAttribute('data-call-change')) {
      callChanging38 = true;
      render();
    }
    const action = b.dataset.reviewPortfolio
      ? 'review'
      : b.dataset.callComplete
        ? 'complete'
        : b.dataset.callCancel
          ? 'cancel'
          : '';
    if (action) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api(
          'interviews/' + action,
          'POST',
          action === 'review'
            ? { application_id: Number(b.dataset.reviewPortfolio) }
            : { id: b.dataset.callComplete || b.dataset.callCancel },
        );
        callChanging38 = false;
        callDate38 = '';
        callSlots38 = [];
        await refresh();
        toast(
          action === 'review'
            ? 'Portefólio aprovado. A candidata já pode marcar a videochamada. O acesso profissional continua bloqueado.'
            : action === 'complete'
              ? 'Videochamada registada. Pode agora decidir a aprovação profissional.'
              : 'Horário cancelado e libertado.',
        );
      });
    }
  },
  true,
);
window.addEventListener(
  'change',
  (e) => {
    if (e.target.hasAttribute('data-call-date-input')) run(() => loadCalls38(e.target.value));
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.id !== 'call-book-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = new FormData(f);
    run(async () => {
      const button = f.querySelector('[type=submit]'),
        out = f.querySelector('[role=alert]');
      try {
        button.disabled = true;
        await api('interviews/book', 'POST', {
          date: callDate38,
          time: d.get('time'),
          commitment: d.has('commitment'),
        });
        callChanging38 = false;
        callDate38 = '';
        callSlots38 = [];
        await refresh();
        toast('Videochamada marcada. Estes 30 minutos ficam reservados para si.');
      } catch (err) {
        out.textContent = err.message;
        button.disabled = false;
      }
    });
  },
  true,
);
// Employment and independent weekly time ranges.
const employment39 = [
  'Full-time',
  'Part-time',
  'Trabalhador independente',
  'Trabalho ocasional / por contrato',
  'Trabalho sazonal',
  'Reformado/a',
  'Desempregado/a',
  'Estudante',
  'Doméstico/a',
  'Prefiro não indicar',
];
const weekdays39 = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
function employmentField39(value = '') {
  return `<label class="field">Situação profissional *<select name="employment_status" required><option value="">Escolha</option>${employment39.map((v) => `<option ${v === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
}
function weeklyEditor39(periods = []) {
  return `<div class="weekly-editor"><p class="tiny">Hora de Lisboa. Escolha os dias e indique os seus horários.</p>${[
    1, 2, 3, 4, 5, 6, 0,
  ]
    .map((day) => {
      const rows = periods.filter((p) => p.day === day);
      return `<section class="weekly-day" data-week-day="${day}"><label class="weekly-toggle"><input type="checkbox" data-week-enabled ${rows.length ? 'checked' : ''}><strong>${weekdays39[day]}</strong></label><div class="weekly-ranges" ${rows.length ? '' : 'hidden'}>${(rows.length ? rows : [{ start: '08:00', end: '12:00' }]).map((p) => weeklyRange39(p)).join('')}<button type="button" class="btn weekly-add" data-week-add>+ Adicionar período</button></div></section>`;
    })
    .join('')}</div>`;
}
function weeklyRange39(p) {
  return `<div class="weekly-range"><label>Das<input type="time" data-week-start aria-label="Hora de início" value="${esc(p.start)}"></label><label>Até às<input type="time" data-week-end aria-label="Hora de fim" value="${esc(p.end === '24:00' ? '23:59' : p.end)}"></label><button type="button" class="weekly-remove" data-week-remove aria-label="Remover este período">×</button></div>`;
}
function readWeekly39(root) {
  return [...root.querySelectorAll('[data-week-day]')].flatMap((day) =>
    day.querySelector('[data-week-enabled]').checked
      ? [...day.querySelectorAll('.weekly-range')].map((r) => ({
          day: Number(day.dataset.weekDay),
          start: r.querySelector('[data-week-start]').value,
          end: r.querySelector('[data-week-end]').value,
        }))
      : [],
  );
}
function validateWeekly39(rows) {
  if (!rows.length) throw Error('Escolha pelo menos um dia e indique o horário.');
  const sorted = [...rows].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (!r.start || !r.end || r.start >= r.end)
      throw Error(weekdays39[r.day] + ': a hora de fim deve ser posterior à hora de início.');
    if (i && r.day === sorted[i - 1].day && r.start < sorted[i - 1].end)
      throw Error(weekdays39[r.day] + ': os períodos não podem sobrepor-se.');
  }
  return rows;
}
function weeklySummary39(rows = []) {
  return [1, 2, 3, 4, 5, 6, 0]
    .map((day) => {
      const ranges = rows.filter((p) => p.day === day);
      return ranges.length
        ? `${weekdays39[day]}: ${ranges.map((r) => r.start + '–' + r.end).join(' / ')}`
        : '';
    })
    .filter(Boolean)
    .map((s) => esc(s))
    .join('<br>');
}
const workStart39 = startGuided;
startGuided = (kind, data = {}) =>
  workStart39(kind, {
    employment_status: S?.user?.employment_status || '',
    weekly_availability: S?.professional?.schedule?.periods || [],
    ...data,
  });
const workSteps39 = wizardSteps;
wizardSteps = () => {
  const s = workSteps39();
  s.splice(s.indexOf('age') + 1, 0, 'employment_status');
  if (guided.kind === 'professional') s.splice(s.indexOf('skills') + 1, 0, 'weekly_availability');
  return s;
};
const workCollect39 = collectGuided;
collectGuided = (f) => {
  workCollect39(f);
  if (guided && f?.querySelector('.weekly-editor'))
    guided.data.weekly_availability = readWeekly39(f);
};
const workValidate39 = validateGuidedStep;
validateGuidedStep = () => {
  const key = wizardSteps()[guided.step];
  if (key === 'employment_status') {
    if (!employment39.includes(guided.data.employment_status))
      throw Error('Escolha a sua situação profissional.');
    return;
  }
  if (key === 'weekly_availability') {
    validateWeekly39(guided.data.weekly_availability || []);
    return;
  }
  workValidate39();
};
const workShow39 = showGuided;
showGuided = () => {
  workShow39();
  const key = wizardSteps()[guided.step],
    f = $('#guided-form');
  if (!f) return;
  if (key === 'employment_status' || key === 'weekly_availability') {
    document.querySelector('.guided-shell h1').textContent =
      key === 'employment_status'
        ? 'Qual é a sua situação profissional? *'
        : 'Quando pode atender clientes? *';
    f.innerHTML =
      (key === 'employment_status'
        ? guidedChoices(
            'employment_status',
            employment39.map((v) => [v, v]),
          )
        : weeklyEditor39(guided.data.weekly_availability || [])) +
      '<p id="guided-error" class="form-error" role="alert"></p>' +
      (key === 'weekly_availability'
        ? '<button class="btn primary" type="submit">Confirmar horários →</button>'
        : '');
  }
  if (key === 'review') {
    f.querySelector('.guided-review')?.insertAdjacentHTML(
      'beforeend',
      `<p><strong>Situação profissional:</strong> ${esc(guided.data.employment_status || 'Por indicar')}</p>${guided.kind === 'professional' ? '<p><strong>Disponibilidade:</strong><br>' + weeklySummary39(guided.data.weekly_availability) + '</p>' : ''}`,
    );
  }
};
const workApi39 = api;
api = async (path, method = 'GET', data) => {
  if (
    method !== 'GET' &&
    ['register', 'professional-application', 'workshops'].includes(path) &&
    guided
  ) {
    data = {
      ...data,
      employment_status: guided.data.employment_status,
      work_profile_version: 1,
      ...(guided.kind === 'professional'
        ? { weekly_availability: guided.data.weekly_availability }
        : {}),
    };
  }
  return workApi39(path, method, data);
};
const workProfile39 = profile;
profile = () =>
  workProfile39().replace(
    '<p>' + esc(S.user.email || '') + '</p>',
    employmentField39(S.user.employment_status) + '<p>' + esc(S.user.email || '') + '</p>',
  );
availability = () => {
  const p = S.professional,
    a = p.schedule || {
      instant: true,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      start: '08:00',
      end: '20:00',
      daysOff: [],
      fallbackMinutes: 120,
    };
  const periods = a.periods || a.weekdays.map((day) => ({ day, start: a.start, end: a.end }));
  return (
    head('A minha disponibilidade', '') +
    `<section class="panel"><form id="weekly-agenda-form"><label class="choice-small"><input name="available" type="checkbox" ${p.available ? 'checked' : ''}> Disponível para novos pedidos</label><h2>Zonas de atendimento</h2><p>Lisboa e Margem Sul. Podes aceitar ou recusar cada pedido.</p><input type="hidden" name="zones" value="Lisboa"><input type="hidden" name="zones" value="Margem Sul"><h2>Horários por dia *</h2>${weeklyEditor39(periods)}<label class="choice-small"><input name="instant" type="checkbox" ${a.instant ? 'checked' : ''}> Permitir confirmação automática após verificação do sinal</label><label class="field">Dias de ausência (opcional, AAAA-MM-DD separados por vírgulas)<textarea name="daysOff">${esc((a.daysOff || []).join(', '))}</textarea></label><p class="tiny">${S.daily_limit || 1} cliente por dia. Só aparecem vagas dentro dos horários indicados.</p><p class="form-error" role="alert"></p><button class="btn primary" type="submit">Guardar disponibilidade</button></form></section>`
  );
};
window.addEventListener(
  'change',
  (e) => {
    if (!e.target.matches('[data-week-enabled]')) return;
    const day = e.target.closest('[data-week-day]');
    day.querySelector('.weekly-ranges').hidden = !e.target.checked;
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-week-add],[data-week-remove]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const day = b.closest('[data-week-day]');
    if (b.hasAttribute('data-week-add')) {
      if (day.querySelectorAll('.weekly-range').length >= 4) {
        toast('Máximo de quatro períodos por dia.');
        return;
      }
      b.insertAdjacentHTML('beforebegin', weeklyRange39({ start: '14:00', end: '18:00' }));
    } else {
      b.closest('.weekly-range').remove();
      if (!day.querySelector('.weekly-range')) {
        day.querySelector('[data-week-enabled]').checked = false;
        day.querySelector('.weekly-ranges').hidden = true;
        day
          .querySelector('.weekly-add')
          .insertAdjacentHTML('beforebegin', weeklyRange39({ start: '08:00', end: '12:00' }));
      }
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.id !== 'weekly-agenda-form') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const out = f.querySelector('[role=alert]'),
        b = f.querySelector('[type=submit]');
      try {
        const periods = validateWeekly39(readWeekly39(f)),
          fd = new FormData(f);
        b.disabled = true;
        await api('availability', 'PATCH', {
          available: fd.has('available'),
          zones: fd.getAll('zones'),
          schedule: {
            periods,
            instant: fd.has('instant'),
            daysOff: String(fd.get('daysOff') || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            fallbackMinutes: S.professional.schedule?.fallbackMinutes ?? 120,
          },
        });
        await refresh();
        toast('Disponibilidade guardada.');
      } catch (err) {
        out.textContent = err.message;
      } finally {
        b.disabled = false;
      }
    });
  },
  true,
);

// In-person assessment is separate from access approval.
const TEST_INVITED40 = 'Teste presencial · escolher data',
  TEST_BOOKED40 = 'Teste presencial marcado',
  TEST_DONE40 = 'Teste presencial avaliado';
function practicalApplication40(a) {
  const r = (S.practical_tests || [])
    .filter((r) => r.application_id === a.id && r.status !== 'cancelled')
    .at(-1);
  return `<div class="practical-decision"><strong>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</strong>${r ? `<p><strong>${esc(date(r.date))} · ${esc(r.time)}</strong></p>` : ''}${a.practical_feedback ? '<p>' + esc(a.practical_feedback) + '</p>' : ''}${S.user.role === 'admin' && r?.status === 'booked' ? `<button class="btn primary" data-test-evaluate="${esc(r.id)}">Avaliar teste presencial</button><button class="btn" data-test-cancel="${esc(r.id)}">Cancelar teste</button>` : ''}${a.practical_passed_at ? `<button class="btn primary" data-application-id="${a.id}" data-application-status="Integrada">Aprovar acesso profissional</button>` : ''}</div>`;
}
const interviewApp40 = interviewApplication38;
interviewApplication38 = (a) =>
  a.practical_required ? practicalApplication40(a) : interviewApp40(a);
const recruitment40 = recruitment;
recruitment = () => {
  let html = recruitment40();
  for (const a of S.applications || []) {
    const title = `<h3>${esc(a.name)} · ${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</h3>`;
    if (!html.includes(title)) continue;
    const row =
      title +
      (hasExperience38(a) && a.status !== 'Integrada' && !a.practical_required
        ? `<button class="btn" data-test-recommend="${a.id}">Recomendar teste presencial</button>`
        : '');
    html = html.replace(title, row);
  }
  return html;
};
peopleDecisions = () => {
  const apps = (S.applications || []).filter((a) =>
    [
      'Em análise',
      'Workshop recomendado',
      'Aguarda workshop online curto',
      CALL_REVIEW,
      CALL_SCHEDULED,
      CALL_FINISHED,
      TEST_INVITED40,
      TEST_BOOKED40,
      TEST_DONE40,
    ].includes(a.status),
  );
  return (
    apps
      .map(
        (a) =>
          `<article class="decision-row"><div><strong>${esc(a.name)}</strong>${receivedStamp(a)}<p>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</p>${techniqueInfo(a)}</div><div class="buttons">${a.practical_required ? practicalApplication40(a) : hasExperience38(a) ? (!a.interview_required ? `<button class="btn primary" data-review-portfolio="${a.id}">Aprovar portefólio · videochamada</button><button class="btn" data-test-recommend="${a.id}">Teste presencial</button><button class="btn" data-application-id="${a.id}" data-application-status="Workshop recomendado">Recomendar workshop presencial</button>` : interviewApplication38(a)) : `<button class="btn primary" data-person-decision="Integrada" data-person-id="${a.id}">Aceitar</button>`}<button class="btn" data-person-decision="Recusada" data-person-id="${a.id}">Recusar</button><button class="btn" data-page="recruitment">Ver candidatura</button></div></article>`,
      )
      .join('') || '<p>Sem pessoas por analisar.</p>'
  );
};
let testDate40 = '',
  testSlot40 = null,
  testLoading40 = false,
  testError40 = '',
  testRevision40 = 0,
  testChanging40 = false;
function practicalCandidate40() {
  const r = S.practical;
  let html =
    head('Teste presencial', '') +
    `<section class="panel"><h2>Vamos conhecer o seu trabalho de perto</h2>${techniqueInfo({ techniques: S.selected_techniques })}${attendanceBlock()}<p>${esc(S.practical_info)}</p>${S.practical_note ? '<p><strong>Nota da direção:</strong> ' + esc(S.practical_note) + '</p>' : ''}<p><strong>Presenciais apenas ao sábado e domingo: início às 08h</strong></p><p>Até 5 candidatas a teste por dia. Estas vagas são independentes das 5 vagas de workshop, que pode decorrer em simultâneo.</p><p>Combine a modelo com a direção. Horas de Lisboa.</p>${r?.status === 'booked' && ![0, 6].includes(new Date(r.date + 'T12:00Z').getUTCDay()) ? '<p class="notice">Esta marcação precisa de ser alterada para sábado ou domingo. Escolha uma nova data.</p>' : ''}`;
  if (r?.status === 'evaluated') {
    html += `<p class="notice"><strong>${r.result === 'passed' ? 'Teste aprovado. Aguarde a decisão final da direção.' : r.result === 'workshop' ? 'Workshop presencial recomendado.' : 'Escolha uma nova data para repetir o teste.'}</strong></p><p>${esc(r.note)}</p>`;
    if (r.result !== 'repeat')
      return (
        html +
        '</section><button class="btn back-visible" data-return-panel>← Voltar ao painel principal</button>'
      );
  }
  if (r?.status === 'booked') {
    html += `<p class="notice"><strong>Marcado: ${esc(date(r.date))} · ${esc(r.time)}</strong></p><button class="btn" data-test-change>Alterar data</button><button class="btn" data-test-cancel="${esc(r.id)}">Cancelar teste</button>`;
    if (!testChanging40)
      return (
        html +
        '</section><button class="btn back-visible" data-return-panel>← Voltar ao painel principal</button>'
      );
  }
  html += `<label class="field">Data do teste *<input type="date" data-test-date min="${todayLocal()}" value="${esc(testDate40)}"></label>${testLoading40 ? '<p role="status">A consultar a agenda…</p>' : ''}<p role="alert" class="form-error">${esc(testError40)}</p>`;
  if (testSlot40 && !testLoading40)
    html += `<form id="practical-book-form"><div class="notice ${testSlot40.available ? '' : 'locked'}"><strong>Início às ${esc(testSlot40.time)}</strong><br>${testSlot40.available ? 'Disponível · ' + testSlot40.remaining + ' de 5 vagas' : '🔒 ' + esc(testSlot40.reason || 'Indisponível') + ' · escolha outro dia'}</div>${testSlot40.available ? '<label class="choice-small"><input type="checkbox" name="commitment" required> Comprometo-me a estar presente no teste presencial à hora indicada.</label><button class="btn primary" type="submit">Confirmar teste presencial</button>' : ''}<p role="alert" class="form-error"></p></form>`;
  return (
    html +
    '</section><button class="btn back-visible" data-return-panel>← Voltar ao painel principal</button>'
  );
}
const practicalRender40 = render;
render = () => {
  if (
    S?.professional_pending &&
    S.practical_eligible &&
    !['profile', 'materials', 'workshops'].includes(page)
  ) {
    $('#app').innerHTML = shell(practicalCandidate40());
    return;
  }
  practicalRender40();
};
const practicalDashboard40 = dashboard;
dashboard = () => practicalDashboard40();
window.addEventListener(
  'change',
  (e) => {
    if (!e.target.hasAttribute('data-test-date')) return;
    const value = e.target.value,
      rev = ++testRevision40;
    testDate40 = value;
    testSlot40 = null;
    testError40 = '';
    testLoading40 = true;
    render();
    run(async () => {
      try {
        const slot = await api('practical/slot', 'POST', { date: value });
        if (rev === testRevision40) testSlot40 = slot;
      } catch (err) {
        if (rev === testRevision40) testError40 = err.message;
      } finally {
        if (rev === testRevision40) {
          testLoading40 = false;
          render();
        }
      }
    });
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-test-change')) {
      testChanging40 = true;
      render();
      return;
    }
    if (b.dataset.testEvaluate) {
      e.preventDefault();
      e.stopImmediatePropagation();
      modal(
        `<h2>Avaliar teste presencial</h2><form id="practical-evaluate-form" data-id="${esc(b.dataset.testEvaluate)}"><label class="field">Resultado *<select name="result" required><option value="">Escolha</option><option value="passed">Aprovado · aguarda aprovação de acesso</option><option value="workshop">Recomendar workshop presencial</option><option value="repeat">Repetir teste</option></select></label><label class="field">Avaliação e dicas *<textarea name="note" required maxlength="2000"></textarea></label><p class="form-error" role="alert"></p><button class="btn primary" type="submit">Guardar avaliação</button><button class="btn" type="button" data-action="close">Voltar</button></form>`,
      );
      return;
    }
    const action = b.dataset.testRecommend ? 'recommend' : b.dataset.testCancel ? 'cancel' : '';
    if (!action) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      await api(
        'practical/' + action,
        'POST',
        action === 'recommend'
          ? {
              application_id: Number(b.dataset.testRecommend),
              note: b.closest('article')?.querySelector('[data-decision-note]')?.value || '',
            }
          : { id: b.dataset.testCancel },
      );
      testDate40 = '';
      testSlot40 = null;
      testChanging40 = false;
      await refresh();
      toast(
        action === 'recommend'
          ? 'Teste recomendado. A candidata pode escolher a data no painel.'
          : 'Teste cancelado.',
      );
    });
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (!['practical-book-form', 'practical-evaluate-form'].includes(f.id)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = new FormData(f);
    run(async () => {
      const b = f.querySelector('[type=submit]'),
        out = f.querySelector('[role=alert]');
      try {
        b.disabled = true;
        if (f.id === 'practical-book-form')
          await api('practical/book', 'POST', {
            date: testDate40,
            commitment: d.has('commitment'),
          });
        else
          await api('practical/evaluate', 'POST', {
            id: f.dataset.id,
            result: d.get('result'),
            note: d.get('note'),
          });
        testDate40 = '';
        testSlot40 = null;
        testChanging40 = false;
        close();
        await refresh();
        toast(
          f.id === 'practical-book-form'
            ? 'Teste presencial marcado.'
            : 'Avaliação guardada. O acesso profissional exige aprovação final.',
        );
      } catch (err) {
        out.textContent = err.message;
        b.disabled = false;
      }
    });
  },
  true,
);
const blockedLashes40 =
  '<button type="button" class="guided-option locked" disabled aria-label="Workshop de cílios bloqueado"><strong>Cílios</strong><small>🔒 Workshop indisponível. Com experiência? Candidate-se à equipa e envie o portefólio para análise ou teste presencial.</small></button>';
const testShow40 = showGuided;
showGuided = () => {
  testShow40();
  if (wizardSteps()[guided.step] === 'course')
    document.querySelector('.compact-techniques')?.insertAdjacentHTML('beforeend', blockedLashes40);
};
const techniqueCards40 = techniqueCards;
techniqueCards = (selected = '', publicLinks = false) =>
  techniqueCards40(selected, publicLinks).replace('</div>', blockedLashes40 + '</div>');
const testPublic40 = publicWorkshops;
publicWorkshops = () => {
  testPublic40();
  document.querySelector('.compact-techniques')?.insertAdjacentHTML('beforeend', blockedLashes40);
};

// Navigation and planning for the direction and accepted participants.
function techniqueInfo(a = {}) {
  let values = a.techniques || a.skills || [];
  if (typeof values === 'string') {
    try {
      values = JSON.parse(values);
    } catch {
      values = [values];
    }
  }
  return `<p class="chosen-technique"><strong>Técnica${values.length > 1 ? 's' : ''} escolhida${values.length > 1 ? 's' : ''}:</strong> ${values.length ? values.map(esc).join(' · ') : 'Por indicar'}</p>`;
}
function attendanceBlock() {
  const l = S.attendance_location;
  if (!l) return '';
  return `<section class="attendance-location"><h3>Local do workshop / teste presencial</h3><p>${esc(l.address)}<br>${esc(l.postal_code)} ${esc(l.locality)}</p><p>Telefone: <a href="tel:+351${esc(l.phone)}">${esc(l.phone)}</a></p></section>`;
}
function workshopDateInfo(a) {
  const session = (S.workshop_sessions || []).find((s) => s.id === a.session_id);
  return session
    ? `<p class="notice"><strong>Workshop presencial: ${esc(date(session.date))} · ${esc(session.start || '08:00')}–${esc(session.end || '18:00')}</strong></p>`
    : '';
}
const agendaNav = navItems;
navItems = () => {
  const items = agendaNav();
  if (S.user.role === 'admin' && !items.some((n) => n[0] === 'agenda'))
    items.splice(1, 0, ['agenda', 'calendar', 'A minha agenda']);
  return items;
};
function agendaEvent(r) {
  return `<article class="agenda-event"><div class="agenda-event-heading"><h3>${r.kind === 'workshop' ? 'Workshop presencial' : 'Teste presencial'} · ${esc(r.time)}${r.end ? '–' + esc(r.end) : ''}</h3><span class="badge">${esc(r.status)}</span></div>${r.trainer ? `<p>Formadora: ${esc(r.trainer)}</p>` : ''}${r.participants.map((p) => `<div class="agenda-person"><strong>${esc(p.name)}</strong>${techniqueInfo(p)}${p.phone ? `<a href="tel:${esc(p.phone)}">${esc(p.phone)}</a>` : ''}</div>`).join('')}${r.kind === 'workshop' ? '<button class="btn" data-page="workshops">Abrir workshops</button>' : r.status === 'Marcado' ? `<button class="btn" data-test-evaluate="${esc(r.test_id)}">Avaliar teste</button>` : ''}</article>`;
}
function agendaDays(rows) {
  const days = [...new Set(rows.map((r) => r.date))];
  return days
    .map(
      (d) =>
        `<section class="panel agenda-day"><h2>${esc(new Date(d + 'T12:00').toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h2>${rows
          .filter((r) => r.date === d)
          .map(agendaEvent)
          .join('')}</section>`,
    )
    .join('');
}
function myAgenda() {
  if (S.user.role !== 'admin') return '';
  const all = S.in_person_agenda || [],
    today = todayLocal(),
    upcoming = all.filter((r) => r.date >= today && !['Concluída', 'Concluído'].includes(r.status)),
    past = all.filter((r) => r.date < today || ['Concluída', 'Concluído'].includes(r.status)),
    waiting = S.in_person_waiting || [];
  return (
    head(
      'A minha agenda',
      'Workshops e testes presenciais, organizados por dia, técnica e participante.',
    ) +
    attendanceBlock() +
    (agendaDays(upcoming) ||
      '<section class="panel"><p>Sem workshops ou testes presenciais marcados.</p></section>') +
    `<section class="panel"><h2>A aguardar data</h2>${waiting.map((r) => `<article class="agenda-person"><strong>${esc(r.name)}</strong><p>${r.kind === 'workshop' ? 'Workshop presencial' : 'Teste presencial'}</p>${techniqueInfo(r)}</article>`).join('') || '<p>Não há participantes a aguardar data.</p>'}</section>${past.length ? `<details class="panel"><summary>Histórico · ${past.length} sessões</summary>${agendaDays([...past].reverse())}</details>` : ''}`
  );
}
const agendaContent = content;
content = () => (page === 'agenda' && S.user.role === 'admin' ? myAgenda() : agendaContent());
const agendaDashboard = dashboard;
dashboard = () => {
  const html = agendaDashboard();
  if (S.user.role !== 'admin') return html;
  const count = (S.bookings || []).length;
  return (
    `<div class="stats agenda-shortcut"><button type="button" class="stat stat-link" data-page="bookings"><div class="stat-head">Marcações<span class="bubble">${icon('calendar')}</span></div><strong>${count}</strong><small>Ver todas as marcações →</small></button></div>` +
    html
  );
};
const participantDashboard = personalDashboard;
personalDashboard = () => {
  const html = participantDashboard();
  return S.attendance_location && S.user.role !== 'admin' ? attendanceBlock() + html : html;
};

// Day calendar, compact applications and short online workshops.
const sessionLabel43 = {
  workshop: 'Workshop presencial',
  test: 'Teste presencial',
  online: 'Workshop online',
  call: 'Videochamada',
  service: 'Atendimento',
};
let agendaDate43 = todayLocal(),
  applicationKind43 = 'all',
  applicationSearch43 = '',
  openApplicationKey43 = '',
  onlineDate43 = '',
  onlineSlots43 = [],
  onlineError43 = '';
const dayShift43 = (day, offset) => {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const minute43 = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
function eventEnd43(r) {
  if (r.end) return r.end;
  const n = Math.min(1440, minute43(r.time) + (r.duration || 30));
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
function agendaCalendarEvent43(r) {
  return `<button type="button" class="calendar-event event-${esc(r.kind)}" data-agenda-event43="${esc(r.id)}"><strong>${esc(r.time)}–${esc(eventEnd43(r))} · ${sessionLabel43[r.kind] || 'Sessão'}</strong><span>${r.kind === 'call' || r.kind === 'service' ? 'Marcação individual' : r.participants.length + '/5 participantes'}</span>${r.participants.map((p) => `<span>${esc(p.name)} — ${esc((p.techniques || []).join(' · ') || 'Técnica por indicar')}</span>`).join('')}${r.requires_reschedule ? '<b class="calendar-warning">A remarcar · presencial num dia de semana</b>' : ''}</button>`;
}
myAgenda = () => {
  if (S.user.role !== 'admin') return '';
  const day = agendaDate43,
    d = new Date(day + 'T12:00Z'),
    monday = dayShift43(day, -((d.getUTCDay() + 6) % 7)),
    events = (S.in_person_agenda || []).filter((r) => r.date === day),
    week = Array.from({ length: 7 }, (_, i) => dayShift43(monday, i)),
    waiting = S.in_person_waiting || [];
  return (
    head('A minha agenda', 'Presenciais: sábado e domingo. Online: segunda a sexta, 17h–21h.') +
    `<section class="calendar43"><header class="calendar-toolbar"><button type="button" class="text-btn" data-agenda-shift43="-7" aria-label="Semana anterior">‹</button><label class="calendar-month">${esc(d.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }))}<input type="date" data-agenda-date43 value="${esc(day)}" aria-label="Escolher uma data"></label><button type="button" class="text-btn" data-agenda-today43>Hoje</button><button type="button" class="text-btn" data-agenda-shift43="7" aria-label="Semana seguinte">›</button></header><nav class="calendar-week" aria-label="Dias da semana">${week.map((v, i) => `<button type="button" data-agenda-day43="${v}" aria-pressed="${v === day}" class="${v === day ? 'selected' : ''} ${v === todayLocal() ? 'today' : ''}" aria-label="${['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'][i]} ${v}"><small>${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][i]}</small><strong>${Number(v.slice(-2))}</strong><i>${(S.in_person_agenda || []).filter((r) => r.date === v).length || '·'}</i></button>`).join('')}</nav><h2 class="calendar-day-title">${esc(d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }))}</h2><div class="calendar-day-scroll" id="agenda-scroll43">${Array.from(
      { length: 48 },
      (_, i) => {
        const n = i * 30,
          t = String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'),
          starts = events.filter((r) => minute43(r.time) >= n && minute43(r.time) < n + 30),
          running = events.filter((r) => minute43(r.time) < n && minute43(eventEnd43(r)) > n);
        return `<section class="calendar-time-row ${i % 2 ? 'half-hour' : ''}" data-minute43="${n}"><time>${t}</time><div>${starts.map(agendaCalendarEvent43).join('')}${!starts.length && running.length ? `<span class="calendar-running">${[...new Set(running.map((r) => sessionLabel43[r.kind]))].map(esc).join(' · ')} · em curso</span>` : ''}</div></section>`;
      },
    ).join(
      '',
    )}</div><p class="calendar-day-summary">${events.length ? events.length + ' sessão(ões) neste dia. Toque numa sessão para abrir os detalhes.' : 'Sem marcações neste dia.'}</p></section><details class="panel"><summary>A aguardar data · ${waiting.length}</summary>${waiting.map((r) => `<p><strong>${esc(r.name)}</strong> — ${sessionLabel43[r.kind]} · ${esc((r.techniques || []).join(' · '))}</p>`).join('') || '<p>Sem inscrições a aguardar data.</p>'}</details>`
  );
};
function applicationRows43() {
  const rows = [
    ...(S.workshops || []).map((a) => ({
      ...a,
      _kind: 'workshop',
      _key: 'w-' + a.id,
      _label: 'Workshop de ' + a.course,
    })),
    ...(S.applications || []).map((a) => ({
      ...a,
      _kind: 'professional',
      _key: 'p-' + a.id,
      _label:
        (a.status === 'Aguarda workshop online curto'
          ? 'Workshop online · '
          : a.practical_required
            ? 'Teste presencial · '
            : 'Candidatura · ') + (a.skills || []).join(' · '),
    })),
  ]
    .filter(
      (a) =>
        (applicationKind43 === 'all' || a._kind === applicationKind43) &&
        [a.name, a._label, a.status, a.phone, a.email]
          .join(' ')
          .toLowerCase()
          .includes(applicationSearch43.toLowerCase()),
    )
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  return (
    rows
      .map(
        (a) =>
          `<button type="button" class="application-row43" data-open-application43="${esc(a._key)}"><span class="avatar">${esc(initials(a.name || '?'))}</span><span><strong>${esc(a.name)}</strong><span>${esc(a._label)}</span><small>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</small></span><span aria-hidden="true">›</span></button>`,
      )
      .join('') || '<p class="empty-state">Sem inscrições nesta seleção.</p>'
  );
}
recruitment = () =>
  head('Candidaturas e inscrições', 'Toque num nome para ver todos os dados enviados.') +
  `<section class="panel application-list43"><div class="buttons">${[
    ['all', 'Todas'],
    ['workshop', 'Workshops'],
    ['professional', 'Equipa'],
  ]
    .map(
      ([key, label]) =>
        `<button class="btn ${applicationKind43 === key ? 'primary' : ''}" data-application-kind43="${key}">${label}</button>`,
    )
    .join(
      '',
    )}</div><label class="field">Procurar nome ou técnica<input type="search" data-application-search43 value="${esc(applicationSearch43)}" placeholder="Nome, técnica, estado…"></label><div id="application-rows43">${applicationRows43()}</div></section>`;
function applicationDetails43(key) {
  const workshop = key.startsWith('w-'),
    a = (workshop ? S.workshops : S.applications || []).find((a) => a.id === Number(key.slice(2)));
  if (!a) return;
  openApplicationKey43 = key;
  const person = (S.application_profiles || []).find((p) => p.id === a.user_id) || {};
  const rows = [
    ['Nome completo', a.name],
    ['Técnica', workshop ? a.course : (a.skills || []).join(' · ')],
    [
      'Pedido',
      workshop
        ? 'Workshop presencial'
        : a.practical_requested
          ? 'Candidatura a cílios · pedido de teste presencial'
          : 'Candidatura à equipa',
    ],
    ['Estado', a.status],
    [
      'Recebida em',
      a.created ? new Date(a.created).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }) : '',
    ],
    ['Telefone', a.phone],
    ['E-mail', a.email],
    ['Idade', a.age ? String(a.age) + ' anos' : ''],
    ['Município', a.municipality],
    ['Zona', a.city],
    ['Morada', a.address || person.address],
    ['Situação profissional', a.employment_status || person.employment_status],
    ['Idioma', person.language],
    ['Experiência', a.experience],
    [
      'Finalidade',
      workshop
        ? a.intent === 'team'
          ? 'Integrar a equipa'
          : 'Efeito pessoal'
        : 'Integrar a equipa',
    ],
    [
      'Disponibilidade',
      a.weekly_availability
        ? weeklySummary39(a.weekly_availability).replace(/<br\s*\/?>/g, '\n')
        : [...(a.days || []), ...(a.dates || [])].join(' · '),
    ],
    ['Apresentação', a.about],
    ['Motivação', a.motivation],
    ['Observações', a.notes],
    ['Decisão da direção', a.decision_note],
  ];
  if (!workshop) {
    const sessions = [
      ...(S.online_workshop_sessions || [])
        .filter((s) => s.participants.some((p) => p.application_id === a.id))
        .map((s) => 'Online · ' + s.date + ' · ' + s.time + '–' + s.end),
      ...(S.practical_tests || [])
        .filter((r) => r.application_id === a.id && r.status === 'booked')
        .map((r) => 'Teste presencial · ' + r.date + ' · ' + r.time),
      ...(S.interviews || [])
        .filter((r) => r.application_id === a.id && r.status === 'booked')
        .map((r) => 'Videochamada · ' + r.date + ' · ' + r.time),
    ];
    rows.push(['Sessões marcadas', sessions.join('\n')]);
  }
  let actions = '';
  if (workshop && S.user.role === 'admin') {
    if (a.status === 'Recebida')
      actions = `<button class="btn primary" data-workshop-action43="confirm-available" data-record43="${a.id}">Confirmar na primeira data com vaga</button><button class="btn" data-workshop-action43="reject" data-record43="${a.id}">Recusar inscrição</button>`;
    if (a.status === 'Aceite · aguarda turma')
      actions = `<p>Será escolhida a primeira disponibilidade da candidata com vaga, das 08h às 18h.</p><button type="button" class="btn primary" data-workshop-action43="confirm-available" data-record43="${a.id}">Confirmar na primeira data com vaga</button>`;
  }
  if (!workshop)
    actions = `${a.practical_required ? practicalApplication40(a) : a.interview_required ? interviewApplication38(a) : ''}<div class="buttons"><button class="btn" data-review-portfolio="${a.id}">Videochamada</button><button class="btn" data-test-recommend="${a.id}">Recomendar teste presencial</button><button class="btn" data-application-id="${a.id}" data-application-status="Workshop recomendado">Recomendar workshop presencial</button><button class="btn" data-application-id="${a.id}" data-application-status="Aguarda workshop online curto">Workshop online · 30 min</button>${a.status === 'Aguarda workshop online curto' ? `<button class="btn primary" data-application-id="${a.id}" data-application-status="Integrada" data-training-completed="1">Confirmar formação e aprovar acesso</button>` : ''}<button class="btn" data-application-id="${a.id}" data-application-status="Recusada">Recusar</button></div>`;
  const urls = [
    ...(a.portfolioFiles || []),
    ...(a.portfolioPhotos || [])
      .filter((url) => !(a.portfolioFiles || []).some((f) => f.url === url))
      .map((url) => ({ url, name: 'Fotografia do portefólio' })),
  ];
  modal(
    `<article class="application-detail43"><p>${workshop ? 'WORKSHOP PRESENCIAL' : 'CANDIDATURA À EQUIPA'}</p><h2>${esc(a.name)}</h2>${person.photo && /^\/api\/uploads\//.test(person.photo) ? `<img class="face-preview" src="${esc(person.photo)}" alt="Fotografia de ${esc(a.name)}">` : ''}<dl>${rows.map(([label, value]) => `<div class="${label === 'Recebida em' ? 'submission-detail47' : label === 'Sessões marcadas' ? 'commitment-detail47' : ''}"><dt>${label}</dt><dd>${esc(value || 'Por indicar')}</dd></div>`).join('')}</dl>${workshop && a.promotion ? '<p class="notice">Oferta até 10 de novembro: apenas uma técnica por pessoa. Escolha com responsabilidade.</p>' : ''}${a.portfolio && /^https:\/\//.test(a.portfolio) ? `<a class="btn" href="${esc(a.portfolio)}" target="_blank" rel="noopener">Abrir portefólio</a>` : ''}<div class="buttons">${urls
      .filter((f) => /^\/api\/uploads\//.test(f.url))
      .map(
        (f) =>
          (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''))
            ? `<a class="btn" href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name || 'Abrir trabalho')}</a>`
            : `<button type="button" class="btn" data-portfolio-photo="${esc(f.url)}">${esc(f.name || 'Abrir trabalho')}</button>`,
      )
      .join(
        '',
      )}</div><label class="field">Mensagem da direção<textarea data-decision-note maxlength="2000"></textarea></label>${actions}</article>`,
  );
}
const workshopsBefore43 = workshopPanel;
workshopPanel = () =>
  S.user.role === 'admin'
    ? head(
        'Inscrições de workshop',
        'Lista por nome e técnica. Abra uma inscrição para analisar e marcar a data.',
      ) +
      `<section class="panel">${(S.workshops || []).map((a) => `<button class="application-row43" data-open-application43="w-${a.id}"><span><strong>${esc(a.name)}</strong><span>Workshop de ${esc(a.course)}</span><small>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</small></span><span>›</span></button>`).join('') || '<p>Sem inscrições.</p>'}</section>`
    : workshopsBefore43();
const workshopObservation43 = '';
const guidedBefore43 = showGuided;
showGuided = () => {
  guidedBefore43();
  if (guided.kind === 'workshop' && ['course', 'review'].includes(wizardSteps()[guided.step]))
    $('#guided-form')?.insertAdjacentHTML('afterbegin', workshopObservation43);
};
const campaignBefore43 = workshopCampaign;
workshopCampaign = () => campaignBefore43() + workshopObservation43;
function onlinePanel43() {
  const sessions = S.online_workshop_sessions || [],
    mine = sessions.find((s) => s.status === 'Confirmada'),
    techniques = S.selected_techniques || [];
  return (
    head(
      'Workshop online · 30 minutos',
      'Segunda a sexta · 17h–21h · máximo cinco participantes por sessão.',
    ) +
    sessions
      .map(
        (s) =>
          `<section class="panel"><h2>${esc(date(s.date))} · ${esc(s.time)}–${esc(s.end)}</h2><p>${esc(s.status)}</p>${s.participants.map((p) => `<p>${esc(p.name)} — ${esc(p.technique)}</p>`).join('')}${s.meeting_url ? `<a class="btn primary" href="${esc(s.meeting_url)}" target="_blank" rel="noopener">Entrar no workshop online</a>` : '<p>O link da sessão será disponibilizado aqui pela direção.</p>'}${s.status === 'Confirmada' ? `<button class="btn" data-online-cancel43="${esc(s.id)}">Cancelar / escolher outro horário</button>` : ''}</section>`,
      )
      .join('') +
    (!mine && S.online_workshop_eligible
      ? `<section class="panel"><label class="field">Data de segunda a sexta<input type="date" data-online-date43 min="${todayLocal()}" value="${esc(onlineDate43)}"></label><p role="alert">${esc(onlineError43)}</p>${onlineSlots43.length ? `<form id="online-book43"><label class="field">Técnica<select name="technique" required><option value="">Escolha uma técnica</option>${techniques.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label><div class="online-slots43">${onlineSlots43.map((s) => `<label><input type="radio" name="time" value="${s.time}" required ${s.available ? '' : 'disabled'}><strong>${s.time}–${s.end}</strong><small>${s.available ? s.remaining + ' vagas' : esc(s.reason)}</small></label>`).join('')}</div><label class="choice-small"><input type="checkbox" name="commitment" required> Comprometo-me a estar disponível online durante os 30 minutos.</label><button class="btn primary" type="submit">Confirmar workshop online</button><p role="alert" class="form-error"></p></form>` : ''}</section>`
      : '') +
    '<button class="btn" data-page="profile">O meu perfil</button>'
  );
}
const contentBefore43 = content;
content = () => (page === 'online-workshop' ? onlinePanel43() : contentBefore43());
const navBefore43 = navItems;
navItems = () => {
  const n = navBefore43();
  for (const item of n) if (item[0] === 'recruitment') item[2] = 'Candidaturas';
  if (
    S.online_workshop_eligible ||
    ((S.online_workshop_sessions || []).length && S.user.role !== 'admin')
  )
    n.push(['online-workshop', 'calendar', 'Workshop online']);
  return n;
};
const renderBefore43 = render;
render = () => {
  if (
    S?.professional_pending &&
    S.online_workshop_eligible &&
    !['profile', 'materials', 'workshops'].includes(page)
  ) {
    $('#app').innerHTML = shell(onlinePanel43());
    return;
  }
  renderBefore43();
  if (page === 'agenda') {
    const scroll = $('#agenda-scroll43');
    if (scroll) {
      const events = (S.in_person_agenda || []).filter((r) => r.date === agendaDate43);
      const start = events.length
        ? Math.max(0, Math.min(...events.map((r) => minute43(r.time))) - 30)
        : [0, 6].includes(new Date(agendaDate43 + 'T12:00Z').getUTCDay())
          ? 450
          : 990;
      const row = document.querySelector(`[data-minute43="${Math.floor(start / 30) * 30}"]`);
      if (row) scroll.scrollTop = row.offsetTop - scroll.offsetTop;
    }
  }
};
const refreshBefore43 = refresh;
refresh = async () => {
  await refreshBefore43();
  if (
    openApplicationKey43 &&
    $('#modal').open &&
    $('#modal').querySelector('.application-detail43')
  )
    applicationDetails43(openApplicationKey43);
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const isCalendar =
      b.hasAttribute('data-agenda-today43') || b.dataset.agendaDay43 || b.dataset.agendaShift43;
    if (isCalendar) {
      e.preventDefault();
      e.stopImmediatePropagation();
      agendaDate43 =
        b.dataset.agendaDay43 ||
        (b.dataset.agendaShift43
          ? dayShift43(agendaDate43, Number(b.dataset.agendaShift43))
          : todayLocal());
      render();
      return;
    }
    if (b.dataset.agendaEvent43) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const r = (S.in_person_agenda || []).find((r) => r.id === b.dataset.agendaEvent43);
      if (!r) return;
      modal(
        `<h2>${sessionLabel43[r.kind]}</h2><p><strong>${esc(r.date)} · ${esc(r.time)}–${esc(eventEnd43(r))}</strong></p>${r.requires_reschedule ? '<p class="notice">A remarcar: os presenciais só se realizam ao fim de semana.</p>' : ''}${r.participants.map((p) => `<button class="application-row43" ${r.kind === 'workshop' ? `data-open-application43="w-${p.id}"` : p.application_id ? `data-open-application43="p-${p.application_id}"` : ''}><span><strong>${esc(p.name)}</strong><span>${esc((p.techniques || []).join(' · '))}</span><small>${esc(p.phone || '')}</small></span><span>›</span></button>`).join('')}${r.kind === 'online' ? `<form id="online-link43" data-record43="${esc(r.session_id)}"><label class="field">Ligação da sessão<input type="url" name="url" placeholder="https://…" value="${esc(r.meeting_url || '')}"></label><button class="btn" type="submit">Guardar ligação</button><p class="form-error" role="alert"></p></form><button class="btn" data-online-complete43="${esc(r.session_id)}">Registar sessão concluída</button>` : ''}`,
      );
      return;
    }
    if (b.dataset.openApplication43) {
      e.preventDefault();
      e.stopImmediatePropagation();
      applicationDetails43(b.dataset.openApplication43);
      return;
    }
    if (b.dataset.applicationKind43) {
      e.preventDefault();
      e.stopImmediatePropagation();
      applicationKind43 = b.dataset.applicationKind43;
      render();
      return;
    }
    if (b.dataset.workshopAction43 === 'confirm-available') {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        b.disabled = true;
        try {
          const result = await api(
            'workshops/' + b.dataset.record43 + '/confirm-available',
            'POST',
            { note: $('#modal').querySelector('[data-decision-note]')?.value || '' },
          );
          await refresh();
          applicationDetails43('w-' + b.dataset.record43);
          toast('Workshop confirmado: ' + date(result.date) + ' · 08h–18h.');
        } catch (err) {
          toast(err.message);
        } finally {
          b.disabled = false;
        }
      });
      return;
    }
    if (b.dataset.workshopAction43) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api(`workshops/${b.dataset.record43}/${b.dataset.workshopAction43}`, 'POST', {
          note: b.closest('article')?.querySelector('[data-decision-note]')?.value || '',
        });
        await refresh();
      });
      return;
    }
    if (b.dataset.onlineCancel43 || b.dataset.onlineComplete43) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api(
          'online-workshops/' + (b.dataset.onlineCancel43 ? 'cancel' : 'complete'),
          'POST',
          { id: b.dataset.onlineCancel43 || b.dataset.onlineComplete43 },
        );
        close();
        await refresh();
      });
    }
  },
  true,
);
window.addEventListener(
  'input',
  (e) => {
    if (!e.target.hasAttribute('data-application-search43')) return;
    applicationSearch43 = e.target.value;
    $('#application-rows43').innerHTML = applicationRows43();
  },
  true,
);
window.addEventListener(
  'change',
  (e) => {
    if (e.target.hasAttribute('data-agenda-date43') && e.target.value) {
      agendaDate43 = e.target.value;
      render();
    }
    if (e.target.hasAttribute('data-online-date43')) {
      onlineDate43 = e.target.value;
      onlineSlots43 = [];
      onlineError43 = '';
      const requested = onlineDate43;
      run(async () => {
        try {
          const r = await api('online-workshops/slots', 'POST', { date: requested });
          if (onlineDate43 === requested) onlineSlots43 = r.slots;
        } catch (err) {
          onlineError43 = err.message;
        }
        render();
      });
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (!['online-book43', 'online-link43', 'workshop-assign43'].includes(f.id)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = new FormData(f);
    run(async () => {
      const button = f.querySelector('[type=submit]'),
        out = f.querySelector('[role=alert]');
      try {
        button.disabled = true;
        if (f.id === 'online-book43')
          await api('online-workshops/book', 'POST', {
            date: onlineDate43,
            time: d.get('time'),
            technique: d.get('technique'),
            commitment: d.has('commitment'),
          });
        else if (f.id === 'online-link43')
          await api('online-workshops/link', 'POST', { id: f.dataset.record43, url: d.get('url') });
        else await api(`workshops/${f.dataset.record43}/assign`, 'POST', { date: d.get('date') });
        if (f.id !== 'workshop-assign43') close();
        await refresh();
        toast('Guardado.');
      } catch (err) {
        out.textContent = err.message;
        button.disabled = false;
      }
    });
  },
  true,
);

const lashesValidate44 = validateGuidedStep;
validateGuidedStep = () => {
  if (
    guided.kind === 'professional' &&
    wizardSteps()[guided.step] === 'skills' &&
    guided.data.skills?.includes('Cílios') &&
    guided.data.experienced !== 'yes'
  )
    throw Error(
      'Cílios: apenas candidatas com experiência. Pode enviar o seu portefólio para análise da direção.',
    );
  return lashesValidate44();
};
const lashesDetails44 = applicationDetails43;
applicationDetails43 = (key) => {
  lashesDetails44(key);
  if (S.user.role !== 'admin' || !key.startsWith('p-')) return;
  const a = (S.applications || []).find((a) => a.id === Number(key.slice(2)));
  if (
    a?.skills?.length === 1 &&
    a.skills.includes('Cílios') &&
    hasExperience38(a) &&
    (a.portfolio || a.portfolioPhotos?.length) &&
    !a.practical_required &&
    a.status !== 'Integrada'
  )
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="panel"><h3>Decisão sobre o portefólio de cílios</h3><p>Após analisar os trabalhos, pode aprovar diretamente o acesso ou recomendar um teste presencial.</p><button class="btn primary" data-approve-lashes44="${a.id}">Portefólio analisado · aprovar acesso</button></section>`,
    );
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-approve-lashes44]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      await api('applications/' + b.dataset.approveLashes44, 'PATCH', {
        status: 'Integrada',
        portfolio_reviewed: true,
        note: 'Portefólio de cílios analisado e aprovado pela direção.',
      });
      await refresh();
      toast('Acesso profissional aprovado pela direção.');
    });
  },
  true,
);

const lashesPortfolioValidate44 = validateGuidedStep;
validateGuidedStep = () => {
  if (
    guided.kind === 'professional' &&
    wizardSteps()[guided.step] === 'portfolio' &&
    guided.data.experienced === 'yes' &&
    guided.data.skills?.length === 1 &&
    guided.data.skills[0] === 'Cílios' &&
    !guided.data.portfolio &&
    !guided.files.length
  )
    return;
  return lashesPortfolioValidate44();
};
const lashesPortfolioShow44 = showGuided;
showGuided = () => {
  lashesPortfolioShow44();
  if (
    guided.kind === 'professional' &&
    wizardSteps()[guided.step] === 'portfolio' &&
    guided.data.skills?.length === 1 &&
    guided.data.skills[0] === 'Cílios'
  )
    $('#guided-form')?.insertAdjacentHTML(
      'afterbegin',
      '<p class="notice">Cílios: envie fotografias ou uma ligação do seu portefólio. Se preferir demonstrar o seu trabalho num teste presencial, pode continuar sem ficheiros; a direção vai analisar o pedido e autorizar o teste.</p>',
    );
};
// The direction owns scheduling. Participants only read the booked appointment.
function ownerScheduleForm45(kind, id) {
  const a = (S.applications || []).find((a) => a.id === Number(id));
  if (S.user.role !== 'admin' || !a) return;
  const rows =
      kind === 'test'
        ? (S.practical_tests || []).filter(
            (r) => r.application_id === a.id && r.status === 'booked',
          )
        : kind === 'call'
          ? (S.interviews || []).filter((r) => r.application_id === a.id && r.status === 'booked')
          : (S.online_workshop_sessions || []).filter(
              (s) =>
                s.status === 'Confirmada' && s.participants.some((p) => p.application_id === a.id),
            ),
    existing = rows[0],
    times = Array.from(
      { length: 8 },
      (_, i) => String(17 + Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00'),
    );
  modal(
    `<h2>${existing ? 'Alterar' : 'Marcar'} ${kind === 'test' ? 'teste presencial' : kind === 'call' ? 'videochamada' : 'workshop online'}</h2><p><strong>${esc(a.name)}</strong> · ${esc((a.skills || []).join(' · '))}</p><form id="owner-schedule45" data-kind="${kind}" data-application="${a.id}"><label class="field">Data *<input type="date" name="date" min="${todayLocal()}" required value="${esc(existing?.date || '')}"></label>${kind === 'test' ? `<p>Apenas sábado e domingo. Até cinco candidatas por dia.</p><label class="field">Hora de início *<input type="time" name="time" required value="${esc(existing?.time || '08:00')}"></label><label class="field">Duração prevista, em minutos *<input type="number" name="duration" required min="30" max="960" step="30" value="${existing?.duration || 600}"></label>` : `<p>Segunda a sexta · 30 minutos · termina até às 21h.${kind === 'online' ? ' Até cinco participantes por sessão.' : ''}</p><label class="field">Hora de início *<select name="time" required>${times.map((t) => `<option value="${t}" ${existing?.time === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}${kind === 'online' ? `<label class="field">Técnica *<select name="technique" required>${(a.skills || []).map((t) => `<option>${esc(t)}</option>`).join('')}</select></label><label class="field">Ligação do workshop online (opcional)<input type="url" name="url" placeholder="https://…" value="${esc(existing?.meeting_url || '')}"></label>` : ''}<p>A marcação ficará na sua agenda e será apresentada no painel da participante.</p><p class="form-error" role="alert"></p><button type="submit" class="btn primary">Guardar marcação</button><button type="button" class="btn" data-open-application43="p-${a.id}">Voltar à candidatura</button></form>`,
  );
}
const applicationOwner45 = applicationDetails43;
applicationDetails43 = (key) => {
  applicationOwner45(key);
  if (S.user.role !== 'admin' || !key.startsWith('p-')) return;
  const a = (S.applications || []).find((a) => a.id === Number(key.slice(2)));
  if (!a) return;
  for (const old of $('#modal').querySelectorAll(
    '[data-review-portfolio],[data-test-recommend],[data-application-status="Aguarda workshop online curto"]',
  ))
    old.remove();
  if (!a.training_completed_at)
    for (const button of $('#modal').querySelectorAll('[data-training-completed]')) button.remove();
  if (a.status === 'Integrada') return;
  $('#modal')
    .querySelector('.application-detail43')
    ?.insertAdjacentHTML(
      'afterbegin',
      `<section class="owner-scheduling45"><h3>Marcar data e horário</h3><p>A direção escolhe a data e a hora. A participante consulta a marcação no painel.</p><div class="owner-schedule-actions45"><button type="button" class="btn" data-owner-schedule45="test" data-owner-application45="${a.id}">Marcar teste presencial</button><button type="button" class="btn" data-owner-schedule45="call" data-owner-application45="${a.id}">Marcar videochamada</button><button type="button" class="btn" data-owner-schedule45="online" data-owner-application45="${a.id}">Marcar workshop online · 30 min</button></div></section>`,
    );
};
practicalCandidate40 = () => {
  const r = S.practical;
  return (
    head('Teste presencial', 'A direção marca a data e o horário.') +
    `<section class="panel">${techniqueInfo({ techniques: S.selected_techniques })}${r ? `<h2>${esc(date(r.date))} · ${esc(r.time)}</h2><p>${r.status === 'booked' ? 'Teste marcado pela direção.' : 'Teste avaliado.'}</p>${r.note ? '<p>' + esc(r.note) + '</p>' : ''}` : '<p>Aguarde a marcação pela direção. A data e a hora aparecerão aqui.</p>'}${attendanceBlock()}<p>Se não puder comparecer, contacte a direção para pedir uma alteração.</p></section><button class="btn" data-page="profile">O meu perfil</button>`
  );
};
interviewCandidate38 = () => {
  const r = S.interview;
  return (
    head('Videochamada com Iliana', 'A direção define o horário da chamada.') +
    `<section class="panel">${r ? `<h2>${esc(date(r.date))} · ${esc(r.time)} · 30 minutos</h2><p>${r.status === 'booked' ? 'Chamada marcada pela direção, pelo WhatsApp.' : 'Chamada concluída. Aguarde a decisão final.'}</p>` : '<p>Aguarde a marcação pela direção. A data e a hora aparecerão aqui.</p>'}<p>Se não estiver disponível, contacte a direção.</p></section><button class="btn" data-page="profile">O meu perfil</button>`
  );
};
onlinePanel43 = () =>
  head('Workshop online · 30 minutos', 'A direção marca a data e a hora da sessão.') +
  ((S.online_workshop_sessions || [])
    .map(
      (s) =>
        `<section class="panel"><h2>${esc(date(s.date))} · ${esc(s.time)}–${esc(s.end)}</h2><p>${esc(s.status)}</p>${s.participants.map((p) => `<p>${esc(p.name)} — ${esc(p.technique)}</p>`).join('')}${s.meeting_url ? `<a class="btn primary" href="${esc(s.meeting_url)}" target="_blank" rel="noopener">Entrar na videochamada</a>` : '<p>O link da sessão será disponibilizado pela direção.</p>'}</section>`,
    )
    .join('') ||
    '<section class="panel"><p>Aguarde a marcação pela direção. A data e a hora aparecerão aqui.</p></section>') +
  '<p>Para pedir uma alteração, contacte a direção.</p><button class="btn" data-page="profile">O meu perfil</button>';
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-owner-schedule45]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    ownerScheduleForm45(b.dataset.ownerSchedule45, b.dataset.ownerApplication45);
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.id !== 'owner-schedule45') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = Object.fromEntries(new FormData(f)),
      kind = f.dataset.kind,
      id = Number(f.dataset.application);
    run(async () => {
      const button = f.querySelector('[type=submit]'),
        out = f.querySelector('[role=alert]');
      try {
        button.disabled = true;
        if (kind === 'test') {
          await api('practical/recommend', 'POST', { application_id: id });
          await api('practical/book', 'POST', {
            application_id: id,
            date: d.date,
            time: d.time,
            duration: Number(d.duration),
          });
        } else if (kind === 'call') {
          await api('interviews/review', 'POST', { application_id: id });
          await api('interviews/book', 'POST', { application_id: id, date: d.date, time: d.time });
        } else {
          const a = (S.applications || []).find((a) => a.id === id);
          if (a.status !== 'Aguarda workshop online curto')
            await api('applications/' + id, 'PATCH', { status: 'Aguarda workshop online curto' });
          const r = await api('online-workshops/book', 'POST', {
            application_id: id,
            date: d.date,
            time: d.time,
            technique: d.technique,
          });
          if (d.url) await api('online-workshops/link', 'POST', { id: r.id, url: d.url });
        }
        close();
        await refresh();
        applicationDetails43('p-' + id);
        toast('Marcação guardada na agenda e no painel da participante.');
      } catch (err) {
        out.textContent = err.message;
        button.disabled = false;
      }
    });
  },
  true,
);
// Materials remain visible after confirmation; portfolio acceptance is a direction decision.
function materialsSummary46(record = {}) {
  const commitment = record.materials_commitment || record.own_materials_commitment;
  if (!commitment?.groups)
    return '<section class="materials-confirmed46"><h3>Lista de materiais</h3><p>Ainda sem lista de materiais confirmada.</p></section>';
  return `<section class="materials-confirmed46"><h3>Lista de materiais ${commitment.committed ? 'confirmados' : ''}</h3>${Object.entries(
    commitment.groups,
  )
    .map(
      ([key, checked]) =>
        `<details open><summary>${esc(M.titles[key] || key)}</summary><ul>${(M.lists[key] || []).map((item, i) => `<li><span aria-label="${checked.includes(i) ? 'Confirmado' : 'Por confirmar'}">${checked.includes(i) ? '✓' : '○'}</span> ${esc(item)}</li>`).join('')}</ul></details>`,
    )
    .join('')}</section>`;
}
const detailsBefore46 = applicationDetails43;
applicationDetails43 = (key) => {
  detailsBefore46(key);
  const a = (key.startsWith('p-') ? S.applications : S.workshops || []).find(
    (a) => a.id === Number(key.slice(2)),
  );
  if (!a) return;
  const box = $('#modal');
  for (const button of box.querySelectorAll(
    '[data-owner-schedule45="call"],[data-review-portfolio],[data-call-complete],[data-training-completed],[data-approve-lashes44],[data-application-status="Aguarda workshop online curto"]',
  ))
    button.remove();
  box
    .querySelector('.application-detail43')
    ?.insertAdjacentHTML('beforeend', materialsSummary46(a));
  if (S.user.role === 'admin' && key.startsWith('p-') && a.status !== 'Integrada')
    box
      .querySelector('.application-detail43')
      ?.insertAdjacentHTML(
        'afterbegin',
        `<section class="accept-team46"><h3>Aceitar na equipa</h3><p>A direção pode aceitar esta profissional mesmo que tenha recomendado um workshop ou teste por engano. Depois contacta-a para combinar os próximos passos.</p><button type="button" class="btn primary" data-accept-team46="${a.id}">Aceitar na equipa</button></section>`,
      );
};
const personalBefore46 = personalDashboard;
personalDashboard = () => {
  const html = personalBefore46();
  return (
    (S.team_acceptance
      ? '<section class="panel"><h2>Aceite na equipa</h2><p>A direção vai contactá-la para combinar os próximos passos.</p></section>'
      : '') +
    html +
    (S.own_materials_commitment ? materialsSummary46(S) : '')
  );
};
const sentBefore46 = showSent;
showSent = (professional) => {
  sentBefore46(professional);
  if (S?.own_materials_commitment)
    document.querySelector('.sent-screen')?.insertAdjacentHTML('beforeend', materialsSummary46(S));
};
const materialsProfile46 = profile;
profile = () => materialsProfile46() + (S.own_materials_commitment ? materialsSummary46(S) : '');
const fixedTestForm46 = ownerScheduleForm45;
ownerScheduleForm45 = (kind, id) => {
  if (kind !== 'test') return;
  const a = (S.applications || []).find((a) => a.id === Number(id));
  if (!a || S.user.role !== 'admin') return;
  const existing = (S.practical_tests || []).find(
    (r) => r.application_id === a.id && r.status === 'booked',
  );
  modal(
    `<h2>Marcar teste presencial</h2><p><strong>${esc(a.name)}</strong> · ${esc((a.skills || []).join(' · '))}</p><form id="owner-schedule45" data-kind="test" data-application="${a.id}"><label class="field">Data de sábado ou domingo *<input type="date" name="date" min="${todayLocal()}" required value="${esc(existing?.date || '')}"></label><input type="hidden" name="time" value="08:00"><input type="hidden" name="duration" value="600"><p class="notice"><strong>08h–18h · 10 horas</strong><br>Até cinco candidatas. Este intervalo fica marcado na agenda.</p><p class="form-error" role="alert"></p><button type="submit" class="btn primary">Guardar teste presencial</button><button type="button" class="btn" data-open-application43="p-${a.id}">Voltar à candidatura</button></form>`,
  );
};
let monthOpen46 = false,
  monthShown46 = agendaDate43.slice(0, 7);
function agendaEvents69(date) {
  const personal = S.personal_events || [];
  const single = (S.in_person_agenda || []).filter(
    (event) =>
      event.date === date && !personal.some((series) => event.id === 'personal-' + series.id),
  );
  const occurrences = personal.filter((series) => window.VQRecurrence.occurs(series, date));
  return single.concat(
    occurrences.map((series) => ({
      id: 'personal-' + series.id,
      kind: 'personal',
      category: series.category,
      date,
      title: series.title,
      time: series.start,
      end: series.end,
      participants: [],
    })),
  );
}
function calendarMonth46(eventsForDay = agendaEvents69) {
  const first = new Date(monthShown46 + '-01T12:00Z'),
    offset = (first.getUTCDay() + 6) % 7,
    count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `<section class="month-overview46" aria-label="Calendário mensal"><div class="month-controls46"><button type="button" class="btn" data-month-shift46="-1" aria-label="Mês anterior">‹</button><h3>${esc(first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }))}</h3><button type="button" class="btn" data-month-shift46="1" aria-label="Mês seguinte">›</button></div><div class="month-grid46">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => `<small>${d}</small>`).join('')}${Array.from({ length: offset }, () => '<span></span>').join('')}${Array.from(
    { length: count },
    (_, i) => {
      const day = monthShown46 + '-' + String(i + 1).padStart(2, '0'),
        events = eventsForDay(day),
        kinds = [...new Set(events.map((r) => r.category || r.kind))];
      return `<button type="button" data-month-select46="${day}" class="${day === agendaDate43 ? 'selected' : ''} ${day === todayLocal() ? 'today' : ''}" aria-label="${day}${events.length ? ' · ' + events.length + ' compromissos' : ' · sem compromissos'}"><strong>${i + 1}</strong><span class="month-dots46">${kinds.map((k) => `<i class="dot-${esc(k)}" aria-hidden="true"></i>`).join('')}</span>${events.some((r) => r.kind !== 'personal') ? `<small class="month-count61">${eventsForDay !== agendaEvents69 ? events.length : events.filter((r) => r.kind !== 'personal').reduce((n, r) => n + (r.participants || []).length, 0)}</small>` : ''}</button>`;
    },
  ).join('')}</div></section>`;
}
function calendarLayout46(events) {
  const sorted = events
    .map((r) => ({
      ...r,
      start: minute43(r.time),
      finish: Math.max(minute43(r.time) + 30, minute43(eventEnd43(r))),
    }))
    .sort((a, b) => a.start - b.start || b.finish - a.finish);
  let group = [],
    edge = 0;
  const groups = [];
  for (const r of sorted) {
    if (group.length && r.start >= edge) {
      groups.push(group);
      group = [];
    }
    group.push(r);
    edge = Math.max(group.length === 1 ? r.finish : edge, r.finish);
  }
  if (group.length) groups.push(group);
  return groups.flatMap((group) => {
    const ends = [];
    for (const r of group) {
      let lane = ends.findIndex((end) => end <= r.start);
      if (lane < 0) lane = ends.length;
      r.lane = lane;
      ends[lane] = r.finish;
    }
    return group.map((r) => ({ ...r, lanes: ends.length }));
  });
}
function colorBlock46(r) {
  const top = r.start * 1.2,
    height = (r.finish - r.start) * 1.2,
    width = 100 / r.lanes;
  return `<button type="button" class="full-event46 color-${esc(r.kind)}" data-agenda-event43="${esc(r.id)}" style="top:${top}px;height:${height}px;left:calc(${r.lane * width}% + 3px);width:calc(${width}% - 6px)" aria-label="${esc(sessionLabel43[r.kind])} ${esc(r.time)} até ${esc(eventEnd43(r))}"><strong>${esc(r.time)}–${esc(eventEnd43(r))}</strong><small>${esc(sessionLabel43[r.kind])}</small>${r.participants.map((p) => `<span>${esc(p.name)}<small>${esc((p.techniques || []).join(' · '))}</small></span>`).join('')}${r.requires_reschedule ? '<b>A remarcar para o fim de semana</b>' : ''}</button>`;
}
myAgenda = () => {
  if (S.user.role !== 'admin') return '';
  const day = agendaDate43,
    d = new Date(day + 'T12:00Z'),
    monday = dayShift43(day, -((d.getUTCDay() + 6) % 7)),
    events = (S.in_person_agenda || []).filter((r) => r.date === day),
    week = Array.from({ length: 7 }, (_, i) => dayShift43(monday, i));
  return (
    head('A minha agenda', 'Os blocos de cor ocupam todo o horário reservado.') +
    workshopTotals61() +
    `<section class="calendar43 calendar-full46"><header class="calendar-toolbar"><button class="text-btn" type="button" data-agenda-shift43="-7" aria-label="Semana anterior">‹</button><button type="button" class="calendar-month46" data-month-toggle46 aria-expanded="${monthOpen46}">${esc((monthOpen46 ? new Date(monthShown46 + '-01T12:00Z') : d).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }))} ▾</button><button type="button" class="text-btn" data-agenda-today43>Hoje</button><button type="button" class="text-btn" data-agenda-shift43="7" aria-label="Semana seguinte">›</button></header>${monthOpen46 ? calendarMonth46() : ''}<nav class="calendar-week" aria-label="Dias da semana">${week
      .map((v, i) => {
        const kinds = [
          ...new Set((S.in_person_agenda || []).filter((r) => r.date === v).map((r) => r.kind)),
        ];
        return `<button type="button" data-agenda-day43="${v}" class="${v === day ? 'selected' : ''}" aria-pressed="${v === day}"><small>${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][i]}</small><strong>${Number(v.slice(-2))}</strong><span class="month-dots46">${kinds.map((k) => `<i class="dot-${esc(k)}"></i>`).join('')}</span></button>`;
      })
      .join(
        '',
      )}</nav><h2 class="calendar-day-title">${esc(d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }))}</h2><div class="calendar-day-scroll timeline-scroll46" id="agenda-scroll43"><div class="timeline46"><div class="time-labels46">${Array.from({ length: 48 }, (_, i) => `<time data-minute43="${i * 30}" style="top:${i * 36}px">${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}</time>`).join('')}</div><div class="time-grid46"><div class="time-lines46">${Array.from({ length: 48 }, (_, i) => `<div style="top:${i * 36}px"></div>`).join('')}</div>${calendarLayout46(events).map(colorBlock46).join('')}</div></div></div><p class="calendar-day-summary">${events.length ? events.length + ' sessão(ões) · ' + events.reduce((n, r) => n + (r.participants || []).length, 0) + ' participantes. Toque num bloco para abrir os detalhes.' : 'Sem marcações neste dia.'}</p></section><p class="calendar-legend46"><i class="dot-workshop"></i> Workshop <i class="dot-test"></i> Teste presencial <i class="dot-service"></i> Atendimento</p><details class="panel"><summary>A aguardar data · ${(S.in_person_waiting || []).length}</summary>${(S.in_person_waiting || []).map((r) => `<p><strong>${esc(r.name)}</strong> — ${esc((r.techniques || []).join(' · '))}${r.kind === 'workshop' && r.id ? ` <button type="button" class="btn" data-open-application43="w-${r.id}">Abrir inscrição</button>` : ''}</p>`).join('') || '<p>Sem inscrições a aguardar data.</p>'}</details>`
  );
};
const renderBefore46 = render;
render = () => {
  renderBefore46();
  if (page === 'agenda') {
    const scroll = $('#agenda-scroll43');
    if (scroll) {
      const events = (S.in_person_agenda || []).filter((r) => r.date === agendaDate43);
      scroll.scrollTop = events.length
        ? Math.max(0, Math.min(...events.map((r) => minute43(r.time))) * 1.2 - 24)
        : 8 * 72;
    }
  }
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (
      b.hasAttribute('data-month-toggle46') ||
      b.dataset.monthShift46 ||
      b.dataset.monthSelect46
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (b.hasAttribute('data-month-toggle46')) {
        monthOpen46 = !monthOpen46;
        monthShown46 = agendaDate43.slice(0, 7);
      } else if (b.dataset.monthShift46) {
        const d = new Date(monthShown46 + '-01T12:00Z');
        d.setUTCMonth(d.getUTCMonth() + Number(b.dataset.monthShift46));
        monthShown46 = d.toISOString().slice(0, 7);
      } else {
        agendaDate43 = b.dataset.monthSelect46;
        monthOpen46 = false;
      }
      render();
      return;
    }
    if (b.dataset.acceptTeam46) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(async () => {
        await api('applications/' + b.dataset.acceptTeam46, 'PATCH', {
          status: 'Integrada',
          direction_approval: true,
          note:
            $('#modal').querySelector('[data-decision-note]')?.value ||
            'Aceite na equipa por decisão da direção.',
        });
        await refresh();
        toast('Aceite na equipa. Pode contactá-la para combinar os próximos passos.');
      });
    }
  },
  true,
);

function commitmentCard47(dateValue, time, end, label) {
  if (!dateValue) return '';
  const dateText = new Date(dateValue + 'T12:00:00Z').toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `<section class="commitment-date47"><span>${esc(label || 'Próximo compromisso')}</span><strong>${esc(dateText)}</strong><b>${esc(time || '')}${end ? '–' + esc(end) : ''}</b></section>`;
}
function applicationDates47(a, workshop) {
  if (workshop) {
    const s = (S.workshop_sessions || []).find((s) => s.id === a.session_id);
    return s
      ? commitmentCard47(s.date, s.start || '08:00', s.end || '18:00', 'Workshop presencial')
      : '<p class="date-not-set47">Compromisso por marcar.</p>';
  }
  const cards = [
    ...(S.practical_tests || [])
      .filter((r) => r.application_id === a.id && r.status === 'booked')
      .map((r) => commitmentCard47(r.date, '08:00', '18:00', 'Teste presencial')),
    ...(S.online_workshop_sessions || [])
      .filter(
        (s) => s.status === 'Confirmada' && s.participants.some((p) => p.application_id === a.id),
      )
      .map((s) => commitmentCard47(s.date, s.time, s.end, 'Workshop online')),
    ...(S.interviews || [])
      .filter((r) => r.application_id === a.id && r.status === 'booked')
      .map((r) => commitmentCard47(r.date, r.time, '', 'Videochamada já marcada')),
  ];
  return cards.join('') || '<p class="date-not-set47">Compromisso por marcar.</p>';
}
workshopDateInfo = (a) => {
  const s = (S.workshop_sessions || []).find((s) => s.id === a.session_id);
  return s
    ? commitmentCard47(s.date, s.start || '08:00', s.end || '18:00', 'Workshop presencial')
    : '';
};
const datesDetails47 = applicationDetails43;
applicationDetails43 = (key) => {
  datesDetails47(key);
  const workshop = key.startsWith('w-'),
    a = (workshop ? S.workshops : S.applications || []).find((a) => a.id === Number(key.slice(2)));
  if (!a) return;
  const article = $('#modal').querySelector('.application-detail43');
  article?.querySelector('h2')?.insertAdjacentHTML('afterend', applicationDates47(a, workshop));
  const recommend = article?.querySelector('[data-application-status="Workshop recomendado"]'),
    actions = article?.querySelector('.owner-schedule-actions45');
  if (recommend && actions) actions.append(recommend);
};
const fixedTestOnly47 = ownerScheduleForm45;
ownerScheduleForm45 = (kind, id) =>
  kind === 'online'
    ? fixedTestForm46('online', id)
    : kind === 'test'
      ? fixedTestOnly47(kind, id)
      : undefined;
// Reading and confirming are separate steps, both retained across devices.
let inboxKind48 = 'workshop',
  inboxBucket48 = 'pending';
function workshopSchedule61(a) {
  if (a.id == null) return null;
  return (
    (S.workshop_schedule || []).find((r) => String(r.id) === String(a.id) && r.date) ||
    (S.in_person_agenda || [])
      .filter((r) => r.kind === 'workshop')
      .find((r) => (r.participants || []).some((p) => String(p.id) === String(a.id)))
  );
}
function workshopTotals61() {
  const rows = S.workshops || [],
    scheduled = rows.filter((a) => applicationBucket48(a, 'workshop') === 'confirmed'),
    sessions = (S.in_person_agenda || []).filter((r) => r.kind === 'workshop');
  return `<p class="notice"><strong>${scheduled.length} inscrições com data · ${sessions.length} turmas na agenda</strong><br>Uma turma pode ter várias alunas. Os pontos indicam dias com compromissos, não o número de inscrições.</p>`;
}
function applicationBucket48(a, kind) {
  if (['Recusada', 'Suspensa', 'Cancelada', 'cancelled', 'rejected'].includes(a.status))
    return 'archive';
  if (
    (kind === 'professional' && a.status === 'Integrada') ||
    (kind === 'workshop' && !!workshopSchedule61(a))
  )
    return 'confirmed';
  return 'pending';
}
function inboxRecords48(kind) {
  return kind === 'workshop' ? S.workshops || [] : S.applications || [];
}
function inboxLabels48(kind) {
  return kind === 'workshop'
    ? [
        ['pending', 'Workshops por confirmar', 'Inscrições ainda sem data'],
        ['confirmed', 'Workshops confirmados', 'Inscrições com data na agenda'],
      ]
    : [
        ['pending', 'Candidaturas por confirmar', 'A aguardar a sua decisão'],
        ['confirmed', 'Equipa confirmada', 'Aceites na equipa'],
      ];
}
function inboxRows48(kind, bucket = inboxBucket48) {
  const query = applicationSearch43.toLocaleLowerCase('pt-PT'),
    rows = inboxRecords48(kind)
      .filter(
        (a) =>
          applicationBucket48(a, kind) === bucket &&
          [a.name, a.phone, a.email, a.course, ...(a.skills || []), a.status]
            .join(' ')
            .toLocaleLowerCase('pt-PT')
            .includes(query),
      )
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  return (
    rows
      .map(
        (a) =>
          `<button type="button" class="application-row43 inbox-row48" data-open-application43="${kind === 'workshop' ? 'w' : 'p'}-${a.id}"><span class="avatar">${esc(initials(a.name || '?'))}</span><span><strong>${esc(a.name)}</strong><span>${kind === 'workshop' ? 'Workshop de ' + esc(a.course) : esc((a.skills || []).join(' · '))}</span><small>${esc(kind === 'workshop' ? (workshopSchedule61(a) ? 'Data: ' + new Date(workshopSchedule61(a).date + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }) : 'Sem data · ' + a.status) : a.status === 'Integrada' ? 'Aceite na equipa' : a.status)}</small></span><span aria-hidden="true">›</span></button>`,
      )
      .join('') || '<p class="empty-state">Não há inscrições nesta categoria.</p>'
  );
}
function inboxPage48(kind) {
  const records = inboxRecords48(kind),
    labels = inboxLabels48(kind),
    count = (bucket) => records.filter((a) => applicationBucket48(a, kind) === bucket).length;
  return (
    head(
      kind === 'workshop' ? 'Inscrições de workshop' : 'Candidaturas à equipa',
      'Todos os pedidos ficam por confirmar até à sua aceitação.',
    ) +
    `<div class="inbox-types48"><button type="button" class="btn ${kind === 'workshop' ? 'primary' : ''}" data-inbox-kind48="workshop">Workshops</button><button type="button" class="btn ${kind === 'professional' ? 'primary' : ''}" data-inbox-kind48="professional">Equipa</button></div><nav class="inbox-tabs48" aria-label="Estado das inscrições">${labels.map(([id, label, note]) => `<button type="button" class="inbox-tab48 ${inboxBucket48 === id ? 'selected' : ''}" data-inbox-bucket48="${id}" aria-pressed="${inboxBucket48 === id}"><strong>${count(id)}</strong><span>${label}</span><small>${note}</small></button>`).join('')}</nav><section class="panel application-list43"><div class="inbox-list-header48"><h2>${labels.find(([id]) => id === inboxBucket48)?.[1] || 'Arquivo'}</h2><button class="text-btn" type="button" data-inbox-bucket48="archive">Arquivo · ${count('archive')}</button></div>${kind === 'workshop' && inboxBucket48 === 'confirmed' ? workshopTotals61() : ''}<label class="field">Procurar por nome ou técnica<input type="search" data-application-search43 value="${esc(applicationSearch43)}" placeholder="Nome, técnica, contacto…"></label><div id="application-rows43">${inboxRows48(kind)}</div></section>`
  );
}
const recruitmentBefore48 = recruitment;
recruitment = () => (S.user.role === 'admin' ? inboxPage48(inboxKind48) : recruitmentBefore48());
const workshopsBefore48 = workshopPanel;
workshopPanel = () => (S.user.role === 'admin' ? inboxPage48('workshop') : workshopsBefore48());
const rowsBefore48 = applicationRows43;
applicationRows43 = () =>
  S.user.role === 'admin'
    ? inboxRows48(page === 'workshops' ? 'workshop' : inboxKind48)
    : rowsBefore48();

window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.inboxKind48) {
      e.preventDefault();
      e.stopImmediatePropagation();
      inboxKind48 = b.dataset.inboxKind48;
      inboxBucket48 = 'pending';
      applicationSearch43 = '';
      page = inboxKind48 === 'workshop' ? 'workshops' : 'recruitment';
      render();
      return;
    }
    if (b.dataset.inboxBucket48) {
      e.preventDefault();
      e.stopImmediatePropagation();
      inboxBucket48 = b.dataset.inboxBucket48;
      render();
    }
  },
  true,
);

const inboxNav48 = navItems;
navItems = () => {
  const items = inboxNav48();
  if (S.user.role === 'admin')
    for (const item of items) {
      if (item[0] === 'workshops') item[2] = 'Workshops';
      if (item[0] === 'recruitment') item[2] = 'Equipa';
    }
  return items;
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-page]');
    if (S?.user.role !== 'admin' || !b) return;
    if (b.dataset.page === 'workshops' || b.dataset.page === 'recruitment') {
      const next = b.dataset.page === 'workshops' ? 'workshop' : 'professional';
      if (inboxKind48 !== next) {
        inboxKind48 = next;
        inboxBucket48 = 'pending';
        applicationSearch43 = '';
      }
    }
  },
  true,
);

// Public entry replaces account creation for clients and workshop students.
const loginBefore52 = login;
login = () =>
  window.VQGuest.open({
    panelUrl: cloudIdentity?.registered ? '/?meu_painel=1' : null,
    clientAuthenticated: !!cloudIdentity?.authenticated,
    clientSignIn: () => {
      location.href = signInFor('/?finalizar_reserva=1');
    },
    workshopAuthenticated: !!cloudIdentity?.authenticated,
    workshopSignIn: () => {
      location.href = signInFor('/?inscrever_workshop=1');
    },
    professional: () => {
      portfolioOnly = true;
      entryRole = 'professional';
      if (cloudIdentity?.authenticated) registration();
      else location.href = signInFor('/?portfolio=1');
    },
    access: () => {
      if (cloudIdentity?.registered) run(refresh);
      else location.href = signInFor('/?painel=1');
    },
  });
const renderBefore52 = render;
render = () => {
  window.VQGuest.close();
  renderBefore52();
  if (
    S?.professional?.active &&
    S.user.role === 'professional' &&
    ['dashboard', 'profile', 'availability'].includes(page)
  ) {
    const url = new URL('/?profissional=' + S.professional.user_id, location.origin).href;
    $('.content,.journey-body')?.insertAdjacentHTML(
      'afterbegin',
      `<section class="panel professional-share52"><h2>O meu link de reservas</h2><p>Partilha com as tuas clientes. Reservam sem conta; a Viquissil recebe 10% do serviço.</p><label class="field">Link pessoal<input readonly value="${esc(url)}" aria-label="Link pessoal de reservas"></label><button type="button" class="btn primary" data-copy-professional52>Copiar link</button></section>`,
    );
  }
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-copy-professional52]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      await navigator.clipboard.writeText(
        new URL('/?profissional=' + S.professional.user_id, location.origin).href,
      );
      b.textContent = '✓ Link copiado';
    });
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('[data-action="support"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = 'https://www.instagram.com/viquissil?srtk=ZzR1bDExMmN6ZWl2&utm_source=qr';
  },
  true,
);
const guidedErrorBefore55 = guidedError;
guidedError = (message) => {
  guidedErrorBefore55(message);
  if (!guided) return;
  const key = wizardSteps()[guided.step],
    form = $('#guided-form');
  if (!form) return;
  const controls = [...form.querySelectorAll('[name="' + key + '"]')];
  const target =
    controls.find((x) => !x.value || (x.type === 'checkbox' && !x.checked)) ||
    controls[0] ||
    form.querySelector('.guided-choices,.compact-techniques,.panel') ||
    form;
  window.VQFeedback?.mark(target, String(message));
  window.VQFeedback?.reveal(target);
};
const stagesBefore55 = specialStages;
specialStages = () => stagesBefore55().filter((s) => s[0] !== 'texture');
const workshopPanelBefore57 = workshopPanel;
workshopPanel = () => {
  const html = workshopPanelBefore57();
  if (S.user.role === 'admin') return html;
  const courses = [...new Set((S.workshops || []).map((w) => w.course))];
  return (
    html +
    courses
      .map((course) => {
        const items = M.lists[M.groupFor(course)] || [];
        return `<section class="panel materials-after57"><h2>Materiais · ${esc(course)}</h2><p class="materials-required55"><strong>É obrigatório levar TODOS os materiais. Sem o kit completo, o workshop não se realiza.</strong></p><ul>${items.map((item) => '<li>' + esc(item) + '</li>').join('')}</ul><a class="btn" href="/?materiais=${encodeURIComponent(course)}">Abrir e guardar a lista de materiais</a></section>`;
      })
      .join('')
  );
};

function workshopMessages64() {
  return (S.workshop_confirmations || [])
    .map(
      (info) =>
        `<section class="panel workshop-confirmation64"><span class="eyebrow">MENSAGEM DA VIQUISSIL</span><h2>O teu workshop está confirmado!</h2><button class="btn" type="button" data-workshop-refresh65>Atualizar informações</button><h3>${esc(info.course)}</h3><p class="tiny">Realização com um mínimo de 2 alunas.</p>${commitmentCard47(info.date, info.start, info.end, 'Workshop confirmado')}<p><strong>Morada</strong><br>${esc(info.location.address)}<br>${esc(info.location.postal_code)} ${esc(info.location.locality)}</p><p><strong>Contacto: <a href="tel:${esc(info.location.phone)}">${esc(info.location.phone)}</a></strong></p><details open><summary>Materiais que tens de levar</summary><p><strong>É obrigatório trazer o kit completo. Sem todos os materiais, o workshop não se realiza.</strong></p>${info.brand_requirement ? `<p class="materials-required55"><strong>${esc(info.brand_requirement)}</strong></p>` : ''}<ul>${info.materials.map((item) => `<li>${esc(item)}</li>`).join('')}</ul><a class="btn" href="/?materiais=${encodeURIComponent(info.course)}">Abrir e guardar lista</a></details></section>`,
    )
    .join('');
}
const messagesPanel64 = workshopPanel;
workshopPanel = () =>
  S.user.role === 'admin'
    ? messagesPanel64()
    : (S.workshops || [])
        .filter(
          (a) =>
            a.cancellation_action && ['Cancelada', 'Aceite · aguarda turma'].includes(a.status),
        )
        .map(
          (a) =>
            `<section class="panel"><h2>${a.status === 'Cancelada' ? 'Workshop cancelado' : 'Workshop por remarcar'}</h2><p>${esc(a.course)}</p><p>${esc(a.cancellation_note || 'A direção irá contactar-te com mais informações.')}</p></section>`,
        )
        .join('') +
      workshopMessages64() +
      messagesPanel64();
const studentRender60 = render;
render = () => {
  if (
    (S?.user.workshop_student || (S?.workshops || []).length) &&
    !S.user.customer_account &&
    S.user.role === 'client'
  ) {
    $('#app').innerHTML = shell(
      '<nav class="quick-actions"><button class="btn" data-page="workshops">Workshops</button><button class="btn" data-page="agenda">Agenda</button></nav>' +
        (page === 'agenda'
          ? participantCalendar73()
          : '<h1>Os meus workshops</h1><a class="btn" href="/?inscrever_workshop=1">Inscrever-me noutro workshop</a><a class="btn" href="/?reservar=1">Voltar ao início</a>' +
            workshopPanel()),
    );
    return;
  }
  studentRender60();
};
const resultDetail60 = detail;
detail = (id) => {
  resultDetail60(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (!b || b.status !== 'completed') return;
  const own = b.professional_id === S.user.id;
  if (S.user.role === 'admin' || own) {
    $('#modal').insertAdjacentHTML(
      'beforeend',
      `<section class="panel"><h2>Fotografias do resultado do atendimento</h2>${(b.result_photos || []).map((p) => '<a href="' + esc(p.url) + '" target="_blank" rel="noopener"><img class="result-photo60" src="' + esc(p.url) + '" alt="Resultado do atendimento"></a>').join('')}${own ? `<form id="result-photos60" data-booking="${b.id}"><label class="field">Adicionar fotografias do resultado<input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" required></label><p>Até 10 fotografias por atendimento, com 3 MB por fotografia. Visíveis à direção.</p><button type="submit" class="btn primary">Enviar resultado à direção</button><p role="alert" class="form-error"></p></form>` : !b.result_photos?.length ? '<p>A profissional ainda não enviou fotografias.</p>' : ''}</section>`,
    );
  }
};
window.addEventListener(
  'submit',
  (e) => {
    const form = e.target;
    if (form.id !== 'result-photos60') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const button = form.querySelector('[type=submit]'),
        out = form.querySelector('[role=alert]');
      button.disabled = true;
      try {
        const files = [...new FormData(form).getAll('photos')].filter((f) => f.size);
        if (
          !files.length ||
          files.length > 10 ||
          files.some(
            (f) => f.size > 3000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
          )
        )
          throw Error('Escolhe até 10 fotografias JPEG, PNG ou WebP, com 3 MB por fotografia.');
        const resultPhotos = [];
        for (const file of files) resultPhotos.push(await readFileData(file));
        await api('bookings/' + form.dataset.booking + '/result-photos', 'POST', { resultPhotos });
        await refresh();
        detail(form.dataset.booking);
        toast('Fotografias do resultado enviadas à direção.');
      } catch (err) {
        out.textContent = err.message;
      } finally {
        button.disabled = false;
      }
    });
  },
  true,
);

// Owner calendar overview and workshop management.
let agendaMode65 = 'day';
sessionLabel43.personal = 'Pessoal';
const agendaBefore65 = myAgenda;
function summaryEvent65(r) {
  return `<button type="button" class="agenda-item65 color-${esc(r.kind)}" data-${r.kind === 'personal' ? 'personal-edit65' : 'agenda-event43'}="${esc(r.kind === 'personal' ? r.id.slice(9) : r.id)}"><strong>${esc(r.time)}–${esc(eventEnd43(r))} · ${esc(r.title || sessionLabel43[r.kind] || r.kind)}</strong><span>${r.participants.map((p) => esc(p.name) + ' · ' + esc((p.techniques || []).join(', '))).join('<br>')}</span></button>`;
}
myAgenda = () => {
  if (S.user.role !== 'admin') return '';
  const date = agendaDate43,
    d = new Date(date + 'T12:00Z'),
    monday = dayShift43(date, -((d.getUTCDay() + 6) % 7)),
    days =
      agendaMode65 === 'week' ? Array.from({ length: 7 }, (_, i) => dayShift43(monday, i)) : [date];
  const controls = `<div class="agenda-controls65"><button class="btn" data-personal-new65>+ Pessoal</button><button class="btn ${agendaMode65 === 'day' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="day">Dia</button><button class="btn ${agendaMode65 === 'week' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="week">Semana</button><button class="btn ${agendaMode65 === 'hours' ? 'primary' : ''}" data-agenda-mode65="hours">Horas</button></div>`;
  if (agendaMode65 === 'hours') return controls + agendaBefore65();
  return (
    head('Agenda pessoal', '') +
    controls +
    `<section class="agenda-overview65"><button class="btn" type="button" data-month-toggle46>Calendário mensal ▾</button>${monthOpen46 ? calendarMonth46() : ''}<nav><button class="btn" data-agenda-shift43="${agendaMode65 === 'week' ? -7 : -1}">‹</button><label>Escolher data<input type="date" data-overview-date65 value="${date}"></label><button class="btn" data-agenda-today43>Hoje</button><button class="btn" data-agenda-shift43="${agendaMode65 === 'week' ? 7 : 1}">›</button></nav>${days
      .map((day) => {
        const events = (S.in_person_agenda || []).filter((r) => r.date === day);
        return `<section class="overview-day65"><button class="day-heading65" data-agenda-day43="${day}"><strong>${esc(new Date(day + 'T12:00Z').toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }))}</strong><span>${events.length} compromissos</span></button>${agendaMode65 === 'week' ? `<details><summary>${events.map((r) => esc(r.time) + ' ' + esc(r.title || sessionLabel43[r.kind])).join(' · ') || 'Livre'}</summary>${events.map(summaryEvent65).join('')}</details>` : events.map(summaryEvent65).join('') || '<p>Livre · sem compromissos</p>'}</section>`;
      })
      .join(
        '',
      )}</section><details class="panel"><summary>Workshops a remarcar para novembro</summary>${
      (S.workshops || [])
        .filter((a) => {
          const r = workshopSchedule61(a);
          return r && r.date > '2026-11-30';
        })
        .map(
          (a) =>
            `<button class="application-row43" data-open-application43="w-${a.id}">${esc(a.name)} · ${esc(a.course)} · Alterar data</button>`,
        )
        .join('') || '<p>Nenhum workshop de dezembro por remarcar.</p>'
    }</details>`
  );
};
function personalForm65(id, occurrence) {
  const r = (S.personal_events || []).find((e) => e.id === Number(id));
  modal(`<h2>${r ? 'Editar' : 'Adicionar'} compromisso pessoal</h2><form id="personal-form65" data-id="${r?.id || ''}">${r ? `<button type="button" class="btn" style="color:#ba2525;border-color:#ba2525" data-personal-delete71="${r.id}" data-occurrence71="${esc(occurrence || agendaDate43)}">Eliminar compromisso</button>` : ''}<label class="field">Título<input name="title" maxlength="120" required value="${esc(r?.title || '')}"></label><label class="field">Data<input name="date" type="date" required value="${esc(r?.date || agendaDate43)}"></label><label class="field">Início<input name="start" type="time" required value="${r?.start || '09:00'}"></label><label class="field">Fim<input name="end" type="time" required value="${r?.end || '10:00'}"></label><label class="field">Marcador<select name="category"><option value="personal">Pessoal</option><option value="school" ${r?.category === 'school' ? 'selected' : ''}>Escola</option><option value="driving" ${r?.category === 'driving' ? 'selected' : ''}>Aula de condução</option></select></label>
<label class="field">Repetição<select name="recurrence" data-recurrence94>${[
    ['none', 'Não repetir'],
    ['weekly', 'Semanalmente'],
    ['monthly', 'Mensalmente'],
  ]
    .map(
      ([value, label]) =>
        `<option value="${value}" ${window.VQRecurrence.frequency(r || {}) === value ? 'selected' : ''}>${label}</option>`,
    )
    .join('')}</select></label>
<fieldset class="repeat-days69" data-weekly94 ${window.VQRecurrence.frequency(r || {}) === 'weekly' ? '' : 'hidden'}><legend>Dias da semana</legend>
${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
  .map((label, index) => {
    const day = (index + 1) % 7;
    return `<label><input type="checkbox" name="weekdays" value="${day}" ${r?.weekdays?.includes(day) ? 'checked' : ''}>${label}</label>`;
  })
  .join('')}
</fieldset><p data-monthly94 ${window.VQRecurrence.frequency(r || {}) === 'monthly' ? '' : 'hidden'}>No mesmo dia de cada mês. Os meses sem esse dia são ignorados.</p><label class="field" data-until94 ${window.VQRecurrence.frequency(r || {}) === 'none' ? 'hidden' : ''}>Repetir até (opcional)<input name="repeat_until" ${window.VQRecurrence.frequency(r || {}) === 'none' ? 'disabled' : ''} type="date" min="${esc(r?.date || agendaDate43)}" value="${esc(r?.repeat_until || '')}"><small>Deixa em branco para repetir sem data de fim.</small></label>${r && window.VQRecurrence.frequency(r) !== 'none' ? '<p>As alterações aplicam-se a toda a série.</p>' : ''}<label class="field">Notas<textarea name="notes">${esc(r?.notes || '')}</textarea></label><p role="alert"></p><button class="btn primary" type="submit">Guardar</button>${r ? `<button type="button" class="btn" data-personal-delete71="${r.id}" data-occurrence71="${esc(occurrence || agendaDate43)}">Eliminar compromisso</button>` : ''}</form>`);
}
const detailsBefore65 = applicationDetails43;
applicationDetails43 = (key) => {
  detailsBefore65(key);
  if (S.user.role !== 'admin' || !key.startsWith('w-')) return;
  const a = (S.workshops || []).find((a) => a.id === Number(key.slice(2)));
  if (!a) return;
  const scheduled = workshopSchedule61(a),
    active = ['Recebida', 'Aceite · aguarda turma', 'Confirmada'].includes(a.status);
  const finished =
    a.status === 'Concluída' ||
    (a.status === 'Confirmada' &&
      scheduled?.date &&
      scheduled.date + 'T18:00' <=
        new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Europe/Lisbon',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        })
          .format(new Date())
          .replace(' ', 'T'));
  $('#modal')
    .querySelector('.application-detail43')
    ?.insertAdjacentHTML(
      'beforeend',
      `<section class="panel"><h3>Gerir workshop</h3>${active ? `<details><summary>Alterar data ou técnica</summary><form id="workshop-manage65" data-id="${a.id}"><label class="field">Técnica<select name="course">${WQ.courses.map((c) => `<option ${c === a.course ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label class="field">Nova data · novembro de 2026<input name="date" type="date" required min="${todayLocal()}" max="2026-11-30" value="${scheduled?.date <= '2026-11-30' ? scheduled.date : ''}"></label><p>08h–18h. A formanda recebe as informações atualizadas no painel.</p><p role="alert"></p><button class="btn primary" type="submit">Guardar data e técnica</button></form></details><button type="button" class="btn" data-workshop-cancel73="${a.id}">Desmarcar ou cancelar workshop</button>` : ''}${finished ? `<button type="button" class="btn primary" data-workshop-pro65="${a.id}">Aceitar como profissional · ${esc(a.course)}</button>` : ''}</section>`,
    );
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-workshop-refresh65')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      run(refresh);
      return;
    }
    if (
      b.dataset.agendaMode65 ||
      b.hasAttribute('data-personal-new65') ||
      b.dataset.personalEdit65 ||
      b.dataset.personalCancel65 ||
      b.dataset.workshopPro65
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (b.dataset.agendaMode65) {
        agendaMode65 = b.dataset.agendaMode65;
        monthOpen46 = false;
        render();
        return;
      }
      if (b.hasAttribute('data-personal-new65') || b.dataset.personalEdit65) {
        personalForm65(b.dataset.personalEdit65, b.dataset.occurrence71);
        return;
      }
      run(async () => {
        await api(
          b.dataset.personalCancel65 ? 'agenda/personal' : 'workshops/professional',
          'POST',
          {
            id: Number(b.dataset.personalCancel65 || b.dataset.workshopPro65),
            cancel: !!b.dataset.personalCancel65,
            occurrence: b.dataset.occurrence71 || undefined,
          },
        );
        close();
        await refresh();
        toast(
          b.dataset.workshopPro65
            ? 'Acesso profissional atribuído à mesma conta.'
            : 'Compromisso retirado.',
        );
      });
    }
  },
  true,
);
window.addEventListener(
  'change',
  (e) => {
    if (e.target.hasAttribute?.('data-overview-date65')) {
      agendaDate43 = e.target.value;
      render();
    }
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (!['personal-form65', 'workshop-manage65', 'workshop-panel65'].includes(f.id)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const b = f.querySelector('[type=submit]');
      b.disabled = true;
      try {
        await api(
          f.id === 'personal-form65'
            ? 'agenda/personal'
            : f.id === 'workshop-panel65'
              ? 'workshops/panel'
              : 'workshops/manage',
          'POST',
          {
            ...Object.fromEntries(new FormData(f)),
            ...(f.id === 'personal-form65'
              ? { weekdays: new FormData(f).getAll('weekdays').map(Number) }
              : {}),
            id: Number(f.dataset.id) || undefined,
          },
        );
        close();
        await refresh();
        toast('Guardado. As informações do painel foram atualizadas.');
      } catch (err) {
        f.querySelector('[role=alert]').textContent = err.message;
        b.disabled = false;
      }
    });
  },
  true,
);
const dashboardBefore65 = dashboard;
dashboard = () =>
  S.user.role === 'admin'
    ? dashboardBefore65()
    : ((S.workshops || []).length
        ? `<section class="panel"><h2>Os meus workshops</h2><button class="btn primary" data-page="workshops">Ver confirmação, data, morada e materiais</button></section>`
        : '') + dashboardBefore65();
window.addEventListener('focus', () => {
  if (S && !$('#modal')?.open) run(refresh);
});

// CEO calendar: configurable time grid, one column per selected day.
agendaMode65 = 'week';
function ceoGrid67(days, ownEvents) {
  const preferences = S.ceo_calendar || { start: '08:00', end: '21:00', interval: 60 },
    events = ownEvents || days.flatMap(agendaEvents69);
  let start = minute43(preferences.start),
    end = minute43(preferences.end);
  if (events.length) {
    start = Math.min(start, ...events.map((r) => minute43(r.time)));
    end = Math.max(end, ...events.map((r) => minute43(eventEnd43(r))));
  }
  const interval = Number(preferences.interval) || 60,
    count = Math.ceil((end - start) / interval),
    finish = start + count * interval,
    time = (n) =>
      String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  return `<div class="ceo-grid67" style="--days:${days.length};--rows:${count}"><div class="ceo-axis67">Hora</div>${days.map((day) => `<button class="ceo-day67 ${day === todayLocal() ? 'today' : ''}" data-ceo-day67="${day}"><strong>${esc(new Date(day + 'T12:00Z').toLocaleDateString('pt-PT', { weekday: 'short', timeZone: 'UTC' }))}</strong><span>${Number(day.slice(-2))}</span></button>`).join('')}<div class="ceo-times67">${Array.from({ length: count }, (_, i) => `<time style="top:${(100 * i) / count}%">${time(start + i * interval)}</time>`).join('')}<time style="top:100%">${time(finish)}</time></div>${days
    .map((day) => {
      const entries = calendarLayout46(events.filter((r) => r.date === day));
      return `<div class="ceo-column67" style="--rows:${count}">${Array.from({ length: count }, () => '<div class="ceo-cell67"></div>').join('')}${entries.map((r) => `<button data-occurrence71="${esc(day)}" class="ceo-event67 ceo-kind-${esc(r.category || r.kind)}" style="top:${(100 * (r.start - start)) / (finish - start)}%;height:${(100 * (r.finish - r.start)) / (finish - start)}%;left:${(100 * r.lane) / r.lanes}%;width:${100 / r.lanes}%" data-${ownEvents ? 'participant-event73' : r.kind === 'personal' ? 'personal-edit65' : 'agenda-event43'}="${esc(r.kind === 'personal' ? r.id.slice(9) : r.id)}" aria-label="${esc(day + ' ' + r.time + '–' + eventEnd43(r) + ' ' + (r.title || sessionLabel43[r.kind]) + ' ' + r.participants.map((p) => p.name).join(', '))}"><strong>${esc(r.time)}–${esc(eventEnd43(r))}</strong><b>${esc(r.title || sessionLabel43[r.kind])}</b>${r.participants.map((p) => `<span>${esc(p.name)}</span>`).join('')}</button>`).join('')}</div>`;
    })
    .join('')}</div>`;
}
const ceoPrior67 = myAgenda;
myAgenda = () => {
  if (S.user.role !== 'admin') return '';
  if (agendaMode65 === 'hours') return ceoPrior67();
  const day = agendaDate43,
    date = new Date(day + 'T12:00Z'),
    monday = dayShift43(day, -((date.getUTCDay() + 6) % 7)),
    days =
      agendaMode65 === 'day' ? [day] : Array.from({ length: 7 }, (_, i) => dayShift43(monday, i)),
    view = S.ceo_calendar || { start: '08:00', end: '21:00', interval: 60 };
  return `<section class="ceo-calendar67"><header class="ceo-brand67"><h1><img class="ceo-logo69" src="/assets/viquissil-original.png?v=black-1" alt="Viquissil — Serviços de beleza"></h1><p>Agenda pessoal</p></header><div class="ceo-tools67"><button class="btn" data-personal-new65>+ Pessoal</button><button class="btn ${agendaMode65 === 'day' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="day">Dia</button><button class="btn ${agendaMode65 === 'week' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="week">Semana</button><button class="btn ${monthOpen46 ? 'primary' : ''}" data-month-toggle46 aria-expanded="${monthOpen46}">Mês</button></div><nav class="ceo-navigation67"><button class="btn" data-agenda-shift43="${agendaMode65 === 'day' ? -1 : -7}" aria-label="Período anterior">‹</button><label><input type="date" aria-label="Data do calendário" value="${day}" data-overview-date65></label><button class="btn" data-agenda-today43>Hoje</button><button class="btn" data-agenda-shift43="${agendaMode65 === 'day' ? 1 : 7}" aria-label="Período seguinte">›</button></nav>${monthOpen46 ? calendarMonth46(day => agendaEvents69(day).filter(r => r.kind === 'personal')) : ceoGrid67(days, days.flatMap(agendaEvents69).filter(r => r.kind === 'personal'))}
<div class="ceo-legend68" aria-label="Tipos de compromisso">
  <span class="ceo-kind-personal">Pessoal</span><span class="ceo-kind-school">Escola</span><span class="ceo-kind-driving">Aula de condução</span>
</div></section>`;
};
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ceoDay67) {
      e.preventDefault();
      e.stopImmediatePropagation();
      agendaDate43 = b.dataset.ceoDay67;
      agendaMode65 = 'day';
      render();
      return;
    }
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-personal-delete71]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const r = (S.personal_events || []).find((r) => r.id === Number(b.dataset.personalDelete71));
    if (!r) return;
    const day = b.dataset.occurrence71 || agendaDate43;
    modal(
      `<h2>Eliminar compromisso</h2><p>${esc(r.title)}</p>${window.VQRecurrence.frequency(r) !== 'none' ? `<p>Este compromisso repete-se. Escolhe o que queres eliminar.</p><button class="btn" data-personal-cancel65="${r.id}" data-occurrence71="${esc(day)}">Eliminar apenas ${esc(new Date(day + 'T12:00Z').toLocaleDateString('pt-PT', { timeZone: 'UTC' }))}</button><button class="btn" style="color:#ba2525" data-personal-cancel65="${r.id}">Eliminar toda a série</button>` : `<p>Confirmas a eliminação deste compromisso?</p><button class="btn" style="color:#ba2525" data-personal-cancel65="${r.id}">Confirmar eliminação</button>`}`,
    );
  },
  true,
);
const participantNav73 = navItems;
navItems = () => {
  const n = participantNav73();
  if (['client', 'professional'].includes(S.user.role) && !n.some((item) => item[0] === 'agenda'))
    n.push(['agenda', 'calendar', S.user.role === 'admin' ? 'Agenda pessoal' : 'Agenda']);
  return n;
};
const participantContent73 = content;
content = () =>
  page === 'agenda' && S.user.role !== 'admin' ? participantCalendar73() : participantContent73();
function participantCalendar73() {
  const day = agendaDate43,
    date = new Date(day + 'T12:00Z'),
    monday = dayShift43(day, -((date.getUTCDay() + 6) % 7));
  const days =
    agendaMode65 === 'day' ? [day] : Array.from({ length: 7 }, (_, i) => dayShift43(monday, i));
  const events = S.participant_agenda || [];
  return (
    head('A minha agenda', 'Os teus workshops e marcações Viquissil.') +
    `<section class="participant-calendar73"><nav class="quick-actions"><button class="btn ${agendaMode65 === 'day' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="day">Dia</button><button class="btn ${agendaMode65 === 'week' && !monthOpen46 ? 'primary' : ''}" data-agenda-mode65="week">Semana</button><button class="btn ${monthOpen46 ? 'primary' : ''}" data-month-toggle46>Mês</button></nav><nav class="ceo-navigation67"><button class="btn" data-agenda-shift43="${agendaMode65 === 'day' ? -1 : -7}" aria-label="Período anterior">‹</button><label><input type="date" value="${day}" data-overview-date65 aria-label="Data da agenda"></label><button class="btn" data-agenda-today43>Hoje</button><button class="btn" data-agenda-shift43="${agendaMode65 === 'day' ? 1 : 7}" aria-label="Período seguinte">›</button></nav>${
      monthOpen46
        ? calendarMonth46((day) => events.filter((r) => r.date === day))
        : ceoGrid67(
            days,
            events.filter((r) => days.includes(r.date)),
          )
    }</section>`
  );
}
window.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.workshopCancel73) {
      e.preventDefault();
      e.stopImmediatePropagation();
      modal(
        `<h2>Desmarcar ou cancelar workshop</h2><form id="workshop-cancel73" data-id="${b.dataset.workshopCancel73}"><label class="field">Ação<select name="mode"><option value="unassign">Desmarcar e combinar nova data</option><option value="cancel">Cancelar inscrição</option></select></label><label class="field">Motivo (opcional)<textarea name="note" maxlength="2000" placeholder="Por exemplo, a aluna cancelou ou não atendeu a chamada"></textarea></label><p>A vaga fica disponível e a formanda recebe a atualização no painel.</p><p role="alert"></p><button class="btn primary" type="submit">Confirmar</button></form>`,
      );
      return;
    }
    if (!b.dataset.participantEvent73) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const event = (S.participant_agenda || []).find((r) => r.id === b.dataset.participantEvent73);
    if (!event) return;
    if (event.booking_id) {
      detail(event.booking_id);
      return;
    }
    const info = (S.workshop_confirmations || []).find(
      (w) => w.application_id === event.application_id,
    );
    modal(
      `<h2>${esc(event.title)}</h2>${commitmentCard47(event.date, event.time, event.end, 'Marcação Viquissil')}${info ? `<p>${esc(info.location.address)}<br>${esc(info.location.postal_code)} ${esc(info.location.locality)}</p><p><a href="tel:${esc(info.location.phone)}">${esc(info.location.phone)}</a></p><h3>Materiais obrigatórios</h3><p><strong>${esc(info.brand_requirement || 'Traz o kit completo.')}</strong></p><ul>${info.materials.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}`,
    );
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target;
    if (f.id !== 'workshop-cancel73') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const button = f.querySelector('[type=submit]');
      button.disabled = true;
      try {
        await api('workshops/cancel', 'POST', {
          ...Object.fromEntries(new FormData(f)),
          id: Number(f.dataset.id),
        });
        openApplicationKey43 = null;
        close();
        await refresh();
        toast('Workshop atualizado. A vaga foi libertada.');
      } catch (err) {
        f.querySelector('[role=alert]').textContent = err.message;
        button.disabled = false;
      }
    });
  },
  true,
);
const participantRender73 = render;
render = () => {
  if (
    S &&
    S.user.role !== 'admin' &&
    (page === 'agenda' ||
      (S.professional_pending &&
        (S.workshops || []).length &&
        ['dashboard', 'workshops'].includes(page)))
  ) {
    $('#app').innerHTML = shell(
      '<nav class="quick-actions"><button class="btn" data-page="dashboard">Início</button><button class="btn" data-page="workshops">Workshops</button><button class="btn" data-page="agenda">Agenda</button></nav>' +
        (page === 'agenda' ? participantCalendar73() : workshopPanel()),
    );
    return;
  }
  participantRender73();
};
function ilianaCard74(profile) {
  if (!profile) return '';
  return `<section class="panel iliana-card74">${profile.photo ? `<img src="${esc(profile.photo)}" alt="Fotografia de ${esc(profile.name)}">` : ''}<div><h2>${esc(profile.name)}</h2><p>${esc(profile.about)}</p><a class="btn" href="tel:${esc(profile.phone)}">${esc(profile.phone)}</a></div></section>`;
}
async function copyVipInvitation74(button, bookingId) {
  const result = await api('vip/invitations', 'POST', { booking_id: bookingId });
  const link = new URL('/?vip=1&convite_vip=' + encodeURIComponent(result.token), location.origin)
    .href;
  try {
    await navigator.clipboard.writeText(link);
    button.textContent = '✓ Ligação copiada';
    toast('Partilha a ligação com o cliente para aceitar e registar-se.');
  } catch {
    modal(
      `<h2>Ligação VIP para o cliente</h2><p>O cliente aceita o convite e regista-se com o seu e-mail.</p><label class="field">Seleciona e copia<input readonly value="${esc(link)}"></label>`,
    );
  }
}
async function vipInvitationPage74(token) {
  const response = await fetch('/api/public/vip-invitation?token=' + encodeURIComponent(token), {
      credentials: 'same-origin',
      cache: 'no-store',
    }),
    info = await response.json();
  if (!response.ok) throw Error(info.error || 'Convite indisponível.');
  const b = info.booking,
    returnTo = '/?vip=1&convite_vip=' + encodeURIComponent(token);
  $('#app').innerHTML = shell(
    ilianaCard74(info.professional) +
      (b
        ? `<section class="panel"><h2>${esc(b.category)}</h2>${commitmentCard47(b.date, b.time, '', 'Atendimento com Iliana')}<p>${esc(b.city)}</p><h2>Total ${euro(b.total)}</h2></section>`
        : '<h1>O teu atendimento privado com Iliana</h1><p>Aceita o convite para escolher o serviço e fazer a tua marcação.</p>') +
      (cloudIdentity?.authenticated
        ? `<form class="panel" id="vip-accept74" data-token="${esc(token)}"><label class="field">E-mail da tua conta *<input type="email" name="email" required readonly value="${esc(cloudIdentity.email || '')}"></label><p>A marcação fica ligada a esta conta para consultares todas as informações.</p><label class="choice-small"><input type="checkbox" name="accept" required> Aceito o convite e as informações do atendimento com Iliana.</label><p role="alert"></p><button type="submit" class="btn primary">Aceitar e continuar</button></form>`
        : `<section class="panel"><p>Para aceitar, entra ou cria a tua conta com e-mail.</p><a class="btn primary" href="${esc(signInFor(returnTo))}" target="_top">Entrar ou registar-me para aceitar</a></section>`),
  );
}
const vipProfilePanel74 = vipPanel;
vipPanel = () =>
  S.user.role === 'admin'
    ? vipProfilePanel74()
    : ilianaCard74(S.iliana_profile) + vipProfilePanel74();
const vipDetail74 = detail;
detail = (id) => {
  vipDetail74(id);
  const booking = (S.bookings || []).find((b) => b.id === Number(id));
  if (!booking?.vip) return;
  if (S.user.role === 'admin')
    $('#modal').insertAdjacentHTML(
      'afterbegin',
      `<section class="panel"><button type="button" class="btn primary" data-vip-invite74="${booking.id}">Copiar ligação para o cliente aceitar</button></section>`,
    );
  else $('#modal').insertAdjacentHTML('afterbegin', ilianaCard74(S.iliana_profile));
};
window.addEventListener(
  'click',
  (e) => {
    const button = e.target.closest('[data-vip-invite74]');
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(() => copyVipInvitation74(button, Number(button.dataset.vipInvite74)));
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const form = e.target;
    if (form.id !== 'vip-accept74') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        const data = new FormData(form),
          response = await fetch('/api/public/vip-invitation', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              token: form.dataset.token,
              email: data.get('email'),
              accept: data.has('accept'),
            }),
          }),
          result = await response.json();
        if (!response.ok) throw Error(result.error || 'Não foi possível aceitar.');
        cloudIdentity = await api('identity');
        selectedPanel = null;
        vipMode = true;
        S = await api('state');
        if (S.user.role === 'professional') {
          personalMode = true;
          S = await api('client-state');
        }
        page = result.booking_id ? 'bookings' : 'services';
        history.replaceState(null, '', '/?vip=1');
        render();
        if (result.booking_id) detail(result.booking_id);
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message;
        button.disabled = false;
      }
    });
  },
  true,
);
function financeMetrics75() {
  const m = S.business_summary || {},
    rows = [
      [
        'Atendimentos',
        m.services?.total || 0,
        m.services?.clients || 0,
        'Percentagem da Viquissil',
      ],
      [
        'Workshops',
        m.training?.total || 0,
        m.training?.clients || 0,
        'Alunas com inscrição paga confirmada',
      ],
      [
        'Faturação da comunidade VIQUISSIL',
        m.community_turnover || 0,
        null,
        'Total dos atendimentos concluídos · VIQUISSIL e profissionais',
      ],
      ['Reembolsos / saídas', m.refunds || 0, null, 'Saídas registadas'],
      ['Saldo', m.balance || 0, null, 'Receitas registadas da VIQUISSIL'],
    ];
  return `<div class="stats finance-metrics77">${rows.map(([label, value, count, note]) => `<div class="stat"><div class="stat-head">${label}<span class="bubble">${icon('wallet')}</span></div><strong>${euro(value)}</strong>${count !== null ? `<div class="metric-count75"><b>${count}</b><span>${label === 'Workshops' ? 'alunas' : 'clientes'}</span></div>` : ''}<small>${note}</small></div>`).join('')}</div>`;
}
function customBookingForm75() {
  modal(
    `<h2>Marcação personalizada da Iliana</h2><form id="manual-custom75" data-request="${crypto.randomUUID()}"><div class="form-grid">${input('name', 'Nome do cliente')}${phoneField('phone', 'Telemóvel')}${input('service', 'Serviço personalizado')}<label class="field">Área<select name="category_id">${S.catalog.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>${input('price', 'Preço total (€)', 'number')}<label class="field">Duração (minutos)<input name="duration" type="number" min="15" max="720" step="15" value="60" required></label>${input('date', 'Data', 'date')}${input('time', 'Hora', 'time')}${input('address', 'Morada')}<label class="field">Zona<select name="city"><option>Lisboa</option><option>Margem Sul</option><option>Portugal continental</option></select></label><details><summary>E-mail (opcional)</summary>${input('email', 'E-mail (opcional)', 'email', '', false)}</details></div><label class="field">Observações<textarea name="notes" maxlength="2000"></textarea></label><label class="choice-small"><input type="checkbox" name="confirmed" checked> Confirmar o horário desta marcação</label><p>O pagamento será registado quando confirmares a receção.</p><p role="alert"></p><button type="submit" class="btn primary">Criar marcação personalizada</button></form>`,
  );
  $('#manual-custom75 [name=price]').setAttribute('step', '0.01');
  $('#manual-custom75 [name=price]').setAttribute('min', '0');
}
const customVip75 = vipPanel;
vipPanel = () =>
  S.user.role === 'admin'
    ? `<div class="quick-actions"><button class="btn primary" data-custom-booking75>Marcação personalizada</button></div>` +
      customVip75()
    : customVip75();
const permissionsPanel75 = accessPanel;
accessPanel = () =>
  permissionsPanel75() +
  `<section class="panel"><h2>Permissões de aprovação</h2>${(S.panel_access || []).map((person) => `<form class="approval-form75" data-user="${person.user_id}"><h3>${esc(person.name || person.email)}</h3><p>${esc(person.email)}</p><label class="choice-small"><input type="checkbox" name="bookings" ${person.approve_bookings ? 'checked' : ''}> Pode aprovar marcações</label><p role="alert"></p><button class="btn" type="submit">Guardar permissões</button></form>`).join('')}</section>`;
function hideApprovalControls75(root = document) {
  if (!S || S.user.role === 'admin') return;
  if (S.approval_permissions?.bookings === false)
    for (const button of root.querySelectorAll(
      '[data-book-action="accept"],[data-book-action="confirm_booking"],[value="confirm_payment"],[value="reject_payment"],#confirm-booking-form,[data-confirm-booking]',
    ))
      button.remove();
  if (S.approval_permissions?.professionals === false)
    for (const button of root.querySelectorAll(
      '[data-accept-team46],[data-toggle-pro],[data-application-status],[data-application],[data-workshop-pro65]',
    ))
      button.remove();
}
const approvalRender75 = render;
render = () => {
  approvalRender75();
  hideApprovalControls75();
};
const approvalDetail75 = detail;
detail = (id) => {
  approvalDetail75(id);
  hideApprovalControls75($('#modal'));
};
window.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('[data-custom-booking75]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    customBookingForm75();
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const form = e.target;
    if (form.id !== 'manual-custom75' && !form.classList.contains('approval-form75')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run(async () => {
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        const fd = new FormData(form),
          data = Object.fromEntries(fd);
        if (form.id === 'manual-custom75') {
          const result = await api('vip/custom-bookings', 'POST', {
            ...data,
            total: Math.round(Number(data.price) * 100),
            duration: Number(data.duration),
            confirmed: fd.has('confirmed'),
            request_id: form.dataset.request,
          });
          close();
          await refresh();
          detail(result.id);
          toast('Marcação personalizada criada.');
        } else {
          await api('approval-permissions', 'POST', {
            user_id: Number(form.dataset.user),
            bookings: fd.has('bookings'),
            professionals: fd.has('professionals'),
          });
          await refresh();
          toast('Permissões atualizadas.');
        }
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  },
  true,
);
const approvalApplication75 = applicationDetails43;
applicationDetails43 = (key) => {
  approvalApplication75(key);
  hideApprovalControls75($('#modal'));
};
startCloud();

// ── Online payments · Stripe Checkout ────────────────────────────────────────
// Amounts and statuses come from the server; the browser only asks for a Checkout URL.
// Payment confirmation happens exclusively through signature-verified Stripe webhooks.
const payLabels96 = {
  pending: 'Pagamento pendente',
  processing: 'Em processamento',
  confirmed: 'Pago',
  failed: 'Pagamento falhado',
  expired: 'Sessão expirada',
};
function payState96(b) {
  if (!b) return null;
  if (b.payment_status === 'confirmed') return 'confirmed';
  if (b.payment_status === 'processing') return 'processing';
  if (
    !(
      ['awaiting_payment', 'pending'].includes(b.status) ||
      (b.manual_custom && b.status === 'confirmed')
    )
  )
    return null;
  if (['failed', 'expired'].includes(b.stripe_status)) return b.stripe_status;
  return 'pending';
}
const canSeePayments96 = () => S && ['admin', 'coordinator', 'client'].includes(S.user.role);
function payChip96(b) {
  const st = payState96(b);
  if (!st || !canSeePayments96()) return '';
  return `<span class="pay-chip pay-${st}">${payLabels96[st]}${st === 'confirmed' && b.payment_method === 'stripe' ? ' · Stripe' : ''}</span>`;
}
function decoratePayments96(root) {
  if (!S?.bookings || !root || !canSeePayments96()) return;
  root.querySelectorAll('[data-booking]').forEach((el) => {
    const b = S.bookings.find((x) => x.id === Number(el.dataset.booking));
    const host = el.closest('tr, article, li, .booking-card');
    if (!b || !host || host.querySelector('.pay-chip')) return;
    const html = payChip96(b);
    if (!html) return;
    const badgeEl = host.querySelector('.badge');
    if (badgeEl) badgeEl.insertAdjacentHTML('afterend', html);
    else el.insertAdjacentHTML('beforebegin', html);
  });
}
function payRows96(b) {
  const material = b.material_total || 0,
    service = b.service_total ?? b.total - material,
    now = dueNow(b),
    deposit = now - material;
  let lines = [];
  try {
    lines = JSON.parse(b.options || '[]');
  } catch {}
  return `${lines.length ? `<ul class="vq-summary-lines">${lines.map((l) => `<li>${esc(durationText(l))}</li>`).join('')}</ul>` : ''}<dl class="vq-price"><div><dt>Serviço</dt><dd>${euro(service)}</dd></div>${material ? `<div><dt>Material</dt><dd>${euro(material)}</dd></div>` : ''}<div class="vq-price-total"><dt>Total</dt><dd>${euro(b.total)}</dd></div><div class="vq-price-sub"><dt>${b.vip ? 'Pagamento integral do serviço' : 'Sinal · 10% do serviço'}</dt><dd>${euro(deposit)}</dd></div>${material ? `<div class="vq-price-sub"><dt>Material (pago na totalidade)</dt><dd>${euro(material)}</dd></div>` : ''}<div class="vq-price-now"><dt>${payState96(b) === 'confirmed' ? 'Pago' : 'A pagar agora'}</dt><dd>${euro(now)}</dd></div><div class="vq-price-sub"><dt>Restante no dia do serviço</dt><dd>${euro(remainingDue(b))}</dd></div></dl>`;
}
function paymentBox96(b) {
  const st = payState96(b);
  if (!st || !canSeePayments96()) return '';
  const owner = S.user.role === 'client' && b.client_id === S.user.id;
  const admin = S.user.role === 'admin';
  const canPay = owner && S.payments_online && ['pending', 'failed', 'expired'].includes(st);
  return `<section class="vq-paybox vq-paybox-${st}"><header><h3>Pagamento</h3>${payChip96(b)}${S.payments_mode === 'test' ? '<span class="vq-test-badge">Modo de testes</span>' : ''}</header>${payRows96(b)}${
    canPay
      ? `<button type="button" class="btn primary vq-pay-btn" data-pay-booking96="${b.id}">🔒 Pagar agora · ${euro(dueNow(b))}</button><p class="vq-stripe-note"><span class="vq-stripe-logo" aria-hidden="true">stripe</span> Pagamento seguro na página da Stripe. Os dados do cartão nunca passam pela Viquissil.</p>`
      : st === 'processing'
        ? '<p class="tiny">A Stripe está a confirmar o pagamento. O estado atualiza automaticamente.</p>'
        : st === 'confirmed'
          ? `<p class="tiny">${b.payment_method === 'stripe' ? 'Pago online e confirmado pela Stripe' : 'Pagamento verificado pela direção'}${b.payment_confirmed_at ? ' · ' + esc(new Date(b.payment_confirmed_at).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })) : ''}.</p>`
          : ''
  }${admin && b.stripe_attention ? `<p class="notice notice-danger">${esc(b.stripe_attention)}</p>` : ''}${admin && b.stripe_session_id ? `<p class="tiny">Stripe: ${esc(b.stripe_payment_intent || b.stripe_session_id)}</p>` : ''}</section>`;
}
const renderBefore96 = render;
render = () => {
  renderBefore96();
  if (!S) return;
  decoratePayments96($('#app'));
  if (['client', 'professional'].includes(S.user.role) && S.payments_online) {
    const due = (S.bookings || []).filter(
      (b) => b.client_id === S.user.id && ['pending', 'failed', 'expired'].includes(payState96(b)),
    );
    const dueWs = typeof myWorkshopsDue96 === 'function' ? myWorkshopsDue96() : [];
    if (!due.length && dueWs.length && page !== 'workshops' && !$('.vq-due-banner'))
      $('.content')?.insertAdjacentHTML(
        'afterbegin',
        `<section class="vq-due-banner" role="status"><div><strong>${dueWs.length === 1 ? 'Tem 1 workshop a aguardar pagamento' : `Tem ${dueWs.length} workshops a aguardar pagamento`}</strong><span>Pague a inscrição para garantir a sua vaga.</span></div><button class="btn primary" data-page="workshops">Ver e pagar</button></section>`,
      );
    if (due.length && !$('.vq-due-banner'))
      $('.content')?.insertAdjacentHTML(
        'afterbegin',
        `<section class="vq-due-banner" role="status"><div><strong>${due.length === 1 ? 'Tem 1 marcação a aguardar pagamento' : `Tem ${due.length} marcações a aguardar pagamento`}</strong><span>A marcação só fica confirmada depois do pagamento do sinal.</span></div><button class="btn primary" data-booking="${due[0].id}">Ver e pagar</button></section>`,
      );
  }
};
const detailBefore96 = detail;
detail = (id) => {
  detailBefore96(id);
  const b = S?.bookings?.find((x) => x.id === Number(id));
  const box = b && paymentBox96(b);
  if (!box) return;
  const host = $('#modal .manual-payment') || $('#modal');
  host.insertAdjacentHTML(
    host.classList?.contains('manual-payment') ? 'afterbegin' : 'beforeend',
    box,
  );
};
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('[data-pay-booking96]');
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (el.disabled) return;
    const label = el.textContent;
    el.disabled = true;
    el.innerHTML = '<span class="vq-spinner" aria-hidden="true"></span> A abrir a página segura…';
    api('payments/checkout', 'POST', { booking_id: Number(el.dataset.payBooking96) })
      .then((out) => {
        if (!/^https:\/\/[^/\s]+\//.test(out.url)) throw Error('Ligação de pagamento inválida.');
        location.assign(out.url);
      })
      .catch((err) => {
        el.disabled = false;
        el.textContent = label;
        toast(err.message);
      });
  },
  true,
);

// After creating a booking/registration inside the panel, go straight to Stripe Checkout when
// payments are online and the item belongs to the person paying. Never throws: on failure the
// item stays saved and the "Pagar agora" button remains available.
async function startCheckout96(kind, created) {
  try {
    const id = Number(created?.id);
    if (!S?.payments_online || !id) return false;
    if (kind === 'booking') {
      const b = (S.bookings || []).find((x) => x.id === id);
      if (
        !b ||
        b.client_id !== S.user.id ||
        !['pending', 'failed', 'expired'].includes(payState96(b))
      )
        return false;
    } else if (!(Number(created.price) > 0)) return false;
    toast('A abrir a página segura de pagamento…');
    const out = await api(
      'payments/checkout',
      'POST',
      kind === 'workshop' ? { workshop_id: id } : { booking_id: id },
    );
    if (!/^https:\/\/[^/\s]+\//.test(out.url)) throw Error('Ligação de pagamento inválida.');
    location.assign(out.url);
    return true;
  } catch (err) {
    toast(err.message + ' Pode pagar mais tarde em «Pagar agora».');
    return false;
  }
}
// Workshop registrations: full price paid online (Stripe) or verified manually by the direction.
const WS_PAYABLE96 = ['Recebida', 'Aceite · aguarda turma', 'Confirmada'];
function wsPayState96(a) {
  if (!a || !(Number(a.price) > 0)) return null;
  if (a.payment_status === 'confirmed') return 'confirmed';
  if (a.payment_status === 'processing') return 'processing';
  if (!WS_PAYABLE96.includes(a.status)) return null;
  if (['failed', 'expired'].includes(a.stripe_status)) return a.stripe_status;
  return 'pending';
}
function wsPayBox96(a, admin = false) {
  const st = wsPayState96(a);
  if (!st) return '';
  const mine = a.user_id === S.user.id;
  const canPay = mine && S.payments_online && ['pending', 'failed', 'expired'].includes(st);
  return `<section class="vq-paybox vq-paybox-${st}"><header><h3>Pagamento · Workshop de ${esc(a.course)}</h3><span class="pay-chip pay-${st}">${payLabels96[st]}${st === 'confirmed' && a.payment_method === 'stripe' ? ' · Stripe' : ''}</span>${S.payments_mode === 'test' && canPay ? '<span class="vq-test-badge">Modo de testes</span>' : ''}</header><dl class="vq-price"><div><dt>Workshop · 10 horas (08h–18h)</dt><dd>${euro(a.price)}</dd></div><div class="vq-price-now"><dt>${st === 'confirmed' ? 'Pago' : 'A pagar'}</dt><dd>${euro(st === 'confirmed' ? a.paid_amount || a.price : a.price)}</dd></div></dl>${
    canPay
      ? `<button type="button" class="btn primary vq-pay-btn" data-pay-workshop96="${a.id}">🔒 Pagar agora · ${euro(a.price)}</button><p class="vq-stripe-note"><span class="vq-stripe-logo" aria-hidden="true">stripe</span> Pagamento seguro na página da Stripe.</p>`
      : st === 'processing'
        ? '<p class="tiny">A Stripe está a confirmar o pagamento. O estado atualiza automaticamente.</p>'
        : st === 'confirmed'
          ? `<p class="tiny">${a.payment_method === 'stripe' ? 'Pago online e confirmado pela Stripe' : 'Pagamento verificado pela direção'}${a.payment_confirmed_at ? ' · ' + esc(new Date(a.payment_confirmed_at).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })) : ''}.</p>`
          : mine && !S.payments_online
            ? '<p class="tiny">Os pagamentos online ainda não estão ativos. A direção indica como pagar.</p>'
            : ''
  }${admin && a.stripe_attention ? `<p class="notice notice-danger">${esc(a.stripe_attention)}</p>` : ''}${
    admin && st !== 'confirmed' && st !== 'processing'
      ? `<form class="vq-ws-manual96" data-workshop="${a.id}"><label class="choice-small"><input type="checkbox" name="verified"> Verifiquei a receção de ${euro(a.price)} fora da Stripe (ex.: transferência).</label><p class="form-error" role="alert"></p><button type="submit" class="btn">Confirmar pagamento recebido</button></form>`
      : ''
  }</section>`;
}
function myWorkshopsDue96() {
  return (S?.workshops || []).filter(
    (a) => a.user_id === S.user.id && ['pending', 'failed', 'expired'].includes(wsPayState96(a)),
  );
}
function decorateWorkshopPayments96(root) {
  if (S?.user.role !== 'admin' || !root) return;
  root.querySelectorAll('[data-open-application43^="w-"]').forEach((el) => {
    if (el.querySelector('.pay-chip') || el.closest('.vq-pay-table')) return;
    const a = (S.workshops || []).find(
      (x) => x.id === Number(el.dataset.openApplication43.slice(2)),
    );
    const st = wsPayState96(a);
    if (st)
      (el.querySelector('small') || el).insertAdjacentHTML(
        'beforeend',
        ` <span class="pay-chip pay-${st}">${payLabels96[st]}</span>`,
      );
  });
}
const renderBeforeWs96 = render;
render = () => {
  renderBeforeWs96();
  decorateWorkshopPayments96($('#app'));
  if (!S || S.user.role === 'admin' || page === 'agenda') return;
  // Students have their own workshop screen ("Os meus workshops"); others use the panel page.
  const heading = [...document.querySelectorAll('#app h1')].find((h) =>
    /Os meus workshops/.test(h.textContent),
  );
  if (page !== 'workshops' && !heading) return;
  const mine = (S.workshops || []).filter((a) => a.user_id === S.user.id && wsPayState96(a));
  if (!mine.length || $('.vq-ws-payments96')) return;
  const html = `<div class="vq-ws-payments96">${mine.map((a) => wsPayBox96(a)).join('')}</div>`;
  if (heading) heading.insertAdjacentHTML('afterend', html);
  else $('.content')?.insertAdjacentHTML('afterbegin', html);
};
const wsDetails96 = applicationDetails43;
applicationDetails43 = (key) => {
  wsDetails96(key);
  if (!String(key).startsWith('w-') || S?.user.role !== 'admin') return;
  const a = (S.workshops || []).find((x) => x.id === Number(String(key).slice(2)));
  const box = a && wsPayBox96(a, true);
  if (!box) return;
  const title = $('#modal h2');
  if (title) title.insertAdjacentHTML('afterend', box);
  else $('#modal')?.insertAdjacentHTML('beforeend', box);
};
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('[data-pay-workshop96]');
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (el.disabled) return;
    const label = el.textContent;
    el.disabled = true;
    el.innerHTML = '<span class="vq-spinner" aria-hidden="true"></span> A abrir a página segura…';
    api('payments/checkout', 'POST', { workshop_id: Number(el.dataset.payWorkshop96) })
      .then((out) => {
        if (!/^https:\/\/[^/\s]+\//.test(out.url)) throw Error('Ligação de pagamento inválida.');
        location.assign(out.url);
      })
      .catch((err) => {
        el.disabled = false;
        el.textContent = label;
        toast(err.message);
      });
  },
  true,
);
window.addEventListener(
  'submit',
  (e) => {
    const f = e.target.closest?.('.vq-ws-manual96');
    if (!f) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const out = f.querySelector('[role=alert]');
    if (!f.querySelector('[name=verified]').checked) {
      out.textContent = 'Assinale a caixa depois de verificar que o valor foi recebido.';
      return;
    }
    run(async () => {
      try {
        await api(`workshops/${f.dataset.workshop}/confirm_payment`, 'POST', { verified: true });
        close();
        await refresh();
        toast('Pagamento do workshop confirmado.');
      } catch (err) {
        out.textContent = err.message;
      }
    });
  },
  true,
);

// Direction: payments overview (data from D1, updated by Stripe webhooks).
let payData96 = null,
  payLoading96 = false,
  payFilter96 = 'confirmed',
  payError96 = '';
const payNav96 = navItems;
navItems = () => {
  const n = payNav96();
  if (S.user.role === 'admin' && !n.some((x) => x[0] === 'payments'))
    n.splice(n.findIndex((x) => x[0] === 'bookings') + 1, 0, ['payments', 'wallet', 'Pagamentos']);
  return n;
};
function loadPayments96() {
  if (payLoading96) return;
  payLoading96 = true;
  payError96 = '';
  api('payments')
    .then((out) => (payData96 = out))
    .catch((err) => (payError96 = err.message))
    .finally(() => {
      payLoading96 = false;
      if (page === 'payments') render();
    });
}
function paymentsPage96() {
  if (!payData96 && !payError96) {
    loadPayments96();
    return (
      head(
        'Pagamentos',
        'Sinais de marcações e inscrições em workshops, com estados atualizados automaticamente pela Stripe.',
        '',
        'FINANCEIRO',
      ) +
      '<section class="panel vq-loading"><span class="vq-spinner" aria-hidden="true"></span> A carregar pagamentos…</section>'
    );
  }
  const data = payData96 || {
    payments: [],
    totals: { confirmed: 0, pending: 0, count: {}, attention: 0 },
  };
  const incomplete = p => ['pending','failed','expired','processing'].includes(p.status);
  const missing = (S.bookings || []).filter(b => ['awaiting_payment','pending','expired'].includes(b.status) &&
    b.payment_status !== 'confirmed' && !data.payments.some(p => p.kind === 'booking' && p.booking?.id === b.id)).map(b => ({
      kind: 'booking', status: b.status === 'expired' ? 'expired' : payState96(b) || 'pending',
      amount: dueNow(b), remaining_due: remainingDue(b), booking: b, created_at: b.created,
      client: {name:b.client_name,phone:b.client_phone}, failure_reason: 'Sem pagamento online registado.',
    }));
  const payments = data.payments.concat(missing);
  const rows = payments.filter((p) =>
    payFilter96 === 'all'
      ? true
      : payFilter96 === 'incomplete' ? incomplete(p) : payFilter96 === 'attention'
        ? p.requires_attention
        : p.status === payFilter96,
  );
  const filters = [
    ['all', 'Todos', payments.length],
    ['confirmed', 'Pagos', data.totals.count.confirmed || 0],
    ['incomplete', 'Não concluídos', payments.filter(incomplete).length],
    ['attention', 'Requer atenção', data.totals.attention || 0],
  ];
  return (
    head(
      'Pagamentos',
      'Sinais de marcações e inscrições em workshops, com estados atualizados automaticamente pela Stripe.',
      `<button class="btn" data-pay-refresh96>${icon('down')} Atualizar</button>`,
      'FINANCEIRO',
    ) +
    (payError96 ? `<div class="notice notice-danger" role="alert">${esc(payError96)}</div>` : '') +
    (!data.stripe
      ? '<div class="notice">Pagamentos online indisponíveis. Pode confirmar os pagamentos manuais.</div>'
      : data.mode === 'test'
        ? '<div class="notice"><span class="vq-test-badge">Modo de testes</span> Pagamentos de teste — nenhum valor real é cobrado.</div>'
        : '') +
    stats([
      [
        'Sinais pagos',
        euro(data.totals.confirmed),
        'check',
        `${data.totals.count.confirmed || 0} pagamentos confirmados`,
      ],
      [
        'Pendentes',
        euro(data.totals.pending),
        'clock',
        `${(data.totals.count.pending || 0) + (data.totals.count.processing || 0)} a aguardar`,
      ],
      [
        'Falhados / expirados',
        String((data.totals.count.failed || 0) + (data.totals.count.expired || 0)),
        'filter',
        'A cliente pode tentar novamente',
      ],
      [
        'Requer atenção',
        String(data.totals.attention || 0),
        'bell',
        'Duplicados ou valores divergentes',
      ],
    ]) +
    `<section class="panel"><div class="vq-filter" role="tablist">${filters
      .map(
        ([k, t, n]) =>
          `<button type="button" role="tab" aria-selected="${payFilter96 === k}" data-pay-filter96="${k}">${t} <span>${n}</span></button>`,
      )
      .join(
        '',
      )}</div><div class="table-scroll"><table class="vq-pay-table"><thead><tr><th>CLIENTE</th><th>SERVIÇO</th><th>MARCAÇÃO</th><th>RESERVA / INSCRIÇÃO</th><th>PAGAR NO DIA</th><th>ESTADO</th><th></th></tr></thead><tbody>${
      rows
        .map(
          (p) =>
            `<tr class="${p.requires_attention ? 'vq-row-attention' : ''}"><td data-label="Cliente"><strong>${esc(p.client?.name || 'Cliente')}</strong><small>${incomplete(p) && p.status !== 'processing' && p.booking?.payment_status !== 'confirmed' && window.VQPhone.e164(p.client?.phone) && !data.payments.some(other => other.kind === p.kind && other.booking?.id === p.booking?.id && other.status === 'confirmed') ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(whatsappUrl(p.client.phone, 'Olá, ' + (p.client.name || '') + '! O pagamento ficou por concluir. Se ainda pretende reservar, pode fazer uma nova marcação em https://viquissil.eu/.')) + '">Contactar no WhatsApp</a>' : esc(p.client?.phone || '')}${p.client?.email ? '<br>' + esc(p.client.email) : ''}</small></td><td data-label="Serviço"><strong>${esc(p.booking?.category || '—')}</strong><small>${esc(p.booking?.reference || '')}</small></td><td data-label="Marcação"><strong>${p.booking ? date(p.booking.date) : '—'}</strong><small>${esc(p.booking?.time || '')}</small></td><td data-label="Reserva / inscrição"><strong>${euro(p.amount)}</strong></td><td data-label="Pagar no dia">${euro(p.remaining_due ?? 0)}</td><td data-label="Estado"><span class="pay-chip pay-${esc(p.status)}">${payLabels96[p.status] || esc(p.status)}</span>${p.requires_attention || p.failure_reason ? `<small class="vq-attention">${esc(p.requires_attention || p.failure_reason)}</small>` : ''}${waChip96(p)}<small>${esc(new Date(p.confirmed_at || p.created_at).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }))}</small></td><td data-label="">${p.kind === 'workshop' && p.booking ? `<button data-open-application43="w-${p.booking.id}" aria-label="Abrir inscrição">${icon('chevron')}</button>` : p.booking && S.bookings.some((b) => b.id === p.booking.id) ? `<button data-booking="${p.booking.id}" aria-label="Abrir marcação">${icon('chevron')}</button>` : ''}</td></tr>`,
        )
        .join('') || '<tr><td colspan="7" class="empty">Sem pagamentos neste estado.</td></tr>'
    }</tbody></table></div></section>`
  );
}
const WA_LABELS96 = {
  pending: 'WhatsApp em fila',
  sending: 'WhatsApp a enviar',
  sent: 'WhatsApp enviado',
  delivered: 'WhatsApp entregue',
  read: 'WhatsApp lido',
  failed: 'WhatsApp falhou',
  skipped: 'WhatsApp não enviado',
};
const WA_REASONS96 = {
  no_consent: 'sem consentimento',
  invalid_phone: 'número inválido',
  missing_data: 'dados em falta',
  not_configured: 'WhatsApp por configurar',
  item_not_found: 'pedido não encontrado',
};
function waChip96(p) {
  const w = p.whatsapp;
  if (!w) return '';
  const tone =
    {
      sent: 'confirmed',
      delivered: 'confirmed',
      read: 'confirmed',
      failed: 'failed',
      skipped: 'expired',
    }[w.status] || 'pending';
  const why =
    w.status === 'skipped'
      ? WA_REASONS96[w.reason] || w.reason
      : w.status === 'failed'
        ? w.error
        : '';
  return `<small><span class="pay-chip pay-${tone}" title="${esc(why || '')}">${WA_LABELS96[w.status] || esc(w.status)}</span>${why ? ' ' + esc(why) : ''}${w.status === 'failed' || (w.status === 'skipped' && w.reason === 'not_configured') ? ` <button type="button" class="text-btn" data-wa-retry96="${esc(w.id)}">Reenviar WhatsApp</button>` : ''}</small>`;
}
window.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest('[data-wa-retry96]');
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    el.disabled = true;
    api('whatsapp/retry', 'POST', { id: el.dataset.waRetry96 })
      .then(() => {
        toast('Reenvio agendado. A mensagem sai nos próximos minutos.');
        payData96 = null;
        render();
      })
      .catch((err) => {
        el.disabled = false;
        toast(err.message);
      });
  },
  true,
);
const payContent96 = content;
content = () =>
  page === 'viquissil-agenda' && S.user.role === 'admin' ? viquissilAgenda() :
  page === 'payments' && S.user.role === 'admin' ? paymentsPage96() : payContent96();
window.addEventListener(
  'click',
  (e) => {
    const f = e.target.closest('[data-pay-filter96]');
    if (f) {
      e.stopImmediatePropagation();
      payFilter96 = f.dataset.payFilter96;
      render();
      return;
    }
    if (e.target.closest('[data-pay-refresh96]')) {
      e.stopImmediatePropagation();
      payData96 = null;
      run(async () => {
        await refresh();
      });
    }
    if (e.target.closest('[data-page="payments"]')) payData96 = null;
  },
  true,
);

// Monthly management reports, restricted to the direction panel.
let excelMonth78 = '';
const excelNav78 = navItems;
navItems = () => {
  const n = excelNav78();
  if (S.user.role === 'admin')
    n.splice(n.findIndex((x) => x[0] === 'finance') + 1, 0, ['excel', 'chart', 'Excel']);
  return n;
};
const excelContent78 = content;
content = () => (page === 'excel' && S.user.role === 'admin' ? excelPanel78() : excelContent78());
function excelSelected78() {
  const data = S.monthly_reports || { months: [] };
  if (!data.months.some((m) => m.month === excelMonth78))
    excelMonth78 = data.current_month || data.months.at(-1)?.month;
  return data.months.find((m) => m.month === excelMonth78);
}
function excelMonthName78(month) {
  return new Date(month + '-01T12:00Z').toLocaleDateString('pt-PT', {
    month: 'long',
    year: 'numeric',
  });
}
function excelIndicators78(m) {
  return [
    ['Valor confirmado Viquissil', euro(m.total)],
    ['Atendimentos · percentagem Viquissil', euro(m.services.total)],
    ['Atendimentos da Iliana · total', euro(m.iliana.total)],
    ['Workshops pagos · total', euro(m.training.total)],
    ['Clientes com marcação confirmada ou concluída', m.clients],
    ['Atendimentos confirmados ou concluídos', m.appointments],
    ['Clientes das profissionais', m.services.clients],
    ['Clientes da Iliana', m.iliana.clients],
    ['Inscrições de workshop confirmadas · todas', m.workshops],
    ['Inscrições de workshop pagas', m.training.count],
    ['Inscrições de workshop gratuitas', m.free_workshops],
    ['Alunas de workshops pagos', m.training.clients],
    ['Novas profissionais aprovadas e ativas', m.new_professionals],
    ['Profissionais com atendimentos', m.working_professionals],
    ['Entradas registadas', euro(m.incoming)],
    ['Reembolsos / saídas registadas', euro(m.outgoing)],
    ['Entradas menos saídas', euro(m.cash_balance)],
  ];
}
function excelPanel78() {
  const m = excelSelected78(),
    data = S.monthly_reports;
  if (!m) return head('Excel', 'Ainda não existem dados mensais.');
  const cards = [
    ['Valor confirmado Viquissil', euro(m.total)],
    ['Clientes', m.clients],
    ['Workshops confirmados', m.workshops],
    ['Novas profissionais aprovadas', m.new_professionals],
  ];
  return (
    head('Excel', 'Os números mensais da Viquissil.') +
    `<section class="panel excel-toolbar78"><label class="field">Mês<select id="excel-month78">${data.months.map((x) => `<option value="${x.month}" ${m.month === x.month ? 'selected' : ''}>${esc(excelMonthName78(x.month))}</option>`).join('')}</select></label><button class="btn primary" data-excel-download78="month">${icon('down')} Descarregar mês</button><button class="btn" data-excel-download78="year">${icon('down')} Descarregar ano ${m.month.slice(0, 4)}</button></section><div class="stats finance-metrics77">${cards.map(([title, value]) => `<div class="stat"><div class="stat-head">${title}</div><strong>${value}</strong></div>`).join('')}</div><div class="notice">Marcações e workshops são contabilizados no mês da realização, quando confirmados ou concluídos. Cancelamentos ficam excluídos. Os serviços das profissionais contam apenas a percentagem da Viquissil; os da Iliana contam o total. As entradas e saídas seguem a data do movimento registado.</div><section class="panel"><h2>Resumo de ${esc(excelMonthName78(m.month))}</h2><div class="excel-indicators78">${excelIndicators78(
      m,
    )
      .map(([name, value]) => `<div><span>${esc(name)}</span><strong>${value}</strong></div>`)
      .join(
        '',
      )}</div></section><section class="panel"><h2>Atendimentos por área</h2><div class="table-scroll"><table><thead><tr><th>Área</th><th>Atendimentos</th><th>Clientes</th><th>Viquissil</th><th>Iliana</th><th>Total</th></tr></thead><tbody>${m.categories.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.appointments}</td><td>${c.clients}</td><td>${euro(c.viquissil)}</td><td>${euro(c.iliana)}</td><td>${euro(c.total)}</td></tr>`).join('') || '<tr><td colspan="6">Sem atendimentos neste mês.</td></tr>'}</tbody></table></div></section><p class="tiny">Profissionais aprovadas e ativas agora: ${data.active_professionals}. ${data.undated_professionals ? `${data.undated_professionals} sem data de aprovação registada; não são atribuídas a um mês.` : ''} Os clientes contam uma vez por mês; os totais por área podem repetir a mesma pessoa. Os relatórios refletem o estado atual dos registos.</p>`
  );
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'excel-month78') {
    excelMonth78 = e.target.value;
    render();
  }
});
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-excel-download78]');
  if (!button || S?.user.role !== 'admin') return;
  run(async () => {
    const m = excelSelected78(),
      annual = button.dataset.excelDownload78 === 'year',
      months = annual
        ? S.monthly_reports.months.filter((x) => x.month.startsWith(m.month.slice(0, 4)))
        : [m],
      money = (cents) => ({ cents }),
      header = [
        'Mês',
        'Valor confirmado Viquissil EUR',
        'Percentagem atendimentos EUR',
        'Atendimentos Iliana EUR',
        'Workshops pagos EUR',
        'Clientes únicos',
        'Atendimentos',
        'Clientes profissionais',
        'Clientes Iliana',
        'Workshops todos',
        'Workshops pagos',
        'Workshops gratuitos',
        'Alunas pagas',
        'Novas profissionais aprovadas e ativas',
        'Profissionais com atendimentos',
        'Entradas registadas EUR',
        'Reembolsos e saídas EUR',
        'Entradas menos saídas EUR',
      ];
    const sheets = [
      {
        name: 'Resumo mensal',
        rows: [
          header,
          ...months.map((x) => [
            x.month,
            money(x.total),
            money(x.services.total),
            money(x.iliana.total),
            money(x.training.total),
            x.clients,
            x.appointments,
            x.services.clients,
            x.iliana.clients,
            x.workshops,
            x.training.count,
            x.free_workshops,
            x.training.clients,
            x.new_professionals,
            x.working_professionals,
            money(x.incoming),
            money(x.outgoing),
            money(x.cash_balance),
          ]),
        ],
      },
      {
        name: 'Atendimentos por área',
        rows: [
          [
            'Mês',
            'Área',
            'Atendimentos',
            'Clientes',
            'Percentagem Viquissil EUR',
            'Iliana EUR',
            'Total EUR',
          ],
          ...months.flatMap((x) =>
            x.categories.map((c) => [
              x.month,
              c.name,
              c.appointments,
              c.clients,
              money(c.viquissil),
              money(c.iliana),
              money(c.total),
            ]),
          ),
        ],
      },
      {
        name: 'Critérios',
        rows: [
          ['Indicador', 'Critério'],
          ['Período', 'Mês da realização para marcações e workshops confirmados ou concluídos.'],
          [
            'Valores',
            'Profissionais: percentagem Viquissil. Iliana: total. Workshops: apenas inscrições pagas confirmadas.',
          ],
          ['Workshops todos', 'Inclui inscrições gratuitas e pagas; exclui canceladas.'],
          [
            'Clientes',
            'Pessoas únicas por mês com marcações confirmadas ou concluídas. Não somar meses para obter clientes únicos anuais.',
          ],
          [
            'Movimentos',
            'Entradas e saídas pela data do movimento; não confundir com valor confirmado.',
          ],
          [
            'Profissionais',
            'Novas aprovadas atualmente ativas, pela data de aprovação conhecida. Sem data não são atribuídas a um mês.',
          ],
          [
            'Estado',
            'Valores refletem os registos atuais; não são um histórico imutável nem faturas emitidas.',
          ],
          ['Gerado em', new Date().toISOString()],
        ],
      },
    ];
    const { monthlyWorkbook } = await import('./monthly-export.js?v=78');
    const url = URL.createObjectURL(
      new Blob([monthlyWorkbook(sheets)], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `viquissil-${annual ? m.month.slice(0, 4) : m.month}.xls`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Relatório Excel preparado.');
  });
});

// A reservation document is available to the customer after confirmation only.
const customerPrint82 = printRequest;
printRequest = (b) => {
  if (
    !b.vip &&
    b.client_id === S.user.id &&
    S.user.role !== 'admin' &&
    !['confirmed', 'completed'].includes(b.status)
  ) {
    toast('O comprovativo fica disponível após confirmação da direção.');
    return;
  }
  return customerPrint82(b);
};
const customerDetail82 = detail;
detail = (id) => {
  customerDetail82(id);
  const b = S.bookings.find((b) => b.id === Number(id));
  if (
    b &&
    !b.vip &&
    b.client_id === S.user.id &&
    S.user.role !== 'admin' &&
    !['confirmed', 'completed'].includes(b.status)
  )
    $('#modal')
      .querySelectorAll('[data-request-print]')
      .forEach((button) => button.remove());
};
// Keep the customer dialog focused on available actions.
const fullBookingDetail = detail;
detail = (id) => {
  fullBookingDetail(id);
  const b = S.bookings.find(row => row.id === Number(id));
  if (!b || b.vip || b.client_id !== S.user.id || S.user.role === 'admin') return;
  const box = $('#modal');
  const controls = Array.from(box.querySelectorAll(
    '[data-pay-booking96], [data-chat], [data-book-action], [data-calendar-booking], [data-request-print], [data-repeat-booking], [data-other-professional]'
  ));
  const active = ['awaiting_payment', 'pending', 'confirmed'].includes(b.status);
  const available = active && canReschedule(b);
  const proposal = box.querySelector('[data-answer-time]')?.closest('.panel');
  modal('<h2>A minha marcação</h2><div class="buttons" data-client-booking-actions></div>' +
    (active ? '<p>Para ajustar a data ou a hora, é preciso ter pelo menos 48 horas de antecedência.</p>' : ''));
  const actions = box.querySelector('[data-client-booking-actions]');
  for (const button of controls) {
    if (button.dataset.bookAction === 'reschedule' && !available) continue;
    actions.append(button);
  }
  if (available && proposal) {
    proposal.querySelector('form')?.remove();
    proposal.querySelector('.tiny')?.remove();
    box.append(proposal);
  }
};
const customerMessage82 = requestMessage;
requestMessage = (b) =>
  b.vip
    ? customerMessage82(b)
    : `${b.client_name || 'Cliente'} · Pedido nº ${requestRef(b)} · Valor a pagar: ${euro(dueNow(b))}. Vou enviar o comprovativo de pagamento.`;

// A personal service booking is available from every account panel.
const selfBookingUrl83 = '/?reservar=1&marcar_trancas=1';
const selfNav83 = navItems;
navItems = () => {
  const items = selfNav83().filter(([id]) => !['vip','vip-client'].includes(id) && (S.user.role === 'admin' || id !== 'recruitment'));
  if (!items.some((item) => item[0] === 'self-booking83'))
    items.push(['self-booking83', 'calendar', 'Marcações de tranças']);
  return items;
};
const selfRender83 = render;
render = () => {
  selfRender83();
  if (!S?.user || $('#guest-booking')) return;
  const card = `<a class="btn self-booking83" href="${selfBookingUrl83}">Marcações de tranças</a>${(S.user.workshop_student || (S.workshops || []).length) && S.user.role !== 'admin' ? '<button class="btn" data-action="logout">Terminar sessão</button>' : ''}`;
  const nav = $('#app nav.quick-actions');
  if (nav) nav.insertAdjacentHTML('beforeend', card);
  else {
    const target = $('#app .journey-body') || $('#app main.content') || $('#app .content');
    target?.insertAdjacentHTML(
      'afterbegin',
      `<nav class="quick-actions self-booking-nav83">${card}</nav>`,
    );
  }
};
window.addEventListener(
  'click',
  (e) => {
    const button = e.target.closest(
      'a.self-booking83,[data-page="self-booking83"],[data-app-destination="self-booking83"]',
    );
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    sessionStorage.setItem('vq-booking-return-panel', S?.user?.role || '');
    location.href = selfBookingUrl83;
  },
  true,
);
// Confirmations already contain the date, address, contact and full material list.
const workshopPanel83 = workshopPanel;
workshopPanel = () => {
  if (S.user.role === 'admin') return workshopPanel83();
  const confirmations = S.workshop_confirmations || [],
    confirmed = new Set(confirmations.map((info) => info.application_id ?? info.id));
  return (
    '<nav class="quick-actions workshop-booking85"><a class="btn primary" href="/?inscrever_workshop=1">Marcar outro workshop</a></nav>' +
    workshopMessages64() +
    (S.workshops || [])
      .filter((a) => !['Confirmada', 'Concluída'].includes(a.status) && !confirmed.has(a.id))
      .map(
        (a) =>
          `<section class="panel"><h3>${esc(a.course)}</h3><p>${a.status === 'Cancelada' ? 'Workshop cancelado' : a.cancellation_action ? 'Workshop por remarcar' : 'Aguarda confirmação da direção.'}</p>${a.cancellation_note ? `<p>${esc(a.cancellation_note)}</p>` : ''}<a class="btn" href="/?materiais=${encodeURIComponent(a.course)}">Lista de materiais</a></section>`,
      )
      .join('')
  );
};

workshopCampaign = () => '';

window.addEventListener(
  'change',
  (e) => {
    const f = e.target.closest('#personal-form65');
    if (!f) return;
    if (e.target.matches('[data-recurrence94]')) {
      const value = e.target.value;
      f.querySelector('[data-weekly94]').hidden = value !== 'weekly';
      f.querySelector('[data-monthly94]').hidden = value !== 'monthly';
      f.querySelector('[data-until94]').hidden = value === 'none';
      f.querySelector('[name=repeat_until]').disabled = value === 'none';
    }
    if (e.target.name === 'date') f.querySelector('[name=repeat_until]').min = e.target.value;
  },
  true,
);

function bookingListAmounts(b) {
  if (b.vip || !['admin', 'professional'].includes(S.user.role)) return euro(b.total);
  return '<small>Reserva · ' + euro(dueNow(b)) + '</small><br><small>No dia · ' + euro(remainingDue(b)) + '</small>';
}

function bookingSummary(b, staffView = false) {
  let lines = [];
  try { lines = Array.isArray(b.options) ? b.options : JSON.parse(b.options || '[]'); } catch {}
  const selected = window.VQPricing.paymentLines(Array.isArray(lines) ? lines : []);
  if (staffView) {
    const sizes = ['grossas', 'médias', 'finas', 'extra finas'];
    selected.forEach((line, i) => {
      const size = sizes.indexOf(line.toLocaleLowerCase('pt'));
      if (size >= 0) selected[i] = line + ' · ' + (size + 3) + ' voltas';
    });
  }
  return '<section class="vq-simple-services"><h3>Serviço</h3><ul>' +
    (selected.length ? selected : [b.category]).map(line => '<li>' + esc(line) + '</li>').join('') +
    '</ul></section><div class="vq-simple-values"><div><span>Valor da reserva</span><strong>' + euro(dueNow(b)) +
    '</strong></div><div><span>Pagar no dia do atendimento</span><strong>' + euro(remainingDue(b)) +
    '</strong></div></div>';
}

function messageDue(b, kind, now = Date.now()) {
  if (b.status !== 'confirmed' || !b.professional_id || !b.contact_version ||
      b.client_contact?.[kind] === b.contact_version) return false;
  const lisbon = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const start = b.date + ' ' + b.time;
  return start >= lisbon.format(now) && (kind === 'confirmation' || start <= lisbon.format(now + 86400000));
}
function studioVisit(b) {
  return (b.location_type || b.service_config?.location_type) === 'studio';
}
function clientMessage(b, kind) {
  const when = b.date.split('-').reverse().join('/') + ' às ' + b.time;
  return [
    'Olá, ' + b.client_name + '!',
    kind === 'confirmation' ? 'A sua marcação na VIQUISSIL está confirmada para ' + when + '.' :
      'Lembramos que a sua marcação na VIQUISSIL é no dia ' + when + '.',
    'Serviço: ' + b.category + '.',
    'Profissional: ' + b.professional_name + ' · ' + b.professional_phone + '.',
    studioVisit(b) ? 'O atendimento será na morada da profissional: ' + b.professional_studio + '.' :
      'O atendimento será ao domicílio. Confirma que a morada está correta? ' + b.address,
    'Pedimos que tenha o cabelo devidamente limpo.',
    remainingDue(b) > 0 ? 'Falta pagar ' + euro(remainingDue(b)) + '. Tenha o valor certo em numerário para entregar no final do atendimento.' : 'O atendimento já está pago na totalidade.',
    kind === 'reminder' ? 'No final, pode avaliar o atendimento de ' + b.professional_name + ' no seu painel em https://viquissil.eu/.' : '',
  ].filter(Boolean).join('\n\n');
}
function whatsappUrl(phone, message) {
  const number = window.VQPhone.e164(phone);
  return number ? 'https://wa.me/' + number.slice(1) + '?text=' + encodeURIComponent(message) : '';
}
function studioForm(pro, address, booking = '') {
  return '<form class="panel" data-studio-form="' + pro + '" data-current-booking="' + booking + '"><label class="field">Morada de atendimento da profissional<input name="address" maxlength="500" required value="' + esc(address || '') + '"></label><button class="btn">Guardar morada</button></form>';
}
function bookingContacts(b) {
  if (S.user.role !== 'admin' || b.status !== 'confirmed' || !b.professional_id) return '';
  const ready = window.VQPhone.e164(b.client_phone) && b.professional_phone && b.professional_name &&
    (studioVisit(b) ? b.professional_studio : b.address);
  const rows = [['confirmation','Mandar confirmação ao cliente'], ['reminder','Lembrete ao cliente · 24 h']];
  return (studioVisit(b) && !b.professional_studio ? studioForm(b.professional_id, '', b.id) : '') +
    (!ready ? '<p class="notice">Falta o contacto ou a morada de atendimento para preparar a mensagem.</p>' : '') +
    rows.map(([kind,label]) => {
      const sent = !!b.contact_version && b.client_contact?.[kind] === b.contact_version;
      const tone = sent ? 'done' : messageDue(b, kind) ? 'due' : '';
      const link = ready ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(whatsappUrl(b.client_phone, clientMessage(b, kind))) + '">' + label + ' ↗</a>' : '<span>' + label + '</span>';
    const preview = ready ? '<details class="vq-message-preview"><summary>Ver mensagem</summary><p>' + esc(clientMessage(b, kind)) + '</p></details>' : '';
    return '<div class="vq-contact ' + tone + '">' + link + '<label><input type="checkbox" data-sent-kind="' + kind + '" data-contact-id="' + b.id + '" ' + (sent ? 'checked ' : '') + (!ready ? 'disabled' : '') + '> Enviado</label>' + preview + '</div>';
    }).join('');
}
function staffBookingDetail(b) {
  const box = $('#modal');
  const operations = Array.from(box.querySelectorAll('form, button:not([data-action="close"]), a[href*="/api/uploads/"]'))
    .filter(node => !node.parentElement?.closest('form'));
  const state = payState96(b);
  const contact = [b.client_name, b.client_phone, studioVisit(b) ? '' : b.address || b.city].filter(Boolean).map(esc).join(' · ');
  const pro = '<div class="vq-assigned">' + (b.professional_photo ? '<img src="' + esc(b.professional_photo) + '" alt="Fotografia da profissional">' : '') +
    '<div><small>Profissional</small><strong>' + esc(b.professional_name || 'Por atribuir') + '</strong>' +
    (b.professional_phone ? '<span>' + esc(b.professional_phone) + '</span>' : '') + '</div></div>';
  modal('<section class="vq-simple-payment"><header><h2>Marcação</h2>' + badge(b.status) +
    '</header><p><strong>' + date(b.date) + ' · ' + esc(b.time) + '</strong><br>' + contact + '</p>' + pro +
    '<header class="vq-simple-header"><h3>Pagamento</h3>' + (state ? '<span class="vq-simple-state ' + state + '">' + esc(payLabels96[state]) + '</span>' : '') +
    '</header>' + bookingSummary(b, true) + (S.user.role === 'admin' && b.stripe_attention ? '<p class="notice">' + esc(b.stripe_attention) + '</p>' : '') +
    (S.payments_online && S.payments_mode === 'test' ? '<p>Modo de testes · sem cobrança real</p>' : '') + '</section>' + bookingContacts(b));
  for (const node of operations) {
    if (node.matches('[data-request-copy]') || node.matches('[data-pay-booking96]')) continue;
    if (node.id === 'manual-payment-decision') {
      const fallback = document.createElement('details');
      fallback.innerHTML = '<summary>Verificação manual do pagamento</summary>';
      fallback.append(node); box.append(fallback);
    } else box.append(node);
  }
  box.scrollTop = 0;
}
window.addEventListener('change', e => {
  const input = e.target.closest('[data-sent-kind]');
  if (!input) return;
  const b = S.bookings.find(x => x.id === Number(input.dataset.contactId));
  if (!b) return;
  const sent = input.checked;
  input.disabled = true;
  run(async () => {
    try {
      await api('bookings/' + b.id + '/client-contact', 'POST', {kind: input.dataset.sentKind, sent, version: b.contact_version});
      await refresh();
      detail(b.id);
    } catch (error) { input.checked = !sent; throw error; }
    finally { input.disabled = false; }
  });
});
window.addEventListener('submit', e => {
  const f = e.target.closest('[data-studio-form]');
  if (!f) return;
  e.preventDefault();
  run(async () => {
    await api('professional/studio-address', 'POST', {professional_id: Number(f.dataset.studioForm), address: f.elements.address.value});
    await refresh();
    if (f.dataset.currentBooking) detail(Number(f.dataset.currentBooking));
    toast('Morada guardada.');
  });
});
function staffingNotice() {
  if (S.user.role !== 'admin') return '';
  const now = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const waiting = (S.bookings || []).filter(b => !b.vip && !b._trash && !b.professional_id &&
    b.status === 'pending' && b.payment_status === 'confirmed' && b.date+' '+b.time >= now)
    .sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  if (!waiting.length) return '';
  return '<details class="panel"><summary><strong>' + waiting.length +
    (waiting.length === 1 ? ' marcação paga por atribuir' : ' marcações pagas por atribuir') +
    '</strong></summary><p>Procura profissionais para estes horários.</p>' +
    waiting.map(b => '<button class="btn" data-booking="'+Number(b.id)+'">'+esc(b.date.split('-').reverse().join('/')+' · '+b.time+' · '+(b.district || b.city)+' · '+b.client_name)+'</button>').join(' ')+'</details>';
}
const dashboardWithStaffing = dashboard;
dashboard = () => staffingNotice() + dashboardWithStaffing();
function viquissilAgenda() {
  const rows = (S.bookings || []).filter(b => !b._trash && !['cancelled','expired','rejected'].includes(b.status))
    .sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id-b.id);
  const group = entries => entries.map((b,i) => {
    const due = messageDue(b,'confirmation') || messageDue(b,'reminder');
    return (entries[i-1]?.date === b.date ? '' : '<h3>' + esc(b.date.split('-').reverse().join('/')) + '</h3>') +
      '<button class="vq-agenda-row" data-booking="' + b.id + '"><time>' + esc(b.time) + '</time><strong class="' + (due ? 'contact-due' : '') + '">' +
      esc(b.client_name) + '</strong><small>' + (due ? 'Envio em falta' : esc(b.category)) + '</small></button>';
  }).join('');
  const today = todayLocal();
  return head('Agenda Viquissil','') + staffingNotice() + '<section class="panel vq-agenda">' + (group(rows.filter(b => b.date >= today)) || '<p>Sem marcações futuras.</p>') +
    '</section><details class="panel"><summary>Marcações anteriores</summary>' + (group(rows.filter(b => b.date < today)) || '<p>Sem marcações.</p>') + '</details>';
}

// Normal customer reservations awaiting payment: show only the payment card.
const detailBeforeSimplePayment114 = detail;
detail = (id) => {
  const b = S?.bookings?.find(row => row.id === Number(id));
  if (b && !b.vip && (S.user.role === 'admin' || (S.user.role === 'professional' && b.client_id !== S.user.id))) {
    detailBeforeSimplePayment114(id);
    return staffBookingDetail(b);
  }
  const state = b && payState96(b);
  if (!b || b.vip || S.user.role !== 'client' || b.client_id !== S.user.id ||
      !['pending', 'failed', 'expired', 'processing'].includes(state)) return detailBeforeSimplePayment114(id);
  const button = state !== 'processing' ? '<button type="button" class="btn primary vq-simple-reserve" ' +
    (S.payments_online ? 'data-pay-booking96' : 'data-simple-manual114') + '="' + b.id + '">Reservar agora</button>' : '';
  modal('<section class="vq-simple-payment"><header class="vq-simple-header"><h2>Pagamento</h2>' +
    '<span class="vq-simple-state ' + state + '" role="status">' + esc(payLabels96[state]) + '</span></header>' +
    bookingSummary(b) + button +
    (S.payments_online && S.payments_mode === 'test' ? '<p class="vq-simple-test">Modo de testes · sem cobrança real</p>' : '') +
    '</section>');
};
window.addEventListener('click', event => {
  const button = event.target.closest('[data-simple-manual114]');
  if (!button) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const b = S.bookings.find(row => row.id === Number(button.dataset.simpleManual114));
  if (!b || b.client_id !== S.user.id || S.user.role !== 'client' || S.payments_online ||
      !['pending','failed','expired'].includes(payState96(b))) return;
  modal('<h2>Pagamento da reserva</h2><p><strong>' + euro(dueNow(b)) + '</strong></p>' +
    bankInfo() + '<p>Envie o comprovativo pelo Instagram para a direção verificar o pagamento.</p>' +
    (S.payment_contact ? '<a class="btn primary" target="_blank" rel="noopener noreferrer" href="https://www.instagram.com/' +
      encodeURIComponent(S.payment_contact) + '/">Enviar comprovativo</a>' : '') +
    '<button type="button" class="btn" data-booking="' + b.id + '">Voltar ao pagamento</button>');
}, true);

const panelContent121 = content;
content = () => {
  if (['services','customize'].includes(page) && S.user)
    return '<button class="btn" data-page="dashboard">← Voltar ao meu painel</button>' + panelContent121();
  const html = panelContent121();
  if (page === 'availability' && S.user.role === 'professional' && S.professional?.active)
    return html + studioForm(S.user.id, S.professional.studio_address);
  if (['clients','professionals','regions','bookings','payments'].includes(page))
    return '<div class="vq-compact-tables">' + html + '</div>';
  return html;
};
window.setInterval?.(() => {
  if (!document.hidden && S?.user?.role === 'admin' && page === 'viquissil-agenda' && !$('#modal')?.open) run(refresh);
}, 60000);
const compactTableRender = render;
render = () => {
  compactTableRender();
  for (const table of document.querySelectorAll('.vq-compact-tables table')) {
    const labels = Array.from(table.querySelectorAll('thead th'), th => th.textContent.trim());
    for (const row of table.querySelectorAll('tbody tr')) {
      Array.from(row.cells).forEach((cell,i) => { if (!cell.hasAttribute('data-label')) cell.dataset.label = labels[i] || ''; });
    }
  }
};

const showApplicationQuestion = showGuided;
showGuided = () => {
  showApplicationQuestion();
  if (guided.kind !== 'professional') return;
  const panel = document.querySelector('.guided-shell');
  const title = panel?.querySelector('h1');
  if (!title) return;
  panel.classList.add('vq-application');
  if (!panel.querySelector('.progress, progress')) {
    const meter = document.createElement('progress');
    meter.max = wizardSteps().length;
    meter.value = guided.step + 1;
    meter.setAttribute('aria-label', 'Progresso da candidatura');
    title.before(meter);
  }
  title.tabIndex = -1;
  title.focus({preventScroll:true});
};
