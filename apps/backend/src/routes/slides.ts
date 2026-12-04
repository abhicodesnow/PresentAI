import { Router } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { decks, slides } from '../db/schema';
import { ownedBy } from '../db/ownership';
import { asyncHandler } from '../http/async-handler';
import { getRequester, requireUserOrGuest } from '../http/auth';
import { rejectInvalidUuidParam } from '../http/validation';

export const slidesRouter = Router();

slidesRouter.param('slideId', rejectInvalidUuidParam('Slide not found'));

const slotValueSchema = z.union([
  z.string().max(5000),
  z.array(z.string().max(1000)).max(20),
]);

const updateSlideSchema = z
  .object({
    layoutId: z.string().trim().min(1).max(50).optional(),
    slotData: z
      .record(z.string().max(50), slotValueSchema)
      .refine((slots) => Object.keys(slots).length <= 20, { message: 'Too many slots' })
      .optional(),
    position: z.number().int().nonnegative().optional(),
  })
  .refine(
    (data) => data.layoutId !== undefined || data.slotData !== undefined || data.position !== undefined,
    { message: 'Provide layoutId, slotData or position to update' },
  );

// Edit a slide. Only the owner of the slide's deck may edit it: the signed-in
// user who created it, or the guest holding its guest token.
slidesRouter.patch(
  '/:slideId',
  requireUserOrGuest,
  asyncHandler(async (req, res) => {
    const { slideId } = req.params;

    const body = updateSlideSchema.safeParse(req.body);

    if (!body.success) {
      res.status(400).json({ error: z.treeifyError(body.error) });
      return;
    }

    const updates: Partial<typeof slides.$inferInsert> = { updatedAt: new Date() };
    if (body.data.layoutId !== undefined) updates.layoutId = body.data.layoutId;
    if (body.data.slotData !== undefined) updates.slotData = body.data.slotData;
    if (body.data.position !== undefined) updates.position = body.data.position;

    // Only update when the slide belongs to one of the caller's decks; a slide
    // in someone else's deck looks exactly like a missing one.
    const ownedDeckIds = db.select({ id: decks.id }).from(decks).where(ownedBy(getRequester(req)));

    const [updated] = await db
      .update(slides)
      .set(updates)
      .where(and(eq(slides.id, slideId), inArray(slides.deckId, ownedDeckIds)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Slide not found' });
      return;
    }

    res.json(updated);
  }),
);
