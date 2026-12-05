import type { PeakRow } from '../types/database';
import type { ClosureResult, IsoDate } from '../types/domain';
import { evaluateClosure } from '../services/closureService';
import { formatDate } from '../services/dateUtils';

function describe(result: ClosureResult): string {
  switch (result.status) {
    case 'closed':
      return `⛔ Chodník je v tomto termíne UZAVRETÝ (do ${formatDate(result.closedUntil)} vrátane).`;
    case 'open':
      return `Podľa našich údajov mimo sezónnej uzávery. Ďalšia sa začína ${formatDate(result.nextClosureFrom)}.`;
    case 'not-recorded':
      return 'Sezónnu uzáveru neevidujeme. To nezaručuje, že je chodník otvorený – over si to.';
    case 'invalid':
      return 'Údaj o uzávere je neúplný. Over si ho u správcu územia.';
  }
}

export function ClosureSection({ peak, date }: { peak: PeakRow; date: IsoDate }) {
  const result = evaluateClosure(date, peak.seasonal_closure_start, peak.seasonal_closure_end);

  return (
    <section aria-labelledby="closure-heading">
      <h3 id="closure-heading">Sezónna uzávera</h3>
      <p role={result.status === 'closed' ? 'alert' : undefined}>{describe(result)}</p>
      {peak.seasonal_closure_note && <p>Poznámka: {peak.seasonal_closure_note}</p>}
    </section>
  );
}
