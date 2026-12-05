import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { ClosureResult, IsoDate } from '../types/domain';
import type { PeakRow } from '../types/database';
import { useAsync } from '../hooks/useAsync';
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
import { AsyncContent } from './AsyncContent';
import { PeakSearchBox } from './PeakSearchBox';

type TileProvider = 'mapy' | 'opentopo' | 'freemap';

interface MapData {
  collection: ReturnType<typeof toPeakFeatureCollection>;
  closures: Map<string, ClosureResult>;
  cloudPositions: Map<string, string | null>;
  warnings: string[];
}

const STATUS_COLORS: Record<DecisionStatus, string> = {
  green: '#178344',
  orange: '#e58a00',
  red: '#c63232',
  closed: '#6b2632',
  unknown: '#6f7782',
};

const STATUS_LABELS: Record<DecisionStatus, string> = {
  green: 'Vhodné podmienky',
  orange: 'Zvýšená opatrnosť',
  red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník',
  unknown: 'Chýbajúce alebo staré údaje',
};

const MAPY_KEY = import.meta.env.VITE_MAPY_API_KEY;

async function loadMapData(peaks: PeakRow[], date: IsoDate): Promise<MapData> {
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
  for (const peak of peaks) {
    const evaluatedClosure = peak.temporary_closure_note
      ? { status: 'closed' as const, closedFrom: date, closedUntil: date }
      : evaluateClosure(date, peak.seasonal_closure_start, peak.seasonal_closure_end);
    const age = evaluatePhotoAge(photosByPeak.get(peak.id) ?? null);
    closures.set(peak.id, evaluatedClosure);
    cloudPositions.set(peak.id, weatherByPeak.get(peak.id)?.cloud_position ?? null);
    decisions.set(peak.id, evaluatePeakCondition(peak, weatherByPeak.get(peak.id) ?? null, evaluatedClosure, age.ageDays));
  }
  const warnings = [
    ...(weatherResult.status === 'rejected' ? ['Počasie sa nepodarilo načítať; vrchy majú neznámy stav.'] : []),
    ...(photoResult.status === 'rejected' ? ['Fotoreporty sa nepodarilo načítať; stav terénu môže byť neúplný.'] : []),
  ];
  return { collection: toPeakFeatureCollection(peaks, decisions), closures, cloudPositions, warnings };
}

function FitSlovakia({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 0) {
      map.fitBounds(points, { padding: [24, 24], maxZoom: 9 });
    }
  }, [map, points]);
  return null;
}

function FlyToPeak({ peak }: { peak: PeakRow | null }) {
  const map = useMap();
  useEffect(() => {
    if (!peak) return;
    const zoom = Math.min(13, Math.max(11, map.getZoom()));
    map.flyTo([peak.latitude, peak.longitude], zoom, { duration: 1.1, easeLinearity: 0.25 });
  }, [map, peak]);
  return null;
}

function dayName(index: number): string {
  return ['Dnes', 'Zajtra', '+2 dni'][index];
}

export function MapPage({ peaks, date, peakSlug, onSelect }: {
  peaks: PeakRow[];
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
      ? 'Map © <a href="https://www.freemap.sk/" target="_blank" rel="noreferrer">Freemap Slovakia</a>, data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, terrain data <a href="https://outdoor.tiles.freemap.sk/licenses" target="_blank" rel="noreferrer">Freemap licenses</a>, CC BY-SA 2.0'
      : 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, SRTM · Map style © <a href="https://opentopomap.org/" target="_blank" rel="noreferrer">OpenTopoMap (CC-BY-SA)</a>';

  return (
    <div className="map-shell">
      <MapContainer className="full-map" center={[48.7, 19.5]} zoom={7} minZoom={5} maxZoom={18} scrollWheelZoom>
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
        <AsyncContent state={state} onRetry={reload}>
          {(data) => {
            const features = data.collection.features.filter((feature) => {
              if (onlyOpen && data.closures.get(feature.properties.id)?.status === 'closed') return false;
              if (aboveClouds && data.cloudPositions.get(feature.properties.id) !== 'above_clouds') return false;
              return true;
            });
            return (
              <>
                {features.map((feature) => (
                  <CircleMarker
                    key={feature.properties.id}
                    center={[feature.geometry.coordinates[1], feature.geometry.coordinates[0]]}
                    radius={selectedPeak?.id === feature.properties.id ? 11 : 8}
                    pathOptions={{ color: '#fff', weight: 2, fillColor: STATUS_COLORS[feature.properties.decision.status], fillOpacity: 0.95 }}
                    eventHandlers={{ click: () => onSelect(feature.properties.slug) }}
                  >
                    <Tooltip direction="top" offset={[0, -6]}>
                      <strong>{feature.properties.name}</strong><br />
                      {feature.properties.elevationM} m · {STATUS_LABELS[feature.properties.decision.status]}
                    </Tooltip>
                  </CircleMarker>
                ))}
              </>
            );
          }}
        </AsyncContent>
      </MapContainer>

      <header className="map-toolbar">
        <h1>Rozhodovací panel pred túrou</h1>
        <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={(peak) => onSelect(peak.slug)} />
        <label>
          Mapa
          <select value={provider} onChange={(event) => { setTileError(''); setProvider(event.target.value as TileProvider); }}>
            <option value="mapy" disabled={!MAPY_KEY}>Mapy.com Outdoor{MAPY_KEY ? '' : ' (nastav VITE_MAPY_API_KEY)'}</option>
            <option value="opentopo">OpenTopoMap</option>
            <option value="freemap">Freemap.sk Outdoor</option>
          </select>
        </label>
        <label>
          Deň
          <select value={date} onChange={(event) => onSelect(peakSlug, event.target.value)}>
            {dates.slice(0, 3).map((value, index) => <option value={value} key={value}>{dayName(index)} · {formatDayLabel(value)}</option>)}
          </select>
        </label>
        <label className="map-toggle"><input type="checkbox" checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} /> Len otvorené</label>
        <label className="map-toggle"><input type="checkbox" checked={aboveClouds} onChange={(event) => setAboveClouds(event.target.checked)} /> Nad oblakmi</label>
        {tileError && <p role="status">{tileError}</p>}
        {state.status === 'ready' && state.data.warnings.length > 0 && <p role="status">{state.data.warnings.join(' ')}</p>}
        <div className="map-legend" aria-label="Legenda mapy">
          {Object.entries(STATUS_LABELS).map(([status, label]) => <span key={status}><i style={{ backgroundColor: STATUS_COLORS[status as DecisionStatus] }} />{label}</span>)}
        </div>
        <small className="map-note">Údaje sú orientačné. Pred túrou si over{' '}
          <a href="https://www.hzs.sk/" target="_blank" rel="noreferrer">výstrahy HZS</a> a uzávery.
        </small>
      </header>

      {provider === 'mapy' && MAPY_KEY && (
        <a className="mapy-logo" href="https://mapy.com/" target="_blank" rel="noreferrer" aria-label="Mapy.com">
          <img src="https://api.mapy.com/img/api/logo.svg" alt="Mapy.com" />
        </a>
      )}

      {selectedPeak && (
        <aside className="peak-drawer" aria-label={`Detail vrchu ${selectedPeak.name}`}>
          <button type="button" className="drawer-close" onClick={() => onSelect(null)} aria-label="Zavrieť kartu vrchu">Zavrieť ✕</button>
          <PeakPanel
            key={`${selectedPeak.id}-${date}`}
            peak={selectedPeak}
            date={date}
            decision={selectedDecision}
            onPhotoUploaded={reload}
          />
        </aside>
      )}
    </div>
  );
}

