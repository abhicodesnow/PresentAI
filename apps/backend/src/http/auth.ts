import { ClerkExpressWithAuth, type WithAuthProp } from '@clerk/clerk-sdk-node';
import type { Request, RequestHandler } from 'express';

export type AuthedRequest = WithAuthProp<Request>;

/** Parses the Clerk session if there is one; guests pass through with no userId. */
export const optionalAuth: RequestHandler = ClerkExpressWithAuth();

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
