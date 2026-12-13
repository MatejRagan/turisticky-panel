import { Suspense, lazy, useMemo } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useAsync } from './hooks/useAsync';
import { useSelection } from './hooks/useSelection';
import { getAllPeaks } from './services/peaksService';
import { getSelectableDates } from './services/selectionService';
import { getDefaultForecastDate } from './services/decisionEngine';

const MapPage = lazy(() => import('./components/MapPage').then((module) => ({ default: module.MapPage })));
const EMPTY_PEAKS: Awaited<ReturnType<typeof getAllPeaks>> = [];

function App() {
  const dates = useMemo(() => getSelectableDates(), []);
  const defaultDate = useMemo(() => getDefaultForecastDate(), []);
  const [selection, select] = useSelection(dates, defaultDate);
  const { state, reload } = useAsync(getAllPeaks);
  const peaks = state.status === 'ready' ? state.data : EMPTY_PEAKS;

  return (
    <ErrorBoundary>
      <Suspense fallback={<p role="status">Načítavam mapu…</p>}>
        <MapPage
          peaks={peaks}
          catalogLoading={state.status === 'loading'}
          catalogError={state.status === 'error' ? state.message : null}
          onRetryPeaks={reload}
          date={selection.date}
          peakSlug={selection.peakSlug}
          onSelect={(peakSlug, date) => select({ peakSlug, date: date ?? selection.date })}
        />
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
