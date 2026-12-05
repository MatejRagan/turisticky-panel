import type { PeakRow } from '../types/database';
import type { IsoDate } from '../types/domain';
import { formatDayLabel } from '../services/dateUtils';
import { ClosureSection } from './ClosureSection';
import { LatestStartSection } from './LatestStartSection';
import { WeatherSection } from './WeatherSection';
import { WebcamsSection } from './WebcamsSection';

export function PeakPanel({ peak, date }: { peak: PeakRow; date: IsoDate }) {
  return (
    <article aria-labelledby="peak-heading">
      <h2 id="peak-heading">
        {peak.name} – {formatDayLabel(date)}
      </h2>
      <p>
        {peak.mountain_range}, {peak.peak_elevation_m} m n. m.
      </p>
      <ClosureSection peak={peak} date={date} />
      <LatestStartSection key={peak.id} peak={peak} date={date} />
      <WeatherSection peak={peak} date={date} />
      <WebcamsSection peakId={peak.id} />
    </article>
  );
}
