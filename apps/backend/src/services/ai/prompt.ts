export interface DeckRequest {
  topic: string;
  slideCount: number;
  tone: string;
}

/** The chat prompt for one deck, plus the request it was built from. */
export interface DeckPrompt {
  system: string;
  user: string;
  request: DeckRequest;
}

export function buildDeckPrompt(request: DeckRequest): DeckPrompt {
  const { topic, slideCount, tone } = request;

  const system = `You are an expert presentation writer. Respond with ONE JSON object and nothing else: no markdown, no code fences, no commentary.

The JSON object must have this shape:
{
  "title": "Presentation title",
  "slides": [
    { "layoutId": "title-hero", "slots": { "title": "...", "subtitle": "..." } }
  ]
}

Every slide has a "layoutId" and a "slots" object. Use exactly these layouts and slot names:
- "title-hero": { "title": string, "subtitle": string }. The opening slide.
- "bullet-list": { "title": string, "bullets": string[] with 3-5 items }.
- "two-column": { "title": string, "leftHeading": string, "left": string[] with 2-4 items, "rightHeading": string, "right": string[] with 2-4 items }. For comparisons such as pros/cons or before/after.
- "quote-full": { "quote": string, "attribution": string }. Only quote real people with real quotes you are sure of; otherwise write an original insight and set "attribution" to "Key insight". Do not wrap the quote in quotation marks.
- "closing-cta": { "title": string, "body": string, "cta": string }. The final slide: a takeaway and a short call to action.

Rules:
1. Create exactly ${slideCount} slides.
2. The first slide uses "title-hero" and the last slide uses "closing-cta". Pick the best-fitting layouts for the slides in between and vary them; prefer "bullet-list" and "two-column".
3. Tone: ${tone}.
4. Write concise, specific content about the topic. Each bullet is one plain sentence or phrase under 20 words, without numbering or bullet symbols.
5. Never use double quotes (") inside text values; use single quotes (') instead.`;

  const user = `Create a presentation about this topic:\n"""\n${topic}\n"""`;

  return { system, user, request };
}
