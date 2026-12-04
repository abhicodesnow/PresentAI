import OpenAI from 'openai';
import type { AIProvider } from './types';
import type { DeckPrompt } from './prompt';

/** Any backend that speaks the OpenAI chat-completions API (NVIDIA NIM, Ollama, ...). */
export class OpenAICompatibleProvider implements AIProvider {
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
  ) {}

  async completeDeck(prompt: DeckPrompt): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    });

    return response.choices[0]?.message?.content ?? '';
  }
}
