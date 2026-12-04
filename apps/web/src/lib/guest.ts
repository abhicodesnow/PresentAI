/**
 * Guest mode: using PresentAI without an account. Everything about a guest
 * is kept in this browser's localStorage:
 *
 * - the guest flag, set when the visitor chooses "Continue as Guest";
 * - the guest token, a random secret the API client sends with every
 *   request (see api-client.ts). The API stores its hash on the decks the
 *   guest creates, and whoever holds the token owns those decks;
 * - the guest's list of decks, shown in the sidebar.
 */

export const GUEST_TOKEN_HEADER = 'X-Guest-Token';

const GUEST_FLAG_KEY = 'presentai_guest';
const GUEST_TOKEN_KEY = 'presentai_guest_token';
const GUEST_DECKS_KEY = 'presentai_guest_history';

/** A deck in a guest's list. */
export interface GuestDeck {
  id: string;
  title: string;
  jobId?: string;
  createdAt?: string;
}

/** 32 random bytes, hex-encoded. */
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

// There is no localStorage while rendering on the server, and using it
// throws when the browser blocks storage. Guest mode then keeps nothing.
function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage is blocked or full: the value is not kept.
  }
}

function remove(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Storage is blocked: there is nothing to remove.
  }
}

/**
 * Whether a localStorage key is part of the guest's state, e.g. in a storage
 * event from another tab. A null key means that tab cleared all storage.
 */
export function isGuestStorageKey(key: string | null): boolean {
  return key === null || [GUEST_FLAG_KEY, GUEST_TOKEN_KEY, GUEST_DECKS_KEY].includes(key);
}

/** Whether the visitor chose to continue as a guest. */
export function isGuestModeOn(): boolean {
  return read(GUEST_FLAG_KEY) === 'true';
}

export function startGuestMode(): void {
  write(GUEST_FLAG_KEY, 'true');
}

/** This browser's guest token, if it has one. */
export function getGuestToken(): string | null {
  const token = read(GUEST_TOKEN_KEY);
  return token && TOKEN_PATTERN.test(token) ? token : null;
}

/** This browser's guest token, created the first time it is needed. */
export function ensureGuestToken(): string {
  const existing = getGuestToken();
  if (existing) return existing;

  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  write(GUEST_TOKEN_KEY, token);
  return token;
}

function isGuestDeck(value: unknown): value is GuestDeck {
  if (typeof value !== 'object' || value === null) return false;
  const deck = value as Partial<GuestDeck>;
  return typeof deck.id === 'string' && typeof deck.title === 'string';
}

/** The guest's decks, newest first. */
export function getGuestDecks(): GuestDeck[] {
  try {
    const stored: unknown = JSON.parse(read(GUEST_DECKS_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isGuestDeck) : [];
  } catch {
    return [];
  }
}

/** Adds a deck to the top of the guest's list and returns the new list. */
export function addGuestDeck(deck: GuestDeck): GuestDeck[] {
  const decks = [deck, ...getGuestDecks().filter((item) => item.id !== deck.id)];
  write(GUEST_DECKS_KEY, JSON.stringify(decks));
  return decks;
}

/** Removes a deck from the guest's list and returns the new list. */
export function removeGuestDeck(id: string): GuestDeck[] {
  const decks = getGuestDecks().filter((item) => item.id !== id);
  write(GUEST_DECKS_KEY, JSON.stringify(decks));
  return decks;
}

/** Forgets the guest: the flag, the token and the list of decks. */
export function clearGuestSession(): void {
  [GUEST_FLAG_KEY, GUEST_TOKEN_KEY, GUEST_DECKS_KEY].forEach(remove);
}
