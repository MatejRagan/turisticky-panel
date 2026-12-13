import { useEffect, useState } from 'react';

/** idle -> open (descending to peak) · close (ascending back into clouds) -> lift (veil clears over list) */
export type DescentMotion = 'idle' | 'open' | 'close' | 'lift';

/* Must match --descent-open / --descent-close / --descent-lift in src/index.css. */
const OPEN_MS = 560;
const CLOSE_MS = 260;
const LIFT_MS = 180;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Keeps the detail view mounted during the reverse ascent animation and tracks the transition phase.
 * `peak` is the peak to render (retaining the previous peak while closing).
 * `token` increments on every transition — pass it as `key` to DescentVeil.
 * Under prefers-reduced-motion, motion stays `idle` and switches happen immediately.
 */
export function useDescent<T extends { id: string }>(item: T | null) {
  const id = item?.id ?? null;
  const [prevId, setPrevId] = useState<string | null>(id);
  const [shown, setShown] = useState<T | null>(item);
  const [motion, setMotion] = useState<DescentMotion>('idle');
  const [token, setToken] = useState(0);

  // Derive transition state during render to avoid a flash frame between list and detail.
  if (id !== prevId) {
    setPrevId(id);
    setToken((value) => value + 1);
    if (item) {
      setShown(item);
      setMotion(prefersReducedMotion() ? 'idle' : 'open');
    } else if (shown && !prefersReducedMotion()) {
      setMotion('close');
    } else {
      setShown(null);
      setMotion('idle');
    }
  }

  useEffect(() => {
    if (motion === 'idle') return undefined;
    const ms = motion === 'open' ? OPEN_MS : motion === 'close' ? CLOSE_MS : LIFT_MS;
    const timer = window.setTimeout(() => {
      if (motion === 'close') {
        setShown(null);
        setMotion('lift');
      } else {
        setMotion('idle');
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [motion, token]);

  return { peak: item ?? (motion === 'close' ? shown : null), motion, token };
}
