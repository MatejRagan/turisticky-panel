import { useCallback, useEffect, useState } from 'react';
import type { IsoDate, Selection } from '../types/domain';
import { parseSelection, toSearch } from '../services/selectionService';

/** Keeps the selected peak and date in the URL, so links can be shared and "back" works. */
export function useSelection(dates: IsoDate[], defaultDate: IsoDate = dates[0]): [Selection, (next: Selection) => void] {
  const [selection, setSelection] = useState(() => parseSelection(window.location.search, dates, defaultDate));

  useEffect(() => {
    const onPopState = () => setSelection(parseSelection(window.location.search, dates, defaultDate));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [dates, defaultDate]);

  const select = useCallback((next: Selection) => {
    window.history.pushState(null, '', toSearch(next));
    setSelection(next);
  }, []);

  return [selection, select];
}
