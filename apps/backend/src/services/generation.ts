import { db } from '../db';
import { decks, generationJobs, slides } from '../db/schema';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { aiConfig } from '../config';
import { getAIProvider } from './ai/registry';
import { GenerationTimeoutError, generateDeck, isRetryableGenerationError } from './ai/generate-deck';

export interface GenerationOptions {
  slideCount?: number;
  tone?: string;
  theme?: string;
}

/** Job statuses: pending -> running -> completed | failed. */
const ACTIVE_STATUSES = ['pending', 'running'];

/**
 * A job still pending/running this long after it started can never finish:
 * generation gives up at its deadline, so the process running it must have
 * died (e.g. a restart or deploy). The minute of slack covers saving.
 */
export const STALE_JOB_AFTER_MS = aiConfig.generationTimeoutMs + 60_000;

/** Messages shown to users; technical details only go to the server log. */
export const GENERATION_ERRORS = {
  timeout: 'The AI took too long to respond. Please try again.',
  unusable: 'The AI returned an unusable response. Please try again.',
  busy: 'The AI service is busy right now. Please try again in a minute.',
  unreachable: 'Could not reach the AI service. Please try again later.',
  interrupted: 'Generation was interrupted, for example by a server restart. Please try again.',
  generic: 'Something went wrong while generating your deck. Please try again.',
} as const;

export function userFacingGenerationError(error: unknown): string {
  if (error instanceof GenerationTimeoutError) return GENERATION_ERRORS.timeout;
  if (isRetryableGenerationError(error)) return GENERATION_ERRORS.unusable;

  // Errors from the groq-sdk / openai clients
  const errorClass = (error as object | null)?.constructor?.name;
  if (errorClass === 'APIConnectionTimeoutError') return GENERATION_ERRORS.timeout;
  if (errorClass === 'APIConnectionError') return GENERATION_ERRORS.unreachable;
  if ((error as { status?: unknown } | null)?.status === 429) return GENERATION_ERRORS.busy;

  return GENERATION_ERRORS.generic;
}

class JobNoLongerRunningError extends Error {
  constructor() {
    super('Job was no longer running when generation finished; discarding the result');
    this.name = 'JobNoLongerRunningError';
  }
}

/** Marks a job and its deck failed, unless the job already finished. */
async function markJobFailed(jobId: string, deckId: string, message: string) {
  await db.transaction(async (tx) => {
    const [failed] = await tx
      .update(generationJobs)
      .set({ status: 'failed', error: message, completedAt: new Date() })
      .where(and(eq(generationJobs.id, jobId), inArray(generationJobs.status, ACTIVE_STATUSES)))
      .returning({ id: generationJobs.id });

    if (failed) {
      await tx.update(decks).set({ status: 'failed', updatedAt: new Date() }).where(eq(decks.id, deckId));
    }
  });
}

/**
 * Fails jobs that can no longer finish (see STALE_JOB_AFTER_MS), and their
 * decks, so clients stop waiting. Pass a jobId to check just that job.
 * Returns how many jobs were failed.
 */
export async function failStaleJobs(jobId?: string): Promise<number> {
  const cutoff = new Date(Date.now() - STALE_JOB_AFTER_MS).toISOString();

  return db.transaction(async (tx) => {
    const stale = await tx
      .update(generationJobs)
      .set({ status: 'failed', error: GENERATION_ERRORS.interrupted, completedAt: new Date() })
      .where(
        and(
          jobId ? eq(generationJobs.id, jobId) : undefined,
          inArray(generationJobs.status, ACTIVE_STATUSES),
          sql`coalesce(${generationJobs.startedAt}, ${generationJobs.createdAt}) < ${cutoff}`,
        ),
      )
      .returning({ deckId: generationJobs.deckId });

    if (stale.length > 0) {
      await tx
        .update(decks)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(and(inArray(decks.id, stale.map((job) => job.deckId)), eq(decks.status, 'generating')));
    }
    return stale.length;
  });
}

export async function runGenerationPipeline(
  jobId: string,
  deckId: string,
  topic: string,
  options: GenerationOptions
) {
  // Claim the job. If it is no longer pending (e.g. already failed as stale), leave it.
  const [claimed] = await db
    .update(generationJobs)
    .set({ status: 'running', startedAt: new Date() })
    .where(and(eq(generationJobs.id, jobId), eq(generationJobs.status, 'pending')))
    .returning({ id: generationJobs.id });

  if (!claimed) return;

  console.log(`🚀 Starting AI pipeline for topic: "${topic}"`);

  try {

    const deckData = await generateDeck(getAIProvider(), {
      topic,
      slideCount: options.slideCount || 5,
      tone: options.tone || 'professional',
    });

    console.log(`🧠 AI generated ${deckData.slides.length} slides. Saving to database...`);

    // All or nothing: a failure part-way must not leave a half-saved deck.
    await db.transaction(async (tx) => {
      // Only complete a job that is still running; if it was failed as stale
      // in the meantime, keep it failed and save nothing.
      const [completed] = await tx.update(generationJobs)
        .set({ status: 'completed', completedAt: new Date() })
        .where(and(eq(generationJobs.id, jobId), eq(generationJobs.status, 'running')))
        .returning({ id: generationJobs.id });

      if (!completed) throw new JobNoLongerRunningError();

      await tx.insert(slides).values(
        deckData.slides.map((slide, position) => ({
          deckId,
          layoutId: slide.layoutId,
          position,
          slotData: slide.slots,
        })),
      );

      await tx.update(decks)
        .set({ status: 'ready', title: deckData.title, updatedAt: new Date() })
        .where(eq(decks.id, deckId));
    });

    console.log(`✅ Generation fully complete for deck: ${deckId}`);

  } catch (error) {
    console.error(`❌ Generation pipeline failed for job ${jobId}:`, error);
    await markJobFailed(jobId, deckId, userFacingGenerationError(error));
  }
}
