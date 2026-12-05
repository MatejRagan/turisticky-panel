import type { PeakRow } from '../types/database';
import type { IsoDate } from '../types/domain';
import { formatDayLabel } from '../services/dateUtils';
import { ClosureSection } from './ClosureSection';
import { LatestStartSection } from './LatestStartSection';
import { WeatherSection } from './WeatherSection';
import { WebcamsSection } from './WebcamsSection';
import { PhotoReportsSection } from './PhotoReportsSection';
import type { PeakDecision } from '../services/decisionEngine';

const DECISION_LABELS: Record<PeakDecision['status'], string> = {
  green: 'Vhodné podmienky',
  orange: 'Zvýšená opatrnosť',
  red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník',
  unknown: 'Chýbajúce alebo staré údaje',
};

export function PeakPanel({ peak, date, decision, onPhotoUploaded }: {
  peak: PeakRow;
  date: IsoDate;
  decision?: PeakDecision;
  onPhotoUploaded?: () => void;
}) {
  return (
    <article aria-labelledby="peak-heading">
      <h2 id="peak-heading">
        {peak.name} – {formatDayLabel(date)}
      </h2>
      <p>
        {peak.mountain_range}, {peak.peak_elevation_m} m n. m.
      </p>
      {decision && (
        <section className={`decision-card decision-${decision.status}`} aria-label="Dynamické vyhodnotenie podmienok">
          <strong>{DECISION_LABELS[decision.status]}</strong>
          <ul>{decision.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          {decision.recommendedGear.length > 0 && <p>Odporúčaná výbava: {decision.recommendedGear.join(', ')}.</p>}
        </section>
      )}
      <ClosureSection peak={peak} date={date} />
      {peak.temporary_closure_note && <p role="alert">Dočasné obmedzenie: {peak.temporary_closure_note}</p>}
      <LatestStartSection key={peak.id} peak={peak} date={date} />
      <WeatherSection peak={peak} date={date} />
      <PhotoReportsSection peak={peak} onUploaded={onPhotoUploaded} />
      <WebcamsSection peakId={peak.id} />
    </article>
  );
}
