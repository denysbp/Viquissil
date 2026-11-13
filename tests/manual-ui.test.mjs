import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const child = {
  insertAdjacentHTML(_, s) {
    modal.innerHTML += s;
  },
  querySelector() {
    return null;
  },
};
const modal = {
  querySelector(s) {
    return s === '.receipt-print' ? child : null;
  },
  querySelectorAll() {
    return [];
  },
  append() {},
  innerHTML: '',
  open: false,
  showModal() {
    this.open = true;
  },
  addEventListener() {},
  insertAdjacentHTML(_, s) {
    this.innerHTML += s;
  },
};
const clicks = [];
const fake = {
  addEventListener() {},
  querySelector() {
    return null;
  },
};
const win = {
  VQGuest: { open() {}, close() {} },
  VQWorkshop: { courses: [] },
  addEventListener(type, fn) {
    if (type === 'click') clicks.push(fn);
  },
  matchMedia() {
    return { matches: false, addEventListener() {} };
  },
};
const sandbox = {
  document: {
    ...fake,
    createElement() {
      return {
        className: '',
        append() {},
        insertAdjacentHTML(_, s) {
          modal.innerHTML += s;
        },
      };
    },
    querySelector(s) {
      return s === '#modal' ? modal : s === '#modal .receipt-print' ? child : null;
    },
  },
  window: win,
  navigator: {},
  location: { hash: '', search: '', pathname: '/' },
  console,
  setTimeout,
  clearTimeout,
  Intl,
  URLSearchParams,
};
sandbox.fetch = async () => ({
  ok: true,
  json: async () => ({ read_at: '2030-06-01T12:00:00Z', read_by: 1 }),
});
vm.createContext(sandbox);
for (const f of ['materials', 'phone', 'pricing', 'workshop-rules'])
  vm.runInContext(readFileSync('public/' + f + '.js', 'utf8'), sandbox);
vm.runInContext(readFileSync('public/app.js', 'utf8').replace(/startCloud\(\);\s*$/, ''), sandbox);
vm.runInContext(
  `S={user:{id:1,role:'admin'},reviews:[],messages:[],payment_contact:'viquissil_test',bookings:[{id:20,client_id:2,client_name:'Cliente <Teste>',category:'Tranças',status:'awaiting_payment',payment_status:'pending',options:'["Grossas"]',date:'2030-06-22',time:'10:00',city:'Lisboa',total:3000,commission:600,created:'2026-10-23T10:00:00Z'}]};detail(20)`,
  sandbox,
);
assert.match(modal.innerHTML, /manual-payment-decision/);
assert.match(modal.innerHTML, /C-0002/);
assert.match(modal.innerHTML, /Cliente &lt;Teste&gt;/);
assert.doesNotMatch(modal.innerHTML, /data-book-action="pay"/);
vm.runInContext("S.user={id:2,role:'client'};detail(20)", sandbox);
assert.doesNotMatch(modal.innerHTML, /manual-payment-decision/);
assert.match(modal.innerHTML, /data-request-print/);
assert.match(modal.innerHTML, /instagram.com\/viquissil_test/);
vm.runInContext('printRequest(S.bookings[0])', sandbox);
const printed = modal.innerHTML;
assert.match(printed, /Não é uma fatura fiscal/);
assert.match(printed, /VQ-0020/);
assert.match(printed, /C-0002/);
assert.match(printed, /Não confirmado/);
assert.match(printed, /data-receipt-close/);
assert.match(printed, /<strong>SINAL DE 20% SOBRE O SERVIÇO:/);
assert.match(printed, /em numerário/);
console.log(
  'OK: customer summary and PDF print, escaped personal data, IDs, Instagram link, no customer pay action or direction controls.',
);
vm.runInContext(
  `S.user={id:2,role:'client'};Object.assign(S.bookings[0],{status:'completed',professional_id:3,professional_name:'Beatriz',professional_phone:'222',professional_completed:12,professional_review_count:2,professional_rating:4.5});detail(20)`,
  sandbox,
);
assert.match(modal.innerHTML, /12<\/strong> serviços concluídos/);
assert.match(modal.innerHTML, /4.5 \/ 5/);
assert.match(modal.innerHTML, /data-repeat-booking="20"/);
assert.match(modal.innerHTML, /Com esta profissional/);
assert.match(modal.innerHTML, /Com outra profissional/);
assert.match(modal.innerHTML, /Acompanhar pedido/);
vm.runInContext('openServiceReview(20)', sandbox);
for (const name of ['punctuality_rating', 'service_rating', 'rating', 'liked', 'improvements'])
  assert.match(modal.innerHTML, new RegExp('name="' + name + '"'));
assert.match(modal.innerHTML, /Escolha de 1 a 5/);
vm.runInContext(
  `S.catalog=[{id:1,name:'Tranças',description:'Tranças',base_price:3000}];S.options=[];S.user.city='Lisboa';draft={category_id:1,options:[],configured:false};bookStep=4`,
  sandbox,
);
const options = vm.runInContext('customize()', sandbox);
assert.match(options, /Data da marcação/);
assert.match(options, /calendar-day/);
assert.match(options, /name="city"[^>]*value="Lisboa"/);
assert.match(options, /name="city"[^>]*value="Margem Sul"/);
vm.runInContext(
  "bookStep=5;draft.date='2030-06-22';draft.time='10:00';draft.city='Lisboa'",
  sandbox,
);
assert.doesNotMatch(vm.runInContext('customize()', sandbox), /name="eligibility"/);
console.log(
  'OK: professional statistics, repeat choices, structured review, two-area picker and eligibility rendered.',
);

vm.runInContext(
  "S.catalog.push({id:2,name:'Unhas',description:'Unhas',base_price:1500});bookStep=0;draft={category_id:2,options:[]}",
  sandbox,
);
const nails = vm.runInContext('customize()', sandbox);
assert.match(nails, /data-nail-removal/);
assert.match(nails, /Remoção total/);
vm.runInContext(
  "bookStep=2;draft.action='new';draft.color='Branco leitoso';nailQuestionIndex=nailQuestions().findIndex(x=>x[0]==='color')",
  sandbox,
);
const palette = vm.runInContext('customize()', sandbox);
for (const name of ['Branco leitoso', 'Verde', 'Azul', 'Laranja'])
  assert.match(palette, new RegExp(name));
vm.runInContext("S.bookings[0].client_phone='000000000'", sandbox);
const message = vm.runInContext('requestMessage(S.bookings[0])', sandbox);
assert.match(message, /Olá! Eu sou o\(a\) Cliente <Teste>, do Pedido/);
assert.match(message, /Número: 000000000/);
assert.match(message, /em numerário/);
assert.match(message, /no final do serviço/);
console.log(
  'OK: standalone nail removal visible first, expanded colour palette, copied message contact and cash remainder.',
);
const appNode = { innerHTML: '' };
const originalQuery = sandbox.document.querySelector;
sandbox.document.querySelector = (s) => (s === '#app' ? appNode : originalQuery(s));
vm.runInContext("workshopDraft={intent:'workshop'};workshopJourney()", sandbox);
assert.equal((appNode.innerHTML.match(/data-guided-choice="course"/g) || []).length, 3);
assert.match(appNode.innerHTML, /<strong>Unhas<\/strong>/);
assert.doesNotMatch(appNode.innerHTML, /name="name"/);
vm.runInContext("guided.step=wizardSteps().indexOf('name');showGuided()", sandbox);
assert.match(appNode.innerHTML, /name="name"/);
assert.doesNotMatch(appNode.innerHTML, /name="age"/);
vm.runInContext(
  "guided.data.name='Ana Silva';guided.step=wizardSteps().indexOf('age');showGuided()",
  sandbox,
);
assert.match(appNode.innerHTML, /name="age"/);
assert.doesNotMatch(appNode.innerHTML, /name="phone"/);
vm.runInContext("guided.step=wizardSteps().indexOf('phone');guided.data.phone='12345678'", sandbox);
assert.throws(() => vm.runInContext('validateGuidedStep()', sandbox), /indicativo/);
vm.runInContext("guided.data.phone='911111111';validateGuidedStep();showGuided()", sandbox);
assert.match(appNode.innerHTML, /Indicativo do país/);
assert.match(appNode.innerHTML, /Reino Unido/);
assert(
  vm.runInContext("wizardSteps().indexOf('intent')>wizardSteps().indexOf('availability')", sandbox),
);
vm.runInContext(
  "portfolioOnly=true;startGuided('professional');guided.step=wizardSteps().indexOf('skills');showGuided()",
  sandbox,
);
assert.match(appNode.innerHTML, /value="Locs"/);
assert.doesNotMatch(appNode.innerHTML, /Cabelo|Maquilhagem/);
vm.runInContext(
  "guided.step=wizardSteps().indexOf('portfolio');guided.data.portfolio='https://example.org/portfolio';validateGuidedStep()",
  sandbox,
);
vm.runInContext('showSent(true)', sandbox);
assert.match(appNode.innerHTML, /Enviado — aguarde a resposta/);
vm.runInContext("S=null;entry=2;entryRole='client';cloudIdentity=null;login()", sandbox);
assert.doesNotMatch(appNode.innerHTML, /Ver serviços e preços/);
console.log(
  'OK: compact techniques, one question per page, age and nine-digit phone validation, Locs specialty and persistent sent state.',
);

vm.runInContext('showSent(false)', sandbox);
assert.match(appNode.innerHTML, /data-return-panel/);
assert.doesNotMatch(appNode.innerHTML, /signout|logout/);
console.log('OK: workshop submission returns to signed-in panel without sign-out.');
vm.runInContext('rebookAfterReview(20)', sandbox);
assert.match(modal.innerHTML, /AGENDAR COM A MESMA PROFISSIONAL/);
assert.match(modal.innerHTML, /AGENDAR COM OUTRA PROFISSIONAL/);
const ics = vm.runInContext(
  'bookingCalendar(S?.bookings?.[0]||{id:20,date:"2030-06-22",time:"10:00",category:"Tranças"})',
  sandbox,
);
assert.match(ics, /TRIGGER:-P1D/);
assert.match(ics, /TZID=Europe\/Lisbon/);
assert.match(ics, /BEGIN:VEVENT/);
console.log(
  'OK: review completion offers both rebooking choices; calendar reminder is 24 hours with Lisbon timezone.',
);

vm.runInContext(
  "S={user:{id:1,role:'client'},catalog:[{id:1,name:'Tranças'}],options:[],bookings:[]};vipMode=false;draft={category_id:1,journey_version:25,configured:true,texture:'crespo',stretch:false,hairTechnique:'braids',thickness:0,length:0,extras:['tipCurls'],material:'own'};bookStep=3",
  sandbox,
);
const materialPage = vm.runInContext('customize()', sandbox);
assert.match(materialPage, /Com o nosso material/);
assert.doesNotMatch(materialPage, /quantidade média|pacotes|a 5/);
vm.runInContext('bookStep=2', sandbox);
assert.match(vm.runInContext('customize()', sandbox), /Cachos na ponta<small>GRÁTIS/);
console.log(
  'OK: required colour does not prevent rendering material quote; free tip curls visibly keep only time.',
);

// VIP bank details must never leak into a normal order or receipt, even in the owner's state.
vm.runInContext(
  `S.vip_payment={name:'Iliana Vitória Quissanga Da Silva',iban:'PT50003502780002268810048',mbway:'935101209'};S.user.role='admin';S.bookings=[{id:34,vip:true,category_id:5,category:'Tranças de homem',client_id:2,client_name:'Cliente Teste',client_phone:'+351911111111',options:'["Twist · 2h"]',date:'2030-06-22',time:'08:00',city:'Lisboa',total:22500,status:'awaiting_payment',payment_status:'pending'}];detail(34)`,
  sandbox,
);
for (const text of [
  '100% ILIANA:',
  '225,00',
  'PT50003502780002268810048',
  '935101209',
  'data-copy-iliana="iban"',
  'data-copy-iliana="mbway"',
  'booking-datetime',
  'alojamento',
  'alimentação',
  'bilhetes/passagens',
])
  assert(modal.innerHTML.includes(text), text);
assert.doesNotMatch(modal.innerHTML, /20%|C-null|Dados bancários por configurar/);
vm.runInContext('printRequest(S.bookings[0])', sandbox);
assert.match(modal.innerHTML, /100% ILIANA:/);
assert.match(modal.innerHTML, /payment-owner/);
assert.match(modal.innerHTML, /booking-datetime/);
assert.doesNotMatch(modal.innerHTML, /20%/);
vm.runInContext(
  "S.bookings[0].vip=false;S.bookings[0].commission=4500;S.bookings[0].created='2026-10-30';detail(34)",
  sandbox,
);
assert.doesNotMatch(modal.innerHTML, /PT50003502780002268810048|935101209|Iliana Vitória/);
vm.runInContext('printRequest(S.bookings[0])', sandbox);
assert.doesNotMatch(modal.innerHTML, /PT50003502780002268810048|935101209|Iliana Vitória/);
vm.runInContext(
  "vipMode=true;draft={category_id:1,journey_version:25,configured:true,texture:'crespo',stretch:false,hairTechnique:'braids',thickness:0,length:0,extras:[],material:'own',city:'Lisboa'};bookStep=2;page='customize';render=()=>{}",
  sandbox,
);
let live = vm.runInContext('summaryQuote()', sandbox);
assert.match(live, />TOTAL: 325,00/);
assert.doesNotMatch(live, /Iliana|3h|50|deslocação/);
function selectExtra(value) {
  const button = {
    dataset: { extra: value },
    hasAttribute() {
      return false;
    },
  };
  const event = {
    target: {
      closest(selector) {
        return selector === 'button' ? button : null;
      },
    },
    preventDefault() {},
    stopImmediatePropagation() {
      this.stopped = true;
    },
  };
  for (const fn of clicks) {
    fn(event);
    if (event.stopped) break;
  }
}
selectExtra('curls');
selectExtra('tipCurls');
assert.equal(vm.runInContext('bookStep', sandbox), 2);
assert.equal(vm.runInContext('draft.extras.length', sandbox), 2);
assert.match(vm.runInContext('summaryQuote()', sandbox), />TOTAL: 375,00/);
selectExtra('curls');
assert.equal(vm.runInContext('draft.extras.length', sandbox), 1);
assert.match(vm.runInContext('summaryQuote()', sandbox), />TOTAL: 325,00/);
assert.match(vm.runInContext('customize()', sandbox), /Confirmar extras/);
console.log(
  'OK: 100€/hour VIP live total, multiple extras remain until confirmation, deselection lowers total, free tip curls, full Iliana payment and copy controls, prominent date/time, VIP-only bank details on screen and print.',
);

const municipalityForm = vm.runInContext("locationFields({municipality:'Moita'})", sandbox);
assert.match(municipalityForm, /<select name="municipality" required>/);
assert.equal((municipalityForm.match(/<option value=/g) || []).length, 30);
assert.match(municipalityForm, /value="Moita" selected/);
assert.doesNotMatch(municipalityForm, /name="locality"|<input/);
assert.equal(
  vm.runInContext("specificLocation({municipality:'Moita',locality:'Bairro antigo'})", sandbox),
  '<p class="specific-location">Moita</p>',
);
vm.runInContext("guided={kind:'professional',step:0,data:{}}", sandbox);
assert(!vm.runInContext('wizardSteps()', sandbox).includes('locality'));
console.log(
  'OK: all 29 municipalities selectable, current choice retained, no locality input or displayed neighbourhood.',
);
vm.runInContext(
  `S={user:{id:1,role:'admin'},clients:[{id:2,name:'Ana'}],professionals:[{user_id:3,name:'Bia'}],in_person_agenda:[{kind:'workshop',date:'2030-06-22',time:'08:00',end:'18:00',status:'Confirmada',participants:[{name:'Ana <Teste>',techniques:['Locs']}]}],in_person_waiting:[{name:'Bia',kind:'test',techniques:['Tissagem']}],attendance_location:{address:'Praceta Carlos Vilhena 17',postal_code:'2835-123',locality:'Baixa da Banheira',phone:'935101209'}}`,
  sandbox,
);
const links = vm.runInContext(
  `stats([['Clientes',1,'users','Perfis'],['Profissionais',1,'spark','Perfis']])`,
  sandbox,
);
assert.match(links, /<button[^>]*data-page="clients"/);
assert.match(links, /<button[^>]*data-page="professionals"/);
vm.runInContext("agendaMode65='hours';agendaDate43='2030-06-22'", sandbox);
const agenda = vm.runInContext('myAgenda()', sandbox);
for (const text of [
  'A minha agenda',
  'Ana &lt;Teste&gt;',
  'Locs',
  'Bia',
  'Tissagem',
  'calendar-week',
  '00:00',
  '23:30',
])
  assert(agenda.includes(text), text);
assert(vm.runInContext('navItems()', sandbox).some((n) => n[0] === 'agenda'));
vm.runInContext("S.user.role='client'", sandbox);
assert.equal(vm.runInContext('myAgenda()', sandbox), '');
assert(!vm.runInContext('navItems()', sandbox).some((n) => n[0] === 'agenda'));
console.log(
  'OK: directory cards are buttons, direction agenda navigation, escaped participant names, chosen techniques and exact attendance details, agenda hidden from clients.',
);

assert.equal((agenda.match(/data-agenda-day43=/g) || []).length, 7);
assert.equal((agenda.match(/data-minute43=/g) || []).length, 48);
vm.runInContext(
  `S.user.role='admin';S.workshops=[{id:7,name:'Maria Teste',course:'Locs',phone:'911111111',email:'maria@test.invalid',age:24,status:'Aceite · aguarda turma',days:['Sábado'],intent:'workshop',municipality:'Moita'}];S.applications=[];S.workshop_sessions=[]`,
  sandbox,
);
vm.runInContext("inboxBucket48='pending';inboxKind48='workshop'", sandbox);
const applications = vm.runInContext('recruitment()', sandbox);
assert.match(applications, /data-open-application43="w-7"/);
assert.match(applications, /Maria Teste/);
assert.match(applications, /Workshop de Locs/);
vm.runInContext("applicationDetails43('w-7')", sandbox);
for (const item of [
  'Maria Teste',
  '911111111',
  'maria@test.invalid',
  'Moita',
  'Sábado',
  'Locs',
  'data-workshop-action43="confirm-available"',
])
  assert(modal.innerHTML.includes(item), item);
console.log(
  'OK: Monday–Sunday selection, full 48-row day, compact named applications, personal/contact/technique/availability details and single-click availability confirmation.',
);
vm.runInContext(
  `S.applications=[{id:8,user_id:8,name:'Ana Teste',skills:['Locs'],status:'Em análise'}];S.practical_tests=[];S.interviews=[];S.online_workshop_sessions=[]`,
  sandbox,
);
vm.runInContext("ownerScheduleForm45('test',8)", sandbox);
assert.match(modal.innerHTML, /owner-schedule45/);
assert.match(modal.innerHTML, /name="time"/);
assert.match(modal.innerHTML, /name="duration"/);
assert.match(modal.innerHTML, /Ana Teste/);
vm.runInContext("ownerScheduleForm45('online',8)", sandbox);
assert.match(modal.innerHTML, /20:30/);
assert.match(modal.innerHTML, /name="technique"/);
assert.match(modal.innerHTML, /cinco/);
vm.runInContext(
  "S.user.role='professional';S.selected_techniques=['Locs'];S.practical=null;S.interview=null",
  sandbox,
);
assert.doesNotMatch(
  vm.runInContext('practicalCandidate40()', sandbox),
  /practical-book-form|data-test-date|data-test-change/,
);
assert.doesNotMatch(
  vm.runInContext('interviewCandidate38()', sandbox),
  /call-book-form|data-call-change/,
);
assert.doesNotMatch(
  vm.runInContext('onlinePanel43()', sandbox),
  /online-book43|data-online-date43|data-online-cancel43/,
);
console.log(
  'OK: direction date/time scheduling form, custom practical duration, online time options, participant panels have no scheduling controls.',
);
vm.runInContext(
  `S.user.role='admin';S.in_person_agenda=[{id:'workshop-1',kind:'workshop',date:'2030-06-22',time:'08:00',end:'18:00',participants:[{name:'Ana Teste',techniques:['Locs']}]},{id:'tests-1',kind:'test',date:'2030-06-22',time:'08:00',end:'18:00',participants:[{name:'Bia Teste',techniques:['Tissagem']}]}];agendaDate43='2030-06-22';monthShown46='2030-06';monthOpen46=true`,
  sandbox,
);
const fullCalendar = vm.runInContext('myAgenda()', sandbox);
assert.match(fullCalendar, /top:576px;height:720px/);
assert.match(fullCalendar, /color-workshop/);
assert.match(fullCalendar, /color-test/);
assert.match(fullCalendar, /data-month-select46="2030-06-22"/);
assert.match(fullCalendar, /dot-workshop/);
assert.match(fullCalendar, /dot-test/);
assert.doesNotMatch(fullCalendar, /calendar-running|data-agenda-date43/);
assert.equal(vm.runInContext('calendarLayout46(S.in_person_agenda)[0].lanes', sandbox), 2);
const materialList = vm.runInContext(
  `materialsSummary46({materials_commitment:{committed:true,groups:{locs:[0,1]}}})`,
  sandbox,
);
assert.match(materialList, /Lista de materiais confirmados/);
assert.match(materialList, /4 pentes/);
assert.match(materialList, /Por confirmar/);
console.log(
  'OK: continuous 08–18 coloured blocks with proportional height, side-by-side overlapping sessions, custom month with event dots and visible material checklist.',
);

const submitted47 = vm.runInContext(
  "receivedStamp({created:'2026-11-02T10:00:00Z',status:'Em análise'})",
  sandbox,
);
assert.match(submitted47, /Enviado:/);
assert.doesNotMatch(submitted47, /<strong>|<b>/);
const appointment47 = vm.runInContext(
  "commitmentCard47('2030-06-22','08:00','18:00','Teste presencial')",
  sandbox,
);
assert.match(appointment47, /commitment-date47/);
assert.match(appointment47, /<strong>/);
assert.match(appointment47, /08:00–18:00/);
const previousModal47 = modal.innerHTML;
vm.runInContext("ownerScheduleForm45('call',8)", sandbox);
assert.equal(modal.innerHTML, previousModal47);
console.log(
  'OK: submission timestamp has no bold markup, commitment date/time has a prominent card, online scheduling restored and standalone call scheduling unavailable.',
);

assert.equal(
  vm.runInContext("applicationBucket48({status:'Recebida'},'workshop')", sandbox),
  'pending',
);
assert.equal(
  vm.runInContext(
    "applicationBucket48({status:'Recebida',review_read_at:'2030-01-01'},'workshop')",
    sandbox,
  ),
  'pending',
);
assert.equal(
  vm.runInContext("applicationBucket48({status:'Aceite · aguarda turma'},'workshop')", sandbox),
  'pending',
);
assert.equal(
  vm.runInContext("applicationBucket48({status:'Em análise'},'professional')", sandbox),
  'pending',
);
assert.equal(
  vm.runInContext(
    "applicationBucket48({status:'Em análise',review_read_at:'2030-01-01'},'professional')",
    sandbox,
  ),
  'pending',
);
assert.equal(
  vm.runInContext("applicationBucket48({status:'Integrada'},'professional')", sandbox),
  'confirmed',
);
assert.equal(
  vm.runInContext("applicationBucket48({status:'Recusada'},'professional')", sandbox),
  'archive',
);
vm.runInContext(
  "S.user.role='admin';S.in_person_agenda=[];S.workshop_schedule=[{id:3,date:'2030-06-22'}];inboxBucket48='pending';S.workshops=[{id:1,name:'Nova Aluna',course:'Locs',status:'Recebida'},{id:2,name:'Aluna Lida',course:'Unhas',status:'Recebida',review_read_at:'2030-01-01'},{id:3,name:'Aluna Aceite',course:'Tissagem',status:'Confirmada'}]",
  sandbox,
);
const inbox48 = vm.runInContext("inboxPage48('workshop')", sandbox);
for (const label of [
  'Workshops por confirmar',
  'Workshops confirmados',
  'Nova Aluna',
  'Aluna Lida',
])
  assert(inbox48.includes(label), label);
assert.match(inbox48, /data-open-application43="w-2"/);
assert.doesNotMatch(inbox48, /data-open-application43="w-3"|Não lida|Lida em|Novos workshops/);
console.log(
  'OK: unread/read/confirmed workshop and team groups, counters, archived refusals and filtered rows.',
);

vm.runInContext(
  "S.user.role='admin';agendaMode65='week';monthOpen46=false;agendaDate43='2030-06-22'",
  sandbox,
);
const overview65 = vm.runInContext('myAgenda()', sandbox);
assert.equal((overview65.match(/class="ceo-column67"/g) || []).length, 7);
assert.doesNotMatch(overview65, /class="timeline46"/);
assert.match(overview65, /data-personal-new65/);
assert.match(overview65, /data-agenda-mode65="day"/);
console.log(
  'OK: seven-day compact overview without clipped timeline, day/hour choices and personal event entry.',
);

vm.runInContext(
  "S.ceo_calendar={start:'09:00',end:'17:00',interval:30};agendaMode65='day';S.in_person_agenda=[]",
  sandbox,
);
const day67 = vm.runInContext('myAgenda()', sandbox);
assert.equal((day67.match(/class="ceo-column67"/g) || []).length, 1);
assert.match(day67, /--rows:16/);
assert.match(day67, /Viquissil/);
assert.match(day67, /Calendário CEO/);
assert.match(day67, /09:00/);
assert.match(day67, /17:00/);
console.log(
  'OK: CEO weekly seven-column and daily one-column grids, editable time range and intervals.',
);
