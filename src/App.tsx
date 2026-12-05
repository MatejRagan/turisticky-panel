import { Suspense, lazy, useMemo } from 'react';
import { AsyncContent } from './components/AsyncContent';
import { useAsync } from './hooks/useAsync';
import { useSelection } from './hooks/useSelection';
import { getAllPeaks } from './services/peaksService';
import { getSelectableDates } from './services/selectionService';
import { getDefaultForecastDate } from './services/decisionEngine';

const MapPage = lazy(() => import('./components/MapPage').then((module) => ({ default: module.MapPage })));

function App() {
  const dates = useMemo(() => getSelectableDates(), []);
  const defaultDate = useMemo(() => getDefaultForecastDate(), []);
  const [selection, select] = useSelection(dates, defaultDate);
  const { state, reload } = useAsync(getAllPeaks);

  return (
    <AsyncContent state={state} onRetry={reload}>
      {(peaks) => peaks.length === 0
        ? <p>Zoznam vrchov je prázdny.</p>
        : <Suspense fallback={<p role="status">Načítavam mapu…</p>}>
            <MapPage
              peaks={peaks}
              date={selection.date}
              peakSlug={selection.peakSlug}
              onSelect={(peakSlug, date) => select({ peakSlug, date: date ?? selection.date })}
            />
          </Suspense>}
    </AsyncContent>
  );
}

export default App;
