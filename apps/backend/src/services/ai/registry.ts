import { MockAIProvider } from './mock';
import { NvidiaNimProvider } from './nvidia';
import { OllamaProvider } from './ollama';
import { AIProvider } from './types';
import { GroqProvider } from './groq';

const PROVIDERS = {
  groq: () => new GroqProvider(),
  nvidia: () => new NvidiaNimProvider(),
  ollama: () => new OllamaProvider(),
  mock: () => new MockAIProvider(),
} satisfies Record<string, () => AIProvider>;

export type AIProviderName = keyof typeof PROVIDERS;

const PROVIDER_NAMES = Object.keys(PROVIDERS) as AIProviderName[];

function isProviderName(value: string): value is AIProviderName {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, value);
}

/**
 * Which provider AI_PROVIDER selects. A typo is always an error (it used to
 * fall back to the mock silently). Leaving it unset is only allowed outside
 * production, where it defaults to the mock provider with a warning.
 */
export function resolveProviderName(env: NodeJS.ProcessEnv = process.env): AIProviderName {
  const raw = env.AI_PROVIDER?.trim().toLowerCase();

  if (!raw) {
    if (env.NODE_ENV === 'production') {
      throw new Error(`AI_PROVIDER is not set. Set it to one of: ${PROVIDER_NAMES.join(', ')}.`);
    }
    console.warn(
      '⚠️  AI_PROVIDER is not set, so decks will contain placeholder text from the mock provider. ' +
        'Set AI_PROVIDER=groq (with GROQ_API_KEY) to generate real decks.',
    );
    return 'mock';
  }

  if (!isProviderName(raw)) {
    throw new Error(`Unknown AI_PROVIDER "${env.AI_PROVIDER}". Use one of: ${PROVIDER_NAMES.join(', ')}.`);
  }

  return raw;
}

let provider: AIProvider | null = null;

/**
 * Creates the configured provider. Call this at startup so a bad
 * AI_PROVIDER or a missing API key stops the server immediately instead of
 * failing every generation later.
 */
export function initAIProvider(): AIProvider {
  const name = resolveProviderName();
  provider = PROVIDERS[name]();

  if (name === 'mock' && process.env.NODE_ENV === 'production') {
    console.warn('⚠️  AI_PROVIDER=mock in production: every deck will contain placeholder text.');
  }
  console.log(`🤖 AI provider: ${name}`);

  return provider;
}

export function getAIProvider(): AIProvider {
  return provider ?? initAIProvider();
}
