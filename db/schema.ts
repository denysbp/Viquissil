import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
// One versioned aggregate keeps multi-record booking/workshop transitions atomic.
export const platformState = sqliteTable('platform_state', {
  id: integer('id').primaryKey(),
  revision: integer('revision').notNull().default(0),
  payload: text('payload').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const uploads = sqliteTable('uploads', {
  id: text('id').primaryKey(),
  ownerIdentity: text('owner_identity').notNull(),
  contentType: text('content_type').notNull(),
  createdAt: text('created_at').notNull(),
});
// Stripe Checkout attempts. Status is only advanced by signature-verified webhooks.
export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    // 'booking' (marcação) or 'workshop' (inscrição); booking_id holds the item id of that kind.
    kind: text('kind').notNull().default('booking'),
    bookingId: integer('booking_id').notNull(),
    clientIdentity: text('client_identity').notNull(),
    stripeSessionId: text('stripe_session_id'),
    stripePaymentIntent: text('stripe_payment_intent'),
    status: text('status').notNull(), // pending | processing | confirmed | failed | expired
    amount: integer('amount').notNull(), // cents charged now (10% deposit + materials)
    currency: text('currency').notNull().default('eur'),
    serviceTotal: integer('service_total'),
    materialTotal: integer('material_total'),
    depositAmount: integer('deposit_amount'),
    remainingDue: integer('remaining_due'),
    checkoutUrl: text('checkout_url'),
    livemode: integer('livemode').notNull().default(0),
    failureReason: text('failure_reason'),
    requiresAttention: text('requires_attention'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    confirmedAt: text('confirmed_at'),
  },
  (t) => [
    uniqueIndex('payments_session_unique').on(t.stripeSessionId),
    index('payments_booking_idx').on(t.bookingId),
    // At most one open/paid checkout per booking: blocks duplicate payments at the database level.
    uniqueIndex('payments_one_open_per_item')
      .on(t.kind, t.bookingId)
      .where(sql`status in ('pending','processing','confirmed')`),
  ],
);
// Processed Stripe event ids (idempotency against webhook retries/duplicates).
export const stripeEvents = sqliteTable('stripe_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  status: text('status').notNull(),
  result: text('result'),
  receivedAt: text('received_at').notNull(),
  processedAt: text('processed_at'),
});
// Own authentication (AUTH_MODE=local) for hosting outside ChatGPT Sites.
export const authUsers = sqliteTable('auth_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  emailVerified: integer('email_verified').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastLoginAt: text('last_login_at'),
});
export const authSessions = sqliteTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(), // SHA-256 of the cookie token; the token itself is never stored
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
  },
  (t) => [index('auth_sessions_user_idx').on(t.userId)],
);
export const authTokens = sqliteTable('auth_tokens', {
  id: text('id').primaryKey(), // SHA-256 of the emailed token
  userId: text('user_id').notNull(),
  purpose: text('purpose').notNull(), // verify | reset
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull(),
});
export const authAttempts = sqliteTable(
  'auth_attempts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('auth_attempts_key_idx').on(t.key, t.createdAt)],
);
// WhatsApp Cloud API (Meta): one row per confirmed payment notification (idempotency + audit).
// status: pending | sending | sent | delivered | read | failed | skipped
//   sent = accepted by the Meta API; delivered/read come from Meta status webhooks;
//   skipped = not attempted (no consent, invalid phone, not configured) with skip_reason.
export const whatsappMessages = sqliteTable(
  'whatsapp_messages',
  {
    id: text('id').primaryKey(),
    purpose: text('purpose').notNull(), // payment_confirmation
    kind: text('kind').notNull(), // booking | workshop
    itemId: integer('item_id').notNull(),
    paymentId: text('payment_id'),
    clientUserId: integer('client_user_id'),
    toPhone: text('to_phone'),
    template: text('template'),
    language: text('language'),
    params: text('params'), // JSON array of template body parameters
    status: text('status').notNull(),
    skipReason: text('skip_reason'),
    metaMessageId: text('meta_message_id'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: text('next_attempt_at'),
    lockedUntil: text('locked_until'),
    lastError: text('last_error'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    sentAt: text('sent_at'),
    deliveredAt: text('delivered_at'),
    readAt: text('read_at'),
    failedAt: text('failed_at'),
  },
  (t) => [
    // At most one confirmation per transaction, even with repeated webhooks.
    uniqueIndex('whatsapp_one_per_item').on(t.purpose, t.kind, t.itemId),
    uniqueIndex('whatsapp_meta_message_unique').on(t.metaMessageId),
    index('whatsapp_status_idx').on(t.status, t.nextAttemptAt),
  ],
);
