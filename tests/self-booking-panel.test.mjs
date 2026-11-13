import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
let navHtml = '',
  rendered = 0;
const info = { id: 1, course: 'Tranças', date: '2026-11-28', materials: ['Pentes'] };
const ctx = {
  S: {
    user: { role: 'client' },
    workshop_confirmations: [info],
    workshops: [{ id: 1, course: 'Tranças', name: 'Nome repetido', status: 'Confirmada' }],
  },
  navItems: () => [
    ['dashboard', 'grid', 'Início'],
    ['workshops', 'spark', 'Workshops'],
    ['agenda', 'calendar', 'Agenda'],
  ],
  render: () => {
    rendered++;
  },
  workshopPanel: () => '<h1>Admin original</h1>',
  workshopMessages64: () => '<section>Confirmação · data · morada · contacto · materiais</section>',
  workshopCampaign: () => '<p>Campanha antiga</p>',
  window: { VQGuest: { isActive: () => false }, addEventListener() {} },
  $: (selector) =>
    selector === '#app nav.quick-actions'
      ? {
          insertAdjacentHTML: (_, html) => {
            navHtml = html;
          },
        }
      : null,
  esc: String,
  location: { href: '' },
};
runInNewContext(
  readFileSync('public/app.js', 'utf8').split(
    '// A personal service booking is available from every account panel.',
  )[1],
  ctx,
);
for (const role of ['client', 'professional', 'mentor', 'coordinator', 'staff', 'admin']) {
  ctx.S.user.role = role;
  assert.equal(ctx.navItems().length, 4);
  assert.equal(ctx.navItems()[3][2], 'Marcações de tranças');
  ctx.render();
  assert.match(navHtml, /marcar_trancas=1/);
}
ctx.S.user.role = 'client';
const html = ctx.workshopPanel();
assert.match(html, /morada · contacto · materiais/);
assert.match(html, /Marcar outro workshop/);
assert.match(html, /href="\/\?inscrever_workshop=1"/);
assert.doesNotMatch(html, /As minhas inscrições|Nome repetido|Enviado|Loures|Campanha|Oferta/);
assert.equal(ctx.workshopCampaign(), '');
console.log(
  'OK: fourth personal-booking shortcut in every panel and menu; workshop confirmation and materials retained without duplicate registration or campaign text.',
);
