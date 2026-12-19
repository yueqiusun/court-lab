import { useEffect, useRef } from 'react';

/**
 * Calls `onEscape` when the Escape key is pressed while `active` is true.
 * Use `capture: true` for the top-most overlay (e.g. a lightbox stacked on a sheet)
 * so it closes alone without also closing the overlay underneath.
 */
export function useEscapeKey(
  onEscape: () => void,
  active = true,
  options: { capture?: boolean } = {}
): void {
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;
  const capture = Boolean(options.capture);

  useEffect(() => {
    if (!active) return;
    const listener = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (capture) e.stopPropagation();
      handlerRef.current();
    };
    window.addEventListener('keydown', listener, { capture });
    return () => window.removeEventListener('keydown', listener, { capture });
  }, [active, capture]);
}
