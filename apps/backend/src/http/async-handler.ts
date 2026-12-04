import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Express 4 ignores promises returned by route handlers, so a rejected
 * promise becomes an unhandled rejection instead of an error response.
 * Wrapping async handlers forwards those errors to the error middleware.
 */
export function asyncHandler<Req extends Request = Request>(
  handler: (req: Req, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req as Req, res, next).catch(next);
  };
}
