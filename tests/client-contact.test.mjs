import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { businessAction, businessSummary, checkApprovalPermission, contactVersion } from '../lib/business-management.mjs';
import { phoneE164 } from '../lib/phone.mjs';

const admin = { id: 1, role: 'admin' };
const professional = { id: 3, role: 'professional', approve_professionals: true };
function example() {
  const b = { id: 4, date: '2030-07-10', time: '10:00', status: 'confirmed', professional_id: 3,
    client_id: 2, total: 2100, remaining_due: 1890, address: 'Morada de exemplo' };
  return { users: [admin, {id:2, phone:'+351910000000'}, professional],
    professionals: [{user_id:3,active:1}], bookings: [b], workshops: [] };
}
test('contact tracking requires the direction and the current appointment version', () => {
  const db = example(), b = db.bookings[0], path = 'bookings/4/client-contact';
  const data = { kind:'confirmation', version:contactVersion(db,b), sent:true };
  assert.throws(() => businessAction(db,professional,path,'POST',data));
  businessAction(db,admin,path,'POST',data);
  assert.equal(b.client_contact.confirmation,data.version);
  assert.equal(b.client_contact.reminder,undefined);
  businessAction(db,admin,path,'POST',{...data,sent:false});
  assert.equal(b.client_contact.confirmation,undefined);
  b.time = '11:00';
  assert.throws(() => businessAction(db,admin,path,'POST',data));
  for (const action of ['applications/2','professionals/3','workshops/professional','interviews/review','panel-access'])
    assert.throws(() => checkApprovalPermission(professional,action,'POST'));
  checkApprovalPermission(professional,'bookings/4/accept','POST');
  assert.equal(businessSummary(db).community_turnover,0);
  b.status = 'completed';
  assert.equal(businessSummary(db).community_turnover,2100);
});
test('Lisbon reminder window, manual completion and WhatsApp text for both venues', () => {
  const src = readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const ctx = vm.createContext({window:{VQPhone:{e164:phoneE164}},euro:n=>(n/100).toFixed(2),remainingDue:b=>b.remaining_due});
  vm.runInContext(src.slice(src.indexOf('function messageDue('),src.indexOf('function studioForm(')),ctx);
  const b = {...example().bookings[0], client_name:'Cliente',professional_name:'Profissional',professional_phone:'+351920000000',
    professional_studio:'Rua do estúdio', contact_version:'v1',category:'Locs'};
  assert.equal(ctx.messageDue(b,'reminder',Date.parse('2030-07-09T08:59Z')),false);
  assert.equal(ctx.messageDue(b,'reminder',Date.parse('2030-07-09T09:00Z')),true);
  b.client_contact = {confirmation:'v1'};
  assert.equal(ctx.messageDue(b,'confirmation',Date.parse('2030-07-09T10:00Z')),false);
  assert.match(ctx.clientMessage(b,'confirmation'),/Confirma que a morada/);
  b.location_type = 'studio';
  const url = new URL(ctx.whatsappUrl('910000000',ctx.clientMessage(b,'reminder')));
  assert.equal(url.pathname,'/351910000000');
  const message = url.searchParams.get('text');
  for(const word of ['Rua do estúdio','Profissional','18.90','numerário','avaliar','cabelo devidamente limpo']) assert(message.includes(word));
  assert(!message.includes(b.address));
});
