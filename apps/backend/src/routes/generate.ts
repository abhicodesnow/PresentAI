import { Router, type IRouter, type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { decks, generationJobs } from '../db/schema';
import { ClerkExpressWithAuth, type WithAuthProp } from '@clerk/clerk-sdk-node';
import { runGenerationPipeline } from '../services/generation';
import { asyncHandler } from '../http/async-handler';
import { rejectInvalidUuidParam } from '../http/validation';

interface GenerationOptions {
  slideCount?: number;
  tone?: string;
  theme?: string;
}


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
  ClerkExpressWithAuth(),
  asyncHandler(async (req: WithAuthProp<Request>, res: Response) => {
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

    // Safely extract the user ID (it will be null for guests, which is exactly what we want)
    const userId = req.auth?.userId || null;

    const [deck] = await db
      .insert(decks)
      .values({
        userId, // <--- Links the presentation to the account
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
      wsUrl: `/ws/generate/${job.id}`,
    });
  }),
);

generateRouter.get(
  '/:jobId/status',
  asyncHandler(async (req, res) => {
    const { jobId } = req.params;

    const [job] = await db
      .select()
      .from(generationJobs)
      .where(eq(generationJobs.id, jobId))
      .limit(1);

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
