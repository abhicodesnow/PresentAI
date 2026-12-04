import { pgTable, uuid, text, timestamp, jsonb, integer, boolean } from 'drizzle-orm/pg-core';

export const decks = pgTable('decks', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Owner: the signed-in Clerk user, or for a guest's deck the SHA-256 of
  // the guest's token (see src/http/guest.ts). Decks guests made before
  // guest tokens existed have neither and belong to nobody.
  userId: text('user_id'),
  guestTokenHash: text('guest_token_hash'),
  // Whether anyone with the link can view the deck; its owner always can.
  // Decks the app creates start private ($defaultFn). The database default
  // is true only so that decks from before this setting, which were all
  // public by link, keep working links when `db:push` adds the column.
  shared: boolean('shared').notNull().default(true).$defaultFn(() => false),
  title: text('title').notNull(),
  theme: text('theme').notNull().default('default'),
  status: text('status').notNull().default('ready'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const slides = pgTable('slides', {
  id: uuid('id').primaryKey().defaultRandom(),
  deckId: uuid('deck_id')
    .notNull()
    .references(() => decks.id, { onDelete: 'cascade' }),
  layoutId: text('layout_id').notNull(),
  position: integer('position').notNull(),
  slotData: jsonb('slot_data').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const generationJobs = pgTable('generation_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  deckId: uuid('deck_id')
    .notNull()
    .references(() => decks.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('pending'),
  prompt: text('prompt').notNull(),
  options: jsonb('options').notNull().default({}),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const imageJobs = pgTable('image_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  slideId: uuid('slide_id')
    .notNull()
    .references(() => slides.id, { onDelete: 'cascade' }),
  slotId: text('slot_id').notNull(),
  prompt: text('prompt').notNull(),
  status: text('status').notNull().default('pending'),
  resultUrl: text('result_url'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});