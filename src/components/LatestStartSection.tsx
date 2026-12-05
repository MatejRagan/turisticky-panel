import { useState } from 'react';
import type { PeakRow } from '../types/database';
import type { DarknessLimit, IsoDate } from '../types/domain';
import { formatLocalTime } from '../services/dateUtils';
import {
  calculateLatestStart,
  DEFAULT_SAFETY_RESERVE_MIN,
  DEFAULT_VALLEY_RESERVE_MIN,
} from '../services/latestStartService';

const MAX_RESERVE_MIN = 600;

function toMinutes(value: string): number {
  return Math.min(MAX_RESERVE_MIN, Math.max(0, Number(value) || 0));
}

export function LatestStartSection({ peak, date }: { peak: PeakRow; date: IsoDate }) {
  const [safety, setSafety] = useState(DEFAULT_SAFETY_RESERVE_MIN);
  const [valley, setValley] = useState(DEFAULT_VALLEY_RESERVE_MIN);
  const [limit, setLimit] = useState<DarknessLimit>('sunset');
  const [openedAt] = useState(() => Date.now());

  const result = calculateLatestStart({
    date,
    latitude: peak.latitude,
    longitude: peak.longitude,
    ascentMinutes: peak.ascent_minutes,
    descentMinutes: peak.descent_minutes,
    safetyReserveMinutes: safety,
    valleyReserveMinutes: valley,
    darknessLimit: limit,
  });
  const passed = result.status === 'ok' && result.latestStart.getTime() < openedAt;

  return (
    <section aria-labelledby="start-heading">
      <h3 id="start-heading">Najneskorší štart</h3>
      {result.status === 'ok' ? (
        <p>
          <strong>Štart bez čelovky najneskôr o {formatLocalTime(result.latestStart)}</strong>
        </p>
      ) : (
        <p role="alert">
          <strong>Túra sa s rezervami nezmestí do denného svetla.</strong> Vyžadovala by štart už o{' '}
          {formatLocalTime(result.latestStart)}, teda pred východom slnka.
        </p>
      )}
      {passed && <p role="alert">Tento čas už uplynul.</p>}
      <dl>
        <dt>Východ slnka</dt>
        <dd>{formatLocalTime(result.sunrise)}</dd>
        <dt>Západ slnka</dt>
        <dd>{formatLocalTime(result.sunset)}</dd>
        <dt>Koniec občianskeho súmraku</dt>
        <dd>{formatLocalTime(result.civilDusk)}</dd>
        <dt>Výstup + zostup</dt>
        <dd>
          {peak.ascent_minutes} + {peak.descent_minutes} min ({peak.starting_point_name},{' '}
          {peak.distance_km} km)
        </dd>
      </dl>
      <fieldset>
        <legend>Nastavenie rezerv</legend>
        <label>
          Rezerva (min)
          <input
            type="number"
            min={0}
            max={MAX_RESERVE_MIN}
            step={15}
            value={safety}
            onChange={(event) => setSafety(toMinutes(event.target.value))}
          />
        </label>
        <label>
          Les a dolina (min)
          <input
            type="number"
            min={0}
            max={MAX_RESERVE_MIN}
            step={15}
            value={valley}
            onChange={(event) => setValley(toMinutes(event.target.value))}
          />
        </label>
        <label>
          Tma od
          <select
            value={limit}
            onChange={(event) =>
              setLimit(event.target.value === 'civilDusk' ? 'civilDusk' : 'sunset')
            }
          >
            <option value="sunset">západu slnka</option>
            <option value="civilDusk">konca občianskeho súmraku</option>
          </select>
        </label>
      </fieldset>
    </section>
  );
}
