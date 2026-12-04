import type { DeckPrompt } from './prompt';

export type { GeneratedDeck, GeneratedSlide, LayoutId } from './layouts';

export interface CompletionOptions {
  /** Aborted when the generation deadline passes; providers must pass it to their HTTP client. */
  signal?: AbortSignal;
}

/**
 * A chat-completion backend. Providers only transport the prompt; building
 * it, parsing the reply and retrying live in generate-deck.ts, so every
 * provider gets the same validation.
 */
export interface AIProvider {
  /** Sends the deck prompt and returns the model's raw reply (expected to be JSON). */
  completeDeck(prompt: DeckPrompt, options?: CompletionOptions): Promise<string>;
}
