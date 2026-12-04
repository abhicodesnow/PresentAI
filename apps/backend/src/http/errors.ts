import type { ErrorRequestHandler, RequestHandler } from 'express';

/** JSON 404 for routes that do not exist. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Not found' });
};

interface HttpLikeError {
  type?: string;
  status?: number;
  statusCode?: number;
}

function clientErrorMessage(type: string | undefined): string {
  switch (type) {
    case 'entity.parse.failed':
      return 'Request body must be valid JSON';
    case 'entity.too.large':
      return 'Request body is too large';
    default:
      return 'Bad request';
  }
}

/**
 * Last stop for errors. Client errors raised by Express itself (malformed
 * JSON, oversized bodies, ...) keep their 4xx status; everything else is
 * logged and answered with a generic 500 so internals never leak.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const { type, status, statusCode } = (err ?? {}) as HttpLikeError;
  const httpStatus = status ?? statusCode;

  if (typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus < 500) {
    res.status(httpStatus).json({ error: clientErrorMessage(type) });
    return;
  }

  console.error(`Unhandled error on ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ error: 'Internal server error' });
};
