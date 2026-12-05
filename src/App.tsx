import { useMemo } from 'react';
import { PeakNavigation } from './components/PeakNavigation';
import { AsyncContent } from './components/AsyncContent';
import { PeakPanel } from './components/PeakPanel';
import { useAsync } from './hooks/useAsync';
import { useSelection } from './hooks/useSelection';
import { getAllPeaks } from './services/peaksService';
import { getSelectableDates } from './services/selectionService';

function App() {
  const dates = useMemo(() => getSelectableDates(), []);
  const [selection, select] = useSelection(dates);
  const { state, reload } = useAsync(getAllPeaks);

  return (
    <>
      <header>
        <h1>Rozhodovací panel pred túrou</h1>
      </header>
      <main>
        <AsyncContent state={state} onRetry={reload}>
          {(peaks) => {
            if (peaks.length === 0) return <p>Zoznam vrchov je prázdny.</p>;
            const peak = peaks.find((item) => item.slug === selection.peakSlug);
            return (
              <>
                <PeakNavigation peaks={peaks} dates={dates} selection={selection} onSelect={select} />
                {peak ? (
                  <PeakPanel peak={peak} date={selection.date} />
                ) : (
                  <p>Vyber vrch a dátum.</p>
                )}
              </>
            );
          }}
        </AsyncContent>
      </main>
      <footer>
        <p>
          <small>
            Údaje sú orientačné a nenahrádzajú vlastný úsudok. Pred túrou si over výstrahy HZS a
            uzávery chodníkov. Počasie:{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo.com
            </a>{' '}
            (CC BY 4.0).
          </small>
        </p>
      </footer>
    </>
  );
}

export default App;
