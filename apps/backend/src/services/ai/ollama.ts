import OpenAI from 'openai';
import { OpenAICompatibleProvider } from './openai-compatible';

/** A local Ollama server, through its OpenAI-compatible endpoint. */
export class OllamaProvider extends OpenAICompatibleProvider {
  constructor() {
    super(
      new OpenAI({
        baseURL: process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
        apiKey: 'ollama', // required by the SDK, ignored by Ollama
      }),
      process.env.OLLAMA_TEXT_MODEL || 'llama3.1',
    );
  }
}
