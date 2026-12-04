'use client';

import { useLayoutEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { toRenderableSlide, type Slide, type SlideColumn } from '@/lib/slides';

type SlideStyles = Record<
  | 'stack'
  | 'heroTitle'
  | 'title'
  | 'subtitle'
  | 'text'
  | 'list'
  | 'columns'
  | 'column'
  | 'columnHeading'
  | 'columnList'
  | 'quote'
  | 'attribution'
  | 'cta'
  | 'ctaIcon'
  | 'empty',
  string
>;

/** Slides listed on the deck page, sized like the rest of the page. */
const CARD_STYLES: SlideStyles = {
  stack: 'flex flex-col gap-6 break-words',
  heroTitle: 'text-4xl font-semibold leading-tight tracking-tight text-balance',
  title: 'text-3xl font-medium tracking-tight text-balance',
  subtitle: 'text-xl font-medium text-foreground/60',
  text: 'whitespace-pre-line text-lg leading-relaxed text-foreground/80',
  list: 'list-disc space-y-2 pl-6 text-lg leading-relaxed text-foreground/80 marker:text-foreground/30',
  columns: 'grid gap-8 md:grid-cols-2',
  column: 'flex flex-col gap-3 border-t border-foreground/10 pt-5',
  columnHeading: 'text-sm font-bold uppercase tracking-widest text-foreground/40',
  columnList: 'list-disc space-y-2 pl-6 text-lg leading-relaxed text-foreground/80 marker:text-foreground/30',
  quote: 'text-3xl font-medium leading-snug tracking-tight text-balance',
  attribution: 'text-lg font-medium text-foreground/50',
  cta: 'inline-flex items-center gap-2 self-start rounded-full bg-foreground px-5 py-2.5 font-medium text-background',
  ctaIcon: 'h-4 w-4 shrink-0',
  empty: 'text-lg text-foreground/40',
};

/**
 * Slides on the presentation stage. Sizes are in em of the slide's base
 * font size, which StageSlide sets as a fraction of the stage's width, so a
 * slide keeps its proportions on every screen.
 */
const STAGE_STYLES: SlideStyles = {
  stack: 'flex flex-col gap-[2.4em] break-words',
  heroTitle: 'text-[5.4em] font-semibold leading-[1.08] tracking-tight text-balance drop-shadow-sm',
  title: 'text-[4.2em] font-semibold leading-[1.1] tracking-tight text-balance drop-shadow-sm',
  subtitle: 'text-[2.2em] font-medium leading-snug text-white/60',
  text: 'whitespace-pre-line text-[2.1em] font-light leading-relaxed text-white/70',
  list: 'list-disc space-y-[0.55em] pl-[1.15em] text-[2.1em] font-light leading-snug text-white/75 marker:text-white/30',
  columns: 'grid grid-cols-2 gap-x-[4.5em]',
  column: 'flex flex-col gap-[1.6em] border-t border-white/10 pt-[2em]',
  columnHeading: 'text-[1.35em] font-bold uppercase tracking-[0.2em] text-white/45',
  columnList: 'list-disc space-y-[0.5em] pl-[1.15em] text-[1.9em] font-light leading-snug text-white/75 marker:text-white/30',
  quote: 'text-[3.8em] font-medium leading-[1.2] tracking-tight text-balance',
  attribution: 'text-[1.9em] font-medium text-white/50',
  cta: 'inline-flex items-center gap-[0.6em] self-start rounded-full bg-white px-[1.2em] py-[0.65em] text-[1.8em] font-medium text-black',
  ctaIcon: 'h-[1em] w-[1em] shrink-0',
  empty: 'text-[2.1em] font-light text-white/40',
};

export type SlideVariant = 'card' | 'stage';

const VARIANT_STYLES: Record<SlideVariant, SlideStyles> = { card: CARD_STYLES, stage: STAGE_STYLES };

function BulletList({ items, className }: { items: string[]; className: string }) {
  return (
    <ul className={className}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

function Column({ column, styles }: { column: SlideColumn; styles: SlideStyles }) {
  return (
    <div className={styles.column}>
      {column.heading && <h3 className={styles.columnHeading}>{column.heading}</h3>}
      <BulletList items={column.items} className={styles.columnList} />
    </div>
  );
}

/** A slide's content, laid out for its layout (see lib/slides.ts). */
export function SlideContent({ slide, variant }: { slide: Slide; variant: SlideVariant }) {
  const content = toRenderableSlide(slide);
  const styles = VARIANT_STYLES[variant];

  switch (content.layout) {
    case 'title-hero':
      return (
        <div className={styles.stack}>
          <h2 className={styles.heroTitle}>{content.title}</h2>
          {content.subtitle && <p className={styles.subtitle}>{content.subtitle}</p>}
        </div>
      );

    case 'bullet-list':
      return (
        <div className={styles.stack}>
          {content.title && <h2 className={styles.title}>{content.title}</h2>}
          <BulletList items={content.bullets} className={styles.list} />
        </div>
      );

    case 'two-column':
      return (
        <div className={styles.stack}>
          {content.title && <h2 className={styles.title}>{content.title}</h2>}
          <div className={styles.columns}>
            <Column column={content.left} styles={styles} />
            <Column column={content.right} styles={styles} />
          </div>
        </div>
      );

    case 'quote-full':
      return (
        <figure className={styles.stack}>
          <blockquote className={styles.quote}>“{content.quote}”</blockquote>
          {content.attribution && <figcaption className={styles.attribution}>— {content.attribution}</figcaption>}
        </figure>
      );

    case 'closing-cta':
      return (
        <div className={styles.stack}>
          <h2 className={styles.heroTitle}>{content.title}</h2>
          {content.body && <p className={styles.text}>{content.body}</p>}
          {content.cta && (
            <p className={styles.cta}>
              {content.cta}
              <ArrowRight className={styles.ctaIcon} aria-hidden />
            </p>
          )}
        </div>
      );

    case 'generic': {
      const isEmpty = !content.title && !content.subtitle && content.blocks.length === 0;
      return (
        <div className={styles.stack}>
          {content.title && <h2 className={styles.title}>{content.title}</h2>}
          {content.subtitle && <p className={styles.subtitle}>{content.subtitle}</p>}
          {content.blocks.map((block, index) =>
            block.kind === 'list' ? (
              <BulletList key={index} items={block.items} className={styles.list} />
            ) : (
              <p key={index} className={styles.text}>
                {block.text}
              </p>
            ),
          )}
          {isEmpty && <p className={styles.empty}>This slide has no content.</p>}
        </div>
      );
    }
  }
}

/** Text scales tried, largest first, until a stage slide's content fits. */
const STAGE_FIT_SCALES = [1, 0.9, 0.8, 0.72, 0.64, 0.56, 0.5];

/**
 * One slide on the presentation stage. Render it inside an element with the
 * `@container` class (the stage): every size is relative to the stage's
 * width, and the text is shrunk in steps until a crowded slide fits.
 */
export function StageSlide({ slide, label, current = true }: { slide: Slide; label: string; current?: boolean }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    const body = bodyRef.current;
    if (!frame || !content || !body) return;
    let active = true;

    // Runs before paint, so an overflowing first size is never seen.
    const fit = () => {
      if (!active) return;
      const { paddingTop, paddingBottom } = getComputedStyle(frame);
      const available = frame.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
      for (const scale of STAGE_FIT_SCALES) {
        body.style.fontSize = `${scale}cqw`;
        if (content.offsetHeight <= available + 1) return;
      }
    };

    fit();
    // Fit again when the stage is resized, and once web fonts have loaded.
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    document.fonts?.ready.then(fit);

    return () => {
      active = false;
      observer.disconnect();
    };
  }, [slide]);

  return (
    <div
      ref={frameRef}
      aria-hidden={!current}
      className="flex h-full w-full flex-shrink-0 flex-col overflow-hidden px-[8cqw] py-[6.5cqw]"
    >
      {/* my-auto centers the content, and keeps an overflowing slide top-aligned */}
      <div ref={contentRef} className="my-auto">
        <div className="mb-[2.4cqw] flex items-center gap-[1.5cqw] text-[1.25cqw] font-bold uppercase tracking-[0.2em] text-white/30">
          <span className="h-px w-[3cqw] bg-white/20" />
          {label}
        </div>
        <div ref={bodyRef} className="text-[1cqw]">
          <SlideContent slide={slide} variant="stage" />
        </div>
      </div>
    </div>
  );
}
