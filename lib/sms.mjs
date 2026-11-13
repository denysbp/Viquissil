import { phoneE164 } from './phone.mjs';
import { enqueueReminders, localDate } from './growth.mjs';
import { readState, transact } from './store.mjs';
export const smsConfigured = (env) =>
  !!(
    env.TWILIO_ACCOUNT_SID &&
    env.TWILIO_API_KEY &&
    env.TWILIO_API_SECRET &&
    (env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID)
  );
export function prepareSMS(db, at = new Date()) {
  enqueueReminders(db, at);
  db.sms_outbox ||= [];
  const tomorrow = localDate(new Date(Date.parse(localDate(at) + 'T12:00:00Z') + 86400000));
  let created = 0;
  for (const b of db.bookings.filter(
    (b) =>
      !b._trash &&
      b.status === 'confirmed' &&
      b.payment_status === 'confirmed' &&
      b.date === tomorrow &&
      b.sms_consent === true,
  )) {
    const phone = phoneE164(b.vip_phone || db.users.find((u) => u.id === b.client_id)?.phone);
    if (!phone) continue;
    const key = [b.id, b.date, b.time, b.professional_id].join(':');
    if (db.sms_outbox.some((x) => x.key === key)) continue;
    db.sms_outbox.push({
      id: Math.max(0, ...db.sms_outbox.map((x) => x.id)) + 1,
      key,
      booking_id: b.id,
      to: phone,
      body:
        'VIQUISSIL: a sua marcacao e amanha, ' +
        b.date.split('-').reverse().join('/') +
        ' as ' +
        b.time +
        '. Consulte os detalhes em viquissil.eu',
      status: 'pending',
      created: at.toISOString(),
    });
    created++;
  }
  return created;
}
export async function runSMS(db, env, send = fetch, at = new Date()) {
  const created = await transact(db, (s) => prepareSMS(s, at));
  if (!smsConfigured(env)) return { created, channel: 'painel', sms: 'not_configured', sent: 0 };
  let sent = 0;
  for (let i = 0; i < 30; i++) {
    const row = await transact(db, (s) => {
      const r = s.sms_outbox?.find((r) => r.status === 'pending');
      if (!r) return null;
      const b = s.bookings.find((b) => b.id === r.booking_id);
      if (
        !b ||
        b._trash ||
        b.status !== 'confirmed' ||
        b.sms_consent !== true ||
        [b.id, b.date, b.time, b.professional_id].join(':') !== r.key ||
        b.date !== localDate(new Date(Date.parse(localDate(at) + 'T12:00:00Z') + 86400000))
      ) {
        r.status = 'cancelled';
        return { skip: true };
      }
      r.status = 'sending';
      r.attempted = at.toISOString();
      return { ...r };
    });
    if (!row) break;
    if (row.skip) continue;
    let status = 'unknown',
      sid = null,
      provider_status = null;
    try {
      const form = new URLSearchParams({ To: row.to, Body: row.body });
      if (env.TWILIO_MESSAGING_SERVICE_SID)
        form.set('MessagingServiceSid', env.TWILIO_MESSAGING_SERVICE_SID);
      else form.set('From', env.TWILIO_FROM);
      const response = await send(
        'https://api.twilio.com/2010-04-01/Accounts/' +
          encodeURIComponent(env.TWILIO_ACCOUNT_SID) +
          '/Messages.json',
        {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + btoa(env.TWILIO_API_KEY + ':' + env.TWILIO_API_SECRET),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(15000),
        },
      );
      const data = await response.json();
      if (response.ok && typeof data.sid === 'string') {
        status = 'accepted';
        sid = data.sid;
        provider_status = data.status || 'queued';
        sent++;
      } else status = response.status >= 500 ? 'unknown' : 'failed';
    } catch {
      status = 'unknown';
    }
    // Ambiguous network failures are never automatically resent: avoids duplicate charges/messages.
    await transact(db, (s) => {
      const r = s.sms_outbox.find((r) => r.id === row.id);
      if (r?.status === 'sending')
        Object.assign(r, { status, sid, provider_status, updated: new Date().toISOString() });
    });
  }
  const state = (await readState(db)).state;
  return {
    created,
    channel: 'sms',
    sent,
    counts: Object.fromEntries(
      ['pending', 'accepted', 'failed', 'unknown', 'cancelled'].map((status) => [
        status,
        (state.sms_outbox || []).filter((r) => r.status === status).length,
      ]),
    ),
  };
}
