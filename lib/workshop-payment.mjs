// Workshop registration payments (full price, as in the existing receipt rule).
// Shared by the verified Stripe webhook and the direction's manual confirmation.
export const WORKSHOP_PAYABLE = ['Recebida', 'Aceite · aguarda turma', 'Confirmada'];

const nextId = (db, table) =>
  Math.max(db._reservedIds?.[table] || 0, ...(db[table] || []).map((r) => r.id || 0)) + 1;

export function workshopPayable(a) {
  if (!a || a._trash) return 'Inscrição não encontrada.';
  if (!(Number(a.price) > 0)) return 'Esta inscrição não tem pagamento.';
  if (a.payment_status === 'confirmed') return 'Este workshop já está pago.';
  if (a.payment_status === 'processing') return 'O pagamento deste workshop está a ser processado.';
  if (!WORKSHOP_PAYABLE.includes(a.status)) return 'Esta inscrição já não aceita pagamentos.';
  return null;
}

export function confirmWorkshopPayment(db, a, { by, method, stripe = null }) {
  const now = new Date().toISOString();
  a.payment_status = 'confirmed';
  a.payment_method = stripe ? 'stripe' : 'manual';
  a.payment_confirmed_at = now;
  a.payment_confirmed_by = by;
  a.paid_amount = stripe ? stripe.amount : a.price;
  if (stripe) {
    a.stripe_status = 'confirmed';
    a.stripe_session_id = stripe.session_id;
    a.stripe_payment_intent = stripe.payment_intent || null;
  }
  db.finance ||= [];
  db.finance.push({
    id: nextId(db, 'finance'),
    workshop_id: a.id,
    category: 'Workshop',
    description:
      'Workshop de ' +
      a.course +
      (stripe ? ' · pago online e confirmado pela Stripe' : ' · pagamento verificado pela direção'),
    incoming: a.paid_amount,
    outgoing: 0,
    method,
    responsible: by,
    created: now,
  });
  db.notifications ||= [];
  const notify = (user_id, kind, message) =>
    db.notifications.push({
      id: nextId(db, 'notifications'),
      user_id,
      kind,
      message,
      booking_id: null,
      read: 0,
      created: now,
    });
  notify(
    a.user_id,
    'Pagamento do workshop recebido',
    'O pagamento do workshop de ' +
      a.course +
      ' foi confirmado. ' +
      (a.status === 'Confirmada'
        ? 'A sua vaga está garantida.'
        : 'A direção vai confirmar a data da turma.'),
  );
  notify(1, 'Workshop · pagamento recebido', a.name + ' pagou o workshop de ' + a.course + '.');
}
