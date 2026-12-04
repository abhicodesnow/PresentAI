import { db } from '../db';
import { decks, generationJobs, slides } from '../db/schema';
import { eq } from 'drizzle-orm';
import { getAIProvider } from './ai/registry';
import { generateDeck } from './ai/generate-deck';

export async function runGenerationPipeline(
  jobId: string,
  deckId: string,
  topic: string,
  options: any
) {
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
      await tx.insert(slides).values(
        deckData.slides.map((slide, position) => ({
          deckId,
          layoutId: slide.layoutId,
          position,
          slotData: slide.slots,
        })),
      );

      await tx.update(generationJobs)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(generationJobs.id, jobId));

      await tx.update(decks)
        .set({ status: 'ready', title: deckData.title, updatedAt: new Date() })
        .where(eq(decks.id, deckId));
    });

    console.log(`✅ Generation fully complete for deck: ${deckId}`);

  } catch (error: any) {
    console.error(`❌ Generation pipeline failed:`, error);
    

    await db.transaction(async (tx) => {
      await tx.update(generationJobs)
        .set({ status: 'failed', error: error.message, completedAt: new Date() })
        .where(eq(generationJobs.id, jobId));

      await tx.update(decks)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(eq(decks.id, deckId));
    });
  }
}