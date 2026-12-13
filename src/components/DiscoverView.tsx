import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  CloudSun,
  Mountain,
  RotateCcw,
  Route,
  Search,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PeakRow } from '../types/database';
import type { ClosureResult, IsoDate } from '../types/domain';
import type { DecisionStatus, PeakDecision } from '../services/decisionEngine';
import type { PeakMapFeature } from '../services/mapGeoService';
import { normalizePeakSearchText } from '../services/peakSearchService';
import {
  extractPeakFunFacts,
  formatTemperature,
  STATUS_COLORS,
  STATUS_SHORT_LABELS,
  TERRAIN_LABELS,
} from '../services/presentationUtils';
import { DaySwitcher } from './map/MapControls';
import { type HikeDuration } from './PeakFilters';

type DetailTab = 'conditions' | 'route';
type ConditionFilter = 'all' | DecisionStatus;
type SortOption = 'conditions' | 'elevation' | 'duration' | 'name';

interface Props {
  peaks: PeakRow[];
  features: PeakMapFeature[];
  allFeatures: PeakMapFeature[];
  decisions: ReadonlyMap<string, PeakDecision>;
  closures: ReadonlyMap<string, ClosureResult>;
  cloudPositions: ReadonlyMap<string, string | null>;
  temperatures: ReadonlyMap<string, number | null>;
  dates: IsoDate[];
  date: IsoDate;
  onSelectDate: (date: IsoDate) => void;
  onlyOpen: boolean;
  onOnlyOpen: (value: boolean) => void;
  aboveClouds: boolean;
  onAboveClouds: (value: boolean) => void;
  mountainRange: string;
  mountainRanges: string[];
  onMountainRange: (value: string) => void;
  duration: HikeDuration;
  onDuration: (value: HikeDuration) => void;
  onChoose: (peak: PeakRow, tab: DetailTab) => void;
}

function durationText(peak: PeakRow): string {
  const mins = peak.ascent_minutes + peak.descent_minutes;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`;
}

function statusRank(status: DecisionStatus, cloudPosition: string | null): number {
  if (status === 'green' && cloudPosition === 'above_clouds') return 0;
  if (status === 'green') return 1;
  if (status === 'orange') return 2;
  if (status === 'red') return 3;
  if (status === 'closed') return 4;
  return 5;
}

export function DiscoverView(props: Props) {
  const [query, setQuery] = useState('');
  const [condition, setCondition] = useState<ConditionFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('conditions');
  const peakById = useMemo(() => new Map(props.peaks.map((peak) => [peak.id, peak])), [props.peaks]);

  const stats = useMemo(() => {
    let green = 0;
    let aboveClouds = 0;
    let open = 0;
    for (const feature of props.allFeatures) {
      const id = feature.properties.id;
      const status = feature.properties.decision.status;
      if (status === 'green') green += 1;
      if (status !== 'unknown' && props.cloudPositions.get(id) === 'above_clouds') aboveClouds += 1;
      if (props.closures.get(id)?.status !== 'closed') open += 1;
    }
    return { total: props.allFeatures.length, green, aboveClouds, open };
  }, [props.allFeatures, props.closures, props.cloudPositions]);

  const visible = useMemo(() => {
    const terms = normalizePeakSearchText(query).split(/\s+/).filter(Boolean);
    const filtered = props.features.filter((feature) => {
      if (condition !== 'all' && feature.properties.decision.status !== condition) return false;
      if (terms.length === 0) return true;
      const peak = peakById.get(feature.properties.id);
      if (!peak) return false;
      const searchText = normalizePeakSearchText(`${peak.name} ${peak.mountain_range} ${peak.region ?? ''}`);
      return terms.every((term) => searchText.includes(term));
    });

    return [...filtered].sort((a, b) => {
      const peakA = peakById.get(a.properties.id);
      const peakB = peakById.get(b.properties.id);
      if (!peakA || !peakB) return 0;

      if (sortBy === 'elevation') {
        return peakB.peak_elevation_m - peakA.peak_elevation_m || peakA.name.localeCompare(peakB.name, 'sk');
      }
      if (sortBy === 'duration') {
        return (
          (peakA.ascent_minutes + peakA.descent_minutes) - (peakB.ascent_minutes + peakB.descent_minutes)
          || peakA.name.localeCompare(peakB.name, 'sk')
        );
      }
      if (sortBy === 'name') {
        return peakA.name.localeCompare(peakB.name, 'sk');
      }
      return (
        statusRank(a.properties.decision.status, props.cloudPositions.get(a.properties.id) ?? null)
        - statusRank(b.properties.decision.status, props.cloudPositions.get(b.properties.id) ?? null)
        || peakB.peak_elevation_m - peakA.peak_elevation_m
      );
    });
  }, [condition, peakById, props.cloudPositions, props.features, query, sortBy]);

  const hasActiveFilters =
    props.onlyOpen
    || props.aboveClouds
    || props.mountainRange !== 'all'
    || props.duration !== 'all'
    || condition !== 'all'
    || query.trim().length > 0;

  const resetAllFilters = () => {
    setQuery('');
    setCondition('all');
    props.onOnlyOpen(false);
    props.onAboveClouds(false);
    props.onMountainRange('all');
    props.onDuration('all');
  };

  return (
    <section className="discover-overlay" aria-label="Objavuj slovenské vrchy">
      <header className="discover-header">
        <div className="discover-heading">
          <span className="discover-kicker">KATALÓG SLOVENSKÝCH VRCHOV</span>
          <h1>Objavuj slovenské vrchy</h1>
          <div className="discover-kpi-strip" role="group" aria-label="Rýchly prehľad podmienok">
            <span className="discover-kpi-count">
              Zobrazených <strong>{visible.length}</strong> z {stats.total || props.peaks.length} vrchov
            </span>
            <button
              type="button"
              className={`discover-kpi-pill${condition === 'green' ? ' is-active' : ''}`}
              aria-pressed={condition === 'green'}
              onClick={() => setCondition((current) => (current === 'green' ? 'all' : 'green'))}
            >
              <i style={{ backgroundColor: STATUS_COLORS.green }} />
              <span>{stats.green} vhodných</span>
            </button>
            <button
              type="button"
              className={`discover-kpi-pill${props.aboveClouds ? ' is-active' : ''}`}
              aria-pressed={props.aboveClouds}
              onClick={() => props.onAboveClouds(!props.aboveClouds)}
            >
              <CloudSun size={14} />
              <span>{stats.aboveClouds} nad oblakmi</span>
            </button>
            <button
              type="button"
              className={`discover-kpi-pill${props.onlyOpen ? ' is-active' : ''}`}
              aria-pressed={props.onlyOpen}
              onClick={() => props.onOnlyOpen(!props.onlyOpen)}
            >
              <CheckCircle2 size={14} />
              <span>{stats.open} otvorených</span>
            </button>
          </div>
        </div>

        <div className="discover-header-actions">
          <DaySwitcher dates={props.dates} date={props.date} onChange={props.onSelectDate} />
          <div className="discover-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Hľadať v katalógu"
              placeholder="Hľadať vrch, pohorie alebo región…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="discover-search-clear"
                aria-label="Vymazať vyhľadávanie"
                onClick={() => setQuery('')}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="discover-toolbar" role="region" aria-label="Filtre katalógu">
        <div className="discover-toolbar-selects">
          <label className="discover-field">
            <span>Pohorie</span>
            <select value={props.mountainRange} onChange={(event) => props.onMountainRange(event.target.value)}>
              <option value="all">Všetky pohoria</option>
              {props.mountainRanges.map((range) => (
                <option value={range} key={range}>{range}</option>
              ))}
            </select>
          </label>

          <label className="discover-field">
            <span>Dĺžka túry</span>
            <select value={props.duration} onChange={(event) => props.onDuration(event.target.value as HikeDuration)}>
              <option value="all">Všetky časy</option>
              <option value="short">Krátka (do 3 h)</option>
              <option value="medium">Stredná (3 – 5 h)</option>
              <option value="long">Celodenná (5+ h)</option>
            </select>
          </label>

          <label className="discover-field">
            <span>Podmienky</span>
            <select value={condition} onChange={(event) => setCondition(event.target.value as ConditionFilter)}>
              <option value="all">Všetky stavy</option>
              {Object.entries(STATUS_SHORT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>

          <label className="discover-field">
            <span><SlidersHorizontal size={12} aria-hidden="true" /> Zoradiť</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortOption)}>
              <option value="conditions">Najlepšie podmienky</option>
              <option value="elevation">Najvyššie vrchy</option>
              <option value="duration">Najkratšia túra</option>
              <option value="name">Podľa názvu (A – Z)</option>
            </select>
          </label>
        </div>

        {hasActiveFilters && (
          <button type="button" className="discover-reset-btn" onClick={resetAllFilters}>
            <RotateCcw size={14} />
            <span>Resetovať filtre</span>
          </button>
        )}
      </div>

      <div className="discover-scroll">
        {visible.length === 0 ? (
          <div className="discover-empty">
            <Mountain size={36} />
            <h2>Nenašli sa žiadne vrchy</h2>
            <p>Skús upraviť vyhľadávanie alebo zrušiť niektorý z aktívnych filtrov.</p>
            {hasActiveFilters && (
              <button type="button" className="discover-reset-btn" onClick={resetAllFilters}>
                <RotateCcw size={14} />
                <span>Zobraziť všetky vrchy</span>
              </button>
            )}
          </div>
        ) : (
          <div className="discover-grid">
            {visible.map((feature) => {
              const peak = peakById.get(feature.properties.id);
              if (!peak) return null;
              const status = feature.properties.decision.status;
              const isAboveClouds = status !== 'unknown' && props.cloudPositions.get(peak.id) === 'above_clouds';
              const firstFact = extractPeakFunFacts(peak.fun_facts)[0];
              const temp = status === 'unknown' ? null : props.temperatures.get(peak.id);
              const elevationGain = peak.peak_elevation_m - peak.valley_elevation_m;

              return (
                <article className="discover-card" key={peak.id}>
                  <button
                    type="button"
                    className="discover-card-main"
                    onClick={() => props.onChoose(peak, 'conditions')}
                    aria-label={`Otvoriť podmienky pre ${peak.name}`}
                  >
                    <div className="discover-image">
                      {peak.hero_image_url ? (
                        <img src={peak.hero_image_url} alt={`Vrchol ${peak.name}`} loading="lazy" />
                      ) : (
                        <div className="discover-image-placeholder">
                          <Mountain size={42} />
                          <span>{peak.mountain_range}</span>
                        </div>
                      )}

                      <div className="discover-image-top">
                        <div className="discover-badges">
                          <span className={`discover-status decision-${status}`}>
                            <i style={{ backgroundColor: STATUS_COLORS[status] }} />
                            {STATUS_SHORT_LABELS[status]}
                          </span>
                          {isAboveClouds && (
                            <span className="discover-inversion-badge">
                              <CloudSun size={12} />
                              Nad oblakmi
                            </span>
                          )}
                        </div>
                        <span className="discover-temp-badge">{formatTemperature(temp)}</span>
                      </div>

                      <div className="discover-image-bottom">
                        <span className="discover-terrain-tag">{TERRAIN_LABELS[peak.exposure_tier]}</span>
                        <span className="discover-elevation">
                          {peak.peak_elevation_m.toLocaleString('sk-SK')} m
                        </span>
                      </div>
                    </div>

                    <div className="discover-card-copy">
                      <span className="discover-range">{peak.mountain_range}</span>
                      <h2>{peak.name}</h2>

                      <div className="discover-metrics">
                        <div className="discover-metric">
                          <Clock3 size={14} aria-hidden="true" />
                          <span>{durationText(peak)}</span>
                        </div>
                        <div className="discover-metric">
                          <Route size={14} aria-hidden="true" />
                          <span>{peak.distance_km.toLocaleString('sk-SK')} km</span>
                        </div>
                        <div className="discover-metric">
                          <TrendingUp size={14} aria-hidden="true" />
                          <span>+{elevationGain.toLocaleString('sk-SK')} m</span>
                        </div>
                      </div>

                      {firstFact && (
                        <p className="discover-fact">
                          <b>{firstFact.title}</b>
                          {firstFact.text}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="discover-card-actions">
                    <button
                      type="button"
                      className="discover-action-primary"
                      onClick={() => props.onChoose(peak, 'conditions')}
                    >
                      Podmienky
                      <ArrowUpRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="discover-action-secondary"
                      onClick={() => props.onChoose(peak, 'route')}
                    >
                      Trasa &amp; Info
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export type { DetailTab };
