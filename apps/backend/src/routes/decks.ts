import { Router, type Request, type Response } from 'express';
import { eq, asc, desc } from 'drizzle-orm';
import { z } from 'zod';
import { ClerkExpressWithAuth, type WithAuthProp } from '@clerk/clerk-sdk-node';
import { db } from '../db';
import { decks, slides } from '../db/schema';
import { asyncHandler } from '../http/async-handler';
import { rejectInvalidUuidParam } from '../http/validation';

export const decksRouter = Router();

decksRouter.param('id', rejectInvalidUuidParam('Deck not found'));

// Fetch the signed-in user's deck history
decksRouter.get(
  '/',
  ClerkExpressWithAuth(),
  asyncHandler(async (req: WithAuthProp<Request>, res: Response) => {
    const userId = req.auth?.userId;

    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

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

// Get a single deck with its slides (public, so share links work)
decksRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [deck] = await db.select().from(decks).where(eq(decks.id, id)).limit(1);

    if (!deck) {
      res.status(404).json({ error: 'Deck not found' });
      return;
    }

    const deckSlides = await db
      .select()
      .from(slides)
      .where(eq(slides.deckId, id))
      .orderBy(asc(slides.position));

    res.json({
      id: deck.id,
      title: deck.title,
      theme: deck.theme,
      status: deck.status,
      slides: deckSlides,
    });
  }),
);

decksRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const body = z
      .object({ title: z.string().optional(), theme: z.string().optional() })
      .safeParse(req.body);

    if (!body.success) {
      res.status(400).json({ error: body.error.flatten() });
      return;
    }

    const updates: { updatedAt: Date; title?: string; theme?: string } = { updatedAt: new Date() };
    if (body.data.title !== undefined) updates.title = body.data.title;
    if (body.data.theme !== undefined) updates.theme = body.data.theme;

    const [updated] = await db
      .update(decks)
      .set(updates)
      .where(eq(decks.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Deck not found' });
      return;
    }

    res.json(updated);
  }),
);

decksRouter.delete(
  '/:id',
  ClerkExpressWithAuth(),
  asyncHandler(async (req: WithAuthProp<Request>, res: Response) => {
    const userId = req.auth?.userId;
    const { id } = req.params;

    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const [deck] = await db.select().from(decks).where(eq(decks.id, id)).limit(1);

    if (!deck || deck.userId !== userId) {
      res.status(404).json({ error: 'Deck not found or unauthorized' });
      return;
    }

    await db.delete(slides).where(eq(slides.deckId, id));

    await db.delete(decks).where(eq(decks.id, id));

    res.json({ success: true, message: 'Deck deleted successfully' });
  }),
);
