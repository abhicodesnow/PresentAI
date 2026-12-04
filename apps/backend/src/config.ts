/**
 * Reads an integer environment variable. Unset or blank means `fallback`;
 * anything else that is not an integer >= `min` is a configuration error,
 * so the server refuses to start instead of running with surprising values.
 */
export function readIntEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${name} must be an integer >= ${min} (got "${raw}")`);
  }
  return value;
}

/**
 * Express "trust proxy" setting, from TRUST_PROXY. It decides which address
 * req.ip reports, which the rate limiter keys guests by.
 *
 * Default: 1, i.e. one reverse proxy in front of the API, as on most hosting
 * platforms (Render, Railway, Fly, Heroku, ...). Use 0 when clients connect
 * directly; otherwise anyone could spoof X-Forwarded-For to dodge limits.
 * Non-numeric values (e.g. "loopback" or a subnet list) go to Express as-is.
 */
export function readTrustProxy(): number | string {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw) return 1;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * Throws unless both Clerk keys are set. The Clerk middleware runs on every
 * API request, guests' included, and fails each one (HTTP 500) without them.
 */
export function assertClerkConfigured(env: NodeJS.ProcessEnv = process.env): void {
  const missing = ['CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY'].filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not set. ` +
        'Copy the keys from the Clerk dashboard (API keys page).',
    );
  }
}

/** Timeouts and retry budget for AI generation. */
export const aiConfig = {
  /** One HTTP request to the AI provider. The SDK retries timeouts, 429s and 5xx up to sdkMaxRetries times. */
  requestTimeoutMs: readIntEnv('AI_REQUEST_TIMEOUT_MS', 90_000, 1_000),
  sdkMaxRetries: 2,
  /** Hard deadline for a whole generation, across every attempt. */
  generationTimeoutMs: readIntEnv('GENERATION_TIMEOUT_MS', 180_000, 1_000),
  /** Attempts when the model's reply is unusable (bad JSON, too few slides, ...). */
  maxAttempts: readIntEnv('AI_MAX_ATTEMPTS', 3, 1),
};
