import { aiConfig } from '../../config';
import { InvalidAIOutputError, parseDeckResponse } from './parse';
import { buildDeckPrompt, type DeckRequest } from './prompt';
import type { AIProvider, GeneratedDeck } from './types';

/** The whole generation, across every attempt, ran past its deadline. */
export class GenerationTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Deck generation timed out after ${Math.round(timeoutMs / 1000)}s`);
    this.name = 'GenerationTimeoutError';
  }
}

/**
 * Failures where asking the model again is likely to help: an unusable
 * reply, or Groq's JSON mode rejecting a malformed generation (HTTP 400
 * "json_validate_failed"). Transport problems (timeouts, 429, 5xx) are
 * already retried inside the SDK clients, so they are not retried here.
 */
export function isRetryableGenerationError(error: unknown): boolean {
  if (error instanceof InvalidAIOutputError) return true;
  const { status, error: body } = (error ?? {}) as { status?: unknown; error?: unknown };
  return status === 400 && JSON.stringify(body ?? '').includes('json_validate_failed');
}

/** Rejects as soon as `signal` aborts, even if `promise` ignores the signal. */
function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export interface GenerateDeckOptions {
  /** Deadline for the whole generation. */
  timeoutMs?: number;
  /** Attempts when the reply is unusable. */
  maxAttempts?: number;
}

/**
 * Prompts the provider for a deck and returns it parsed and validated.
 * Unusable replies are retried up to `maxAttempts` times, all within one
 * hard deadline; when it passes, the in-flight request is aborted.
 *
 * @throws GenerationTimeoutError when the deadline passes.
 * @throws InvalidAIOutputError when every attempt returned an unusable reply.
 */
export async function generateDeck(
  provider: AIProvider,
  request: DeckRequest,
  { timeoutMs = aiConfig.generationTimeoutMs, maxAttempts = aiConfig.maxAttempts }: GenerateDeckOptions = {},
): Promise<GeneratedDeck> {
  const prompt = buildDeckPrompt(request);

  // A regular (ref'd) timer, cleared when we finish: AbortSignal.timeout()
  // uses an unref'd timer that cannot be relied on to fire.
  const controller = new AbortController();
  const { signal } = controller;
  const deadline = setTimeout(() => controller.abort(new GenerationTimeoutError(timeoutMs)), timeoutMs);

  try {
    for (let attempt = 1; ; attempt++) {
      try {
        const raw = await raceAbort(provider.completeDeck(prompt, { signal }), signal);
        return parseDeckResponse(raw, request);
      } catch (error) {
        if (signal.aborted) throw new GenerationTimeoutError(timeoutMs);
        if (attempt >= maxAttempts || !isRetryableGenerationError(error)) throw error;
        console.warn(
          `⚠️  Unusable AI reply (attempt ${attempt} of ${maxAttempts}), retrying: ${(error as Error).message}`,
        );
      }
    }
  } finally {
    clearTimeout(deadline);
  }
}
