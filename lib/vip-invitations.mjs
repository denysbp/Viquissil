import { HttpError, readState, transact } from './store.mjs';
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
export function findVipInvitation(state, token) {
  const invite = state.settings?.vip_invitations?.find(
    (row) => row.token === token && typeof token === 'string' && token.length === 36,
  );
  if (!invite || Date.parse(invite.expires) < Date.now())
    throw new HttpError(
      404,
      'Esta ligação já não está disponível. Peça uma nova ligação à Iliana.',
    );
  const booking = invite.booking_id
    ? (state.bookings || []).find(
        (b) =>
          b.id === invite.booking_id &&
          b.vip &&
          !b._trash &&
          !['cancelled', 'rejected', 'expired'].includes(b.status),
      )
    : null;
  if (invite.booking_id && !booking)
    throw new HttpError(404, 'Esta marcação já não está disponível.');
  return { invite, booking };
}
export function createVipInvitation(state, user, bookingId) {
  if (user.role !== 'admin') throw new HttpError(403, 'Só a direção pode criar convites VIP.');
  const booking = bookingId
    ? (state.bookings || []).find(
        (b) =>
          b.id === Number(bookingId) &&
          b.vip &&
          !b._trash &&
          !['cancelled', 'rejected', 'expired'].includes(b.status),
      )
    : null;
  if (bookingId && !booking) throw new HttpError(404, 'Marcação VIP não encontrada.');
  state.settings ||= {};
  state.settings.vip_invitations ||= [];
  let invite =
    booking &&
    state.settings.vip_invitations.find(
      (row) =>
        row.booking_id === booking.id && !row.accepted_by && Date.parse(row.expires) > Date.now(),
    );
  if (!invite) {
    invite = {
      token: crypto.randomUUID(),
      booking_id: booking?.id || null,
      created: new Date().toISOString(),
      expires: new Date(Date.now() + 30 * 86400000).toISOString(),
    };
    state.settings.vip_invitations.push(invite);
  }
  return { token: invite.token, booking_id: invite.booking_id };
}
export async function vipInvitationService(db, identity, method, data) {
  if (method === 'GET') {
    const { state } = await readState(db),
      { invite, booking } = findVipInvitation(state, data.token),
      owner = state.users.find((u) => u.id === 1 && !u._trash);
    return {
      professional: {
        name: owner?.name || 'Iliana Quissanga',
        photo: owner?.photo
          ? '/api/public/vip-photo?token=' + encodeURIComponent(invite.token)
          : null,
        phone: owner?.phone || '935101209',
        about:
          'Profissional privada de beleza ao domicílio. Atendimento no local combinado com o cliente.',
      },
      booking: booking
        ? {
            id: booking.id,
            category: state.categories.find((c) => c.id === booking.category_id)?.name,
            date: booking.date,
            time: booking.time,
            duration: booking.duration,
            total: booking.total,
            city: booking.city,
          }
        : null,
      accepted: !!invite.accepted_by,
    };
  }
  if (method !== 'POST') throw new HttpError(405, 'Método inválido.');
  if (!identity?.id || !validEmail(identity.email) || identity.verified === false)
    throw new HttpError(401, 'Entre com uma conta com e-mail verificado para aceitar o convite.');
  if (data.accept !== true)
    throw new HttpError(400, 'Confirme que aceita o convite e as informações da marcação.');
  if (
    String(data.email || '')
      .trim()
      .toLowerCase() !== identity.email.toLowerCase()
  )
    throw new HttpError(400, 'Confirme o e-mail da conta com que entrou.');
  return transact(db, (state) => {
    const { invite, booking } = findVipInvitation(state, data.token);
    if (invite.accepted_by && invite.accepted_by !== identity.id)
      throw new HttpError(409, 'Este convite já foi aceite por outra conta.');
    let user = state.users.find((u) => u.identity_id === identity.id && !u._trash);
    if (!user)
      user = state.users.find(
        (u) =>
          !u._trash && !u.identity_id && u.email?.toLowerCase() === identity.email.toLowerCase(),
      );
    if (user?.active === 0) throw new HttpError(403, 'Conta indisponível.');
    if (booking?.vip_email && booking.vip_email.toLowerCase() !== identity.email.toLowerCase())
      throw new HttpError(403, 'Entre com o e-mail indicado para esta marcação.');
    if (booking?.client_id && booking.client_id !== user?.id)
      throw new HttpError(403, 'Esta marcação pertence a outra conta.');
    if (invite.accepted_by === identity.id) {
      if (
        !state.vip_access?.some((row) => row.active && row.email === identity.email.toLowerCase())
      )
        throw new HttpError(403, 'O acesso VIP foi revogado. Contacte a Iliana.');
      return { ok: true, booking_id: booking?.id || null };
    }
    if (!user) {
      user = {
        id: Math.max(1, ...state.users.map((u) => u.id)) + 1,
        identity_id: identity.id,
        email: identity.email.toLowerCase(),
        name: identity.name || booking?.vip_name || 'Cliente VIP',
        phone: booking?.vip_phone || '',
        role: 'client',
        active: 1,
        created: new Date().toISOString(),
      };
      state.users.push(user);
    }
    user.identity_id = identity.id;
    user.guest = false;
    user.invited = false;
    user.customer_account = true;
    state.vip_access ||= [];
    let access = state.vip_access.find((row) => row.email === identity.email.toLowerCase());
    if (!access) {
      access = {
        id: Math.max(0, ...state.vip_access.map((row) => row.id)) + 1,
        email: identity.email.toLowerCase(),
      };
      state.vip_access.push(access);
    }
    access.active = true;
    access.created ||= new Date().toISOString();
    if (booking) {
      booking.client_id = user.id;
      booking.vip_email = identity.email.toLowerCase();
      booking.vip_accepted_at ||= new Date().toISOString();
    }
    invite.accepted_by = identity.id;
    invite.accepted_at ||= new Date().toISOString();
    return { ok: true, booking_id: booking?.id || null };
  });
}
