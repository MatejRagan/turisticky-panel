import { useCallback, useEffect, useRef } from 'react';
import { Mountain } from 'lucide-react';
import { divIcon, type DivIcon, type Map as LeafletMap } from 'leaflet';
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import type { PeakRow } from '../../types/database';
import type { DecisionStatus } from '../../services/decisionEngine';
import type { PeakMapFeature } from '../../services/mapGeoService';
import {
  extractPeakFunFacts,
  formatTemperature,
  STATUS_COLORS,
  STATUS_SHORT_LABELS,
} from '../../services/presentationUtils';

export type TileProvider = 'mapy' | 'opentopo' | 'freemap';

const MAPY_KEY = import.meta.env.VITE_MAPY_API_KEY;
const TILE_ERROR_FALLBACK_THRESHOLD = 4;
const iconCache = new Map<string, DivIcon>();

function peakIcon(status: DecisionStatus, temperature: number | null | undefined, selected: boolean): DivIcon {
  const label = formatTemperature(temperature);
  const key = `${status}|${label}|${selected ? '1' : '0'}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const glyph = status === 'closed'
    ? '<svg class="peak-pin-lock" viewBox="0 0 16 18" aria-hidden="true"><path d="M4 7V5a4 4 0 1 1 8 0v2M3 7h10v9H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : `<span class="peak-pin-dot" style="background:${STATUS_COLORS[status]}"></span>`;
  const icon = divIcon({
    className: 'peak-pin-icon',
    html: `<span class="peak-pin${selected ? ' is-selected' : ''}">${glyph}<span class="peak-pin-temperature">${label}</span></span>`,
    iconSize: [68, 28],
    iconAnchor: [34, 14],
  });
  if (iconCache.size > 600) iconCache.clear();
  iconCache.set(key, icon);
  return icon;
}

function dotRadius(zoom: number, selected: boolean): number {
  if (selected) return zoom >= 9 ? 8.5 : 7.5;
  if (zoom <= 7) return 4;
  if (zoom <= 9) return 4.8;
  return 5.5;
}

function FitSlovakia({ points }: { points: [number, number][] }) {
  const map = useMap();
  const fittedRef = useRef(false);
  useEffect(() => {
    if (points.length > 0 && !fittedRef.current) {
      fittedRef.current = true;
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
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      map.setView([peak.latitude, peak.longitude], zoom, { animate: false });
      return;
    }
    map.flyTo([peak.latitude, peak.longitude], zoom, { duration: 1.0, easeLinearity: 0.25 });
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

function PeakPreviewCard({
  peak,
  status,
  temperature,
}: {
  peak: PeakRow;
  status: DecisionStatus;
  temperature: number | null | undefined;
}) {
  const fact = extractPeakFunFacts(peak.fun_facts)[0];
  return (
    <div className="map-peak-preview">
      <div className="map-peak-preview-photo">
        {peak.hero_image_url ? (
          <img src={peak.hero_image_url} alt={peak.name} />
        ) : (
          <div className="map-peak-preview-placeholder">
            <Mountain size={26} />
          </div>
        )}
        <span className="map-peak-preview-status">
          <i style={{ backgroundColor: STATUS_COLORS[status] }} />
          {STATUS_SHORT_LABELS[status]}
        </span>
        <span className="map-peak-preview-temp">{formatTemperature(temperature)}</span>
        <span className="map-peak-preview-elev">{peak.peak_elevation_m.toLocaleString('sk-SK')} m</span>
      </div>
      <div className="map-peak-preview-body">
        <span className="map-peak-preview-range">{peak.mountain_range}</span>
        <strong>{peak.name}</strong>
        {fact && <p>{fact.title}</p>}
      </div>
    </div>
  );
}

export function PeakMapCanvas({
  provider,
  onFallbackProvider,
  points,
  selectedPeak,
  hoveredPeakId,
  onHover,
  onSelectPeak,
  zoom,
  onZoom,
  mapRef,
  filteredFeatures,
  peakById,
  temperatures,
  dataReady,
}: {
  provider: TileProvider;
  onFallbackProvider: () => void;
  points: [number, number][];
  selectedPeak: PeakRow | null;
  hoveredPeakId: string | null;
  onHover: (id: string | null) => void;
  onSelectPeak: (peak: PeakRow) => void;
  zoom: number;
  onZoom: (zoom: number) => void;
  mapRef: { current: LeafletMap | null };
  filteredFeatures: PeakMapFeature[];
  peakById: ReadonlyMap<string, PeakRow>;
  temperatures: ReadonlyMap<string, number | null>;
  dataReady: boolean;
}) {
  const tileErrors = useRef(0);
  useEffect(() => {
    tileErrors.current = 0;
  }, [provider]);

  const handleTileError = useCallback(() => {
    tileErrors.current += 1;
    if (tileErrors.current >= TILE_ERROR_FALLBACK_THRESHOLD) {
      onFallbackProvider();
    }
  }, [onFallbackProvider]);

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

  return (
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
        eventHandlers={provider === 'opentopo' ? undefined : { tileerror: handleTileError }}
      />
      <FitSlovakia points={points} />
      <FlyToPeak peak={selectedPeak} />
      <ObserveZoom onZoom={onZoom} />
      <CaptureMap mapRef={mapRef} />
      {filteredFeatures.map((feature) => {
        const peak = peakById.get(feature.properties.id);
        if (!peak) return null;
        const status = feature.properties.decision.status;
        const temperature = dataReady && status !== 'unknown' ? temperatures.get(peak.id) : null;
        const selected = peak.id === selectedPeak?.id || peak.id === hoveredPeakId;
        const tooltip = (
          <Tooltip className="peak-rich-tooltip" direction="top" offset={[0, -10]} opacity={1}>
            <PeakPreviewCard peak={peak} status={status} temperature={temperature} />
          </Tooltip>
        );

        if (zoom >= 11) {
          return (
            <Marker
              key={peak.id}
              position={[peak.latitude, peak.longitude]}
              icon={peakIcon(status, temperature, selected)}
              zIndexOffset={peak.id === selectedPeak?.id ? 1000 : peak.id === hoveredPeakId ? 800 : 0}
              eventHandlers={{
                click: () => onSelectPeak(peak),
                mouseover: () => onHover(peak.id),
                mouseout: () => onHover(null),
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
            radius={dotRadius(zoom, selected)}
            pathOptions={{
              color: 'rgba(255,255,255,.92)',
              weight: selected ? 2 : 1.1,
              fillColor: STATUS_COLORS[status],
              fillOpacity: 0.96,
            }}
            eventHandlers={{
              click: () => onSelectPeak(peak),
              mouseover: () => onHover(peak.id),
              mouseout: () => onHover(null),
            }}
          >
            {tooltip}
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
