import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { service } from '../lib/service.mjs';
import { readState, transact } from '../lib/store.mjs';
import { vipInvitationService } from '../lib/vip-invitations.mjs';
const sql = new DatabaseSync(':memory:');
for (const statement of readFileSync('drizzle/0000_fantastic_dark_phoenix.sql', 'utf8').split(
  '--> statement-breakpoint',
))
  sql.exec(statement);
const db = {
  prepare(query) {
    let args = [];
    return {
      bind(...values) {
        args = values;
        return this;
      },
      async first() {
        return sql.prepare(query).get(...args) || null;
      },
      async run() {
        const r = sql.prepare(query).run(...args);
        return { meta: { changes: r.changes } };
      },
    };
  },
};
const owner = { id: 'owner', email: 'owner@test.invalid', name: 'Iliana' };
const client = { id: 'client', email: 'client@test.invalid', name: 'Cliente' };
const other = { id: 'other', email: 'other@test.invalid', name: 'Outra' };
const call = (who, path, data = {}, method = 'POST') =>
  service(db, who, owner.email, path, method, data);
await call(owner, 'state', {}, 'GET');
await transact(db, (state) => {
  state.users.push({ id: 200, name: 'Sem e-mail', email: '', role: 'client', active: 1 });
  state.users.find((u) => u.id === 1).phone = '935101209';
  return null;
});
const booking = await call(owner, 'vip/bookings', {
  category_id: 4,
  name: 'Cliente VIP',
  phone: '+351922222222',
  date: '2030-06-22',
  time: '08:00',
  city: 'Lisboa',
  address: 'Morada',
  minutes: 60,
});
let state = (await readState(db)).state;
assert.equal(state.bookings.find((b) => b.id === booking.id).client_id, null);
const invite = await call(owner, 'vip/invitations', { booking_id: booking.id });
const preview = await vipInvitationService(db, {}, 'GET', { token: invite.token });
assert.equal(preview.professional.phone, '935101209');
assert.equal(preview.booking.id, booking.id);
assert.equal(preview.booking.address, undefined);
await assert.rejects(
  vipInvitationService(db, {}, 'POST', { token: invite.token, accept: true, email: client.email }),
  /conta com e-mail/,
);
await assert.rejects(
  vipInvitationService(db, client, 'POST', {
    token: invite.token,
    accept: false,
    email: client.email,
  }),
  /Confirme/,
);
await assert.rejects(
  vipInvitationService(db, client, 'POST', {
    token: invite.token,
    accept: true,
    email: other.email,
  }),
  /e-mail da conta/,
);
await vipInvitationService(db, client, 'POST', {
  token: invite.token,
  accept: true,
  email: client.email,
});
await vipInvitationService(db, client, 'POST', {
  token: invite.token,
  accept: true,
  email: client.email,
});
const own = await call(client, 'state', {}, 'GET');
assert(own.vip_access);
assert.equal(own.bookings.filter((b) => b.id === booking.id).length, 1);
assert.equal(own.iliana_profile.phone, '935101209');
state = (await readState(db)).state;
assert.equal(state.users.filter((u) => u.identity_id === client.id).length, 1);
assert.equal(state.bookings.find((b) => b.id === booking.id).payment_status, 'pending');
await assert.rejects(
  vipInvitationService(db, other, 'POST', {
    token: invite.token,
    accept: true,
    email: other.email,
  }),
  /outra conta/,
);
await assert.rejects(call(client, 'vip/invitations', {}), /Só a direção/);
const general = await call(owner, 'vip/invitations', {});
await vipInvitationService(db, other, 'POST', {
  token: general.token,
  accept: true,
  email: other.email,
});
const otherView = await call(other, 'state', {}, 'GET');
assert(otherView.vip_access);
assert(!otherView.bookings.some((b) => b.id === booking.id));
assert.equal((await vipInvitationService(db, {}, 'GET', { token: general.token })).booking, null);
await assert.rejects(
  vipInvitationService(db, {}, 'GET', { token: 'invalid' }),
  /não está disponível/,
);
await call(owner, 'vip/access', { email: client.email, grant: false });
await assert.rejects(
  vipInvitationService(db, client, 'POST', {
    token: invite.token,
    accept: true,
    email: client.email,
  }),
  /revogado/,
);
console.log(
  'OK: direction creates VIP booking without email; one-person invitation requires verified account email and consent; repeat acceptance is idempotent; other accounts cannot claim or view the booking; general invitation grants private VIP service access.',
);
