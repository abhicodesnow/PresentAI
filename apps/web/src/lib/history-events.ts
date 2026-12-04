import { isGuestStorageKey } from './guest';

/**
 * The sidebar loads the deck history when the visitor signs in or out, and
 * after that only when something says the history may have changed.
 */
const HISTORY_CHANGED = 'presentai:history-changed';

/** Tells the sidebar to reload the deck history, e.g. after a new deck was created. */
export function notifyHistoryChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(HISTORY_CHANGED));
}

/**
 * Calls `listener` when the history may have changed: when this tab says
 * so, when another tab changes the guest's list, and when the tab comes
 * back into view (decks may have been made elsewhere meanwhile). Returns a
 * function that stops listening.
 */
export function onHistoryChanged(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (isGuestStorageKey(event.key)) listener();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') listener();
  };

  window.addEventListener(HISTORY_CHANGED, listener);
  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    window.removeEventListener(HISTORY_CHANGED, listener);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
