import axios, { isAxiosError } from 'axios';
import type { Deck, DeckSummary } from './slides';

const defaultApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export const api = axios.create({
  baseURL: defaultApiUrl,
  headers: {
    'Content-Type': 'application/json',
  },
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
    return 'This presentation could not be found.';
  }
  return 'Could not load this presentation. Check your connection and try again.';
}

export const aiService = {
  generateDeck: async (topic: string, slideCount: number = 5, tone: string = 'professional', token?: string | null) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const { data } = await api.post('/generate', { topic, slideCount, tone }, { headers });
    return data;
  },
  checkStatus: async (jobId: string) => {
    const { data } = await api.get(`/generate/${jobId}/status`);
    return data;
  },
  getHistory: async (token: string | null): Promise<DeckSummary[]> => {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const { data } = await api.get<{ decks?: DeckSummary[] }>('/decks', { headers });
      return data.decks || [];
    } catch (error) {
      console.error('Error fetching history:', error);
      return [];
    }
  },
  getDeck: async (id: string): Promise<Deck> => {
    try {
      const { data } = await api.get<Deck>(`/decks/${id}`);
      return data;
    } catch (error) {
      console.error('Error fetching deck:', error);
      throw error;
    }
  },
  deleteDeck: async (id: string, token: string | null) => {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      await api.delete(`/decks/${id}`, { headers });
      return true;
    } catch (error) {
      console.error('Error deleting deck:', error);
      throw error;
    }
  },
};

export const deckService = {
  getDeck: async (deckId: string): Promise<Deck> => {
    const { data } = await api.get<Deck>(`/decks/${deckId}`);
    return data;
  }
};
