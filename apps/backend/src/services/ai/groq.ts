import Groq from "groq-sdk";
import { aiConfig } from "../../config";
import type { AIProvider, CompletionOptions } from "./types";
import type { DeckPrompt } from "./prompt";

const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

export class GroqProvider implements AIProvider {
  private groq: Groq;

  constructor() {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error("GROQ_API_KEY is not defined in your environment variables!");
    }
    this.groq = new Groq({
      apiKey,
      timeout: aiConfig.requestTimeoutMs,
      maxRetries: aiConfig.sdkMaxRetries,
    });
  }

  async completeDeck(prompt: DeckPrompt, options: CompletionOptions = {}): Promise<string> {
    const chatCompletion = await this.groq.chat.completions.create(
      {
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
        model: GROQ_MODEL,
        temperature: 0.7,
        // JSON mode: Groq rejects replies that are not valid JSON
        response_format: { type: "json_object" },
      },
      { signal: options.signal },
    );

    return chatCompletion.choices[0]?.message?.content ?? "";
  }
}
