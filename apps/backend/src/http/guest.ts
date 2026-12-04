import { createHash } from 'node:crypto';
import type { Request } from 'express';

/**
 * Guests have no account, so the web app makes up a random secret for each
 * guest, the guest token, keeps it in the browser and sends it with every
 * request in this header. A deck a guest creates stores the token's hash,
 * and whoever holds the token owns the deck: they can delete it, and move it
 * into their account when they sign in.
 */
export const GUEST_TOKEN_HEADER = 'X-Guest-Token';

const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

/**
 * The hash stored for a guest token, or null when the header holds no
 * well-formed token. The database only keeps hashes, so its contents alone
 * cannot be used to act as a guest.
 */
export function hashGuestToken(headerValue: string | undefined): string | null {
  const token = headerValue?.trim();
  if (!token || !GUEST_TOKEN_PATTERN.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}

/** Hash of the request's guest token, or null when it has none. */
export function getGuestTokenHash(req: Request): string | null {
  return hashGuestToken(req.get(GUEST_TOKEN_HEADER));
}
