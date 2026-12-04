import { z } from 'zod';
import {
  DeckSchema,
  LIMITS,
  SlideSchema,
  type GeneratedDeck,
  type GeneratedSlide,
  type LayoutId,
} from './layouts';
import type { DeckRequest } from './prompt';

/** The model answered, but not with a deck we can use. Worth retrying. */
export class InvalidAIOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAIOutputError';
  }
}

type UnknownRecord = Record<string, unknown>;
type SlotMap = Map<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** "Left_Heading", "left-heading" and "leftHeading" all become "leftheading". */
const normalizeKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

// Slot names the model might use for each canonical slot (normalized keys).
const KEYS = {
  title: ['title', 'heading', 'headline', 'header', 'slidetitle'],
  subtitle: ['subtitle', 'subheading', 'tagline', 'subheader'],
  body: ['body', 'text', 'content', 'description', 'paragraph', 'summary', 'details'],
  bullets: ['bullets', 'bulletpoints', 'points', 'items', 'list', 'keypoints'],
  leftHeading: ['leftheading', 'lefttitle', 'leftheader', 'leftlabel', 'column1heading', 'column1title'],
  left: ['left', 'leftcolumn', 'leftitems', 'leftbullets', 'leftpoints', 'leftcontent', 'column1', 'columnone'],
  rightHeading: ['rightheading', 'righttitle', 'rightheader', 'rightlabel', 'column2heading', 'column2title'],
  right: ['right', 'rightcolumn', 'rightitems', 'rightbullets', 'rightpoints', 'rightcontent', 'column2', 'columntwo'],
  columns: ['columns'],
  quote: ['quote', 'quotation', 'quotetext'],
  attribution: ['attribution', 'author', 'source', 'by', 'speaker', 'citation'],
  cta: ['cta', 'calltoaction', 'action', 'button', 'buttontext', 'nextstep', 'nextsteps'],
} as const;

const SLIDE_META_KEYS = new Set([
  'layoutid', 'layout', 'type', 'brief', 'notes', 'speakernotes', 'slots', 'id', 'position', 'index', 'slidenumber',
]);

const LAYOUT_ALIASES: Record<string, LayoutId> = {
  titlehero: 'title-hero', title: 'title-hero', hero: 'title-hero', titleslide: 'title-hero', cover: 'title-hero',
  bulletlist: 'bullet-list', bullets: 'bullet-list', bullet: 'bullet-list', list: 'bullet-list', bulletpoints: 'bullet-list',
  twocolumn: 'two-column', twocolumns: 'two-column', columns: 'two-column', comparison: 'two-column',
  quotefull: 'quote-full', quote: 'quote-full',
  closingcta: 'closing-cta', closing: 'closing-cta', cta: 'closing-cta', conclusion: 'closing-cta', outro: 'closing-cta',
};

const BULLET_PREFIX = /^\s*(?:[-*•▪◦‣–—]|\d{1,2}[.)])\s+/;
const WRAPPING_QUOTES = /^["'“”‘’«»]+|["'“”‘’«»]+$/g;

// ---------------------------------------------------------------------------
// Text helpers

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function cleanText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1') // markdown bold
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#+\s*/, '') // markdown heading marks
    .replace(/\s+/g, ' ')
    .trim();
}

/** Any JSON value as one clean line of text, or undefined if it holds none. */
function toText(value: unknown, max: number): string | undefined {
  let text: string | undefined;

  if (typeof value === 'string') {
    text = value;
  } else if (typeof value === 'number' || typeof value === 'boolean') {
    text = String(value);
  } else if (Array.isArray(value)) {
    text = value.map((item) => toText(item, max)).filter(Boolean).join(' ');
  } else if (isRecord(value)) {
    // e.g. { "point": "Speed", "detail": "Results in seconds" } -> "Speed: Results in seconds"
    const parts = Object.values(value).map((item) => toText(item, max)).filter(Boolean);
    text = parts.length === 2 ? `${parts[0]}: ${parts[1]}` : parts.join(' ');
  }

  if (text === undefined) return undefined;
  const cleaned = cleanText(text);
  return cleaned ? clip(cleaned, max) : undefined;
}

/** Splits a block of text into list items: by line, then inline bullets, then sentences. */
function splitIntoItems(text: string): string[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1) return lines;

  const inlineBullets = text.split(/\s+[•▪◦‣]\s+/).map((part) => part.trim()).filter(Boolean);
  if (inlineBullets.length > 1) return inlineBullets;

  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((part) => part.trim()).filter(Boolean);
}

/** Any JSON value as a list of clean items, or undefined if it holds none. */
function toList(value: unknown): string[] | undefined {
  let items: unknown[];

  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = splitIntoItems(value);
  else if (isRecord(value)) items = Object.values(value);
  else return undefined;

  const list = items
    .map((item) => toText(typeof item === 'string' ? item.replace(BULLET_PREFIX, '') : item, LIMITS.listItem))
    .filter((item): item is string => Boolean(item));

  return list.length > 0 ? list.slice(0, LIMITS.listItems) : undefined;
}

/** Drops undefined values so stored slot data has no empty keys. */
function compact<T extends Record<string, unknown>>(slots: T): T {
  return Object.fromEntries(Object.entries(slots).filter(([, value]) => value !== undefined)) as T;
}

// ---------------------------------------------------------------------------
// Slide normalization

function collectSlots(rawSlide: UnknownRecord): SlotMap {
  const slots: SlotMap = new Map();
  const add = (source: UnknownRecord) => {
    for (const [key, value] of Object.entries(source)) {
      const normalized = normalizeKey(key);
      if (!SLIDE_META_KEYS.has(normalized) && !slots.has(normalized)) slots.set(normalized, value);
    }
  };

  if (isRecord(rawSlide.slots)) add(rawSlide.slots);
  add(rawSlide); // fields the model put next to "slots" instead of inside it
  return slots;
}

function pick(slots: SlotMap, keys: readonly string[]): unknown {
  for (const key of keys) {
    const value = slots.get(key);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function normalizeLayoutId(value: unknown): LayoutId | undefined {
  return typeof value === 'string' ? LAYOUT_ALIASES[normalizeKey(value)] : undefined;
}

/** Best layout for a slide whose layoutId is missing or unknown. */
function inferLayout(slots: SlotMap): LayoutId {
  if (pick(slots, KEYS.quote)) return 'quote-full';
  if ((pick(slots, KEYS.left) && pick(slots, KEYS.right)) || Array.isArray(pick(slots, KEYS.columns))) return 'two-column';
  if (pick(slots, KEYS.bullets)) return 'bullet-list';
  if (pick(slots, KEYS.cta)) return 'closing-cta';
  if (pick(slots, KEYS.body)) return 'bullet-list';
  return 'title-hero';
}

function readColumn(column: unknown): { heading?: string; items?: string[] } {
  if (!isRecord(column)) return { items: toList(column) };
  const slots = collectSlots(column);
  return {
    heading: toText(pick(slots, KEYS.title), LIMITS.heading),
    items: toList(pick(slots, [...KEYS.bullets, ...KEYS.body])),
  };
}

/**
 * Builds a slide in the requested layout from whatever slots the model
 * produced. When the layout's essential content is missing, it falls back
 * to a simpler layout instead of rendering an empty slide.
 */
function buildSlide(layoutId: LayoutId, slots: SlotMap): GeneratedSlide | null {
  const title = toText(pick(slots, KEYS.title), LIMITS.title);

  switch (layoutId) {
    case 'title-hero': {
      const subtitle = toText(pick(slots, KEYS.subtitle) ?? pick(slots, KEYS.body), LIMITS.subtitle);
      const heroTitle = title ?? subtitle;
      if (!heroTitle) return null;
      return {
        layoutId: 'title-hero',
        slots: compact({ title: heroTitle, subtitle: heroTitle === subtitle ? undefined : subtitle }),
      };
    }

    case 'bullet-list': {
      const bullets = toList(pick(slots, KEYS.bullets) ?? pick(slots, KEYS.body));
      if (!bullets) return buildSlide('title-hero', slots);
      return { layoutId: 'bullet-list', slots: { title: title ?? 'Key points', bullets } };
    }

    case 'two-column': {
      let left = toList(pick(slots, KEYS.left));
      let right = toList(pick(slots, KEYS.right));
      let leftHeading = toText(pick(slots, KEYS.leftHeading), LIMITS.heading);
      let rightHeading = toText(pick(slots, KEYS.rightHeading), LIMITS.heading);

      const columns = pick(slots, KEYS.columns);
      if ((!left || !right) && Array.isArray(columns) && columns.length >= 2) {
        const [first, second] = [readColumn(columns[0]), readColumn(columns[1])];
        left ??= first.items;
        right ??= second.items;
        leftHeading ??= first.heading;
        rightHeading ??= second.heading;
      }

      if (left && right) {
        return {
          layoutId: 'two-column',
          slots: compact({ title: title ?? 'Comparison', leftHeading, left, rightHeading, right }),
        };
      }

      // Only one usable column: show its content as a plain list instead.
      const remaining = left ?? right;
      if (remaining) return { layoutId: 'bullet-list', slots: { title: title ?? 'Key points', bullets: remaining } };
      return buildSlide('bullet-list', slots);
    }

    case 'quote-full': {
      const rawQuote = toText(pick(slots, KEYS.quote) ?? pick(slots, KEYS.body) ?? title, LIMITS.quote);
      const quote = rawQuote?.replace(WRAPPING_QUOTES, '').trim();
      if (!quote) return buildSlide('bullet-list', slots);

      const attribution = toText(pick(slots, KEYS.attribution), LIMITS.attribution)
        ?.replace(/^[-–—~\s]+/, '')
        .trim();
      return { layoutId: 'quote-full', slots: compact({ quote, attribution: attribution || undefined }) };
    }

    case 'closing-cta': {
      const body = toText(pick(slots, KEYS.body) ?? pick(slots, KEYS.subtitle), LIMITS.body);
      const cta = toText(pick(slots, KEYS.cta), LIMITS.cta);
      if (!title && !body && !cta) return null;
      return { layoutId: 'closing-cta', slots: compact({ title: title ?? 'Thank you', body, cta }) };
    }
  }
}

function normalizeSlide(rawSlide: unknown): GeneratedSlide | null {
  if (!isRecord(rawSlide)) return null;

  const slots = collectSlots(rawSlide);
  const requested = normalizeLayoutId(rawSlide.layoutId ?? rawSlide.layout ?? rawSlide.type);
  const slide = buildSlide(requested ?? inferLayout(slots), slots);
  if (!slide) return null;

  // Built to match the schema; this is a safety net, not the main check.
  const checked = SlideSchema.safeParse(slide);
  return checked.success ? checked.data : null;
}

// ---------------------------------------------------------------------------
// Deck parsing

const RawDeckSchema = z.looseObject({
  slides: z.array(z.unknown()).min(1),
});

/**
 * Parses the JSON payload out of the reply, ignoring code fences or prose
 * around it. Tries the outermost {...} and [...] spans, earliest first, so
 * both a deck object and a bare array of slides work.
 */
function parseJsonPayload(raw: string): unknown {
  const text = raw.trim();

  try {
    return JSON.parse(text);
  } catch {
    // fall through to extraction
  }

  const candidates: Array<{ start: number; json: string }> = [];
  for (const [open, close] of [['{', '}'], ['[', ']']] as const) {
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    if (start !== -1 && end > start) candidates.push({ start, json: text.slice(start, end + 1) });
  }

  if (candidates.length === 0) {
    throw new InvalidAIOutputError(
      /[{[]/.test(text) ? 'AI response contained incomplete JSON' : 'AI response contained no JSON',
    );
  }

  candidates.sort((a, b) => a.start - b.start);
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate.json);
    } catch {
      // try the next candidate
    }
  }
  throw new InvalidAIOutputError('AI response is not valid JSON');
}

/** Finds the deck in the parsed JSON, allowing one level of wrapping. */
function findDeck(data: unknown): { title?: unknown; slides: unknown[] } | null {
  if (Array.isArray(data)) return { slides: data };
  if (!isRecord(data)) return null;

  const candidates = [data, ...Object.values(data).filter(isRecord)];
  for (const candidate of candidates) {
    const parsed = RawDeckSchema.safeParse(candidate);
    if (parsed.success) {
      const title = candidate.title ?? candidate.presentationTitle ?? candidate.deckTitle ?? data.title;
      return { title, slides: parsed.data.slides };
    }
  }
  return null;
}

/** Fewer usable slides than this means the response is not worth keeping. */
export function minimumSlides(requested: number): number {
  return Math.min(requested, Math.max(2, Math.ceil(requested / 2)));
}

/** Trims extra slides, keeping a closing slide at the end if there is one. */
function fitToCount(slides: GeneratedSlide[], requested: number): GeneratedSlide[] {
  if (slides.length <= requested) return slides;
  const last = slides[slides.length - 1];
  return last.layoutId === 'closing-cta'
    ? [...slides.slice(0, requested - 1), last]
    : slides.slice(0, requested);
}

/**
 * Turns the model's raw response into a deck that matches the layout
 * contract in layouts.ts. Lenient about shape (synonym slot names, slots
 * outside "slots", wrapped decks, bulleted strings) but strict about the
 * result: every slide is validated, and too few usable slides is an error.
 *
 * @throws InvalidAIOutputError when the response is unusable.
 */
export function parseDeckResponse(raw: string, request: Pick<DeckRequest, 'topic' | 'slideCount'>): GeneratedDeck {
  const deck = findDeck(parseJsonPayload(raw));
  if (!deck) throw new InvalidAIOutputError('AI response has no "slides" array');

  const slides = fitToCount(
    deck.slides.map(normalizeSlide).filter((slide): slide is GeneratedSlide => slide !== null),
    request.slideCount,
  );

  if (slides.length < minimumSlides(request.slideCount)) {
    throw new InvalidAIOutputError(
      `AI response had ${slides.length} usable slides, expected ${request.slideCount}`,
    );
  }

  const title =
    toText(deck.title, LIMITS.deckTitle) ?? toText(request.topic, LIMITS.deckTitle) ?? 'Untitled presentation';

  const result = DeckSchema.safeParse({ title, slides });
  if (!result.success) {
    throw new InvalidAIOutputError(`AI deck failed validation: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}
