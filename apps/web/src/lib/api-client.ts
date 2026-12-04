import axios, { isAxiosError } from 'axios';
import { GUEST_TOKEN_HEADER, getGuestToken } from './guest';
import type { Deck, DeckChanges, DeckFields, DeckSummary } from './slides';

const defaultApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export const api = axios.create({
  baseURL: defaultApiUrl,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** Headers for a signed-in request; none for guests and signed-out visitors. */
function authHeaders(token: string | null | undefined) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// A guest's decks belong to whoever holds the guest token, so send it along
// (see lib/guest.ts). The API ignores it where it doesn't apply.
api.interceptors.request.use((config) => {
  const guestToken = getGuestToken();
  if (guestToken) config.headers.set(GUEST_TOKEN_HEADER, guestToken);
  return config;
});


/** User-facing message for a failed "generate deck" request. */
export function describeGenerationError(error: unknown): string {
  if (isAxiosError(error) && error.response) {
    const { status, data } = error.response;
    const serverMessage = typeof data?.error === 'string' ? data.error : null;

    if (status === 429) {
      return serverMessage ?? 'You are generating too quickly. Please try again later.';
    }
    if (status === 400) {
      return 'Please describe your topic in 3 to 500 characters.';
    }
  }
  return 'Failed to connect to the AI.';
}

/** User-facing message for a deck that failed to load. */
export function describeDeckLoadError(error: unknown): string {
  if (isAxiosError(error) && error.response?.status === 404) {
    return "This presentation doesn't exist, or its owner hasn't shared it.";
  }
  return 'Could not load this presentation. Check your connection and try again.';
}

export const aiService = {
  generateDeck: async (topic: string, slideCount: number = 5, tone: string = 'professional', token?: string | null) => {
    const { data } = await api.post('/generate', { topic, slideCount, tone }, { headers: authHeaders(token) });
    return data;
  },
  checkStatus: async (jobId: string) => {
    const { data } = await api.get(`/generate/${jobId}/status`);
    return data;
  },
  getHistory: async (token: string | null): Promise<DeckSummary[]> => {
    try {
      const { data } = await api.get<{ decks?: DeckSummary[] }>('/decks', { headers: authHeaders(token) });
      return data.decks || [];
    } catch (error) {
      console.error('Error fetching history:', error);
      return [];
    }
  },
  /** Moves the decks made with this browser's guest token into the signed-in account. */
  claimGuestDecks: async (token: string | null): Promise<number> => {
    const { data } = await api.post<{ claimed: number }>('/decks/claim', undefined, { headers: authHeaders(token) });
    return data.claimed;
  },
  deleteDeck: async (id: string, token: string | null) => {
    await api.delete(`/decks/${id}`, { headers: authHeaders(token) });
  },
};

export const deckService = {
  /** A deck its owner can always read, and anyone else once it is shared. */
  getDeck: async (deckId: string, token: string | null): Promise<Deck> => {
    const { data } = await api.get<Deck>(`/decks/${deckId}`, { headers: authHeaders(token) });
    return data;
  },
  /** Changes a deck's settings. Only its owner may. */
  updateDeck: async (deckId: string, changes: DeckChanges, token: string | null): Promise<DeckFields> => {
    const { data } = await api.patch<DeckFields>(`/decks/${deckId}`, changes, { headers: authHeaders(token) });
    return data;
  },
};
