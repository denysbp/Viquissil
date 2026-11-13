import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
let printed = 0,
  removed = 0,
  lastToast = '';
const record = {
  id: 1,
  client_id: 2,
  status: 'awaiting_payment',
  client_name: 'Cliente',
  total: 3000,
  upfront_total: 600,
};
const ctx = {
  S: { user: { id: 2, role: 'client' }, bookings: [record] },
  printRequest: () => {
    printed++;
  },
  detail: () => {},
  requestMessage: () => '',
  toast: (m) => {
    lastToast = m;
  },
  $: () => ({
    querySelectorAll: () => [
      {
        remove() {
          removed++;
        },
      },
    ],
  }),
  requestRef: () => 'VQ-1',
  dueNow: (b) => b.upfront_total,
  euro: (c) => (c / 100).toFixed(2) + ' €',
};
runInNewContext(
  readFileSync('public/app.js', 'utf8')
    .split('// A reservation document is available to the customer after confirmation only.')[1]
    .split('// A personal service booking')[0],
  ctx,
);
ctx.printRequest(record);
assert.equal(printed, 0);
assert.match(lastToast, /após confirmação/);
ctx.detail(1);
assert.equal(removed, 1);
assert.equal(
  ctx.requestMessage(record),
  'Cliente · Pedido nº VQ-1 · Valor a pagar: 6.00 €. Vou enviar o comprovativo de pagamento.',
);
record.status = 'confirmed';
ctx.printRequest(record);
assert.equal(printed, 1);
ctx.detail(1);
assert.equal(removed, 1);
console.log(
  'OK: pending customer document cannot be printed or saved; confirmed document remains available; short payment copy.',
);
