import { eq, or, sql, type SQL } from 'drizzle-orm';
import { decks } from './schema';

/** Who is making a request: a signed-in user, a guest holding a guest token, or neither. */
export interface Requester {
  userId: string | null;
  guestTokenHash: string | null;
}

/**
 * SQL condition matching the decks that belong to `requester`. With no
 * identity it is `false`, never an empty condition, so leaving out a check
 * can't turn into "every deck".
 */
export function ownedBy({ userId, guestTokenHash }: Requester): SQL {
  const conditions: SQL[] = [];
  if (userId) conditions.push(eq(decks.userId, userId));
  if (guestTokenHash) conditions.push(eq(decks.guestTokenHash, guestTokenHash));
  return or(...conditions) ?? sql`false`;
}

/** SQL condition matching the decks `requester` may view: their own, and shared ones. */
export function viewableBy(requester: Requester): SQL {
  return or(eq(decks.shared, true), ownedBy(requester))!;
}
