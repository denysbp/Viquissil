import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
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
