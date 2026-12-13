import {
  buildPoints,
  emptyProfileBody,
  isSeries,
  mergeProfileBodies,
  parseCoreBatch,
  readBlock,
  readLocations,
} from './aggregateSnapshots';
import {
  API_URL,
  CORE_HOURLY_VARIABLES,
  DAILY_VARIABLES,
  FORECAST_DAYS,
  MAX_ATTEMPTS,
  MODELS,
  OpenMeteoError,
  PROFILE_HOURLY_VARIABLES,
  RATE_LIMIT_RETRY_DELAY_MS,
  REQUEST_DELAY_MS,
  REQUEST_TIMEOUT_MS,
  TIMEZONE,
  type BatchModelResult,
  type LocationPoint,
  type ModelId,
  type PeakRef,
} from './types';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function formatError(error: unknown): string {
  if (error instanceof OpenMeteoError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

export function buildParams(points: LocationPoint[], model: ModelId, hourly: readonly string[]): URLSearchParams {
  return new URLSearchParams({
    latitude: points.map((point) => String(point.peak.latitude)).join(','),
    longitude: points.map((point) => String(point.peak.longitude)).join(','),
    elevation: points.map((point) => String(point.elevation)).join(','),
    models: model,
    timezone: TIMEZONE,
    forecast_days: String(FORECAST_DAYS),
    ...(hourly.length > 0 ? { hourly: hourly.join(',') } : {}),
  });
}

export async function fetchForecast(params: URLSearchParams): Promise<unknown> {
  let lastError: OpenMeteoError = new OpenMeteoError('Open-Meteo request failed', null);
  const url = `${API_URL}?${params.toString()}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let retryDelayMs = REQUEST_DELAY_MS;
    let rateLimited = false;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!response.ok) {
        lastError = new OpenMeteoError(`Open-Meteo HTTP ${response.status}`, response.status);
        if (response.status !== 429 && response.status < 500) break;
        if (response.status === 429) {
          rateLimited = true;
          const retryAfter = response.headers.get('retry-after');
          const retryAfterSeconds = retryAfter === null ? Number.NaN : Number(retryAfter);
          const retryAfterDate = retryAfter === null ? Number.NaN : Date.parse(retryAfter);
          const serverDelayMs = Number.isFinite(retryAfterSeconds)
            ? retryAfterSeconds * 1_000
            : Number.isFinite(retryAfterDate)
              ? Math.max(0, retryAfterDate - Date.now())
              : 0;
          const fallbackDelayMs = RATE_LIMIT_RETRY_DELAY_MS * 2 ** (attempt - 1);
          retryDelayMs = Math.max(REQUEST_DELAY_MS, serverDelayMs, fallbackDelayMs);
          lastError = new OpenMeteoError(
            `Open-Meteo HTTP 429 (retry ${Math.ceil(retryDelayMs / 1_000)}s)`,
            response.status,
          );
        }
      } else {
        return await response.json();
      }
    } catch (error) {
      lastError = new OpenMeteoError(
        error instanceof Error ? `Open-Meteo request error: ${error.message}` : 'Open-Meteo request error',
        null,
      );
    } finally {
      if (attempt < MAX_ATTEMPTS) await sleep(retryDelayMs);
    }

    if (attempt < MAX_ATTEMPTS && !rateLimited) await sleep(1_000 * 2 ** (attempt - 1));
  }

  throw lastError;
}

export async function mapConcurrent<T, R>(items: T[], concurrency: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function fetchProfileBatch(
  points: LocationPoint[],
  model: ModelId,
  variables: readonly string[],
): Promise<{ body: unknown; missing: string[] }> {
  try {
    const body = await fetchForecast(buildParams(points, model, variables));
    const locations = readLocations(body, points.length);
    const missing = variables.filter((variable) => {
      return !locations.some((location) => {
        const hourly = readBlock(location, 'hourly');
        const series = hourly[variable] ?? hourly[`${variable}_${model}`];
        return isSeries(series) && series.some((value) => typeof value === 'number');
      });
    });
    if (missing.length === variables.length && variables.length > 1) {
      const midpoint = Math.ceil(variables.length / 2);
      const left = await fetchProfileBatch(points, model, variables.slice(0, midpoint));
      const right = await fetchProfileBatch(points, model, variables.slice(midpoint));
      return {
        body: mergeProfileBodies(left.body, right.body, points.length),
        missing: [...left.missing, ...right.missing],
      };
    }
    if (missing.length > 0) {
      const recovered = await fetchProfileBatch(points, model, missing);
      return {
        body: mergeProfileBodies(body, recovered.body, points.length),
        missing: recovered.missing,
      };
    }
    return { body, missing };
  } catch (error) {
    if (!(error instanceof OpenMeteoError) || error.status !== 400) throw error;
    if (variables.length === 1) return { body: emptyProfileBody(points.length), missing: [...variables] };
    const midpoint = Math.ceil(variables.length / 2);
    const left = await fetchProfileBatch(points, model, variables.slice(0, midpoint));
    const right = await fetchProfileBatch(points, model, variables.slice(midpoint));
    return {
      body: mergeProfileBodies(left.body, right.body, points.length),
      missing: [...left.missing, ...right.missing],
    };
  }
}

export async function fetchModelBatch(batch: PeakRef[], batchIndex: number, model: ModelId): Promise<BatchModelResult> {
  const points = buildPoints(batch);
  const errors: string[] = [];
  try {
    const coreParams = buildParams(points, model, CORE_HOURLY_VARIABLES);
    coreParams.set('daily', DAILY_VARIABLES.join(','));
    const coreBody = await fetchForecast(coreParams);

    let profileBody: unknown = null;
    try {
      const profile = await fetchProfileBatch(points, model, PROFILE_HOURLY_VARIABLES);
      profileBody = profile.body;
      errors.push(...profile.missing.map((variable) => `${model} batch ${batchIndex + 1} missing profile variable ${variable}`));
    } catch (error) {
      errors.push(`${model} batch ${batchIndex + 1} profile: ${formatError(error)}`);
    }

    const valuesByPeak = profileBody === null
      ? parseCoreBatch(batch, model, coreBody, emptyProfileBody(points.length))
      : parseCoreBatch(batch, model, coreBody, profileBody);
    return { batchIndex, model, valuesByPeak, errors };
  } catch (error) {
    return {
      batchIndex,
      model,
      valuesByPeak: new Map(),
      errors: [`${model} batch ${batchIndex + 1}: ${formatError(error)}`],
    };
  }
}

async function probeVariables(
  points: LocationPoint[],
  model: ModelId,
  variables: readonly string[],
): Promise<string[]> {
  if (variables.length === 0) return [];
  try {
    const locations = readLocations(await fetchForecast(buildParams(points, model, variables)), points.length);
    return variables.filter((variable) => {
      return locations.some((location) => {
        const hourly = readBlock(location, 'hourly');
        const series = hourly[variable] ?? hourly[`${variable}_${model}`];
        return isSeries(series) && series.some((value) => typeof value === 'number');
      });
    });
  } catch (error) {
    if (!(error instanceof OpenMeteoError) || error.status !== 400) throw error;
    if (variables.length === 1) return [];
    const midpoint = Math.ceil(variables.length / 2);
    const left = await probeVariables(points, model, variables.slice(0, midpoint));
    const right = await probeVariables(points, model, variables.slice(midpoint));
    return [...left, ...right];
  }
}

export async function runProbe(): Promise<void> {
  const sample: PeakRef = {
    id: 'probe',
    slug: 'probe',
    latitude: 49.1795,
    longitude: 20.0881,
    peak_elevation_m: 2503,
    valley_elevation_m: 1494,
    valley_lat: null,
    valley_lon: null,
  };
  const points = buildPoints([sample]);
  console.log(`Checking ${points.length} locations per request: multi-coordinate and elevation support.`);
  for (const model of MODELS) {
    const coreParams = buildParams(points, model, CORE_HOURLY_VARIABLES);
    coreParams.set('daily', DAILY_VARIABLES.join(','));
    try {
      const coreLocations = readLocations(await fetchForecast(coreParams), points.length);
      console.log(`${model} core daily keys: ${Object.keys(readBlock(coreLocations[0], 'daily')).join(', ')}`);
    } catch (error) {
      console.error(`${model} core probe failed: ${formatError(error)}`);
    }
    try {
      const profileLocations = readLocations(
        await fetchForecast(buildParams(points, model, PROFILE_HOURLY_VARIABLES)),
        points.length,
      );
      const returned = PROFILE_HOURLY_VARIABLES.filter((variable) => {
        return profileLocations.some((location) => {
          const hourly = readBlock(location, 'hourly');
          const series = hourly[variable] ?? hourly[`${variable}_${model}`];
          return isSeries(series) && series.some((value) => typeof value === 'number');
        });
      });
      const missing = PROFILE_HOURLY_VARIABLES.filter((variable) => !returned.includes(variable));
      console.log(`${model} profile variables returned: ${returned.join(', ') || 'none'}`);
      if (missing.length > 0) {
        console.log(`${model} profile response omitted: ${missing.join(', ')}; checking those variables separately.`);
        const supported = await probeVariables(points, model, missing);
        console.log(`${model} separately available: ${supported.join(', ') || 'none'}`);
      }
    } catch (error) {
      if (error instanceof OpenMeteoError && error.status === 400) {
        const supported = await probeVariables(points, model, [...PROFILE_HOURLY_VARIABLES]);
        console.log(`${model} separately available: ${supported.join(', ') || 'none'}`);
      } else {
        console.error(`${model} profile probe failed: ${formatError(error)}`);
      }
    }
  }
}
