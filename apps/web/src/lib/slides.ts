/**
 * Deck and slide shapes returned by the API, and the logic that turns a
 * slide's stored slot data into content the slide renderer can lay out.
 *
 * Layout ids and slot names mirror the backend's
 * apps/backend/src/services/ai/layouts.ts. Newly generated slides always
 * match them; older slides and slides edited through the API may not, so
 * reading is lenient and never drops content: a slide that does not fit its
 * layout is shown with the generic layout instead.
 */

export type DeckStatus = 'generating' | 'ready' | 'failed';

export interface Slide {
  id: string;
  deckId: string;
  layoutId: string;
  position: number;
  slotData: unknown;
}

export interface Deck {
  id: string;
  title: string;
  theme: string;
  status: DeckStatus;
  /** Whether anyone with the link can view the deck. */
  shared: boolean;
  /** Whether the visitor owns the deck, and so may change it. */
  isOwner: boolean;
  slides: Slide[];
}

/** What the API returns after a deck is changed. */
export type DeckFields = Omit<Deck, 'slides' | 'isOwner'>;

/** Deck settings the owner can change. */
export type DeckChanges = Partial<Pick<Deck, 'title' | 'theme' | 'shared'>>;

/** A deck as listed in the history sidebar. */
export interface DeckSummary {
  id: string;
  title: string;
  status: DeckStatus;
  createdAt: string | null;
}

export interface SlideColumn {
  heading?: string;
  items: string[];
}

export type ContentBlock = { kind: 'text'; text: string } | { kind: 'list'; items: string[] };

/** A slide's content, ready to render. */
export type RenderableSlide =
  | { layout: 'title-hero'; title: string; subtitle?: string }
  | { layout: 'bullet-list'; title?: string; bullets: string[] }
  | { layout: 'two-column'; title?: string; left: SlideColumn; right: SlideColumn }
  | { layout: 'quote-full'; quote: string; attribution?: string }
  | { layout: 'closing-cta'; title: string; body?: string; cta?: string }
  | { layout: 'generic'; title?: string; subtitle?: string; blocks: ContentBlock[] };

type Slots = Record<string, unknown>;

/** "- item", "* item", "• item", "1. item" or "1) item" */
const LIST_MARKER = /^\s*(?:[-*•·–]|\d{1,2}[.)])\s+/;

/** Wrapping double quotes around a quote. */
const WRAPPING_QUOTES = /^\s*["“„«]([\s\S]*?)["”«»]\s*$/;

/** "— Alan Kay" */
const LEADING_DASHES = /^[-–—]+\s*/;

/** Generic layout: slots shown after title and subtitle, in this order; others follow. */
const GENERIC_SLOT_ORDER = ['body', 'bullets', 'leftHeading', 'left', 'rightHeading', 'right', 'quote', 'attribution', 'cta'];

function toSlots(slotData: unknown): Slots {
  if (slotData && typeof slotData === 'object' && !Array.isArray(slotData)) {
    return slotData as Slots;
  }
  // Malformed slot data (older decks stored AI output unvalidated): show what it holds.
  return slotData == null ? {} : { body: slotData };
}

/** Text of a single-value slot; lists and objects are flattened. */
function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(' ');
  if (value && typeof value === 'object') {
    return Object.values(value).map(toText).filter(Boolean).join(' ');
  }
  return '';
}

function stripListMarker(line: string): string {
  return line.replace(LIST_MARKER, '').trim();
}

/** Items of a list slot. A string with one item per line also counts. */
function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(toText).filter(Boolean);
  if (typeof value === 'string') return value.split('\n').map(stripListMarker).filter(Boolean);
  const text = toText(value);
  return text ? [text] : [];
}

/** A slot shown by the generic layout: a list, or a paragraph. */
function toBlock(value: unknown): ContentBlock | null {
  if (Array.isArray(value)) {
    const items = toList(value);
    return items.length > 0 ? { kind: 'list', items } : null;
  }

  const text = toText(value);
  if (!text) return null;

  // Text written as a list ("- one\n- two") reads better as one.
  const lines = text.split('\n').filter((line) => line.trim());
  if (lines.length > 1 && lines.every((line) => LIST_MARKER.test(line))) {
    return { kind: 'list', items: lines.map(stripListMarker).filter(Boolean) };
  }
  return { kind: 'text', text };
}

function genericSlide(slots: Slots): RenderableSlide {
  const rank = (key: string) => {
    const index = GENERIC_SLOT_ORDER.indexOf(key);
    return index === -1 ? GENERIC_SLOT_ORDER.length : index;
  };
  const blocks = Object.keys(slots)
    .filter((key) => key !== 'title' && key !== 'subtitle')
    .sort((a, b) => rank(a) - rank(b))
    .map((key) => toBlock(slots[key]))
    .filter((block): block is ContentBlock => block !== null);

  return {
    layout: 'generic',
    title: toText(slots.title) || undefined,
    subtitle: toText(slots.subtitle) || undefined,
    blocks,
  };
}

/**
 * Reads a slide for rendering. A slide is shown with its own layout only
 * when it has the slots that layout needs and no others (with content);
 * anything else falls back to the generic layout, which shows every slot.
 */
export function toRenderableSlide(slide: Pick<Slide, 'layoutId' | 'slotData'>): RenderableSlide {
  const slots = toSlots(slide.slotData);
  const text = (key: string) => toText(slots[key]) || undefined;
  const list = (key: string) => toList(slots[key]);
  const filled = Object.keys(slots).filter((key) => toText(slots[key]) !== '');
  const usesOnly = (...keys: string[]) => filled.every((key) => keys.includes(key));

  switch (slide.layoutId) {
    case 'title-hero': {
      const title = text('title');
      if (title && usesOnly('title', 'subtitle')) {
        return { layout: 'title-hero', title, subtitle: text('subtitle') };
      }
      break;
    }
    case 'bullet-list': {
      const bullets = list('bullets');
      if (bullets.length > 0 && usesOnly('title', 'bullets')) {
        return { layout: 'bullet-list', title: text('title'), bullets };
      }
      break;
    }
    case 'two-column': {
      const left = list('left');
      const right = list('right');
      if (left.length > 0 && right.length > 0 && usesOnly('title', 'leftHeading', 'left', 'rightHeading', 'right')) {
        return {
          layout: 'two-column',
          title: text('title'),
          left: { heading: text('leftHeading'), items: left },
          right: { heading: text('rightHeading'), items: right },
        };
      }
      break;
    }
    case 'quote-full': {
      const quote = text('quote');
      if (quote && usesOnly('quote', 'attribution')) {
        // The renderer adds the quote marks and the dash itself.
        return {
          layout: 'quote-full',
          quote: quote.replace(WRAPPING_QUOTES, '$1').trim() || quote,
          attribution: text('attribution')?.replace(LEADING_DASHES, '') || undefined,
        };
      }
      break;
    }
    case 'closing-cta': {
      const title = text('title');
      if (title && usesOnly('title', 'body', 'cta')) {
        return { layout: 'closing-cta', title, body: text('body'), cta: text('cta') };
      }
      break;
    }
  }

  return genericSlide(slots);
}
