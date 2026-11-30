import test from 'node:test';
import assert from 'node:assert/strict';
import { requestTimes } from '../lib/growth.mjs';
import { guestService } from '../lib/guest-booking.mjs';
import { createD1 } from './fixtures/d1.mjs';
import { readState } from '../lib/store.mjs';

test('O tempo de atendimento cabe até às 22h, também na hora de verão de Lisboa', () => {
  const at = new Date('2030-07-01T12:45:00Z');
  assert.deepEqual(requestTimes('2030-07-01',480,at),['14:00']);
  assert.equal(requestTimes('2030-07-02',300,at).at(-1),'17:00');
  assert.deepEqual(requestTimes('2030-06-31',60,at),[]);
});

test('O distrito pode receber pedidos mesmo sem profissional livre', async () => {
  const db = createD1(), date = '2030-07-03';
  const input = {journey_version:26,category_id:1,district:'Guarda',date,location_type:'studio',
    thickness:3,length:1,material:'own',stretch:false,hairTechnique:'braids',extras:['curls']};
  const call = (path, data) => guestService(db,'public/'+path,'POST',data,'test',{id:'cliente-ficticia',email:'cliente@example.test'});
  const own = await call('quote',input);
  const brand = await call('quote',{...input,material:'brand',materialColor:'Caramelo'});
  assert.equal(brand.total-own.total,brand.material_total);
  assert.equal((await call('quote',{...input,extras:[]})).total,own.total);
  const {slots} = await call('slots',input);
  assert.equal(slots[0].time,'08:00');
  assert.equal(slots.at(-1).time,'15:00');
  assert(slots.every(s => s.professional_id === null));
  const booking = {...input,time:'15:00',name:'Cliente Teste',age:25,phone:'+351912345678',accept:true,request_id:crypto.randomUUID()};
  await assert.rejects(call('bookings',{...booking,time:'15:30'}),/22h/);
  const {id} = await call('bookings',booking);
  const b = (await readState(db)).state.bookings.find(x=>x.id===id);
  assert.equal(b.professional_id,null);
  assert.equal(b.duration,420);
  assert.equal(b.time,'15:00');
});
