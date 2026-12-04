import { ClerkExpressWithAuth, type WithAuthProp } from '@clerk/clerk-sdk-node';
import type { Request, RequestHandler } from 'express';
import type { Requester } from '../db/ownership';
import { getGuestTokenHash } from './guest';

export type AuthedRequest = WithAuthProp<Request>;

const clerkWithAuth = ClerkExpressWithAuth();

/** Parses the Clerk session if there is one; guests pass through with no userId. */
export const optionalAuth: RequestHandler = (req, res, next) => {
  // Clerk's middleware is async. Hand a rejection to the error handler
  // instead of leaving the request hanging.
  clerkWithAuth(req, res, next).catch(next);
};

/** The signed-in Clerk user's ID, or null for guests. */
export function getUserId(req: Request): string | null {
  return (req as AuthedRequest).auth?.userId ?? null;
}

/** Rejects the request with 401 unless a Clerk user is signed in. */
export const requireUser: RequestHandler[] = [
  optionalAuth,
  (req, res, next) => {
    if (!getUserId(req)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  },
];

/** The signed-in user and/or the guest token behind a request. Needs optionalAuth first. */
export function getRequester(req: Request): Requester {
  return { userId: getUserId(req), guestTokenHash: getGuestTokenHash(req) };
}

/**
 * Rejects the request with 401 unless it comes from a signed-in user or a
 * guest with a guest token. Whether they own the deck is checked by the route.
 */
export const requireUserOrGuest: RequestHandler[] = [
  optionalAuth,
  (req, res, next) => {
    const { userId, guestTokenHash } = getRequester(req);
    if (!userId && !guestTokenHash) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  },
];
