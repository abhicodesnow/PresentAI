import type { AIProvider } from './types';
import type { DeckPrompt } from './prompt';

/**
 * Offline provider for local development: no API key, no credits. It
 * replies with JSON shaped like a real model's reply, covering every
 * layout, so the parser and the slide renderer are exercised end to end.
 */
export class MockAIProvider implements AIProvider {
  async completeDeck(prompt: DeckPrompt): Promise<string> {
    const { topic, slideCount, tone } = prompt.request;

    // Simulate the time it takes an LLM to think
    await new Promise((resolve) => setTimeout(resolve, 800));

    const middle = [
      {
        layoutId: 'bullet-list',
        slots: {
          title: `Why ${topic} matters`,
          bullets: [
            'It shapes how teams plan and make decisions',
            'Small improvements compound over time',
            'Early adopters gain a lasting advantage',
          ],
        },
      },
      {
        layoutId: 'two-column',
        slots: {
          title: 'Then and now',
          leftHeading: 'Before',
          left: ['Manual, slow processes', 'Scattered information'],
          rightHeading: 'After',
          right: ['Automated workflows', 'One shared source of truth'],
        },
      },
      {
        layoutId: 'quote-full',
        slots: {
          quote: 'Simple things should be simple, and complex things should be possible.',
          attribution: 'Alan Kay',
        },
      },
    ];

    const slides: unknown[] = [
      {
        layoutId: 'title-hero',
        slots: { title: topic, subtitle: `A ${tone} overview (mock AI response used for local testing)` },
      },
    ];
    for (let i = 0; slides.length < slideCount - 1; i++) {
      slides.push(middle[i % middle.length]);
    }
    slides.push({
      layoutId: 'closing-cta',
      slots: {
        title: 'Key takeaway',
        body: `${topic} rewards a clear plan and steady iteration.`,
        cta: 'Start with one small experiment this week',
      },
    });

    return JSON.stringify({ title: topic, slides });
  }
}
