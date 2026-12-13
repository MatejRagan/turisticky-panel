import { ChevronDown, Sunrise, Sunset } from 'lucide-react';
import type { PeakRow } from '../../types/database';
import type { DarknessLimit, LatestStartResult } from '../../types/domain';
import { formatLocalTime } from '../../services/dateUtils';

function timePosition(value: Date): number {
  return ((value.getHours() * 60 + value.getMinutes()) / 1440) * 100;
}

function daylightWidth(start: Date, end: Date): number {
  return Math.max(0, timePosition(end) - timePosition(start));
}

export function DaylightStartTile({
  peak,
  latestStart,
  safetyReserve,
  onSafetyReserve,
  valleyReserve,
  onValleyReserve,
  darknessLimit,
  onDarknessLimit,
}: {
  peak: PeakRow;
  latestStart: LatestStartResult;
  safetyReserve: number;
  onSafetyReserve: (minutes: number) => void;
  valleyReserve: number;
  onValleyReserve: (minutes: number) => void;
  darknessLimit: DarknessLimit;
  onDarknessLimit: (limit: DarknessLimit) => void;
}) {
  const sunX = timePosition(latestStart.sunrise);
  const setX = timePosition(latestStart.sunset);
  const latestX = timePosition(latestStart.latestStart);
  const duskX = timePosition(latestStart.civilDusk);

  return (
    <section className="glass-tile start-widget">
      <div className="tile-heading">
        <div>
          <small>DENNÉ SVETLO</small>
          <h3>Najneskorší bezpečný štart</h3>
        </div>
        <Sunrise size={20} />
      </div>
      <strong className="start-time">{formatLocalTime(latestStart.latestStart)}</strong>
      <p className="start-context">
        Štart: {peak.starting_point_name} ({peak.distance_km} km · výstup {peak.ascent_minutes} min + zostup {peak.descent_minutes} min + {safetyReserve + valleyReserve} min rezerva)
      </p>
      <div
        className="daylight-timeline"
        aria-label={`Východ ${formatLocalTime(latestStart.sunrise)}, bezpečný štart do ${formatLocalTime(latestStart.latestStart)}, západ ${formatLocalTime(latestStart.sunset)}, súmrak ${formatLocalTime(latestStart.civilDusk)}`}
      >
        <span className="timeline-daylight" style={{ left: `${sunX}%`, width: `${daylightWidth(latestStart.sunrise, latestStart.sunset)}%` }} />
        <span className="timeline-safe" style={{ left: `${sunX}%`, width: `${Math.max(0, latestX - sunX)}%` }} />
        <i className="timeline-mark sunrise-mark" style={{ left: `${sunX}%` }} />
        <i className="timeline-mark start-mark" style={{ left: `${latestX}%` }} />
        <i className="timeline-mark sunset-mark" style={{ left: `${setX}%` }} />
        <i className="timeline-mark dusk-mark" style={{ left: `${duskX}%` }} />
      </div>
      <div className="timeline-labels">
        <span><Sunrise size={13} />Východ {formatLocalTime(latestStart.sunrise)}</span>
        <span><Sunset size={13} />Západ {formatLocalTime(latestStart.sunset)}</span>
        <span>Bezpečný štart do {formatLocalTime(latestStart.latestStart)}</span>
      </div>
      <details className="reserve-settings">
        <summary><ChevronDown size={14} />Upraviť rezervy a hranicu tmy</summary>
        <div className="reserve-controls">
          <label>
            Rezerva na túru
            <select value={safetyReserve} onChange={(event) => onSafetyReserve(Number(event.target.value))}>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
              <option value={90}>90 min</option>
              <option value={120}>120 min</option>
            </select>
          </label>
          <label>
            Les a dolina
            <select value={valleyReserve} onChange={(event) => onValleyReserve(Number(event.target.value))}>
              <option value={0}>Bez rezervy</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
            </select>
          </label>
          <label>
            Výpočet podľa
            <select value={darknessLimit} onChange={(event) => onDarknessLimit(event.target.value as DarknessLimit)}>
              <option value="sunset">Západu slnka</option>
              <option value="civilDusk">Súmraku</option>
            </select>
          </label>
        </div>
      </details>
      <p className="daylight-note">
        {latestStart.status === 'ok'
          ? 'Čas počíta s výstupom, zostupom a zvolenou rezervou.'
          : 'Na túru by bolo potrebné vyraziť pred východom slnka.'}
      </p>
    </section>
  );
}
