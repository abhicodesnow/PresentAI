'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { isAxiosError } from 'axios';
import { Loader2, AlertCircle } from 'lucide-react';
import { aiService } from '@/lib/api-client';

const POLL_INTERVAL_MS = 2000;
/** Stop after this many failed status checks in a row (about 30 seconds offline). */
const MAX_CONSECUTIVE_FAILURES = 15;
/** Hard stop, well past the server's own generation deadline. */
const MAX_WAIT_MS = 10 * 60 * 1000;

const STATUS_TEXT: Record<string, string> = {
  pending: 'Warming up the AI...',
  running: 'Crafting your narrative...',
};

export default function GenerationLoadingPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const jobId = params.jobId as string;
  const deckId = searchParams.get('deck');

  const [statusText, setStatusText] = useState('Initializing AI...');
  const [pollError, setPollError] = useState<string | null>(null);
  const error = !jobId || !deckId ? 'Missing job or deck information.' : pollError;

  useEffect(() => {
    if (!jobId || !deckId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;
    const startedAt = Date.now();

    // One request at a time: the next check is scheduled only after the
    // previous one has finished, so slow responses never pile up.
    const checkStatus = async () => {
      try {
        const data = await aiService.checkStatus(jobId);
        if (cancelled) return;
        consecutiveFailures = 0;

        if (data.status === 'completed') {
          setStatusText('Slides ready. Redirecting...');
          router.push(`/deck/${deckId}`);
          return;
        }
        if (data.status === 'failed') {
          setPollError(data.error || 'The AI pipeline encountered an error.');
          return;
        }
        setStatusText(STATUS_TEXT[data.status] ?? 'Crafting your narrative...');
      } catch (err) {
        if (cancelled) return;
        if (isAxiosError(err) && err.response?.status === 404) {
          setPollError('This generation job could not be found.');
          return;
        }

        consecutiveFailures += 1;
        console.error('Failed to fetch status:', err);
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          setPollError('Lost connection to the server. Check your connection and try again.');
          return;
        }
        setStatusText('Reconnecting to the server...');
      }

      if (Date.now() - startedAt > MAX_WAIT_MS) {
        setPollError('This is taking much longer than expected. Please try again.');
        return;
      }
      timer = setTimeout(checkStatus, POLL_INTERVAL_MS);
    };

    timer = setTimeout(checkStatus, 500);

    // Stop polling if the user leaves the page early
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jobId, deckId, router]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 bg-background text-foreground">
      <div className="max-w-md w-full flex flex-col items-center text-center space-y-6">

        {error ? (
          <>
            <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
            <h2 className="text-2xl font-semibold tracking-tight">Generation Failed</h2>
            <p className="text-foreground/60">{error}</p>
            <button
              onClick={() => router.push('/')}
              className="mt-8 px-6 py-3 rounded-full bg-foreground text-background font-medium hover:scale-105 transition-transform"
            >
              Try Again
            </button>
          </>
        ) : (
          <>
            <div className="relative flex items-center justify-center w-24 h-24 mb-4">
              <Loader2 className="w-12 h-12 animate-spin text-foreground/20 absolute" />
              <div className="w-2 h-2 bg-foreground rounded-full animate-pulse" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-medium tracking-tight animate-pulse">
              {statusText}
            </h2>
            <p className="text-sm text-foreground/40 tracking-wide uppercase">
              Please don&apos;t close this window
            </p>
          </>
        )}

      </div>
    </main>
  );
}
