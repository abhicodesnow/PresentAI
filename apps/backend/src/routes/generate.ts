import { Router, type IRouter } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { decks, generationJobs } from '../db/schema';
import {
  failStaleJobs,
  runGenerationPipeline,
  STALE_JOB_AFTER_MS,
  type GenerationOptions,
} from '../services/generation';
import { asyncHandler } from '../http/async-handler';
import { getUserId, optionalAuth } from '../http/auth';
import { getGuestTokenHash } from '../http/guest';
import { generateRateLimit } from '../http/rate-limit';
import { rejectInvalidUuidParam } from '../http/validation';

export const generateRouter: IRouter = Router();

generateRouter.param('jobId', rejectInvalidUuidParam('Job not found'));

const generateSchema = z.object({
  topic: z.string().min(3).max(500),
  slideCount: z.number().int().min(3).max(15).optional(),
  tone: z.enum(['professional', 'casual', 'bold']).optional(),
  theme: z.string().optional(),
});


generateRouter.post(
  '/',
  optionalAuth,
  generateRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = generateSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { topic, slideCount, tone, theme } = parsed.data;
    const options: GenerationOptions = {};
    if (slideCount !== undefined) options.slideCount = slideCount;
    if (tone !== undefined) options.tone = tone;
    if (theme !== undefined) options.theme = theme;

    // The deck belongs to the signed-in user or, for a guest, to whoever
    // holds the guest token sent with the request (see http/guest.ts).
    const userId = getUserId(req);
    const guestTokenHash = userId ? null : getGuestTokenHash(req);

    const [deck] = await db
      .insert(decks)
      .values({
        userId,
        guestTokenHash,
        title: topic,
        theme: theme ?? 'default',
        status: 'generating',
      })
      .returning();

    if (!deck) {
      res.status(500).json({ error: 'Failed to create deck' });
      return;
    }

    const [job] = await db
      .insert(generationJobs)
      .values({
        deckId: deck.id,
        prompt: topic,
        options,
        status: 'pending',
      })
      .returning();

    if (!job) {
      res.status(500).json({ error: 'Failed to create generation job' });
      return;
    }

    runGenerationPipeline(job.id, deck.id, topic, options).catch(console.error);

    res.status(202).json({
      deckId: deck.id,
      jobId: job.id,
    });
  }),
);

generateRouter.get(
  '/:jobId/status',
  asyncHandler(async (req, res) => {
    const { jobId } = req.params;

    const findJob = async () =>
      (await db.select().from(generationJobs).where(eq(generationJobs.id, jobId)).limit(1))[0];

    let job = await findJob();

    // A job that should have finished long ago lost its process (e.g. a
    // restart): fail it now so the client stops waiting.
    const active = job && (job.status === 'pending' || job.status === 'running');
    const startedAt = job?.startedAt ?? job?.createdAt;
    if (active && startedAt && Date.now() - startedAt.getTime() > STALE_JOB_AFTER_MS) {
      await failStaleJobs(jobId);
      job = await findJob();
    }

    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    res.json({
      jobId: job.id,
      deckId: job.deckId,
      status: job.status,
      error: job.error,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
    });
  }),
);
