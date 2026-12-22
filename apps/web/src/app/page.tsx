'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ArrowRight, Sparkles } from 'lucide-react';
import { aiService, describeGenerationError } from '../lib/api-client';
import { addGuestDeck, ensureGuestToken, isGuestModeOn } from '../lib/guest';
import { notifyHistoryChanged } from '../lib/history-events';
import { useAuth, useClerk } from '@clerk/nextjs';

export default function Home() {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  
  const { getToken, isSignedIn } = useAuth();
  const clerk = useClerk();

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isGenerating) return;

    // A signed-in user is never a guest, whatever this browser remembers.
    const isGuestMode = !isSignedIn && isGuestModeOn();

    if (!isSignedIn && !isGuestMode) {
      clerk.redirectToSignIn();
      return; 
    }

    setIsGenerating(true);
    
    try {
      // The guest token makes the guest the owner of the new deck.
      if (isGuestMode) ensureGuestToken();
      const token = isSignedIn ? await getToken() : null;
      const response = await aiService.generateDeck(topic, 5, 'professional', token);

      if (isGuestMode) {
        addGuestDeck({
          id: response.deckId,
          jobId: response.jobId,
          title: topic,
          createdAt: new Date().toISOString(),
        });
      }
      notifyHistoryChanged();

      router.push(`/generate/${response.jobId}?deck=${response.deckId}`);
    } catch (error) {
      console.error('Generation Failed:', error);
      setIsGenerating(false);
      alert(describeGenerationError(error));
    }
  };

  return (
    // Always dark, whatever the system theme: the background is black and gold.
    <div className="relative flex flex-col items-center justify-center min-h-[100dvh] w-full p-6 sm:p-12 md:p-24 overflow-hidden text-foreground [--background:#0a0a0a] [--foreground:#ededed]">
      {/* Kintsugi: cracks in black lacquer, filled with gold. Decorative. */}
      <Image src="/kintsugi.webp" alt="" fill priority sizes="max(100vw, 160vh)" className="object-cover object-[62%_50%] lg:object-right" />

      {/* The Main Content Container */}
      <div className="relative z-10 w-full max-w-3xl space-y-12 pb-20">
        
        <h1 className="text-5xl sm:text-6xl md:text-8xl font-semibold tracking-tighter leading-[0.9] text-balance">
          Ideas that <br />
          <span className="text-foreground/40">speak for themselves.</span>
        </h1>

        <div className="space-y-4">
          <form onSubmit={handleGenerate} className="relative group">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={isGenerating}
              placeholder="What are we presenting today?"
              className="w-full bg-transparent border-b-2 border-foreground/10 pb-4 text-xl sm:text-2xl outline-none placeholder:text-foreground/20 transition-all focus:border-foreground disabled:opacity-50"
              autoFocus
            />
            
            <button
              type="submit"
              disabled={!topic.trim() || isGenerating}
              className="absolute right-0 bottom-4 flex items-center justify-center w-10 h-10 rounded-full bg-foreground text-background opacity-0 translate-y-2 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all disabled:bg-foreground/20 disabled:cursor-not-allowed hover:scale-105 active:scale-95 shadow-lg"
            >
              {isGenerating ? <Sparkles className="w-5 h-5 animate-pulse" /> : <ArrowRight className="w-5 h-5" />}
            </button>
          </form>

          {/* Powered By Text */}
          <div className="flex items-center gap-2 text-foreground/30 text-xs font-semibold tracking-widest uppercase pl-1">
            <Sparkles className="w-3 h-3" />
            Powered by GPT-OSS & Next.js
          </div>
        </div>

      </div>
    </div>
  );
}