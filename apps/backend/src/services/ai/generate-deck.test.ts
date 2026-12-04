import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GenerationTimeoutError, generateDeck, isRetryableGenerationError } from './generate-deck';
import { InvalidAIOutputError } from './parse';
import type { AIProvider, CompletionOptions } from './types';
import type { DeckPrompt } from './prompt';

const request = { topic: 'Tides', slideCount: 3, tone: 'professional' };

const validReply = JSON.stringify({
  title: 'Tides',
  slides: [
    { layoutId: 'title-hero', slots: { title: 'Tides' } },
    { layoutId: 'bullet-list', slots: { title: 'Causes', bullets: ['The moon', 'The sun'] } },
    { layoutId: 'closing-cta', slots: { title: 'Thanks' } },
  ],
});

/** Groq-style 400 for a reply that failed JSON mode validation. */
const jsonValidateFailed = Object.assign(new Error('400 json_validate_failed'), {
  status: 400,
  error: { error: { code: 'json_validate_failed', message: 'Failed to generate JSON' } },
});

/** A provider that plays back a script of replies (strings) or failures (Errors). */
function scriptedProvider(script: Array<string | Error>) {
  const calls: DeckPrompt[] = [];
  const provider: AIProvider = {
    async completeDeck(prompt: DeckPrompt) {
      calls.push(prompt);
      const next = script[Math.min(calls.length - 1, script.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { provider, calls };
}

test('returns the deck on the first usable reply', async () => {
  const { provider, calls } = scriptedProvider([validReply]);
  const deck = await generateDeck(provider, request);
  assert.equal(deck.slides.length, 3);
  assert.equal(calls.length, 1);
});

test('retries unusable replies and Groq json_validate_failed errors', async () => {
  const { provider, calls } = scriptedProvider(['not json at all', jsonValidateFailed, validReply]);
  const deck = await generateDeck(provider, request, { maxAttempts: 3 });
  assert.equal(deck.title, 'Tides');
  assert.equal(calls.length, 3);
});

test('gives up after maxAttempts unusable replies', async () => {
  const { provider, calls } = scriptedProvider(['{"slides": []}']);
  await assert.rejects(generateDeck(provider, request, { maxAttempts: 2 }), InvalidAIOutputError);
  assert.equal(calls.length, 2);
});

test('does not retry errors a new attempt cannot fix', async () => {
  const authError = Object.assign(new Error('401 Invalid API Key'), { status: 401 });
  const { provider, calls } = scriptedProvider([authError, validReply]);
  await assert.rejects(generateDeck(provider, request, { maxAttempts: 3 }), /Invalid API Key/);
  assert.equal(calls.length, 1);
});

test('aborts a hanging provider at the deadline', async () => {
  let receivedSignal: AbortSignal | undefined;
  const hanging: AIProvider = {
    completeDeck(_prompt: DeckPrompt, options?: CompletionOptions) {
      receivedSignal = options?.signal;
      return new Promise<string>(() => {}); // never settles, even when aborted
    },
  };

  const started = Date.now();
  await assert.rejects(generateDeck(hanging, request, { timeoutMs: 200 }), GenerationTimeoutError);
  assert.ok(Date.now() - started < 2_000, 'deadline should be enforced promptly');
  assert.equal(receivedSignal?.aborted, true, 'provider should see its signal aborted');
});

test('classifies retryable errors', () => {
  assert.equal(isRetryableGenerationError(new InvalidAIOutputError('x')), true);
  assert.equal(isRetryableGenerationError(jsonValidateFailed), true);
  assert.equal(isRetryableGenerationError(Object.assign(new Error('400 bad'), { status: 400, error: {} })), false);
  assert.equal(isRetryableGenerationError(Object.assign(new Error('429'), { status: 429 })), false);
  assert.equal(isRetryableGenerationError(new Error('boom')), false);
  assert.equal(isRetryableGenerationError(undefined), false);
});
