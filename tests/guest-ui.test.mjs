import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const listeners = {},
  nodes = {};
let html = '',
  phone,
  code,
  hidden,
  copied = '',
  slotCalls = 0,
  bookCalls = 0,
  offeredTime = '10:00';
const node = (value) => ({
  value,
  innerHTML: '',
  textContent: '',
  isConnected: true,
  setAttribute() {},
  setCustomValidity(message) {
    this.customError = message;
  },
  focus() {},
});
const app = {
  get innerHTML() {
    return html;
  },
  set innerHTML(v) {
    html = v;
    if (v.includes('name="phone_national"')) {
      phone = node(v.match(/name="phone_national"[^>]*value="([^"]*)"/)?.[1] || '');
      code = node('351');
      hidden = node('');
    }
  },
};
const win = {
  addEventListener(type, fn) {
    (listeners[type] ||= []).push(fn);
  },
  scrollTo() {},
};
const document = {
  body: { classList: { remove() {} } },
  querySelector(s) {
    if (s === '#app') return app;
    if (s === '[name=phone_national]') return html.includes('name="phone_national"') ? phone : null;
    if (s === '[name=phone_country]') return code;
    if (s === 'input[name=phone]') return hidden;
    if (
      ['#guest-error', '#guest-next', '#guest-total', '#guest-slots', '#phone-hint82'].includes(s)
    )
      return (nodes[s] ||= node(''));
    return null;
  },
  querySelectorAll() {
    return [];
  },
};
const savedDrafts = new Map(),
  catalogue = {
    catalog: [
      { id: 1, name: 'Tranças', base_price: 3000 },
      { id: 4, name: 'Locs', base_price: 2000 },
    ],
    workshops: ['Locs', 'Unhas'],
    municipalities: ['Lisboa', 'Moita'],
    workshop_availability: [
      { date: '2026-11-14', remaining: 2, full: false },
      { date: '2026-11-21', remaining: 0, full: true },
    ],
    workshop_price: 20000,
    cancellation: '24 horas',
  };
const context = {
  sessionStorage: {
    setItem(k, v) {
      savedDrafts.set(k, v);
    },
    getItem(k) {
      return savedDrafts.get(k);
    },
    removeItem(k) {
      savedDrafts.delete(k);
    },
  },
  window: win,
  document,
  location: { search: '', origin: 'https://example.com' },
  navigator: {
    clipboard: {
      writeText: async (text) => {
        copied = text;
      },
    },
  },
  URL,
  URLSearchParams,
  Intl,
  crypto,
  Blob,
  setTimeout,
  console,
  FormData: class {
    constructor(form) {
      this.values = form.values || [];
    }
    *[Symbol.iterator]() {
      yield* this.values;
    }
    getAll(key) {
      return this.values.filter(([k]) => k === key).map(([, v]) => v);
    }
    has(key) {
      return this.values.some(([k]) => k === key);
    }
  },
};
context.fetch = async (url, options) => ({
  ok: true,
  json: async () =>
    url.includes('payments/config')
      ? { enabled: false, mode: null }
      : url.includes('catalogue')
        ? catalogue
        : url.endsWith('quote')
          ? { total: 3000, upfront_total: 600, remaining_due: 2400, minutes: 180 }
          : url.endsWith('slots')
            ? (slotCalls++, { slots: [{ time: offeredTime, professional_id: 20 }] })
            : url.endsWith('workshops')
              ? {
                  kind: 'workshop',
                  course: 'Locs',
                  reference: 'WS-1',
                  name: 'Aluna',
                  dates: ['2026-11-14'],
                  municipality: 'Lisboa',
                  total: 20000,
                  upfront_total: 20000,
                  lines: ['Locs'],
                  cancellation: '24 horas',
                }
              : (bookCalls++,
                {
                  id: 1,
                  kind: 'booking',
                  reference: 'VQ-1',
                  category: 'Tranças',
                  name: 'Cliente Teste',
                  date: '2026-11-14',
                  time: '10:00',
                  municipality: 'Lisboa',
                  total: 3000,
                  upfront_total: 600,
                  lines: ['Extras internos'],
                  cancellation: '24 horas',
                }),
});
vm.createContext(context);
for (const f of ['materials', 'phone', 'pricing', 'workshop-rules', 'guest-booking'])
  vm.runInContext(readFileSync('public/' + f + '.js', 'utf8'), context);
const tick = () => new Promise((r) => setTimeout(r, 0));
function click(dataset) {
  const button = {
    dataset,
    closest() {
      return this;
    },
  };
  for (const handler of listeners.click || [])
    handler({
      target: {
        closest(s) {
          return s === '#guest-booking'
            ? {}
            : s === '[data-instagram-dm84]'
              ? dataset.instagramDm84
                ? button
                : null
              : button;
        },
      },
      preventDefault() {},
      stopImmediatePropagation() {},
    });
  return button;
}
function form(values) {
  return {
    id: 'guest-form',
    values,
    querySelector(s) {
      const key = s.match(/name=["']?([^\]"']+)/)?.[1];
      const val = values.find(([k]) => k === key);
      return val ? node(val[1]) : null;
    },
  };
}
async function submit(values = []) {
  listeners.submit[0]({ target: form(values), preventDefault() {}, stopImmediatePropagation() {} });
  await tick();
}
async function change(name, values) {
  const f = form(values);
  for (const handler of listeners.change)
    handler({
      target: {
        name,
        form: f,
        closest() {
          return f;
        },
      },
      stopImmediatePropagation() {},
    });
  await tick();
}
await win.VQGuest.open({ workshopAuthenticated: true, clientAuthenticated: true });
assert.match(html, /<h1>Marcações rápidas<\/h1>/);
assert.doesNotMatch(html, /guest-logo69|e autónomas/);
click({ guest: 'client' });
assert.match(html, /<h1>Escolhe o serviço<\/h1>/);
assert.match(html, /Etapa 1 de 7/);
assert.doesNotMatch(html, /Passo 1|Materiais dos workshops|Personaliza o serviço/);
click({ guestCategory: '1' });
await tick();
assert.doesNotMatch(html, /Serviço:|Alterar|Materiais dos workshops/);
assert.match(html, /<h1>Personaliza o serviço<\/h1>/);
assert.match(html, /Etapa 2 de 7/);
assert.match(html, /id="guest-summary"/);
assert.match(html, /name="hairTechnique"/);
click({ guest: 'back' });
assert.match(html, /data-guest-category="1"/);
click({ guestCategory: '1' });
await tick();
// First choices: at home (default, +10 €, asks the client's address) or going to the professional.
assert.match(html, /name="location_type" value="studio" checked/);
assert.match(html, /Como pretende o atendimento\?/);
assert.match(html, /Com deslocação \+10 €/);
assert.match(html, /Sem deslocação/);
assert.match(html, /A sua morada/);
assert.match(html, /Esticar o cabelo connosco \+5 €/);
assert(html.indexOf('name="location_type"') < html.indexOf('name="stretch"'));
assert(html.indexOf('name="stretch"') < html.indexOf('name="hairTechnique"'));
await submit();
assert.match(html, /<h1>Personaliza o serviço/);
assert.match(nodes['#guest-error'].textContent, /morada/);
await submit([
  ['location_type', 'home'],
  ['municipality', 'Lisboa'],
  ['address', 'Rua 1'],
]);
assert.match(html, /<h1>Dia e local/);
assert.match(html, /Com deslocação · Lisboa/);
assert(html.indexOf('name="date"') < html.indexOf('id="guest-slots"'));
await change('date', [['date', '2026-11-14']]);
// The municipality is already known from step 1, so real availability is checked at once.
assert.equal(slotCalls, 1);
assert.match(nodes['#guest-slots'].innerHTML, /10:00/);
click({ guestSlot: '0' });
await change('municipality', [
  ['date', '2026-11-14'],
  ['municipality', 'Lisboa'],
  ['address', 'Rua 1'],
]);
assert.equal(slotCalls, 2);
assert.match(nodes['#guest-slots'].innerHTML, /aria-pressed="true"/);
offeredTime = '11:00';
await change('municipality', [
  ['date', '2026-11-14'],
  ['municipality', 'Moita'],
  ['address', 'Rua 1'],
]);
assert.match(nodes['#guest-slots'].innerHTML, /Esse horário não está disponível/);
await submit([
  ['date', '2026-11-14'],
  ['municipality', 'Moita'],
  ['address', 'Rua 1'],
]);
assert.match(html, /<h1>Dia e local/);
assert.match(nodes['#guest-error'].textContent, /Escolhe a hora/);
click({ guestSlot: '0' });
await submit([
  ['date', '2026-11-14'],
  ['municipality', 'Moita'],
  ['address', 'Rua 1'],
]);
assert.match(html, /<h1>Os seus dados/);
assert.match(html, /Etapa 4 de 7/);
assert.doesNotMatch(html, /Quase pronto|Passo 3|Materiais dos workshops/);
assert.match(html, /Portugal \(\+351\)/);
assert.match(html, /name="phone_national"/);
assert.match(html, /Exatamente 9 dígitos, sem espaços/);
phone.value = '911 111 111';
phone.name = 'phone_national';
phone.closest = () => ({});
for (const handler of listeners.input) handler({ target: phone });
assert.equal(phone.value, '911111111');
assert.equal(phone.customError, '');
assert.equal(nodes['#phone-hint82'].hidden, true);
assert.equal(hidden.value, '+351911111111');
phone.value = '91111111a';
for (const handler of listeners.input) handler({ target: phone });
assert.match(phone.customError, /9 dígitos/);
assert.equal(nodes['#phone-hint82'].hidden, false);
code.value = '44';
phone.value = '7700900123';
for (const handler of listeners.input) handler({ target: phone });
assert.equal(phone.customError, '');
assert.equal(hidden.value, '+447700900123');
assert.match(nodes['#phone-hint82'].textContent, /10 dígitos/);
await submit([
  ['name', 'Cliente Teste'],
  ['age', '25'],
  ['phone_country', '351'],
  ['phone_national', '91111111a'],
  ['accept', 'on'],
]);
assert.equal(bookCalls, 0);
assert.match(nodes['#guest-error'].textContent, /9 dígitos/);
await submit([
  ['name', 'Cliente Teste'],
  ['age', '25'],
  ['phone_country', '351'],
  ['phone_national', '911 111 111'],
]);
assert.equal(bookCalls, 0);
assert.match(html, /<h1>Rever o pedido/);
assert.match(html, /Etapa 5 de 7/);
assert.match(html, /Os pagamentos online ainda não estão ativos/);
await submit([]);
assert.equal(bookCalls, 0);
assert.match(nodes['#guest-error'].textContent, /política de cancelamento/);
await submit([['accept', 'on']]);
assert.equal(bookCalls, 1);
assert.doesNotMatch(
  html,
  /PEDIDO RECEBIDO|Está registado|Guardar comprovativo|Voltar ao início|Acompanhar as minhas marcações|Materiais dos workshops|Extras internos/,
);
for (const text of [
  'Cliente Teste',
  'Pedido nº VQ-1',
  'Valor a pagar:',
  '6,00',
  'Copiar</button>',
  'Enviar mensagem no Instagram',
  'Ir para o painel de cliente',
])
  assert(html.includes(text), text);
assert.match(html, /data-instagram-dm84 href="https:\/\/ig.me\/m\/viquissil"/);
assert.doesNotMatch(html, /A marcação aguarda confirmação/);
click({ instagramDm84: true });
await tick();
assert.match(copied, /Pedido nº VQ-1/);
click({ guest: 'copy' });
await tick();
assert.match(copied, /Cliente Teste · Pedido nº VQ-1 · Valor a pagar: 6,00/);
assert(copied.length < 160);
assert(!copied.includes('Extras internos'));
click({ guest: 'home' });
click({ guest: 'workshop' });
click({ guestCourse: 'Locs' });
await submit();
assert.match(html, /Materiais dos workshops/);
assert.match(html, /Material obrigatório/);
assert.match(html, /LOTADO/);
await submit([
  ['municipality', 'Lisboa'],
  ['date', '2026-11-14'],
  ['committed', 'on'],
  ...Array.from({ length: 10 }, (_, i) => ['materials', String(i)]),
]);
await submit([
  ['name', 'Aluna Teste'],
  ['age', '25'],
  ['phone_country', '351'],
  ['phone_national', '911111111'],
  ['accept', 'on'],
]);
assert.match(html, /Materiais para o workshop de Locs/);
assert.match(html, /Guardar lista de materiais/);
console.log(
  'OK: concise titles, reversible service selection, no workshop links in hair booking, date/hour before municipality, provisional hour rechecked, country-specific phone input and whitespace removal, invalid phone blocked, concise Instagram copy and three final actions; workshop materials preserved.',
);
context.location.search = '?reservar=1&marcar_trancas=1';
await win.VQGuest.open({ clientAuthenticated: true });
assert.match(html, /<h1>Escolhe o serviço<\/h1>/);
assert.doesNotMatch(html, /Sou cliente/);

await win.VQGuest.open({ clientAuthenticated: false });
click({ guestCategory: '1' });
await tick();
await submit([
  ['location_type', 'home'],
  ['municipality', 'Lisboa'],
  ['address', 'Rua 1'],
]);
await change('date', [
  ['date', '2026-11-14'],
  ['municipality', 'Lisboa'],
  ['address', 'Rua 1'],
]);
click({ guestSlot: '0' });
await submit([
  ['date', '2026-11-14'],
  ['municipality', 'Lisboa'],
  ['address', 'Rua 1'],
]);
await submit([
  ['name', 'Cliente Teste'],
  ['age', '25'],
  ['phone_country', '351'],
  ['phone_national', '911111111'],
]);
await submit([['accept', 'on']]);
assert.match(html, /class="guest-auth84/);
assert.match(html, />Entrar ou criar conta<\/button>/);
assert.doesNotMatch(html, /Registar-me ou entrar/);
assert.match(html, /O serviço e os teus dados estão guardados/);
console.log(
  'OK: valid/empty phone hides digit hint, invalid phone reveals it; enlarged registration prompt and single-label button; direct Instagram conversation link copies summary without sending.',
);
