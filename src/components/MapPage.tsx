import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { divIcon } from 'leaflet';
import type { Map as LeafletMap } from 'leaflet';
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import type { ClosureResult, IsoDate } from '../types/domain';
import type { PeakRow } from '../types/database';
import { useAsync } from '../hooks/useAsync';
import { useMapTheme, type ThemePreference } from '../hooks/useMapTheme';
import { evaluateClosure } from '../services/closureService';
import { formatDayLabel } from '../services/dateUtils';
import { getSelectableDates } from '../services/selectionService';
import { evaluatePeakCondition, type DecisionStatus, type PeakDecision } from '../services/decisionEngine';
import { toPeakFeatureCollection } from '../services/mapGeoService';
import { evaluatePhotoAge } from '../services/photoAgeService';
import { getRecentPhotoSummaries } from '../services/photoReportsService';
import { getMapWeatherSummary } from '../services/weatherService';
import type { MapWeatherSummary } from '../services/weatherService';
import { PeakPanel } from './PeakPanel';
import { PeakSearchBox } from './PeakSearchBox';

type TileProvider = 'mapy' | 'opentopo' | 'freemap';

interface MapData {
  collection: ReturnType<typeof toPeakFeatureCollection>;
  closures: Map<string, ClosureResult>;
  cloudPositions: Map<string, string | null>;
  temperatures: Map<string, number | null>;
  warnings: string[];
}

const STATUS_COLORS: Record<DecisionStatus, string> = {
  green: '#347a50',
  orange: '#b56b32',
  red: '#a63d42',
  closed: '#48535b',
  unknown: '#79838a',
};

const STATUS_LABELS: Record<DecisionStatus, string> = {
  green: 'Vhodné podmienky',
  orange: 'Zvýšená opatrnosť',
  red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník',
  unknown: 'Chýbajúce alebo staré údaje',
};

const MAPY_KEY = import.meta.env.VITE_MAPY_API_KEY;
const ENTRANCE_STORAGE_KEY = 'turisticky-panel-entrance-dismissed';

async function loadMapData(peaks: PeakRow[], date: IsoDate): Promise<MapData> {
  if (peaks.length === 0) {
    return {
      collection: toPeakFeatureCollection([], new Map()),
      closures: new Map(),
      cloudPositions: new Map(),
      temperatures: new Map(),
      warnings: [],
    };
  }
  const [weatherResult, photoResult] = await Promise.allSettled([
    getMapWeatherSummary(date),
    getRecentPhotoSummaries(),
  ]);
  const weatherRows = weatherResult.status === 'fulfilled' ? weatherResult.value : [];
  const photoReports = photoResult.status === 'fulfilled' ? photoResult.value : [];
  const weatherByPeak = new Map<string, MapWeatherSummary>(weatherRows.map((row) => [row.peak_id, row]));
  const photosByPeak = new Map<string, string>();
  for (const report of photoReports) {
    if (!photosByPeak.has(report.peak_id)) photosByPeak.set(report.peak_id, report.taken_at_exact ?? report.taken_at);
  }

  const decisions = new Map<string, PeakDecision>();
  const closures = new Map<string, ClosureResult>();
  const cloudPositions = new Map<string, string | null>();
  const temperatures = new Map<string, number | null>();
  for (const peak of peaks) {
    const evaluatedClosure = peak.temporary_closure_note
      ? { status: 'closed' as const, closedFrom: date, closedUntil: date }
      : evaluateClosure(date, peak.seasonal_closure_start, peak.seasonal_closure_end);
    const weather = weatherByPeak.get(peak.id) ?? null;
    const age = evaluatePhotoAge(photosByPeak.get(peak.id) ?? null);
    closures.set(peak.id, evaluatedClosure);
    cloudPositions.set(peak.id, weather?.cloud_position ?? null);
    temperatures.set(peak.id, weather?.temp_peak_min_c ?? null);
    decisions.set(peak.id, evaluatePeakCondition(peak, weather, evaluatedClosure, age.ageDays));
  }
  const warnings = [
    ...(weatherResult.status === 'rejected' ? ['Počasie sa nepodarilo načítať; vrchy majú neznámy stav.'] : []),
    ...(photoResult.status === 'rejected' ? ['Fotoreporty sa nepodarilo načítať; stav terénu môže byť neúplný.'] : []),
  ];
  return { collection: toPeakFeatureCollection(peaks, decisions), closures, cloudPositions, temperatures, warnings };
}

function FitSlovakia({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 0) map.fitBounds(points, { padding: [24, 24], maxZoom: 9 });
  }, [map, points]);
  return null;
}

function FlyToPeak({ peak }: { peak: PeakRow | null }) {
  const map = useMap();
  useEffect(() => {
    if (!peak) return;
    const zoom = Math.min(13, Math.max(11, map.getZoom()));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      map.setView([peak.latitude, peak.longitude], zoom, { animate: false });
      return;
    }
    map.flyTo([peak.latitude, peak.longitude], zoom, { duration: 1.1, easeLinearity: 0.25 });
  }, [map, peak]);
  return null;
}

function ObserveZoom({ onZoom }: { onZoom: (zoom: number) => void }) {
  const map = useMap();
  useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
  useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return null;
}

function CaptureMap({ mapRef }: { mapRef: { current: LeafletMap | null } }) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
    return () => { mapRef.current = null; };
  }, [map, mapRef]);
  return null;
}

function dayName(index: number): string {
  return ['Dnes', 'Zajtra', '+2 dni'][index] ?? `+${index} dní`;
}

function temperatureLabel(value: number | null | undefined): string {
  return value === null || value === undefined
    ? '–°'
    : `${value.toLocaleString('sk-SK', { maximumFractionDigits: 1 })}°`;
}

function statusRank(status: DecisionStatus, cloudPosition: string | null): number {
  if (status === 'green' && cloudPosition === 'above_clouds') return 0;
  if (status === 'green') return 1;
  if (status === 'orange') return 2;
  if (status === 'red') return 3;
  if (status === 'closed') return 4;
  return 5;
}

function peakIcon(status: DecisionStatus, temperature: number | null | undefined, selected: boolean) {
  const glyph = status === 'closed'
    ? '<svg class="peak-pin-lock" viewBox="0 0 16 18" aria-hidden="true"><path d="M4 7V5a4 4 0 1 1 8 0v2M3 7h10v9H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : `<span class="peak-pin-dot" style="background:${STATUS_COLORS[status]}"></span>`;
  const label = temperatureLabel(temperature);
  return divIcon({
    className: 'peak-pin-icon',
    html: `<span class="peak-pin${selected ? ' is-selected' : ''}">${glyph}<span class="peak-pin-temperature">${label}</span></span>`,
    iconSize: [76, 32],
    iconAnchor: [38, 16],
  });
}

function ThemeMenu({ preference, onChange }: { preference: ThemePreference; onChange: (value: ThemePreference) => void }) {
  const options: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Systém' },
    { value: 'light', label: 'Svetlá' },
    { value: 'dark', label: 'Tmavá' },
  ];
  return (
    <details className="hud-menu theme-menu">
      <summary aria-label="Vzhľad aplikácie" title="Vzhľad aplikácie"><span aria-hidden="true">◐</span><span className="control-text">Vzhľad</span></summary>
      <div className="hud-menu-popover" role="group" aria-label="Farebná téma">
        {options.map((option) => (
          <button type="button" key={option.value} aria-pressed={preference === option.value} onClick={(event) => {
            onChange(option.value);
            event.currentTarget.closest('details')?.removeAttribute('open');
          }}>{option.label}</button>
        ))}
      </div>
    </details>
  );
}

function LayerMenu({ provider, onChange }: { provider: TileProvider; onChange: (value: TileProvider) => void }) {
  const options: { value: TileProvider; label: string; disabled?: boolean }[] = [
    { value: 'mapy', label: 'Mapy.com Outdoor', disabled: !MAPY_KEY },
    { value: 'opentopo', label: 'OpenTopoMap' },
    { value: 'freemap', label: 'Freemap.sk Outdoor' },
  ];
  return (
    <details className="hud-menu layer-menu">
      <summary aria-label="Mapové vrstvy" title="Mapové vrstvy"><span aria-hidden="true">▦</span><span className="control-text">Mapa</span></summary>
      <div className="hud-menu-popover" role="group" aria-label="Mapová vrstva">
        {options.map((option) => (
          <button type="button" key={option.value} disabled={option.disabled} aria-pressed={provider === option.value} onClick={(event) => {
            onChange(option.value);
            event.currentTarget.closest('details')?.removeAttribute('open');
          }}>{option.label}</button>
        ))}
        {!MAPY_KEY && <small>Mapy.com vyžaduje `VITE_MAPY_API_KEY`.</small>}
      </div>
    </details>
  );
}

function DaySwitcher({ dates, date, onChange }: { dates: IsoDate[]; date: IsoDate; onChange: (date: IsoDate) => void }) {
  return (
    <div className="day-switcher" role="group" aria-label="Výber dňa">
      {dates.slice(0, 3).map((value, index) => (
        <button type="button" key={value} aria-pressed={date === value} onClick={() => onChange(value)}>
          <span>{dayName(index)}</span><small>{index === 0 ? '' : formatDayLabel(value)}</small>
        </button>
      ))}
    </div>
  );
}

function MiniLegend() {
  return (
    <div className="status-legend" aria-label="Legenda podmienok">
      {Object.entries(STATUS_LABELS).map(([status, label]) => (
        <span key={status}><i style={{ backgroundColor: STATUS_COLORS[status as DecisionStatus] }} />{label}</span>
      ))}
    </div>
  );
}

export function MapPage({ peaks, catalogLoading = false, catalogError = null, onRetryPeaks, date, peakSlug, onSelect }: {
  peaks: PeakRow[];
  catalogLoading?: boolean;
  catalogError?: string | null;
  onRetryPeaks?: () => void;
  date: IsoDate;
  peakSlug: string | null;
  onSelect: (peakSlug: string | null, date?: IsoDate) => void;
}) {
  const dates = useMemo(() => getSelectableDates(), []);
  const load = useCallback(() => loadMapData(peaks, date), [peaks, date]);
  const { state, reload } = useAsync(load);
  const [provider, setProvider] = useState<TileProvider>(MAPY_KEY ? 'mapy' : 'opentopo');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [aboveClouds, setAboveClouds] = useState(false);
  const [tileError, setTileError] = useState('');
  const mapRef = useRef<LeafletMap | null>(null);
  const [zoom, setZoom] = useState(7);
  const [hoveredPeakId, setHoveredPeakId] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(Boolean(peakSlug));
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const { preference, theme, setPreference } = useMapTheme();
  const selectedPeak = peaks.find((peak) => peak.slug === peakSlug) ?? null;
  const points = useMemo(() => peaks.map((peak) => [peak.latitude, peak.longitude] as [number, number]), [peaks]);
  const selectedDecision = state.status === 'ready' && selectedPeak
    ? state.data.collection.features.find((feature) => feature.properties.id === selectedPeak.id)?.properties.decision
    : undefined;
  const decisions = useMemo(() => new Map(
    state.status === 'ready'
      ? state.data.collection.features.map((feature) => [feature.properties.id, feature.properties.decision])
      : [],
  ), [state]);
  const features = state.status === 'ready' ? state.data.collection.features : [];
  const mapyUrl = MAPY_KEY
    ? `https://api.mapy.com/v1/maptiles/outdoor/256/{z}/{x}/{y}?apikey=${encodeURIComponent(MAPY_KEY)}&lang=sk`
    : '';
  const tileUrl = provider === 'mapy'
    ? mapyUrl
    : provider === 'freemap'
      ? 'https://outdoor.tiles.freemap.sk/{z}/{x}/{y}'
      : 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
  const attribution = provider === 'mapy'
    ? '<a href="https://api.mapy.com/copyright" target="_blank" rel="noreferrer">© Seznam.cz a ďalší</a>'
    : provider === 'freemap'
      ? 'Mapa © <a href="https://www.freemap.sk/" target="_blank" rel="noreferrer">Freemap Slovakia</a>, dáta © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">prispievatelia OpenStreetMap</a>, výškové dáta: <a href="https://outdoor.tiles.freemap.sk/licenses" target="_blank" rel="noreferrer">licencie Freemap</a>, CC BY-SA 2.0'
      : 'Mapové dáta © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">prispievatelia OpenStreetMap</a>, SRTM · Štýl mapy © <a href="https://opentopomap.org/" target="_blank" rel="noreferrer">OpenTopoMap (CC-BY-SA)</a>';

  const [entranceVisible, setEntranceVisible] = useState(() => {
    try {
      return sessionStorage.getItem(ENTRANCE_STORAGE_KEY) !== 'dismissed';
    } catch {
      return true;
    }
  });
  const [entranceClosing, setEntranceClosing] = useState(false);

  const panelView = peakSlug ? 'detail' : 'list';

  const dismissEntrance = useCallback(() => {
    if (!entranceVisible || entranceClosing) return;
    setEntranceClosing(true);
    try {
      sessionStorage.setItem(ENTRANCE_STORAGE_KEY, 'dismissed');
    } catch {
      // The entrance still closes for the current page when storage is disabled.
    }
    window.setTimeout(() => setEntranceVisible(false), 380);
  }, [entranceClosing, entranceVisible]);

  const selectPeak = useCallback((peak: PeakRow) => {
    setSheetExpanded(true);
    onSelect(peak.slug);
    dismissEntrance();
  }, [dismissEntrance, onSelect]);

  const returnToList = useCallback(() => {
    onSelect(null);
  }, [onSelect]);

  const filteredFeatures = features.filter((feature) => {
    if (onlyOpen && state.status === 'ready' && state.data.closures.get(feature.properties.id)?.status === 'closed') return false;
    if (aboveClouds && state.status === 'ready' && (
      feature.properties.decision.status === 'unknown'
      || state.data.cloudPositions.get(feature.properties.id) !== 'above_clouds'
    )) return false;
    return true;
  });

  const quickList = [...filteredFeatures].sort((a, b) => {
    const aRank = statusRank(a.properties.decision.status, state.status === 'ready' ? state.data.cloudPositions.get(a.properties.id) ?? null : null);
    const bRank = statusRank(b.properties.decision.status, state.status === 'ready' ? state.data.cloudPositions.get(b.properties.id) ?? null : null);
    return aRank - bRank || a.properties.name.localeCompare(b.properties.name, 'sk');
  });
  const greenCount = features.filter((feature) => feature.properties.decision.status === 'green').length;
  const aboveCloudsCount = features.filter((feature) => state.status === 'ready'
    && feature.properties.decision.status !== 'unknown'
    && state.data.cloudPositions.get(feature.properties.id) === 'above_clouds').length;
  const dayIndex = dates.indexOf(date);
  const dayLabel = dayIndex >= 0 ? dayName(dayIndex) : formatDayLabel(date);
  const summary = catalogLoading
    ? 'Načítavam zoznam vrchov…'
    : catalogError
      ? 'Zoznam vrchov sa nepodarilo načítať.'
      : state.status === 'ready'
    ? `${dayLabel}: ${greenCount} priaznivých vrchov · ${aboveCloudsCount} nad oblakmi`
    : state.status === 'error' ? 'Súhrn podmienok nie je dostupný.' : 'Načítavam podmienky vrchov…';

  return (
    <div className="map-shell" data-theme={theme} data-sheet-expanded={sheetExpanded}>
      <MapContainer
        className="full-map"
        center={[48.7, 19.5]}
        zoom={7}
        minZoom={5}
        maxZoom={18}
        zoomControl={false}
        scrollWheelZoom
      >
        <TileLayer
          key={provider}
          url={tileUrl}
          attribution={attribution}
          maxZoom={provider === 'mapy' ? 20 : provider === 'freemap' ? 20 : 17}
          maxNativeZoom={provider === 'opentopo' ? 17 : 18}
          eventHandlers={provider === 'mapy' ? {
            tileerror: () => {
              setProvider('opentopo');
              setTileError('Mapy.com Outdoor nie je dostupná. Mapa sa prepla na OpenTopoMap.');
            },
          } : undefined}
        />
        <FitSlovakia points={points} />
        <FlyToPeak peak={selectedPeak} />
        <ObserveZoom onZoom={setZoom} />
        <CaptureMap mapRef={mapRef} />
        {filteredFeatures.map((feature) => {
          const peak = peaks.find((item) => item.id === feature.properties.id);
          if (!peak) return null;
          const status = feature.properties.decision.status;
          const temperature = state.status === 'ready' && status !== 'unknown' ? state.data.temperatures.get(peak.id) : null;
          const selected = peak.id === selectedPeak?.id || peak.id === hoveredPeakId;
          const tooltip = <Tooltip direction="top" offset={[0, -8]}>
            <strong>{peak.name}</strong> · {peak.peak_elevation_m.toLocaleString('sk-SK')} m · {temperatureLabel(temperature)}
          </Tooltip>;

          if (zoom >= 11) {
            return (
              <Marker
                key={peak.id}
                position={[peak.latitude, peak.longitude]}
                icon={peakIcon(status, temperature, selected)}
                zIndexOffset={peak.id === selectedPeak?.id ? 1000 : 0}
                eventHandlers={{
                  click: () => selectPeak(peak),
                  mouseover: () => setHoveredPeakId(peak.id),
                  mouseout: () => setHoveredPeakId(null),
                }}
              >
                {tooltip}
              </Marker>
            );
          }

          return (
            <CircleMarker
              key={peak.id}
              center={[peak.latitude, peak.longitude]}
              radius={selected ? 10 : 7}
              pathOptions={{ color: '#fff', weight: selected ? 3 : 2, fillColor: STATUS_COLORS[status], fillOpacity: 0.97 }}
              eventHandlers={{
                click: () => selectPeak(peak),
                mouseover: () => setHoveredPeakId(peak.id),
                mouseout: () => setHoveredPeakId(null),
              }}
            >
              {tooltip}
            </CircleMarker>
          );
        })}
      </MapContainer>

      <div className="map-hud">
        <aside className="desktop-side-panel hud-panel" aria-label={panelView === 'detail' ? 'Detail vrchu' : 'Zoznam vrchov'}>
          {tileError && <p className="data-warning" role="status">{tileError}</p>}
          {panelView === 'detail' && selectedPeak ? (
            <>
              <button type="button" className="back-to-list" onClick={returnToList}>← Späť na zoznam</button>
              <div className="desktop-detail-scroll">
                <PeakPanel peak={selectedPeak} date={date} decision={selectedDecision} onPhotoUploaded={reload} />
              </div>
            </>
          ) : (
            <>
              <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={selectPeak} loading={catalogLoading} />
              <DaySwitcher dates={dates} date={date} onChange={(next) => onSelect(peakSlug, next)} />
              <div className="quick-filters">
                <label><input type="checkbox" checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} />Len otvorené</label>
                <label><input type="checkbox" checked={aboveClouds} onChange={(event) => setAboveClouds(event.target.checked)} />Nad oblakmi</label>
              </div>
              <p className="conditions-summary">{summary}</p>
              {catalogError && <p className="data-warning" role="alert">Zoznam vrchov sa nepodarilo načítať. {onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Skúsiť znova</button>}</p>}
              {state.status === 'ready' && state.data.warnings.length > 0 && <p className="data-warning" role="status">{state.data.warnings.join(' ')}</p>}
              <MiniLegend />
              <div className="quick-list" aria-label="Vrchy zoradené podľa podmienok">
                {(catalogLoading || state.status === 'loading') && <p>Načítavam vrchy…</p>}
                {catalogError && onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Zoznam vrchov sa nepodarilo načítať. Skúsiť znova</button>}
                {state.status === 'error' && <button type="button" onClick={reload}>Údaje sa nepodarilo načítať. Skúsiť znova</button>}
                {!catalogLoading && !catalogError && state.status === 'ready' && quickList.length === 0 && <p>Žiadne vrchy nezodpovedajú filtrom.</p>}
                {quickList.map((feature) => {
                  const peak = peaks.find((item) => item.id === feature.properties.id);
                  if (!peak || state.status !== 'ready') return null;
                  const status = feature.properties.decision.status;
                  return (
                    <button
                      type="button"
                      key={peak.id}
                      className={`quick-list-row${peak.id === hoveredPeakId || peak.id === selectedPeak?.id ? ' is-highlighted' : ''}`}
                      onMouseEnter={() => setHoveredPeakId(peak.id)}
                      onMouseLeave={() => setHoveredPeakId(null)}
                      onFocus={() => setHoveredPeakId(peak.id)}
                      onBlur={() => setHoveredPeakId(null)}
                      onClick={() => selectPeak(peak)}
                    >
                      <i style={{ backgroundColor: STATUS_COLORS[status] }} aria-label={STATUS_LABELS[status]} />
                      <span className="quick-list-copy"><strong>{peak.name}</strong><small>{peak.mountain_range}</small></span>
                      <span className="quick-list-data"><b>{temperatureLabel(status === 'unknown' ? null : state.data.temperatures.get(peak.id))}</b><small>{peak.peak_elevation_m.toLocaleString('sk-SK')} m</small></span>
                    </button>
                  );
                })}
              </div>
              <small className="safety-note">Údaje sú orientačné. Over si <a href="https://www.hzs.sk/" target="_blank" rel="noreferrer">výstrahy HZS</a> a uzávery.</small>
            </>
          )}
        </aside>

        <div className="desktop-map-controls hud-panel" aria-label="Ovládanie mapy">
          <ThemeMenu preference={preference} onChange={setPreference} />
          <LayerMenu provider={provider} onChange={(next) => { setTileError(''); setProvider(next); }} />
          {provider === 'mapy' && MAPY_KEY && <MapyLogo />}
        </div>

        <div className="mobile-topbar">
          <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={selectPeak} loading={catalogLoading} />
          <div className="mobile-map-controls hud-panel">
            <ThemeMenu preference={preference} onChange={setPreference} />
            <LayerMenu provider={provider} onChange={(next) => { setTileError(''); setProvider(next); }} />
          </div>
        </div>

        <section className={`mobile-sheet hud-panel${sheetExpanded ? ' is-expanded' : ''}`} aria-label={panelView === 'detail' ? 'Detail vrchu' : 'Zoznam vrchov'}>
          <button
            type="button"
            className="sheet-handle-button"
            aria-label={sheetExpanded ? 'Zbaliť panel' : 'Rozbaliť panel'}
            aria-expanded={sheetExpanded}
            onPointerDown={(event) => { dragStart.current = event.clientY; dragged.current = false; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerUp={(event) => {
              const start = dragStart.current;
              if (start === null) return;
              const delta = event.clientY - start;
              if (Math.abs(delta) > 28) {
                dragged.current = true;
                setSheetExpanded(delta < 0);
              }
              dragStart.current = null;
            }}
            onClick={() => {
              if (dragged.current) { dragged.current = false; return; }
              setSheetExpanded((expanded) => !expanded);
            }}
          >
            <span className="sheet-grabber" />
          </button>
          <div className="sheet-collapsed-summary">
            <DaySwitcher dates={dates} date={date} onChange={(next) => onSelect(peakSlug, next)} />
            <p className="conditions-summary">{summary}</p>
            {tileError && <p className="data-warning" role="status">{tileError}</p>}
          </div>
          {sheetExpanded && (
            <div className="sheet-expanded-content">
              {panelView === 'detail' && selectedPeak ? (
                <>
                  <button type="button" className="back-to-list" onClick={returnToList}>← Späť na zoznam</button>
                  <PeakPanel peak={selectedPeak} date={date} decision={selectedDecision} onPhotoUploaded={reload} />
                </>
              ) : (
                <>
                  <div className="quick-filters">
                    <label><input type="checkbox" checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} />Len otvorené</label>
                    <label><input type="checkbox" checked={aboveClouds} onChange={(event) => setAboveClouds(event.target.checked)} />Nad oblakmi</label>
                  </div>
                  {state.status === 'ready' && state.data.warnings.length > 0 && <p className="data-warning" role="status">{state.data.warnings.join(' ')}</p>}
                  {catalogError && <p className="data-warning" role="alert">Zoznam vrchov sa nepodarilo načítať. {onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Skúsiť znova</button>}</p>}
                  <MiniLegend />
                  <div className="quick-list" aria-label="Vrchy zoradené podľa podmienok">
                    {(catalogLoading || state.status === 'loading') && <p>Načítavam vrchy…</p>}
                    {catalogError && onRetryPeaks && <button type="button" onClick={onRetryPeaks}>Zoznam vrchov sa nepodarilo načítať. Skúsiť znova</button>}
                    {state.status === 'error' && <button type="button" onClick={reload}>Údaje sa nepodarilo načítať. Skúsiť znova</button>}
                    {!catalogLoading && !catalogError && state.status === 'ready' && quickList.length === 0 && <p>Žiadne vrchy nezodpovedajú filtrom.</p>}
                    {quickList.map((feature) => {
                      const peak = peaks.find((item) => item.id === feature.properties.id);
                      if (!peak || state.status !== 'ready') return null;
                      const status = feature.properties.decision.status;
                      return (
                        <button
                          type="button"
                          key={peak.id}
                          className={`quick-list-row${peak.id === hoveredPeakId || peak.id === selectedPeak?.id ? ' is-highlighted' : ''}`}
                          onMouseEnter={() => setHoveredPeakId(peak.id)}
                          onMouseLeave={() => setHoveredPeakId(null)}
                          onFocus={() => setHoveredPeakId(peak.id)}
                          onBlur={() => setHoveredPeakId(null)}
                          onClick={() => selectPeak(peak)}
                        >
                          <i style={{ backgroundColor: STATUS_COLORS[status] }} aria-label={STATUS_LABELS[status]} />
                          <span className="quick-list-copy"><strong>{peak.name}</strong><small>{peak.mountain_range}</small></span>
                          <span className="quick-list-data"><b>{temperatureLabel(status === 'unknown' ? null : state.data.temperatures.get(peak.id))}</b><small>{peak.peak_elevation_m.toLocaleString('sk-SK')} m</small></span>
                        </button>
                      );
                    })}
                  </div>
                  <small className="safety-note">Údaje sú orientačné. Over si <a href="https://www.hzs.sk/" target="_blank" rel="noreferrer">výstrahy HZS</a> a uzávery.</small>
                </>
              )}
            </div>
          )}
        </section>

        <div className="zoom-controls hud-panel" aria-label="Priblíženie mapy">
          <button type="button" aria-label="Priblížiť mapu" onClick={() => mapRef.current?.zoomIn()}>+</button>
          <button type="button" aria-label="Oddialiť mapu" onClick={() => mapRef.current?.zoomOut()}>−</button>
        </div>

        {provider === 'mapy' && MAPY_KEY && <div className="mobile-mapy-logo"><MapyLogo /></div>}
      </div>

      {entranceVisible && (
        <div className={`entrance-overlay${entranceClosing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="entrance-title" aria-hidden={entranceClosing}>
          <section className="entrance-card">
            <p className="entrance-eyebrow">Slovenské pohoria</p>
            <h1 id="entrance-title">Rozhodovací panel pred túrou</h1>
            <p className="entrance-subtitle">Slovenské pohoria <span>•</span> Počasie, inverzia a podmienky do 5 sekúnd</p>
            <p className="entrance-summary">{summary}</p>
            <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={selectPeak} loading={catalogLoading} />
            <button type="button" className="open-map-button" onClick={dismissEntrance}>Otvoriť mapu</button>
          </section>
        </div>
      )}

    </div>
  );
}

function MapyLogo() {
  return <a className="mapy-logo" href="https://mapy.com/" target="_blank" rel="noreferrer" aria-label="Mapy.com"><img src="https://api.mapy.com/img/api/logo.svg" alt="Mapy.com" /></a>;
}
