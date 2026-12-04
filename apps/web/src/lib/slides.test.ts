import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRenderableSlide } from './slides';

const read = (layoutId: string, slotData: unknown) => toRenderableSlide({ layoutId, slotData });

test('reads each layout from its own slots', () => {
  assert.deepEqual(read('title-hero', { title: 'Tides', subtitle: 'How the moon moves the sea' }), {
    layout: 'title-hero',
    title: 'Tides',
    subtitle: 'How the moon moves the sea',
  });

  assert.deepEqual(read('bullet-list', { title: 'Causes', bullets: ['The moon', 'The sun'] }), {
    layout: 'bullet-list',
    title: 'Causes',
    bullets: ['The moon', 'The sun'],
  });

  assert.deepEqual(
    read('two-column', { title: 'Then and now', leftHeading: 'Before', left: ['Slow'], rightHeading: 'After', right: ['Fast'] }),
    {
      layout: 'two-column',
      title: 'Then and now',
      left: { heading: 'Before', items: ['Slow'] },
      right: { heading: 'After', items: ['Fast'] },
    },
  );

  assert.deepEqual(read('quote-full', { quote: 'Less is more', attribution: 'Mies' }), {
    layout: 'quote-full',
    quote: 'Less is more',
    attribution: 'Mies',
  });

  assert.deepEqual(read('closing-cta', { title: 'Thanks', body: 'Questions?', cta: 'Try it today' }), {
    layout: 'closing-cta',
    title: 'Thanks',
    body: 'Questions?',
    cta: 'Try it today',
  });
});

test('leaves out optional slots that are missing or blank', () => {
  assert.deepEqual(read('title-hero', { title: 'Tides', subtitle: '   ' }), {
    layout: 'title-hero',
    title: 'Tides',
    subtitle: undefined,
  });
  assert.deepEqual(read('closing-cta', { title: 'Thanks' }), {
    layout: 'closing-cta',
    title: 'Thanks',
    body: undefined,
    cta: undefined,
  });
});

test('accepts list slots written as text, one item per line', () => {
  const slide = read('bullet-list', { title: 'Steps', bullets: '- Plan\n• Build\n\n3. Ship' });
  assert.deepEqual(slide, { layout: 'bullet-list', title: 'Steps', bullets: ['Plan', 'Build', 'Ship'] });
});

test('does not double the quote marks or the attribution dash the renderer adds', () => {
  assert.deepEqual(read('quote-full', { quote: '“Stay hungry.”', attribution: '— Steve Jobs' }), {
    layout: 'quote-full',
    quote: 'Stay hungry.',
    attribution: 'Steve Jobs',
  });
  assert.deepEqual(read('quote-full', { quote: '"Stay foolish."', attribution: '—' }), {
    layout: 'quote-full',
    quote: 'Stay foolish.',
    attribution: undefined,
  });
});

test('shows legacy title-and-body slides with the generic layout', () => {
  // Before layouts were enforced, every slide stored a title and a body.
  assert.deepEqual(read('bullet-list', { title: 'Why it matters', body: 'Because it does.' }), {
    layout: 'generic',
    title: 'Why it matters',
    subtitle: undefined,
    blocks: [{ kind: 'text', text: 'Because it does.' }],
  });

  // A layout's own slots plus an extra one: the extra one must still be shown.
  assert.deepEqual(read('title-hero', { title: 'Tides', subtitle: 'An overview', body: 'Details' }), {
    layout: 'generic',
    title: 'Tides',
    subtitle: 'An overview',
    blocks: [{ kind: 'text', text: 'Details' }],
  });
});

test('turns text written as a list into a list in the generic layout', () => {
  const slide = read('bullet-list', { title: 'Points', body: '- One\n- Two\n- Three' });
  assert.deepEqual(slide, {
    layout: 'generic',
    title: 'Points',
    subtitle: undefined,
    blocks: [{ kind: 'list', items: ['One', 'Two', 'Three'] }],
  });

  // Ordinary multi-line text stays text.
  const text = read('bullet-list', { body: 'First line\nSecond line' });
  assert.deepEqual(text, {
    layout: 'generic',
    title: undefined,
    subtitle: undefined,
    blocks: [{ kind: 'text', text: 'First line\nSecond line' }],
  });
});

test('falls back to the generic layout when a required slot is missing or empty', () => {
  assert.equal(read('bullet-list', { title: 'Empty', bullets: [] }).layout, 'generic');
  assert.equal(read('two-column', { title: 'Half', left: ['Only left'] }).layout, 'generic');
  assert.equal(read('quote-full', { attribution: 'Nobody' }).layout, 'generic');
  assert.equal(read('title-hero', { subtitle: 'No title' }).layout, 'generic');
});

test('shows every slot of an unknown layout, in reading order', () => {
  // Postgres jsonb returns keys sorted by length, so the stored order is lost.
  const slide = read('image-left', { cta: 'Go', left: ['A'], body: 'Intro', title: 'Mixed', caption: 'Photo', leftHeading: 'Side' });
  assert.deepEqual(slide, {
    layout: 'generic',
    title: 'Mixed',
    subtitle: undefined,
    blocks: [
      { kind: 'text', text: 'Intro' },
      { kind: 'text', text: 'Side' },
      { kind: 'list', items: ['A'] },
      { kind: 'text', text: 'Go' },
      { kind: 'text', text: 'Photo' },
    ],
  });
});

test('copes with malformed slot data', () => {
  assert.deepEqual(read('title-hero', {}), { layout: 'generic', title: undefined, subtitle: undefined, blocks: [] });
  assert.deepEqual(read('title-hero', null), { layout: 'generic', title: undefined, subtitle: undefined, blocks: [] });
  assert.deepEqual(read('quote-full', 'Just a string'), {
    layout: 'generic',
    title: undefined,
    subtitle: undefined,
    blocks: [{ kind: 'text', text: 'Just a string' }],
  });
  assert.deepEqual(read('bullet-list', ['one', 'two']), {
    layout: 'generic',
    title: undefined,
    subtitle: undefined,
    blocks: [{ kind: 'list', items: ['one', 'two'] }],
  });

  // Numbers and nested objects are flattened to text rather than dropped.
  assert.deepEqual(read('bullet-list', { title: 2024, bullets: [{ text: 'Nested' }, 42, null, ''] }), {
    layout: 'bullet-list',
    title: '2024',
    bullets: ['Nested', '42'],
  });
});
