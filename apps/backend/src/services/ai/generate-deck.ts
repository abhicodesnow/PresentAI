import { parseDeckResponse } from './parse';
import { buildDeckPrompt, type DeckRequest } from './prompt';
import type { AIProvider, GeneratedDeck } from './types';

/** Prompts the provider for a deck and returns it parsed and validated. */
export async function generateDeck(provider: AIProvider, request: DeckRequest): Promise<GeneratedDeck> {
  const raw = await provider.completeDeck(buildDeckPrompt(request));
  return parseDeckResponse(raw, request);
}
