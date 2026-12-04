'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Globe, Loader2, Lock, X } from 'lucide-react';
import {
  XShareButton, XIcon,
  LinkedinShareButton, LinkedinIcon,
  WhatsappShareButton, WhatsappIcon,
  EmailShareButton, EmailIcon,
} from 'react-share';
import { deckService } from '@/lib/api-client';
import { useApiToken } from '@/lib/use-api-token';

type Sharing =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; shared: boolean; isOwner: boolean };

interface ShareDialogProps {
  deck: { id: string; title: string };
  onClose: () => void;
  /** Called after the owner turns link sharing on or off. */
  onSharedChange?: (shared: boolean) => void;
}

/**
 * Sharing settings and share links for a deck. A deck is private until its
 * owner turns on link sharing here; only then are the link and the share
 * buttons offered. Render it with `key={deck.id}`.
 */
export function ShareDialog({ deck, onClose, onSharedChange }: ShareDialogProps) {
  const { ready, getApiToken } = useApiToken();
  const [sharing, setSharing] = useState<Sharing>({ status: 'loading' });
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    getApiToken()
      .then((token) => deckService.getDeck(deck.id, token))
      .then((data) => {
        if (!cancelled) setSharing({ status: 'ready', shared: data.shared, isOwner: data.isOwner });
      })
      .catch((error) => {
        console.error('Failed to load sharing settings:', error);
        if (!cancelled) setSharing({ status: 'error' });
      });

    return () => {
      cancelled = true;
    };
  }, [deck.id, ready, getApiToken]);

  const changeSharing = async (shared: boolean) => {
    setIsSaving(true);
    setSaveFailed(false);
    try {
      const token = await getApiToken();
      const updated = await deckService.updateDeck(deck.id, { shared }, token);
      setSharing({ status: 'ready', shared: updated.shared, isOwner: true });
      onSharedChange?.(updated.shared);
    } catch (error) {
      console.error('Failed to change sharing:', error);
      setSaveFailed(true);
    } finally {
      setIsSaving(false);
    }
  };

  const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/deck/${deck.id}`;

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      return; // Clipboard access was refused; the link is still shown.
    }
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  let accessHint = '';
  if (sharing.status === 'ready') {
    if (!sharing.isOwner) accessHint = 'Only the owner can change this.';
    else if (sharing.shared) accessHint = 'Turn this off to make the presentation private again.';
    else accessHint = 'Only you can open it. Turn on link sharing to share it.';
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-dialog-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-md p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md bg-background border border-foreground/10 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-foreground/5">
          <div>
            <h3 id="share-dialog-title" className="font-semibold text-lg tracking-tight">Share Presentation</h3>
            <p className="text-sm text-foreground/50 truncate max-w-[250px]">{deck.title}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-foreground/5 text-foreground/50 hover:text-foreground transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-8 space-y-8">
          {sharing.status === 'loading' && (
            <div className="flex justify-center py-4 text-foreground/40">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}

          {sharing.status === 'error' && (
            <p className="text-sm text-red-500">Could not load the sharing settings. Close this and try again.</p>
          )}

          {sharing.status === 'ready' && (
            <>
              <div className="space-y-3">
                <div className="flex items-center gap-4">
                  <div className="flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-foreground/5 text-foreground/60">
                    {sharing.shared ? <Globe className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{sharing.shared ? 'Anyone with the link can view' : 'Private'}</p>
                    <p className="text-xs text-foreground/50">{accessHint}</p>
                  </div>
                  {sharing.isOwner && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sharing.shared}
                      aria-label="Anyone with the link can view"
                      disabled={isSaving}
                      onClick={() => void changeSharing(!sharing.shared)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${sharing.shared ? 'bg-foreground' : 'bg-foreground/20'}`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-background shadow transition-transform ${sharing.shared ? 'translate-x-[1.375rem]' : 'translate-x-0.5'}`}
                      />
                    </button>
                  )}
                </div>
                {saveFailed && <p className="text-sm text-red-500">Could not change the sharing setting. Try again.</p>}
              </div>

              {sharing.shared && (
                <>
                  <div className="flex justify-center gap-6">
                    <XShareButton url={shareUrl} title={deck.title} className="hover:scale-110 transition-transform">
                      <XIcon size={48} round />
                    </XShareButton>
                    <LinkedinShareButton url={shareUrl} title={deck.title} className="hover:scale-110 transition-transform">
                      <LinkedinIcon size={48} round />
                    </LinkedinShareButton>
                    <WhatsappShareButton url={shareUrl} title={deck.title} className="hover:scale-110 transition-transform">
                      <WhatsappIcon size={48} round />
                    </WhatsappShareButton>
                    <EmailShareButton url={shareUrl} subject="Check out this presentation" body={`I created this presentation using PresentAI. Check it out here: `} className="hover:scale-110 transition-transform">
                      <EmailIcon size={48} round />
                    </EmailShareButton>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-foreground/50 uppercase tracking-wider">Or copy link</label>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-foreground/5 border border-foreground/10 rounded-xl px-4 py-3 text-sm text-foreground/70 truncate">
                        {shareUrl}
                      </div>
                      <button
                        onClick={() => void copyToClipboard()}
                        aria-label="Copy link"
                        className="flex items-center justify-center w-12 h-12 bg-foreground text-background rounded-xl hover:scale-105 active:scale-95 transition-all"
                      >
                        {isCopied ? <Check className="w-5 h-5 text-green-400" /> : <Copy className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
