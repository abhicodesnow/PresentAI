import OpenAI from 'openai';
import { OpenAICompatibleProvider } from './openai-compatible';

const TEXT_MODEL = process.env.NVIDIA_TEXT_MODEL || 'meta/llama-3.1-70b-instruct';

export class NvidiaNimProvider extends OpenAICompatibleProvider {
  constructor() {
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) throw new Error('NVIDIA_API_KEY is required for nvidia provider');

    super(
      new OpenAI({
        baseURL: 'https://integrate.api.nvidia.com/v1',
        apiKey,
        timeout: 120_000,
      }),
      TEXT_MODEL,
    );
  }
}
