import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const seed = JSON.parse(readFileSync('tests/fixtures/seed.json', 'utf8')),
  store = new Map();
const sandbox = {
  window: {},
  localStorage: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) },
  fetch: async () => ({ ok: true, json: async () => structuredClone(seed) }),
  console,
};
vm.createContext(sandbox);
for (const f of ['pricing', 'workshop-rules', 'demo'])
  vm.runInContext(
    readFileSync(f === 'demo' ? 'tests/fixtures/demo.js' : 'public/' + f + '.js', 'utf8'),
    sandbox,
  );
const api = sandbox.window.viquissilDemo.api,
  q = sandbox.window.VQPricing.quote;
const login = (role) =>
  api('login', 'POST', { email: role + '@viquissil.pt', password: 'Viquissil2026!' });
for (let t = 0; t < 3; t++)
  for (let l = 0; l < 4; l++) {
    const r = q({ category_id: 1, thickness: t, length: l, extras: ['beads'] });
    assert.equal(r.total, 3500 + t * 1000 + l * 500);
    assert.equal(r.minutes, 210 + t * 60 + l * 30);
  }
let d = {
  category_id: 2,
  kind: 'handsGel',
  action: 'replace',
  nailLength: 1,
  art: 3,
  art3d: 2,
  shape: true,
  material: 'brand',
};
assert.equal(q(d).total, 4850);
assert.equal(q(d).minutes, 225);
assert.equal(q({ ...d, action: 'maintenance', art: 0, art3d: 0, shape: false }).total, 3000);
assert.throws(() => q({ ...d, art: 9, art3d: 2 }));
assert.throws(() => q({ ...d, kind: 'hands', shape: true }));
assert.equal(
  q({
    category_id: 2,
    kind: 'feet',
    action: 'new',
    finish: 'Verniz gel',
    color: 'Nude',
    material: 'brand',
  }).total,
  1500,
);
assert.equal(q({ category_id: 2, kind: 'feetGel', action: 'new', material: 'brand' }).total, 2000);
for (let v = 0; v < 3; v++) {
  assert.equal(
    q({ category_id: 3, action: 'new', volume: v, material: 'brand' }).total,
    2000 + v * 500,
  );
  for (const [date, p] of [
    ['2030-01-08', 1000],
    ['2030-01-15', 1500],
  ])
    assert.equal(
      q(
        { category_id: 3, action: 'maintenance', volume: v, material: 'brand', source: 1, date },
        [{ id: 1, category_id: 3, status: 'completed', client_id: 2, date: '2030-01-01' }],
        2,
      ).total,
      p + 500 * v,
    );
}
assert.throws(() =>
  q(
    { category_id: 3, action: 'maintenance', material: 'brand', source: 1, date: '2030-01-08' },
    [],
    2,
  ),
);
await login('direcao');
assert.equal((await api('state')).user.role, 'admin');
await login('cliente');
const b = await api('bookings', 'POST', {
  category_id: 1,
  options: [],
  thickness: 0,
  length: 0,
  date: '2030-06-20',
  time: '10:00',
  address: 'Fictícia',
  city: 'Setúbal',
});
let s = await api('state');
assert.equal(s.bookings.find((x) => x.id === b.id).total, 3000);
assert.equal(s.bookings.find((x) => x.id === b.id).commission, 300);
await login('profissional');
await api('availability', 'PATCH', { available: true, zones: ['Lisboa'] });
s = await api('state');
assert.equal(s.bookings.find((x) => x.id === b.id).address, null);
await api(`bookings/${b.id}/accept`, 'POST', {});
await login('cliente');
await assert.rejects(() => api(`bookings/${b.id}/cancel`, 'POST', {}));
await api(`bookings/${b.id}/reschedule`, 'POST', { date: '2030-06-21', time: '11:00' });
s = await api('state');
const changed = s.bookings.find((x) => x.id === b.id);
assert.equal(changed.credit, 600);
assert.equal(changed.payment_status, 'confirmed');
assert.equal(changed.status, 'pending');
await assert.rejects(() =>
  api('register', 'POST', { name: 'Teste', email: 'short@test.invalid', password: '12345' }),
);
await api('register', 'POST', {
  name: 'Teste',
  email: 'six@test.invalid',
  password: '123456',
  city: 'Porto',
});
await api('login', 'POST', { email: 'six@test.invalid', password: '123456' });
assert.equal((await api('state')).user.name, 'Teste');
console.log(
  'OK: 12 combinações de tranças, tempos e extras, nail art exata e limites, manicure/pedicure, manutenção cílios, direção, reserva 10%, distritos, remarcação com saldo e palavra-passe de 6 caracteres.',
);
