import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { readIntEnv } from '../config';
import { getUserId } from './auth';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

const API_LIMIT_PER_15_MIN = readIntEnv('API_RATE_LIMIT_PER_15_MIN', 1000, 1);
const GENERATE_LIMIT_GUEST_PER_HOUR = readIntEnv('GENERATE_RATE_LIMIT_GUEST_PER_HOUR', 5, 1);
const GENERATE_LIMIT_USER_PER_HOUR = readIntEnv('GENERATE_RATE_LIMIT_USER_PER_HOUR', 30, 1);

function clientIp(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown');
}

/**
 * Generous per-IP ceiling on the whole API, to blunt floods and scraping.
 * Normal use (including status polling) stays far below it.
 */
export const apiRateLimit = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: API_LIMIT_PER_15_MIN,
  keyGenerator: clientIp,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again in a few minutes.' },
});

/**
 * Every generation calls the LLM provider, so it gets its own, much smaller
 * budget: per account when signed in, per IP address for guests. Must run
 * after optionalAuth so the signed-in user is known.
 */
export const generateRateLimit = rateLimit({
  windowMs: ONE_HOUR,
  limit: (req) => (getUserId(req) ? GENERATE_LIMIT_USER_PER_HOUR : GENERATE_LIMIT_GUEST_PER_HOUR),
  keyGenerator: (req) => {
    const userId = getUserId(req);
    return userId ? `user:${userId}` : `ip:${clientIp(req)}`;
  },
  // Rejected requests (e.g. validation errors) don't use up the budget.
  skipFailedRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, _next, options) => {
    const error = getUserId(req)
      ? 'You have reached the hourly generation limit. Please try again later.'
      : 'Guest generation limit reached. Sign in to keep generating, or try again later.';
    res.status(options.statusCode).json({ error });
  },
});
