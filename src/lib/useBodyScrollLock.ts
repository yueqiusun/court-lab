import { useEffect } from 'react';

let lockCount = 0;
let prevHtmlOverflow = '';
let prevBodyOverflow = '';
let prevBodyOverscroll = '';

/**
 * Reference-counted scroll lock for mobile drawers and modals so nested overlays
 * (e.g. mobile detail sheet -> image lightbox) don't unlock background scrolling early.
 */
export function useBodyScrollLock(active = true): void {
  useEffect(() => {
    if (!active) return;

    if (lockCount === 0) {
      prevHtmlOverflow = document.documentElement.style.overflow;
      prevBodyOverflow = document.body.style.overflow;
      prevBodyOverscroll = document.body.style.overscrollBehavior;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.body.style.overflow = prevBodyOverflow;
        document.body.style.overscrollBehavior = prevBodyOverscroll;
      }
    };
  }, [active]);
}
