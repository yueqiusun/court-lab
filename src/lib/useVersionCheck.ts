import { useEffect, useState } from 'react';

const ENTRY_RE = /\/assets\/index-[A-Za-z0-9_-]+\.js/;
const MIN_INTERVAL_MS = 60_000;

function currentEntry(): string | null {
  const scripts = Array.from(
    document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')
  );
  for (const s of scripts) {
    const m = s.getAttribute('src')?.match(ENTRY_RE);
    if (m) return m[0];
  }
  return null;
}

/**
 * iOS standalone PWAs keep the old page alive in memory for days, so a new deploy is
 * never picked up. When the app comes back to the foreground, re-fetch index.html
 * (no-store) and compare the hashed entry bundle; if it changed, report an update.
 */
export function useVersionCheck(): boolean {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    const running = currentEntry();
    if (!running) return; // dev server / unknown build layout
    let lastCheck = 0;

    const check = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastCheck < MIN_INTERVAL_MS) return;
      lastCheck = now;
      try {
        const res = await fetch(`/index.html?v=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const latest = (await res.text()).match(ENTRY_RE)?.[0];
        if (latest && latest !== running) setUpdateAvailable(true);
      } catch {
        // offline or transient network error: try again next time
      }
    };

    void check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);

  return updateAvailable;
}
