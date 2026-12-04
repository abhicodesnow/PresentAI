import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addGuestDeck,
  clearGuestSession,
  ensureGuestToken,
  getGuestDecks,
  getGuestToken,
  isGuestModeOn,
  removeGuestDeck,
  startGuestMode,
} from './guest';

/** A stand-in for the browser's localStorage. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: (index: number) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
});

test('creates one guest token and keeps it', () => {
  assert.equal(getGuestToken(), null);
  const token = ensureGuestToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(ensureGuestToken(), token);
  assert.equal(getGuestToken(), token);

  globalThis.localStorage = memoryStorage();
  assert.notEqual(ensureGuestToken(), token, 'another browser gets another token');
});

test('replaces a stored token that is not well formed', () => {
  localStorage.setItem('presentai_guest_token', 'not-a-token');
  assert.equal(getGuestToken(), null);
  assert.match(ensureGuestToken(), /^[0-9a-f]{64}$/);
});

test('keeps the guest flag', () => {
  assert.equal(isGuestModeOn(), false);
  startGuestMode();
  assert.equal(isGuestModeOn(), true);
});

test('lists the guest decks newest first, without duplicates', () => {
  addGuestDeck({ id: 'a', title: 'First' });
  addGuestDeck({ id: 'b', title: 'Second' });
  assert.deepEqual(addGuestDeck({ id: 'a', title: 'First again' }), [
    { id: 'a', title: 'First again' },
    { id: 'b', title: 'Second' },
  ]);
  assert.deepEqual(removeGuestDeck('a'), [{ id: 'b', title: 'Second' }]);
  assert.deepEqual(getGuestDecks(), [{ id: 'b', title: 'Second' }]);
});

test('reads a damaged deck list as empty or skips the bad entries', () => {
  localStorage.setItem('presentai_guest_history', '{not json');
  assert.deepEqual(getGuestDecks(), []);

  localStorage.setItem('presentai_guest_history', '{"id":"a"}');
  assert.deepEqual(getGuestDecks(), []);

  localStorage.setItem('presentai_guest_history', JSON.stringify([{ id: 1 }, null, { id: 'x', title: 'Kept' }]));
  assert.deepEqual(getGuestDecks(), [{ id: 'x', title: 'Kept' }]);
});

test('clearGuestSession forgets the flag, the token and the decks', () => {
  startGuestMode();
  ensureGuestToken();
  addGuestDeck({ id: 'a', title: 'Deck' });
  clearGuestSession();
  assert.equal(isGuestModeOn(), false);
  assert.equal(getGuestToken(), null);
  assert.deepEqual(getGuestDecks(), []);
  assert.equal(localStorage.length, 0);
});

test('works without storage, keeping nothing', () => {
  const blocked = memoryStorage();
  blocked.getItem = () => {
    throw new Error('SecurityError');
  };
  blocked.setItem = () => {
    throw new Error('SecurityError');
  };
  globalThis.localStorage = blocked;

  assert.equal(isGuestModeOn(), false);
  assert.match(ensureGuestToken(), /^[0-9a-f]{64}$/);
  assert.equal(getGuestToken(), null);
  assert.deepEqual(addGuestDeck({ id: 'a', title: 'Deck' }), [{ id: 'a', title: 'Deck' }]);
  assert.deepEqual(getGuestDecks(), []);
});
