import { useMemo } from 'react';
import type { PeakRow } from '../types/database';
import type { DecisionStatus, PeakDecision } from '../services/decisionEngine';
import type { PeakMapFeature } from '../services/mapGeoService';
import { formatTemperature, STATUS_COLORS, STATUS_LABELS } from '../services/presentationUtils';
import { PeakSearchBox } from './PeakSearchBox';
import { PeakFilters, type HikeDuration } from './PeakFilters';

interface Props {
  peaks: PeakRow[];
  features: PeakMapFeature[];
  decisions: ReadonlyMap<string, PeakDecision>;
  closures: ReadonlyMap<string, { status: string }>;
  cloudPositions: ReadonlyMap<string, string | null>;
  temperatures: ReadonlyMap<string, number | null>;
  summary: string;
  catalogLoading: boolean;
  catalogError: string | null;
  onRetryPeaks?: () => void;
  dataLoading: boolean;
  dataError: boolean;
  dataWarnings: string[];
  onRetryData: () => void;
  hoveredPeakId: string | null;
  onHover: (id: string | null) => void;
  selectedPeakId: string | null;
  onChoose: (peak: PeakRow) => void;
  onlyOpen: boolean;
  onOnlyOpen: (value: boolean) => void;
  aboveClouds: boolean;
  onAboveClouds: (value: boolean) => void;
  mountainRange: string;
  mountainRanges: string[];
  onMountainRange: (value: string) => void;
  duration: HikeDuration;
  onDuration: (value: HikeDuration) => void;
  showSearch?: boolean;
}

function rank(status: DecisionStatus, clouds: string | null): number {
  if (status === 'green' && clouds === 'above_clouds') return 0;
  if (status === 'green') return 1;
  if (status === 'orange') return 2;
  if (status === 'red') return 3;
  if (status === 'closed') return 4;
  return 5;
}

export function PeakListPanel(props: Props) {
  const {
    peaks, features, decisions, closures, cloudPositions, temperatures, summary, catalogLoading,
    catalogError, onRetryPeaks, dataLoading, dataError, dataWarnings, onRetryData, hoveredPeakId,
    onHover, selectedPeakId, onChoose, onlyOpen, onOnlyOpen, aboveClouds, onAboveClouds,
    mountainRange, mountainRanges, onMountainRange, duration, onDuration, showSearch = false,
  } = props;

  const peakById = useMemo(() => new Map(peaks.map((peak) => [peak.id, peak])), [peaks]);

  const rows = useMemo(
    () =>
      features
        .filter((feature) => {
          if (onlyOpen && closures.get(feature.properties.id)?.status === 'closed') return false;
          if (aboveClouds && (feature.properties.decision.status === 'unknown' || cloudPositions.get(feature.properties.id) !== 'above_clouds')) return false;
          return true;
        })
        .sort(
          (a, b) =>
            rank(a.properties.decision.status, cloudPositions.get(a.properties.id) ?? null)
            - rank(b.properties.decision.status, cloudPositions.get(b.properties.id) ?? null)
            || a.properties.name.localeCompare(b.properties.name, 'sk'),
        ),
    [aboveClouds, closures, cloudPositions, features, onlyOpen],
  );

  return (
    <div className="peak-list-panel">
      {showSearch && <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={onChoose} loading={catalogLoading} />}
      <PeakFilters
        onlyOpen={onlyOpen}
        onOnlyOpen={onOnlyOpen}
        aboveClouds={aboveClouds}
        onAboveClouds={onAboveClouds}
        mountainRange={mountainRange}
        mountainRanges={mountainRanges}
        onMountainRange={onMountainRange}
        duration={duration}
        onDuration={onDuration}
      />
      <p className="conditions-summary">{summary}</p>
      {catalogError && (
        <p className="data-warning" role="alert">
          Zoznam vrchov sa nepodarilo načítať. {onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Skúsiť znova</button>}
        </p>
      )}
      {dataWarnings.length > 0 && <p className="data-warning" role="status">{dataWarnings.join(' ')}</p>}
      <div className="status-legend" aria-label="Legenda podmienok">
        {Object.entries(STATUS_LABELS).map(([status, label]) => (
          <span key={status}>
            <i style={{ backgroundColor: STATUS_COLORS[status as DecisionStatus] }} />
            {label}
          </span>
        ))}
      </div>
      <div className="quick-list" aria-label="Vrchy zoradené podľa podmienok">
        {(catalogLoading || dataLoading) && <p>Načítavam vrchy…</p>}
        {catalogError && onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Zoznam vrchov sa nepodarilo načítať. Skúsiť znova</button>}
        {dataError && <button type="button" onClick={onRetryData}>Údaje sa nepodarilo načítať. Skúsiť znova</button>}
        {!catalogLoading && !catalogError && !dataLoading && !dataError && rows.length === 0 && (
          <p>Žiadne vrchy nezodpovedajú filtrom.</p>
        )}
        {rows.map((feature) => {
          const peak = peakById.get(feature.properties.id);
          if (!peak || dataLoading || dataError) return null;
          const status = feature.properties.decision.status;
          const highlighted = peak.id === hoveredPeakId || peak.id === selectedPeakId;
          return (
            <button
              type="button"
              key={peak.id}
              className={`quick-list-row${highlighted ? ' is-highlighted' : ''}`}
              onMouseEnter={() => onHover(peak.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(peak.id)}
              onBlur={() => onHover(null)}
              onClick={() => onChoose(peak)}
            >
              <i style={{ backgroundColor: STATUS_COLORS[status] }} aria-label={STATUS_LABELS[status]} />
              <span className="quick-list-copy">
                <strong>{peak.name}</strong>
                <small>{peak.mountain_range}</small>
              </span>
              <span className="quick-list-data">
                <b>{formatTemperature(status === 'unknown' ? null : temperatures.get(peak.id))}</b>
                <small>{peak.peak_elevation_m.toLocaleString('sk-SK')} m</small>
              </span>
            </button>
          );
        })}
      </div>
      <small className="safety-note">
        Údaje sú orientačné. Over si <a href="https://www.hzs.sk/" target="_blank" rel="noreferrer">výstrahy HZS</a> a uzávery.
      </small>
    </div>
  );
}
