'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { deckService, describeDeckLoadError } from '@/lib/api-client';
import type { Deck } from '@/lib/slides';
import { useApiToken } from '@/lib/use-api-token';
import { SlideContent } from '@/components/SlideContent';
import { ShareDialog } from '@/components/ShareDialog';
import { Loader2, ArrowLeft, Eye, Play, AlertCircle, RefreshCw, Share2 } from 'lucide-react';

export default function PresentationView() {
  const params = useParams();
  const deckId = params.deckId as string;
  
  const [deck, setDeck] = useState<Deck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const { ready, getApiToken } = useApiToken();

  useEffect(() => {
    // Wait for Clerk: a private deck can only be read with its owner's token.
    if (!deckId || !ready) return;
    let cancelled = false;

    getApiToken()
      .then((token) => deckService.getDeck(deckId, token))
      .then((data) => {
        if (cancelled) return;
        setDeck(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load deck:', err);
        setError(describeDeckLoadError(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [deckId, reloadKey, ready, getApiToken]);

  if (loading) {
    return (
      <div className="min-h-full flex items-center justify-center text-foreground/40 py-32">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (error || !deck) {
    return (
      <div className="min-h-full flex flex-col gap-4 items-center justify-center text-red-500 py-32">
        <p>{error || 'Presentation not found'}</p>
        <Link 
          href="/" 
          className="flex items-center gap-2 px-4 py-2 mt-4 text-sm font-medium text-foreground bg-foreground/10 rounded-full hover:bg-foreground/20 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Return Home
        </Link>
      </div>
    );
  }

  // A deck whose generation is still running, or failed, has no slides to show.
  if (deck.status === 'generating' || deck.status === 'failed') {
    const failed = deck.status === 'failed';
    return (
      <div className="min-h-full flex flex-col gap-3 items-center justify-center text-center px-6 py-32">
        {failed ? (
          <AlertCircle className="w-10 h-10 text-red-500 mb-2" />
        ) : (
          <Loader2 className="w-8 h-8 animate-spin text-foreground/40 mb-2" />
        )}
        <p className="text-lg font-medium">
          {failed ? 'This presentation failed to generate.' : 'This presentation is still being generated.'}
        </p>
        <p className="text-sm text-foreground/50">
          {failed ? 'Please try generating it again.' : 'It usually takes under a minute.'}
        </p>
        <div className="flex items-center gap-3 mt-4">
          {!failed && (
            <button
              onClick={() => setReloadKey((key) => key + 1)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-foreground bg-foreground/10 rounded-full hover:bg-foreground/20 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Check again
            </button>
          )}
          <Link
            href="/"
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-foreground bg-foreground/10 rounded-full hover:bg-foreground/20 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  const slideCount = deck.slides.length;

  return (
    <main className="relative min-h-full bg-background text-foreground p-8 md:p-16">
      
      {/* FLOATING BACK BUTTON */}
      <Link 
        href="/" 
        className="absolute top-6 left-6 md:top-8 md:left-8 flex items-center gap-2 px-4 py-2 text-sm font-medium text-foreground/60 bg-foreground/5 rounded-full hover:text-foreground hover:bg-foreground/10 transition-colors z-50"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </Link>

      <div className="max-w-4xl mx-auto space-y-12 mt-12 md:mt-8">
        
        {/* RESPONSIVE HEADER WITH QUICK ACTIONS */}
        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-8 border-b-2 border-foreground/10 mb-12">
          
          {/* Title & Metadata */}
          <div className="flex-1 min-w-0">
            <h1 className="text-4xl md:text-6xl font-semibold tracking-tighter mb-4 text-balance break-words leading-tight">
              {deck.title || 'Untitled Presentation'}
            </h1>
            <p className="text-foreground/40 font-medium">
              Generated AI Deck • {slideCount} {slideCount === 1 ? 'Slide' : 'Slides'}
              {deck.isOwner && (deck.shared ? ' • Anyone with the link can view' : ' • Private')}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 shrink-0 sm:pt-2">
            {deck.isOwner && (
              <button
                onClick={() => setIsShareOpen(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 text-foreground/80 hover:text-foreground transition-colors font-medium text-sm border border-foreground/5"
              >
                <Share2 className="w-4 h-4" />
                Share
              </button>
            )}
            <Link
              href={`/preview/${deckId}`}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 text-foreground/80 hover:text-foreground transition-colors font-medium text-sm border border-foreground/5"
            >
              <Eye className="w-4 h-4" />
              Preview
            </Link>
            
            <Link
              href={`/preview/${deckId}?fullscreen=true`}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-foreground text-background hover:scale-105 active:scale-95 transition-all font-medium text-sm shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" />
              Present
            </Link>
          </div>
          
        </header>

        {/* SLIDES CONTENT */}
        <div className="space-y-16">
          {deck.slides.map((slide, index) => (
            <section
              key={slide.id}
              aria-label={`Slide ${index + 1}`}
              className="p-8 md:p-12 border border-foreground/10 rounded-3xl hover:border-foreground/30 transition-colors shadow-sm"
            >
              <div className="text-sm font-bold tracking-widest text-foreground/30 uppercase mb-8">
                Slide {index + 1}
              </div>
              <SlideContent slide={slide} variant="card" />
            </section>
          ))}

          {slideCount === 0 && (
            <p className="text-lg text-foreground/40">This presentation has no slides.</p>
          )}
        </div>

      </div>

      {isShareOpen && (
        <ShareDialog
          key={deck.id}
          deck={{ id: deck.id, title: deck.title }}
          onClose={() => setIsShareOpen(false)}
          onSharedChange={(shared) => setDeck((current) => current && { ...current, shared })}
        />
      )}
    </main>
  );
}
