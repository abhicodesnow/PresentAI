import { z } from 'zod';

/**
 * Slide layouts the AI may use, and the slots each one stores in
 * slides.slot_data. The web app renders exactly these slot names, so the
 * prompt, the parser and the frontend renderer must agree on them.
 */
export const LAYOUT_IDS = ['title-hero', 'bullet-list', 'two-column', 'quote-full', 'closing-cta'] as const;

export type LayoutId = (typeof LAYOUT_IDS)[number];

/** Length limits for slot text; the parser trims overlong text to fit. */
export const LIMITS = {
  deckTitle: 200,
  title: 200,
  subtitle: 400,
  body: 600,
  heading: 100,
  quote: 600,
  attribution: 150,
  cta: 150,
  listItem: 300,
  listItems: 8,
} as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const list = z.array(text(LIMITS.listItem)).min(1).max(LIMITS.listItems);

export const SlideSchema = z.discriminatedUnion('layoutId', [
  z.object({
    layoutId: z.literal('title-hero'),
    slots: z.strictObject({
      title: text(LIMITS.title),
      subtitle: text(LIMITS.subtitle).optional(),
    }),
  }),
  z.object({
    layoutId: z.literal('bullet-list'),
    slots: z.strictObject({
      title: text(LIMITS.title),
      bullets: list,
    }),
  }),
  z.object({
    layoutId: z.literal('two-column'),
    slots: z.strictObject({
      title: text(LIMITS.title),
      leftHeading: text(LIMITS.heading).optional(),
      left: list,
      rightHeading: text(LIMITS.heading).optional(),
      right: list,
    }),
  }),
  z.object({
    layoutId: z.literal('quote-full'),
    slots: z.strictObject({
      quote: text(LIMITS.quote),
      attribution: text(LIMITS.attribution).optional(),
    }),
  }),
  z.object({
    layoutId: z.literal('closing-cta'),
    slots: z.strictObject({
      title: text(LIMITS.title),
      body: text(LIMITS.body).optional(),
      cta: text(LIMITS.cta).optional(),
    }),
  }),
]);

export type GeneratedSlide = z.infer<typeof SlideSchema>;

export const DeckSchema = z.object({
  title: text(LIMITS.deckTitle),
  slides: z.array(SlideSchema).min(1),
});

export type GeneratedDeck = z.infer<typeof DeckSchema>;
