import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { Map as LeafletMap } from 'leaflet';
import type { ClosureResult, IsoDate } from '../types/domain';
import type { PeakRow } from '../types/database';
import { useAsync } from '../hooks/useAsync';
import { useMapTheme } from '../hooks/useMapTheme';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useDescent } from '../hooks/useDescent';
import { evaluateClosure } from '../services/closureService';
import { formatDayLabel } from '../services/dateUtils';
import { getSelectableDates } from '../services/selectionService';
import { evaluatePeakCondition, type PeakDecision } from '../services/decisionEngine';
import { toPeakFeatureCollection } from '../services/mapGeoService';
import { evaluatePhotoAge } from '../services/photoAgeService';
import { getRecentPhotoSummaries, invalidatePhotoSummaryCache } from '../services/photoReportsService';
import { clearWeatherCache, getMapWeatherSummary, type MapWeatherSummary } from '../services/weatherService';
import { PeakPanel } from './PeakPanel';
import { PeakListPanel } from './PeakListPanel';
import { DescentVeil } from './peak/DescentVeil';
import { PeakSearchBox } from './PeakSearchBox';
import { DiscoverView, type DetailTab } from './DiscoverView';
import { type HikeDuration } from './PeakFilters';
import { PeakMapCanvas, type TileProvider } from './map/PeakMapCanvas';
import {
  DaySwitcher,
  EntranceOverlay,
  ExperienceSwitcher,
  LayerMenu,
  MapyLogo,
  ThemeMenu,
  type ExperienceMode,
} from './map/MapControls';

interface MapData {
  collection: ReturnType<typeof toPeakFeatureCollection>;
  closures: Map<string, ClosureResult>;
  cloudPositions: Map<string, string | null>;
  temperatures: Map<string, number | null>;
  warnings: string[];
}

const CinematicPhotoIntro = lazy(() =>
  import('./intro/CinematicPhotoIntro').then((module) => ({ default: module.CinematicPhotoIntro })),
);

const MAPY_KEY = import.meta.env.VITE_MAPY_API_KEY;
const ENTRANCE_STORAGE_KEY = 'turisticky-panel-entrance-dismissed';
const FLYTHROUGH_STORAGE_KEY = 'turisticky-panel-flythrough-seen';
const EMPTY_CLOSURES = new Map<string, ClosureResult>();
const EMPTY_CLOUD_POSITIONS = new Map<string, string | null>();
const EMPTY_TEMPERATURES = new Map<string, number | null>();
const EMPTY_WARNINGS: string[] = [];

function dayName(index: number): string {
  return ['Dnes', 'Zajtra', '+2 dni'][index] ?? `+${index} dní`;
}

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
    temperatures.set(peak.id, weather?.temp_peak_day_c ?? weather?.temp_peak_max_c ?? weather?.temp_peak_min_c ?? null);
    decisions.set(peak.id, evaluatePeakCondition(peak, weather, evaluatedClosure, age.ageDays));
  }
  const warnings = [
    ...(weatherResult.status === 'rejected' ? ['Počasie sa nepodarilo načítať; vrchy majú neznámy stav.'] : []),
    ...(photoResult.status === 'rejected' ? ['Fotoreporty sa nepodarilo načítať; stav terénu môže byť neúplný.'] : []),
  ];
  return { collection: toPeakFeatureCollection(peaks, decisions), closures, cloudPositions, temperatures, warnings };
}

export function MapPage({
  peaks,
  catalogLoading = false,
  catalogError = null,
  onRetryPeaks,
  date,
  peakSlug,
  onSelect,
}: {
  peaks: PeakRow[];
  catalogLoading?: boolean;
  catalogError?: string | null;
  onRetryPeaks?: () => void;
  date: IsoDate;
  peakSlug: string | null;
  onSelect: (peakSlug: string | null, date?: IsoDate) => void;
}) {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const dates = useMemo(() => getSelectableDates(), []);
  const load = useCallback(() => loadMapData(peaks, date), [peaks, date]);
  const { state, reload } = useAsync(load);

  const [provider, setProvider] = useState<TileProvider>(MAPY_KEY ? 'mapy' : 'freemap');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [aboveClouds, setAboveClouds] = useState(false);
  const [mountainRange, setMountainRange] = useState('all');
  const [duration, setDuration] = useState<HikeDuration>('all');
  const [mode, setMode] = useState<ExperienceMode>('conditions');
  const [detailTab, setDetailTab] = useState<DetailTab>('conditions');
  const mapRef = useRef<LeafletMap | null>(null);
  const [zoom, setZoom] = useState(7);
  const [hoveredPeakId, setHoveredPeakId] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(Boolean(peakSlug));
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const { preference, theme, setPreference } = useMapTheme();

  const peakById = useMemo(() => new Map(peaks.map((peak) => [peak.id, peak])), [peaks]);
  const selectedPeak = useMemo(() => peaks.find((peak) => peak.slug === peakSlug) ?? null, [peaks, peakSlug]);
  const points = useMemo(() => peaks.map((peak) => [peak.latitude, peak.longitude] as [number, number]), [peaks]);
  const mountainRanges = useMemo(
    () => [...new Set(peaks.map((peak) => peak.mountain_range))].sort((a, b) => a.localeCompare(b, 'sk')),
    [peaks],
  );

  const features = useMemo(
    () => (state.status === 'ready' ? state.data.collection.features : []),
    [state],
  );
  const closures = state.status === 'ready' ? state.data.closures : EMPTY_CLOSURES;
  const cloudPositions = state.status === 'ready' ? state.data.cloudPositions : EMPTY_CLOUD_POSITIONS;
  const temperatures = state.status === 'ready' ? state.data.temperatures : EMPTY_TEMPERATURES;
  const dataWarnings = state.status === 'ready' ? state.data.warnings : EMPTY_WARNINGS;

  const decisions = useMemo(
    () => new Map(features.map((feature) => [feature.properties.id, feature.properties.decision])),
    [features],
  );
  // Keep detail panel mounted during the reverse cloud-ascent animation.
  const { peak: detailPeak, motion, token: descentToken } = useDescent(selectedPeak);
  const detailDecision = detailPeak ? decisions.get(detailPeak.id) : undefined;

  const [flythroughActive, setFlythroughActive] = useState(() => {
    try {
      return sessionStorage.getItem(FLYTHROUGH_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [flythroughManualReplay, setFlythroughManualReplay] = useState(false);
  const [entranceVisible, setEntranceVisible] = useState(() => {
    try {
      if (sessionStorage.getItem(FLYTHROUGH_STORAGE_KEY) !== '1') return false;
      return sessionStorage.getItem(ENTRANCE_STORAGE_KEY) !== 'dismissed';
    } catch {
      return false;
    }
  });
  const [entranceClosing, setEntranceClosing] = useState(false);

  const panelView = detailPeak ? 'detail' : 'list';

  const finishFlythrough = useCallback(() => {
    setFlythroughActive(false);
    setEntranceVisible(false);
    try {
      sessionStorage.setItem(FLYTHROUGH_STORAGE_KEY, '1');
      sessionStorage.setItem(ENTRANCE_STORAGE_KEY, 'dismissed');
    } catch {
      // Flythrough still closes for the current session when storage is disabled.
    }
  }, []);

  const replayFlythrough = useCallback(() => {
    setMode('conditions');
    setFlythroughManualReplay(true);
    setFlythroughActive(true);
  }, []);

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
    setMode('conditions');
    setDetailTab('conditions');
    setSheetExpanded(true);
    onSelect(peak.slug);
    dismissEntrance();
  }, [dismissEntrance, onSelect]);

  const selectDiscoverPeak = useCallback((peak: PeakRow, tab: DetailTab) => {
    setMode('conditions');
    setDetailTab(tab);
    setSheetExpanded(true);
    onSelect(peak.slug);
    dismissEntrance();
  }, [dismissEntrance, onSelect]);

  const returnToList = useCallback(() => {
    onSelect(null);
  }, [onSelect]);

  const handleRetryData = useCallback(() => {
    clearWeatherCache();
    invalidatePhotoSummaryCache();
    reload();
  }, [reload]);

  const handlePhotoUploaded = useCallback(() => {
    invalidatePhotoSummaryCache();
    reload();
  }, [reload]);

  const fallbackToOpenTopo = useCallback(() => {
    setProvider('opentopo');
  }, []);

  const filteredFeatures = useMemo(() => {
    return features.filter((feature) => {
      const peak = peakById.get(feature.properties.id);
      if (!peak) return false;
      if (onlyOpen && closures.get(feature.properties.id)?.status === 'closed') return false;
      if (aboveClouds && (
        feature.properties.decision.status === 'unknown'
        || cloudPositions.get(feature.properties.id) !== 'above_clouds'
      )) return false;
      if (mountainRange !== 'all' && peak.mountain_range !== mountainRange) return false;
      const minutes = peak.ascent_minutes + peak.descent_minutes;
      if (duration === 'short' && minutes >= 180) return false;
      if (duration === 'medium' && (minutes < 180 || minutes >= 300)) return false;
      if (duration === 'long' && minutes < 300) return false;
      return true;
    });
  }, [aboveClouds, closures, cloudPositions, duration, features, mountainRange, onlyOpen, peakById]);

  const { greenCount, aboveCloudsCount } = useMemo(() => {
    let green = 0;
    let above = 0;
    for (const feature of features) {
      if (feature.properties.decision.status === 'green') green += 1;
      if (
        feature.properties.decision.status !== 'unknown'
        && cloudPositions.get(feature.properties.id) === 'above_clouds'
      ) {
        above += 1;
      }
    }
    return { greenCount: green, aboveCloudsCount: above };
  }, [cloudPositions, features]);

  const dayIndex = dates.indexOf(date);
  const dayLabel = dayIndex >= 0 ? dayName(dayIndex) : formatDayLabel(date);
  const summary = catalogLoading
    ? 'Načítavam zoznam vrchov…'
    : catalogError
      ? 'Zoznam vrchov sa nepodarilo načítať.'
      : state.status === 'ready'
        ? `${dayLabel}: ${greenCount} priaznivých vrchov · ${aboveCloudsCount} nad oblakmi`
        : state.status === 'error'
          ? 'Súhrn podmienok nie je dostupný.'
          : 'Načítavam podmienky vrchov…';

  const listPanelProps = {
    peaks,
    features: filteredFeatures,
    decisions,
    closures,
    cloudPositions,
    temperatures,
    summary,
    catalogLoading,
    catalogError,
    onRetryPeaks,
    dataLoading: state.status === 'loading',
    dataError: state.status === 'error',
    dataWarnings,
    onRetryData: handleRetryData,
    hoveredPeakId,
    onHover: setHoveredPeakId,
    selectedPeakId: selectedPeak?.id ?? null,
    onChoose: selectPeak,
    onlyOpen,
    onOnlyOpen: setOnlyOpen,
    aboveClouds,
    onAboveClouds: setAboveClouds,
    mountainRange,
    mountainRanges,
    onMountainRange: setMountainRange,
    duration,
    onDuration: setDuration,
  };

  return (
    <div className="map-shell" data-theme={theme} data-sheet-expanded={sheetExpanded} data-mode={mode}>
      <PeakMapCanvas
        provider={provider}
        onFallbackProvider={fallbackToOpenTopo}
        points={points}
        selectedPeak={selectedPeak}
        hoveredPeakId={hoveredPeakId}
        onHover={setHoveredPeakId}
        onSelectPeak={selectPeak}
        zoom={zoom}
        onZoom={setZoom}
        mapRef={mapRef}
        filteredFeatures={filteredFeatures}
        peakById={peakById}
        temperatures={temperatures}
        dataReady={state.status === 'ready'}
      />

      <div className="map-hud">
        <ExperienceSwitcher mode={mode} onChange={setMode} />

        {!isMobile && (
          <>
            <aside className="desktop-side-panel hud-panel" data-motion={motion} aria-label={panelView === 'detail' ? 'Detail vrchu' : 'Zoznam vrchov'}>
              {detailPeak ? (
                <div className="desktop-detail-scroll">
                  <PeakPanel
                    key={`${detailPeak.id}-${detailTab}`}
                    peak={detailPeak}
                    date={date}
                    decision={detailDecision}
                    onPhotoUploaded={handlePhotoUploaded}
                    onBack={returnToList}
                    onSelectDate={(next) => onSelect(peakSlug, next)}
                    initialTab={detailTab}
                  />
                </div>
              ) : (
                <>
                  <DaySwitcher dates={dates} date={date} onChange={(next) => onSelect(peakSlug, next)} />
                  <PeakListPanel {...listPanelProps} showSearch />
                </>
              )}
              <DescentVeil key={descentToken} motion={motion} />
            </aside>

            <div className="desktop-map-controls hud-panel" aria-label="Ovládanie mapy">
              <ThemeMenu preference={preference} onChange={setPreference} />
              <LayerMenu provider={provider} onChange={setProvider} />
              {provider === 'mapy' && MAPY_KEY && <MapyLogo />}
            </div>
          </>
        )}

        {isMobile && (
          <>
            <div className="mobile-topbar">
              <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={selectPeak} loading={catalogLoading} />
              <div className="mobile-map-controls hud-panel">
                <ThemeMenu preference={preference} onChange={setPreference} />
                <LayerMenu provider={provider} onChange={setProvider} />
              </div>
            </div>

            <section className={`mobile-sheet hud-panel${sheetExpanded ? ' is-expanded' : ''}`} data-motion={motion} aria-label={panelView === 'detail' ? 'Detail vrchu' : 'Zoznam vrchov'}>
              <button
                type="button"
                className="sheet-handle-button"
                aria-label={sheetExpanded ? 'Zbaliť panel' : 'Rozbaliť panel'}
                aria-expanded={sheetExpanded}
                onPointerDown={(event) => {
                  dragStart.current = event.clientY;
                  dragged.current = false;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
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
                  if (dragged.current) {
                    dragged.current = false;
                    return;
                  }
                  setSheetExpanded((expanded) => !expanded);
                }}
              >
                <span className="sheet-grabber" />
              </button>
              <div className="sheet-collapsed-summary">
                <DaySwitcher dates={dates} date={date} onChange={(next) => onSelect(peakSlug, next)} />
                <p className="conditions-summary">{summary}</p>
              </div>
              {sheetExpanded && (
                <div className="sheet-expanded-content">
                  {detailPeak ? (
                    <PeakPanel
                      key={`${detailPeak.id}-${detailTab}`}
                      peak={detailPeak}
                      date={date}
                      decision={detailDecision}
                      onPhotoUploaded={handlePhotoUploaded}
                      onBack={returnToList}
                      onSelectDate={(next) => onSelect(peakSlug, next)}
                      initialTab={detailTab}
                    />
                  ) : (
                    <PeakListPanel {...listPanelProps} />
                  )}
                </div>
              )}
              <DescentVeil key={descentToken} motion={motion} />
            </section>

            {provider === 'mapy' && MAPY_KEY && <div className="mobile-mapy-logo"><MapyLogo /></div>}
          </>
        )}

        {mode === 'discover' && (
          <DiscoverView
            peaks={peaks}
            features={filteredFeatures}
            allFeatures={features}
            decisions={decisions}
            closures={closures}
            cloudPositions={cloudPositions}
            temperatures={temperatures}
            dates={dates}
            date={date}
            onSelectDate={(next) => onSelect(peakSlug, next)}
            onlyOpen={onlyOpen}
            onOnlyOpen={setOnlyOpen}
            aboveClouds={aboveClouds}
            onAboveClouds={setAboveClouds}
            mountainRange={mountainRange}
            mountainRanges={mountainRanges}
            onMountainRange={setMountainRange}
            duration={duration}
            onDuration={setDuration}
            onChoose={selectDiscoverPeak}
          />
        )}

        <div className="zoom-controls hud-panel" aria-label="Priblíženie mapy">
          <button type="button" aria-label="Priblížiť mapu" onClick={() => mapRef.current?.zoomIn()}>+</button>
          <button type="button" aria-label="Oddialiť mapu" onClick={() => mapRef.current?.zoomOut()}>−</button>
          <button
            type="button"
            className="replay-intro-button"
            aria-label="Prehrať intro znova"
            title="Prehrať intro znova"
            onClick={replayFlythrough}
          >
            <Play size={14} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {entranceVisible && !flythroughActive && (
        <EntranceOverlay
          closing={entranceClosing}
          summary={summary}
          peaks={peaks}
          decisions={decisions}
          catalogLoading={catalogLoading}
          onChoosePeak={selectPeak}
          onDismiss={dismissEntrance}
        />
      )}

      {flythroughActive && peaks.length > 0 && (
        <Suspense fallback={null}>
          <CinematicPhotoIntro peaks={peaks} onFinish={finishFlythrough} isManualReplay={flythroughManualReplay} />
        </Suspense>
      )}
    </div>
  );
}
