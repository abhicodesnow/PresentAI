import { Router } from 'express';
import { and, eq, asc, desc, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { decks, slides } from '../db/schema';
import { ownedBy, viewableBy } from '../db/ownership';
import { asyncHandler } from '../http/async-handler';
import { getRequester, getUserId, optionalAuth, requireUser, requireUserOrGuest } from '../http/auth';
import { getGuestTokenHash } from '../http/guest';
import { rejectInvalidUuidParam } from '../http/validation';

export const decksRouter = Router();

decksRouter.param('id', rejectInvalidUuidParam('Deck not found'));

const updateDeckSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    theme: z.string().trim().min(1).max(50).optional(),
    shared: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.theme !== undefined || data.shared !== undefined, {
    message: 'Provide a title, theme or shared to update',
  });

/** A deck's fields as the API returns them (never the owner columns). */
const deckFields = {
  id: decks.id,
  title: decks.title,
  theme: decks.theme,
  status: decks.status,
  shared: decks.shared,
  createdAt: decks.createdAt,
  updatedAt: decks.updatedAt,
};

// Fetch the signed-in user's deck history
decksRouter.get(
  '/',
  requireUser,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req)!;

    const userDecks = await db
      .select({
        id: decks.id,
        title: decks.title,
        status: decks.status,
        createdAt: decks.createdAt,
      })
      .from(decks)
      .where(eq(decks.userId, userId))
      .orderBy(desc(decks.createdAt));

    res.json({ decks: userDecks });
  }),
);

// Move the decks made with the request's guest token into the signed-in
// user's account. The web app calls this when a guest signs in or signs up.
decksRouter.post(
  '/claim',
  requireUser,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req)!;
    const guestTokenHash = getGuestTokenHash(req);

    if (!guestTokenHash) {
      res.status(400).json({ error: 'Send the guest token in the X-Guest-Token header' });
      return;
    }

    const claimed = await db
      .update(decks)
      .set({ userId, guestTokenHash: null })
      .where(and(eq(decks.guestTokenHash, guestTokenHash), isNull(decks.userId)))
      .returning({ id: decks.id });

    res.json({ claimed: claimed.length });
  }),
);

// Get a single deck with its slides. Its owner can always open it; anyone
// else only once it is shared (anyone with the link can view it).
decksRouter.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const requester = getRequester(req);

    const [deck] = await db
      .select({
        id: decks.id,
        title: decks.title,
        theme: decks.theme,
        status: decks.status,
        shared: decks.shared,
        isOwner: sql<boolean>`${ownedBy(requester)}`.mapWith(Boolean),
      })
      .from(decks)
      .where(and(eq(decks.id, id), viewableBy(requester)))
      .limit(1);

    // To anyone else, a private deck looks exactly like a missing one.
    if (!deck) {
      res.status(404).json({ error: 'Deck not found' });
      return;
    }

    const deckSlides = await db
      .select()
      .from(slides)
      .where(eq(slides.deckId, id))
      .orderBy(asc(slides.position));

    res.json({ ...deck, slides: deckSlides });
  }),
);

// Rename, re-theme or share/unshare a deck. Only its owner may edit it: the
// signed-in user who created it, or the guest holding its guest token.
decksRouter.patch(
  '/:id',
  requireUserOrGuest,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const body = updateDeckSchema.safeParse(req.body);

    if (!body.success) {
      res.status(400).json({ error: z.flattenError(body.error) });
      return;
    }

    const updates: Partial<typeof decks.$inferInsert> = { updatedAt: new Date() };
    if (body.data.title !== undefined) updates.title = body.data.title;
    if (body.data.theme !== undefined) updates.theme = body.data.theme;
    if (body.data.shared !== undefined) updates.shared = body.data.shared;

    // Ownership is part of the WHERE clause, so check and update are atomic.
    // Someone else's deck looks exactly like a missing one.
    const [updated] = await db
      .update(decks)
      .set(updates)
      .where(and(eq(decks.id, id), ownedBy(getRequester(req))))
      .returning(deckFields);

    if (!updated) {
      res.status(404).json({ error: 'Deck not found' });
      return;
    }

    res.json(updated);
  }),
);

// Delete a deck. Only its owner may (see PATCH above). Its slides and
// generation jobs are deleted with it (ON DELETE CASCADE).
decksRouter.delete(
  '/:id',
  requireUserOrGuest,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [deleted] = await db
      .delete(decks)
      .where(and(eq(decks.id, id), ownedBy(getRequester(req))))
      .returning({ id: decks.id });

    if (!deleted) {
      res.status(404).json({ error: 'Deck not found' });
      return;
    }

    res.json({ success: true, message: 'Deck deleted successfully' });
  }),
);
