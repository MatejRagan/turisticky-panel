import * as mapboxgl from 'mapbox-gl/esm';

export interface IntroPeak {
  readonly name: string;
  readonly elevation: number;
  readonly coordinates: [number, number];
}

interface RouteSample {
  readonly lng: number;
  readonly lat: number;
  readonly elevation: number;
  distance: number;
}

export interface SlovakiaIntroOptions {
  readonly duration?: number;
  readonly lookAhead?: number;
  readonly cameraClearance?: number;
  readonly terrainExaggeration?: number;
  readonly reducedMotion?: boolean;
  readonly onComplete: () => void;
  readonly onPeakChange?: (peak: IntroPeak, index: number) => void;
}

export interface SlovakiaIntroController {
  readonly map: mapboxgl.Map;
  skip: () => void;
  destroy: () => void;
}

const DEFAULTS = { duration: 13_000, lookAhead: 2_500, cameraClearance: 500, terrainExaggeration: 1.5, samplesPerSegment: 32, fadeDuration: 900 };

export const SLOVAKIA_ROUTE: readonly IntroPeak[] = [
  { name: 'Devínska Kobyla', elevation: 514, coordinates: [16.9958, 48.1905] },
  { name: 'Veľká Homoľa', elevation: 709, coordinates: [17.2608, 48.3636] },
  { name: 'Malý Kriváň', elevation: 1671, coordinates: [18.9922, 49.1808] },
  { name: 'Veľký Rozsutec', elevation: 1610, coordinates: [19.0983, 49.2314] },
  { name: 'Chopok', elevation: 2024, coordinates: [19.5931, 48.9436] },
  { name: 'Ďumbier', elevation: 2043, coordinates: [19.6392, 48.9367] },
  { name: 'Kriváň', elevation: 2495, coordinates: [19.9997, 49.1628] },
  { name: 'Rysy', elevation: 2501, coordinates: [20.0881, 49.1794] },
  { name: 'Gerlachovský štít', elevation: 2655, coordinates: [20.134, 49.1642] },
  { name: 'Kráľova hoľa', elevation: 1946, coordinates: [20.1394, 48.8828] },
  { name: 'Vihorlat', elevation: 1076, coordinates: [22.1136, 48.8914] },
  { name: 'Sninský kameň', elevation: 1006, coordinates: [22.1869, 48.9289] },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInCubic = (value: number) => value * value * value;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function distanceBetween(a: [number, number], b: [number, number]): number {
  const radius = 6_371_000;
  const toRadians = Math.PI / 180;
  const lat1 = a[1] * toRadians;
  const lat2 = b[1] * toRadians;
  const dLat = (b[1] - a[1]) * toRadians;
  const dLng = (b[0] - a[0]) * toRadians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(h));
}

export function buildRouteSamples(peaks: readonly IntroPeak[], samplesPerSegment = DEFAULTS.samplesPerSegment): RouteSample[] {
  if (peaks.length < 2) return [];
  const samples: RouteSample[] = [];
  for (let index = 0; index < peaks.length - 1; index += 1) {
    const p0 = peaks[Math.max(0, index - 1)]!;
    const p1 = peaks[index]!;
    const p2 = peaks[index + 1]!;
    const p3 = peaks[Math.min(peaks.length - 1, index + 2)]!;
    for (let sampleIndex = 0; sampleIndex < samplesPerSegment; sampleIndex += 1) {
      const t = sampleIndex / samplesPerSegment;
      samples.push({
        lng: catmullRom(p0.coordinates[0], p1.coordinates[0], p2.coordinates[0], p3.coordinates[0], t),
        lat: catmullRom(p0.coordinates[1], p1.coordinates[1], p2.coordinates[1], p3.coordinates[1], t),
        elevation: catmullRom(p0.elevation, p1.elevation, p2.elevation, p3.elevation, t),
        distance: 0,
      });
    }
  }
  const last = peaks[peaks.length - 1]!;
  samples.push({ lng: last.coordinates[0], lat: last.coordinates[1], elevation: last.elevation, distance: 0 });
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1]!;
    const current = samples[index]!;
    current.distance = previous.distance + distanceBetween([previous.lng, previous.lat], [current.lng, current.lat]);
  }
  return samples;
}

export function sampleRoute(samples: readonly RouteSample[], distance: number): RouteSample {
  const total = samples[samples.length - 1]?.distance ?? 0;
  const target = clamp(distance, 0, total);
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle]!.distance < target) low = middle + 1;
    else high = middle;
  }
  const b = samples[low]!;
  const a = samples[Math.max(0, low - 1)]!;
  const segmentDistance = b.distance - a.distance;
  const t = segmentDistance > 0 ? (target - a.distance) / segmentDistance : 0;
  return { lng: lerp(a.lng, b.lng, t), lat: lerp(a.lat, b.lat, t), elevation: lerp(a.elevation, b.elevation, t), distance: target };
}

export function getPeakIndexAtDistance(peakDistances: readonly number[], distance: number): number {
  let index = 0;
  for (let cursor = 1; cursor < peakDistances.length; cursor += 1) {
    if (distance < peakDistances[cursor]!) break;
    index = cursor;
  }
  return clamp(index, 0, Math.max(0, peakDistances.length - 1));
}

export function createSlovakiaIntro(container: HTMLElement, options: SlovakiaIntroOptions): SlovakiaIntroController | null {
  const token = import.meta.env.VITE_MAPBOX_TOKEN;
  if (!token) return null;

  const config = { ...DEFAULTS, ...options };
  const root = document.createElement('div');
  root.className = 'slovakia-intro';
  const mapElement = document.createElement('div');
  mapElement.className = 'slovakia-intro__map';
  const overlay = document.createElement('div');
  overlay.className = 'slovakia-intro__overlay';
  const peakLabel = document.createElement('div');
  peakLabel.className = 'slovakia-intro__peak';
  const peakName = document.createElement('span');
  peakName.className = 'slovakia-intro__peak-name';
  const peakElevation = document.createElement('span');
  peakElevation.className = 'slovakia-intro__peak-elevation';
  peakLabel.append(peakName, peakElevation);
  const progress = document.createElement('div');
  progress.className = 'slovakia-intro__progress';
  const progressBar = document.createElement('div');
  progressBar.className = 'slovakia-intro__progress-bar';
  progress.append(progressBar);
  const skipButton = document.createElement('button');
  skipButton.className = 'slovakia-intro__skip';
  skipButton.type = 'button';
  skipButton.textContent = 'Preskočiť';
  skipButton.setAttribute('aria-label', 'Preskočiť úvodný prelet');
  overlay.append(peakLabel, progress, skipButton);
  root.append(mapElement, overlay);
  container.append(root);

  mapboxgl.setAccessToken(token);
  const map = new mapboxgl.Map({
    container: mapElement,
    style: 'mapbox://styles/mapbox/satellite-streets-v12',
    center: SLOVAKIA_ROUTE[0]!.coordinates,
    zoom: 8,
    pitch: 78,
    bearing: 35,
    minPitch: 0,
    maxPitch: 85,
    attributionControl: true,
    interactive: false,
    renderWorldCopies: false,
    antialias: true,
    fadeDuration: 0,
  });

  const samples = buildRouteSamples(SLOVAKIA_ROUTE);
  const totalDistance = samples[samples.length - 1]!.distance;
  const peakDistances = SLOVAKIA_ROUTE.map((_, index) => samples[Math.min(index * DEFAULTS.samplesPerSegment, samples.length - 1)]!.distance);
  let frameId = 0;
  let startTime = 0;
  let lastPeakIndex = -1;
  let completed = false;
  let destroyed = false;
  let started = false;
  let finishTimeout: number | null = null;
  let startupTimeout = 0;
  let reducedMotionTimeout = 0;

  function finish(mode: 'complete' | 'skip'): void {
    if (completed || destroyed) return;
    completed = true;
    cancelAnimationFrame(frameId);
    window.clearTimeout(startupTimeout);
    window.clearTimeout(reducedMotionTimeout);
    window.removeEventListener('keydown', onKeyDown);
    skipButton.removeEventListener('click', onSkip);
    map.off('error', onMapError);
    root.classList.add(mode === 'skip' ? 'is-skipping' : 'is-finishing');
    const delay = mode === 'skip' ? 260 : (config.reducedMotion ? 1_200 : config.fadeDuration);
    finishTimeout = window.setTimeout(() => {
      if (destroyed) return;
      destroyed = true;
      map.remove();
      root.remove();
      options.onComplete();
    }, delay);
  }

  function setCamera(position: RouteSample, lookAt: RouteSample, altitudeOffset: number): void {
    const camera = map.getFreeCameraOptions();
    camera.position = mapboxgl.MercatorCoordinate.fromLngLat([position.lng, position.lat], Math.max(50, position.elevation + altitudeOffset));
    camera.lookAtPoint([lookAt.lng, lookAt.lat]);
    map.setFreeCameraOptions(camera);
  }

  function animate(timestamp: number): void {
    if (completed || destroyed) return;
    if (!startTime) startTime = timestamp;
    const progressValue = clamp((timestamp - startTime) / config.duration, 0, 1);
    const flightEnd = 0.9;
    if (progressValue < flightEnd) {
      const traveledDistance = totalDistance * (progressValue / flightEnd);
      const current = sampleRoute(samples, traveledDistance);
      const target = sampleRoute(samples, Math.min(totalDistance, traveledDistance + config.lookAhead));
      const altitudeWave = Math.sin(progressValue * Math.PI * 24) * 25;
      setCamera(current, target, config.cameraClearance + altitudeWave);
    } else {
      const ascent = easeInCubic((progressValue - flightEnd) / (1 - flightEnd));
      const summit = SLOVAKIA_ROUTE[SLOVAKIA_ROUTE.length - 1]!;
      const finalPosition: RouteSample = { lng: summit.coordinates[0], lat: summit.coordinates[1], elevation: summit.elevation, distance: totalDistance };
      const finalTarget: RouteSample = { ...finalPosition, lng: finalPosition.lng + 0.045, lat: finalPosition.lat + 0.015 };
      setCamera(finalPosition, finalTarget, lerp(config.cameraClearance, 6_500, ascent));
    }

    const labelDistance = totalDistance * Math.min(progressValue / flightEnd, 1);
    const peakIndex = getPeakIndexAtDistance(peakDistances, labelDistance);
    if (peakIndex !== lastPeakIndex) {
      lastPeakIndex = peakIndex;
      const peak = SLOVAKIA_ROUTE[peakIndex]!;
      peakLabel.classList.add('is-changing');
      peakName.textContent = peak.name;
      peakElevation.textContent = `· ${peak.elevation.toLocaleString('sk-SK')} m`;
      window.requestAnimationFrame(() => peakLabel.classList.remove('is-changing'));
      options.onPeakChange?.(peak, peakIndex);
    }
    progressBar.style.width = `${progressValue * 100}%`;
    if (progressValue >= 1) { finish('complete'); return; }
    frameId = requestAnimationFrame(animate);
  }

  function startAnimation(): void {
    if (started || completed || destroyed) return;
    started = true;
    window.clearTimeout(startupTimeout);
    root.classList.add('is-ready');
    if (config.reducedMotion) {
      reducedMotionTimeout = window.setTimeout(() => finish('complete'), 1_800);
      return;
    }
    frameId = requestAnimationFrame(animate);
  }

  function onSkip(): void { finish('skip'); }
  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') { event.preventDefault(); finish('skip'); }
  }
  function onMapError(event: mapboxgl.ErrorEvent): void {
    const status = (event.error as Error & { status?: number }).status;
    if (status === 401 || status === 403) finish('skip');
  }

  skipButton.addEventListener('click', onSkip);
  window.addEventListener('keydown', onKeyDown);
  map.on('error', onMapError);
  map.once('style.load', () => {
    if (destroyed || completed) return;
    map.addSource('mapbox-dem', { type: 'raster-dem', url: 'mapbox://mapbox.mapbox-terrain-dem-v1', tileSize: 512, maxzoom: 14 });
    map.setTerrain({ source: 'mapbox-dem', exaggeration: config.terrainExaggeration });
    map.setFog({ range: [-1, 2], color: '#eaf4f5', 'high-color': '#9cc9df', 'space-color': '#d9eff7', 'horizon-blend': 0.25, 'star-intensity': 0 });
    map.once('idle', startAnimation);
  });
  startupTimeout = window.setTimeout(() => finish('skip'), 15_000);

  return {
    map,
    skip: onSkip,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      completed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(startupTimeout);
      window.clearTimeout(reducedMotionTimeout);
      if (finishTimeout !== null) window.clearTimeout(finishTimeout);
      window.removeEventListener('keydown', onKeyDown);
      skipButton.removeEventListener('click', onSkip);
      map.off('error', onMapError);
      map.remove();
      root.remove();
    },
  };
}
