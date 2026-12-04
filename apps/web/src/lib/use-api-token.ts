'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';

/** How long to wait for Clerk before calling the API as a signed-out visitor. */
const CLERK_WAIT_MS = 4000;

/**
 * The visitor's session token, for API calls that work signed in or signed
 * out, such as reading a deck. `ready` turns true once Clerk has loaded,
 * because only then is it known whether the visitor is signed in. If Clerk
 * hasn't loaded after a few seconds (blocked, or offline), calls go out as
 * signed out, which is enough for shared decks and for guests.
 */
export function useApiToken() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [stoppedWaiting, setStoppedWaiting] = useState(false);

  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setStoppedWaiting(true), CLERK_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  const getApiToken = useCallback(async () => (isSignedIn ? await getToken() : null), [isSignedIn, getToken]);

  return { ready: isLoaded || stoppedWaiting, getApiToken };
}
