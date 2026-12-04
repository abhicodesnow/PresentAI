import OpenAI from 'openai';
import { aiConfig } from '../../config';
import type { AIProvider, CompletionOptions } from './types';
import type { DeckPrompt } from './prompt';

/** Any backend that speaks the OpenAI chat-completions API (NVIDIA NIM, Ollama, ...). */
export class OpenAICompatibleProvider implements AIProvider {
  private readonly client: OpenAI;

  constructor(
    clientOptions: { baseURL: string; apiKey: string },
    private readonly model: string,
  ) {
    this.client = new OpenAI({
      ...clientOptions,
      timeout: aiConfig.requestTimeoutMs,
      maxRetries: aiConfig.sdkMaxRetries,
    });
  }

  async completeDeck(prompt: DeckPrompt, options: CompletionOptions = {}): Promise<string> {
    const response = await this.client.chat.completions.create(
      {
        model: this.model,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      },
      { signal: options.signal },
    );

    return response.choices[0]?.message?.content ?? '';
  }
}
