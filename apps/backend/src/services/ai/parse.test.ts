import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InvalidAIOutputError, minimumSlides, parseDeckResponse } from './parse';
import { buildDeckPrompt } from './prompt';
import { MockAIProvider } from './mock';
import { LAYOUT_IDS } from './layouts';

const request = { topic: 'Remote work', slideCount: 5 };

const canonicalSlides = [
  { layoutId: 'title-hero', slots: { title: 'Remote Work', subtitle: 'Working from anywhere' } },
  { layoutId: 'bullet-list', slots: { title: 'Benefits', bullets: ['Flexibility', 'No commute', 'Wider hiring'] } },
  {
    layoutId: 'two-column',
    slots: { title: 'Office vs remote', leftHeading: 'Office', left: ['Commute'], rightHeading: 'Remote', right: ['Focus time'] },
  },
  { layoutId: 'quote-full', slots: { quote: 'Work is something you do, not somewhere you go.', attribution: 'Unknown' } },
  { layoutId: 'closing-cta', slots: { title: 'Next steps', body: 'Pilot it.', cta: 'Start a trial' } },
];

const deckJson = (slides: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ title: 'Remote Work', slides, ...extra });

const rejects = (raw: string, pattern: RegExp, req = request) =>
  assert.throws(() => parseDeckResponse(raw, req), (error: unknown) => {
    assert.ok(error instanceof InvalidAIOutputError);
    assert.match((error as Error).message, pattern);
    return true;
  });

test('keeps a well-formed deck unchanged', () => {
  const deck = parseDeckResponse(deckJson(canonicalSlides), request);
  assert.equal(deck.title, 'Remote Work');
  assert.deepEqual(deck.slides, canonicalSlides);
});

test('extracts JSON wrapped in code fences and prose', () => {
  const raw = 'Sure! Here is your deck:\n```json\n' + deckJson(canonicalSlides) + '\n```\nEnjoy.';
  assert.equal(parseDeckResponse(raw, request).slides.length, 5);
});

test('rejects replies that are not JSON or have no slides', () => {
  rejects('I cannot help with that.', /no JSON/);
  rejects('{"title": "x", "slides": [', /not valid JSON|incomplete JSON/);
  rejects('{"title": "x" "slides": 5}', /not valid JSON/);
  rejects(JSON.stringify({ title: 'x' }), /no "slides" array/);
  rejects(JSON.stringify({ title: 'x', slides: [] }), /no "slides" array/);
});

test('rejects decks with too few usable slides', () => {
  rejects(deckJson([canonicalSlides[0], { layoutId: 'bullet-list', slots: {} }, 'junk', null]), /1 usable slides, expected 5/);
  assert.equal(minimumSlides(5), 3);
  assert.equal(minimumSlides(3), 2);
  assert.equal(minimumSlides(15), 8);
});

test('accepts a slightly short deck', () => {
  const deck = parseDeckResponse(deckJson(canonicalSlides.slice(0, 3)), request);
  assert.equal(deck.slides.length, 3);
});

test('trims extra slides but keeps the closing slide last', () => {
  const many = [...canonicalSlides.slice(0, 4), ...canonicalSlides.slice(1, 4), canonicalSlides[4]];
  const deck = parseDeckResponse(deckJson(many), request);
  assert.equal(deck.slides.length, 5);
  assert.equal(deck.slides[4].layoutId, 'closing-cta');
});

test('unwraps a deck nested one level deep', () => {
  const raw = JSON.stringify({ presentation: { title: 'Nested', slides: canonicalSlides } });
  const deck = parseDeckResponse(raw, request);
  assert.equal(deck.title, 'Nested');
  assert.equal(deck.slides.length, 5);
});

test('accepts a bare array of slides and falls back to the topic as title', () => {
  const deck = parseDeckResponse(JSON.stringify(canonicalSlides), request);
  assert.equal(deck.title, 'Remote work');
});

test('turns legacy title/body slots into bullets', () => {
  const deck = parseDeckResponse(
    deckJson([
      canonicalSlides[0],
      { layoutId: 'bullet-list', slots: { title: 'Lines', body: '- First point\n- Second point\n* Third point' } },
      { layoutId: 'bullet-list', slots: { title: 'Sentences', body: 'Teams save time. Costs drop by 20%. Morale improves!' } },
    ]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(deck.slides[1].slots, { title: 'Lines', bullets: ['First point', 'Second point', 'Third point'] });
  assert.deepEqual(deck.slides[2].slots, {
    title: 'Sentences',
    bullets: ['Teams save time.', 'Costs drop by 20%.', 'Morale improves!'],
  });
});

test('normalizes layout aliases and slot name variants', () => {
  const deck = parseDeckResponse(
    deckJson([
      { layout: 'Title Hero', slots: { Heading: 'Hello', sub_title: 'World' } },
      { layoutId: 'Two Column', slots: { title: 'Compare', left_column: ['A'], RightColumn: ['B'], left_title: 'L' } },
      { layoutId: 'bullets', title: 'Top-level slots', points: ['x', 'y'] },
    ]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(deck.slides[0], { layoutId: 'title-hero', slots: { title: 'Hello', subtitle: 'World' } });
  assert.deepEqual(deck.slides[1], {
    layoutId: 'two-column',
    slots: { title: 'Compare', leftHeading: 'L', left: ['A'], right: ['B'] },
  });
  assert.deepEqual(deck.slides[2], { layoutId: 'bullet-list', slots: { title: 'Top-level slots', bullets: ['x', 'y'] } });
});

test('infers the layout when layoutId is missing or unknown', () => {
  const deck = parseDeckResponse(
    deckJson([
      { layoutId: 'fancy-unknown', slots: { quote: 'Stay hungry.', author: 'Steve Jobs' } },
      { slots: { title: 'Sides', left: ['a'], right: ['b'] } },
      { slots: { title: 'Just a title' } },
    ]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(
    deck.slides.map((slide) => slide.layoutId),
    ['quote-full', 'two-column', 'title-hero'],
  );
});

test('reads two-column content from a "columns" array', () => {
  const deck = parseDeckResponse(
    deckJson([
      canonicalSlides[0],
      {
        layoutId: 'two-column',
        slots: {
          title: 'Pros and cons',
          columns: [
            { heading: 'Pros', points: ['Cheap', 'Fast'] },
            { heading: 'Cons', points: ['Lonely'] },
          ],
        },
      },
    ]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(deck.slides[1].slots, {
    title: 'Pros and cons',
    leftHeading: 'Pros',
    left: ['Cheap', 'Fast'],
    rightHeading: 'Cons',
    right: ['Lonely'],
  });
});

test('falls back to a bullet list when a two-column slide has one side', () => {
  const deck = parseDeckResponse(
    deckJson([canonicalSlides[0], { layoutId: 'two-column', slots: { title: 'Half', left: ['only left'] } }]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(deck.slides[1], { layoutId: 'bullet-list', slots: { title: 'Half', bullets: ['only left'] } });
});

test('cleans quotes, attributions, bullet objects and markdown', () => {
  const deck = parseDeckResponse(
    deckJson([
      { layoutId: 'quote-full', slots: { quote: '“Less is more.”', attribution: '— Mies van der Rohe' } },
      {
        layoutId: 'bullet-list',
        slots: {
          title: '**Bold** title',
          bullets: [{ point: 'Speed', detail: 'Results in seconds' }, '1. Numbered item', '', 42],
        },
      },
    ]),
    { ...request, slideCount: 3 },
  );
  assert.deepEqual(deck.slides[0].slots, { quote: 'Less is more.', attribution: 'Mies van der Rohe' });
  assert.deepEqual(deck.slides[1].slots, {
    title: 'Bold title',
    bullets: ['Speed: Results in seconds', 'Numbered item', '42'],
  });
});

test('clips overlong text and caps list length', () => {
  const longTitle = 'word '.repeat(100);
  const deck = parseDeckResponse(
    deckJson([
      canonicalSlides[0],
      { layoutId: 'bullet-list', slots: { title: longTitle, bullets: Array.from({ length: 12 }, (_, i) => `Item ${i}`) } },
    ]),
    { ...request, slideCount: 3 },
  );
  const slide = deck.slides[1];
  assert.equal(slide.layoutId, 'bullet-list');
  if (slide.layoutId !== 'bullet-list') return;
  assert.ok(slide.slots.title.length <= 200);
  assert.ok(slide.slots.title.endsWith('…'));
  assert.equal(slide.slots.bullets.length, 8);
});

test('mock provider output parses into every layout at any deck size', async () => {
  const provider = new MockAIProvider();
  for (const slideCount of [3, 5, 15]) {
    const prompt = buildDeckPrompt({ topic: 'Solar power', slideCount, tone: 'casual' });
    const deck = parseDeckResponse(await provider.completeDeck(prompt), prompt.request);
    assert.equal(deck.slides.length, slideCount);
    assert.equal(deck.slides[0].layoutId, 'title-hero');
    assert.equal(deck.slides[slideCount - 1].layoutId, 'closing-cta');
    if (slideCount === 5) {
      assert.deepEqual(new Set(deck.slides.map((slide) => slide.layoutId)), new Set(LAYOUT_IDS));
    }
  }
});

test('prompt states the slide count, tone and every layout', () => {
  const prompt = buildDeckPrompt({ topic: 'Bees', slideCount: 7, tone: 'bold' });
  assert.match(prompt.system, /exactly 7 slides/);
  assert.match(prompt.system, /Tone: bold/);
  for (const layoutId of LAYOUT_IDS) assert.ok(prompt.system.includes(`"${layoutId}"`), layoutId);
  assert.match(prompt.user, /Bees/);
});
