import { useCallback, useEffect, useState } from 'react';
import type { IsoDate, Selection } from '../types/domain';
import { parseSelection, toSearch } from '../services/selectionService';

/** Keeps the selected peak and date in the URL, so links can be shared and "back" works. */
export function useSelection(dates: IsoDate[]): [Selection, (next: Selection) => void] {
  const [selection, setSelection] = useState(() => parseSelection(window.location.search, dates));

  useEffect(() => {
    const onPopState = () => setSelection(parseSelection(window.location.search, dates));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [dates]);

  const select = useCallback((next: Selection) => {
    window.history.pushState(null, '', toSearch(next));
    setSelection(next);
  }, []);

  return [selection, select];
}
