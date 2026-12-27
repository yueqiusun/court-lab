import { useEffect } from 'react';

let lockCount = 0;
let lockedScrollY = 0;
let prevBodyPosition = '';
let prevBodyTop = '';
let prevBodyLeft = '';
let prevBodyRight = '';
let prevBodyWidth = '';
let prevBodyOverflow = '';
let prevBodyOverscroll = '';

/**
 * iOS-PWA-safe reference-counted scroll lock.
 *
 * IMPORTANT: Never set `overflow: hidden` on `<html>` (documentElement) on iOS Safari /
 * standalone PWAs — focusing an <input> inside a fixed modal while `<html>` is
 * overflow-hidden corrupts WebKit's layout viewport and pushes `position: fixed; bottom: 0`
 * nav bars partially below the bottom edge of the screen after the keyboard closes.
 * Locking only `<body>` with `position: fixed; top: -scrollY` avoids that bug while still
 * preventing background scroll-through.
 */
export function useBodyScrollLock(active = true): void {
  useEffect(() => {
    if (!active) return;

    if (lockCount === 0) {
      lockedScrollY = window.scrollY || window.pageYOffset || 0;
      const body = document.body;
      prevBodyPosition = body.style.position;
      prevBodyTop = body.style.top;
      prevBodyLeft = body.style.left;
      prevBodyRight = body.style.right;
      prevBodyWidth = body.style.width;
      prevBodyOverflow = body.style.overflow;
      prevBodyOverscroll = body.style.overscrollBehavior;

      body.style.position = 'fixed';
      body.style.top = `-${lockedScrollY}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overflow = 'hidden';
      body.style.overscrollBehavior = 'none';
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        const body = document.body;
        body.style.position = prevBodyPosition;
        body.style.top = prevBodyTop;
        body.style.left = prevBodyLeft;
        body.style.right = prevBodyRight;
        body.style.width = prevBodyWidth;
        body.style.overflow = prevBodyOverflow;
        body.style.overscrollBehavior = prevBodyOverscroll;

        const targetY = lockedScrollY;
        window.scrollTo(0, targetY);

        // If an iOS virtual keyboard was still dismissing when the modal closed,
        // nudge WebKit once the keyboard finishes animating out so fixed bottom bars re-anchor.
        window.setTimeout(() => {
          if (lockCount === 0) window.scrollTo(0, targetY);
        }, 160);
        window.setTimeout(() => {
          if (lockCount === 0) window.scrollTo(0, targetY);
        }, 360);
      }
    };
  }, [active]);
}
