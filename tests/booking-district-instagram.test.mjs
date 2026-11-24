import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './fixtures/d1.mjs';
import { readState } from '../lib/store.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { continentalDistricts, bookingZoneForDistrict, normalizedInstagram } from '../lib/districts.mjs';

const identity = { id: 'district-customer', email: 'cliente@example.invalid' };
const choice = {
  category_id: 1, hairTechnique: 'braids', thickness: 0, length: 0,
  material: 'own', extras: [], location_type: 'home',
};
const book = (d = {}) => ({
  ...choice, district: 'Porto', address: 'Rua do Mercado 10, Porto',
  date: '2030-06-22', time: '10:00', name: 'Cliente de Teste',
  age: 24, phone: '+351911111111', accept: true, request_id: crypto.randomUUID(),
  ...d,
});

test('o catálogo oferece exatamente os 18 distritos de Portugal continental', async () => {
  const db = createD1();
  const catalogue = await guestService(db, 'public/catalogue', 'GET');
  assert.equal(catalogue.districts.length, 18);
  assert.deepEqual(catalogue.districts, continentalDistricts);
  for (const district of ['Aveiro', 'Braga', 'Bragança', 'Évora', 'Porto', 'Viseu'])
    assert(catalogue.districts.includes(district));
  for (const region of ['Madeira', 'Açores', 'Funchal'])
    assert(!catalogue.districts.includes(region));
  // Os workshops antigos mantêm a lista de municípios própria.
  assert.equal(catalogue.municipalities.length, 29);
  assert.equal(bookingZoneForDistrict('Setúbal'), 'Margem Sul');
  assert.equal(bookingZoneForDistrict('Lisboa'), 'Lisboa');
  assert.equal(bookingZoneForDistrict('Porto'), 'Porto');
});

test('cliente do Porto pode indicar distrito, morada e Instagram opcional', async () => {
  const db = createD1();
  const quotation = await guestService(db, 'public/quote', 'POST', {
    ...choice, district: 'Porto',
  });
  assert.equal(quotation.material_total, 0);
  const slots = await guestService(db, 'public/slots', 'POST', {
    ...choice, district: 'Porto', date: '2030-06-22',
  });
  assert.equal(slots.manual_confirmation, true);
  assert(slots.slots.length > 0);

  const result = await guestService(db, 'public/bookings', 'POST',
    book({ client_instagram: 'cliente.pt' }), 'fingerprint', identity);
  const { state } = await readState(db);
  const booking = state.bookings.find((b) => b.id === result.id);
  const account = state.users.find((u) => u.identity_id === identity.id);
  assert.equal(booking.district, 'Porto');
  assert.equal(booking.city, 'Porto');
  assert.equal(booking.address, 'Rua do Mercado 10, Porto');
  assert.equal(booking.client_instagram, '@cliente.pt');
  assert.equal(booking.manual_confirmation_required, false);
  assert.equal(result.district, 'Porto');
  assert.equal(result.client_instagram, '@cliente.pt');
  assert.equal(account.client_instagram, '@cliente.pt');
});

test('Instagram é opcional e não é guardado quando deixado em branco', async () => {
  const db = createD1();
  const result = await guestService(db, 'public/bookings', 'POST', book({
    district: 'Lisboa', request_id: crypto.randomUUID(), client_instagram: '',
  }), 'fingerprint2', identity);
  const { state } = await readState(db);
  assert.equal(state.bookings.find((b) => b.id === result.id).client_instagram, '');
  assert.equal(result.client_instagram, '');
});

test('rejeita distritos fora de Portugal continental e perfis inválidos', async () => {
  const db = createD1();
  await assert.rejects(guestService(db, 'public/quote', 'POST',
    { ...choice, district: 'Funchal' }), /distrito/);
  await assert.rejects(guestService(db, 'public/bookings', 'POST', book({
    district: 'Ponta Delgada',
  }), 'bad-district', identity), /distrito/);
  await assert.rejects(guestService(db, 'public/bookings', 'POST', book({
    client_instagram: 'perfil inválido com espaços',
  }), 'bad-instagram', identity), /Instagram válido/);
  assert.equal(normalizedInstagram('@conta_teste'), '@conta_teste');
  assert.equal(normalizedInstagram(''), '');
  assert.equal(normalizedInstagram('nome inválido'), null);
});

test('sem deslocação basta o distrito e as fotos ficam associadas ao pedido', async () => {
  const db = createD1();
  const refs = [{name:'trancas.png',type:'image/png',url:'/api/uploads/'+crypto.randomUUID()}];
  const result = await guestService(db,'public/bookings','POST',book({
    location_type:'studio', address:undefined, referenceFiles:refs
  }),'fingerprint',identity);
  const booking = (await readState(db)).state.bookings.find(b => b.id === result.id);
  assert.equal(booking.address,'');
  assert.equal(booking.district,'Porto');
  assert.deepEqual(booking.referenceFiles,refs);
  await assert.rejects(guestService(db,'public/bookings','POST',book({address:''}),'fingerprint',identity),/morada/);
});
