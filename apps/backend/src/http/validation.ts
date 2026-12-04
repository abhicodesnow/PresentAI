import type { RequestParamHandler } from 'express';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Route param guard for UUID primary keys. Postgres throws on malformed
 * UUIDs, so reject them up front: such an ID can never match a row.
 */
export function rejectInvalidUuidParam(notFoundMessage: string): RequestParamHandler {
  return (_req, res, next, value) => {
    if (!isUuid(value)) {
      res.status(404).json({ error: notFoundMessage });
      return;
    }
    next();
  };
}
