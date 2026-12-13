/**
 * Batched Open-Meteo weather sync for peak and valley locations.
 *
 * Usage:
 *   npm run sync:weather -- --probe
 *   npm run sync:weather -- --dry-run
 *   npm run sync:weather
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database';
import { buildSnapshots, isRecord, retentionCutoffs, splitPeakBatches } from './weather/aggregateSnapshots';
import { fetchModelBatch, formatError, mapConcurrent, runProbe, sleep } from './weather/openMeteoClient';
import {
  BATCH_DELAY_MS,
  MAX_CONCURRENT_REQUESTS,
  MODELS,
  POINTS_PER_BATCH,
  type DayValues,
  type ModelId,
  type PeakRef,
} from './weather/types';

const SEED_FILE = fileURLToPath(new URL('../src/data/peaks-seed.json', import.meta.url));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (check your .env file)`);
  return value;
}

function isPeakRef(value: unknown): value is PeakRef {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.slug === 'string' &&
    typeof value.latitude === 'number' &&
    typeof value.longitude === 'number' &&
    typeof value.peak_elevation_m === 'number' &&
    typeof value.valley_elevation_m === 'number' &&
    (value.valley_lat === null || typeof value.valley_lat === 'number') &&
    (value.valley_lon === null || typeof value.valley_lon === 'number') &&
    ((value.valley_lat === null) === (value.valley_lon === null))
  );
}

async function loadSeedPeaks(): Promise<PeakRef[]> {
  const parsed: unknown = JSON.parse(await readFile(SEED_FILE, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isRecord)) throw new Error('peaks-seed.json must be an array of peak records');
  const peaks = parsed.map((peak) => ({
    id: typeof peak.slug === 'string' ? peak.slug : '',
    slug: peak.slug,
    latitude: peak.latitude,
    longitude: peak.longitude,
    peak_elevation_m: peak.peak_elevation_m,
    valley_elevation_m: peak.valley_elevation_m,
    valley_lat: typeof peak.valley_lat === 'number' ? peak.valley_lat : null,
    valley_lon: typeof peak.valley_lon === 'number' ? peak.valley_lon : null,
  }));
  if (!peaks.every(isPeakRef)) throw new Error('peaks-seed.json contains invalid peak coordinates or elevations');
  return peaks;
}

async function loadDatabase(): Promise<{
  peaks: PeakRef[];
  supabase: ReturnType<typeof createClient<Database>>;
}> {
  const supabase = createClient<Database>(requireEnv('VITE_SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from('peaks')
    .select('id, slug, latitude, longitude, peak_elevation_m, valley_elevation_m, valley_lat, valley_lon')
    .order('slug', { ascending: true });
  if (error) throw new Error(`Loading peaks failed: ${error.message}`);
  if (data.length === 0) throw new Error('Table public.peaks is empty - run "npm run seed:peaks" first.');
  return { peaks: data, supabase };
}

async function finishRun(
  supabase: ReturnType<typeof createClient<Database>>,
  runId: string,
  update: Database['public']['Tables']['sync_runs']['Update'],
): Promise<void> {
  const { error } = await supabase.from('sync_runs').update(update).eq('id', runId);
  if (error) throw new Error(`Updating sync_runs failed: ${error.message}`);
}

async function pruneOldRecords(supabase: ReturnType<typeof createClient<Database>>): Promise<void> {
  const { snapshotDateBefore, syncRunStartedBefore } = retentionCutoffs();
  const [{ error: snapshotError }, { error: runsError }] = await Promise.all([
    supabase.from('weather_snapshots').delete().lt('forecast_date', snapshotDateBefore),
    supabase.from('sync_runs').delete().neq('status', 'running').lt('started_at', syncRunStartedBefore),
  ]);
  if (snapshotError) console.warn(`Retention cleanup warning (weather_snapshots): ${snapshotError.message}`);
  if (runsError) console.warn(`Retention cleanup warning (sync_runs): ${runsError.message}`);
}

async function runSync(dryRun: boolean): Promise<void> {
  const database = dryRun ? null : await loadDatabase();
  const peaks = database?.peaks ?? (await loadSeedPeaks());
  const supabase = database?.supabase ?? null;
  const fetchedAt = new Date().toISOString();
  const batches = splitPeakBatches(peaks);
  console.log(
    `${dryRun ? '[dry-run] ' : ''}Syncing ${peaks.length} peaks in ${batches.length} batches ` +
      `(${POINTS_PER_BATCH} locations maximum, ${MODELS.join(', ')}).`,
  );

  let runId: string | null = null;
  if (supabase) {
    const { data, error } = await supabase
      .from('sync_runs')
      .insert({ status: 'running', peaks_total: peaks.length, peaks_succeeded: 0 })
      .select('id')
      .single();
    if (error) throw new Error(`Creating sync_runs record failed: ${error.message}`);
    runId = data.id;
  }

  const errors: string[] = [];
  const succeeded = new Set<string>();
  try {
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
      const batch = batches[batchIndex];
      const batchResults = await mapConcurrent([...MODELS], MAX_CONCURRENT_REQUESTS, (model) =>
        fetchModelBatch(batch, batchIndex, model),
      );
      const byPeak = new Map<string, Map<ModelId, Map<string, DayValues>>>();
      for (const result of batchResults) {
        errors.push(...result.errors);
        for (const [slug, days] of result.valuesByPeak) {
          const models = byPeak.get(slug) ?? new Map<ModelId, Map<string, DayValues>>();
          models.set(result.model, days);
          byPeak.set(slug, models);
        }
      }

      const snapshots = batch.flatMap((peak) => {
        const peakSnapshots = buildSnapshots(peak, byPeak.get(peak.slug) ?? new Map(), fetchedAt);
        if (peakSnapshots.length > 0) succeeded.add(peak.slug);
        return peakSnapshots;
      });

      if (snapshots.length > 0 && supabase) {
        const { error } = await supabase
          .from('weather_snapshots')
          .upsert(snapshots, { onConflict: 'peak_id,forecast_date' });
        if (error) {
          errors.push(`batch ${batchIndex + 1} database upsert: ${error.message}`);
          for (const peak of batch) succeeded.delete(peak.slug);
        }
      }
      console.log(
        `${dryRun ? 'Computed' : 'Processed'} batch ${batchIndex + 1}/${batches.length}: ` +
          `${snapshots.length} snapshot rows from ${batchResults.filter((result) => result.valuesByPeak.size > 0).length}/${MODELS.length} models.`,
      );
      if (batchIndex < batches.length - 1) await sleep(BATCH_DELAY_MS);
    }

    const failures = peaks.length - succeeded.size;
    if (failures > 0) {
      for (const peak of peaks) {
        if (!succeeded.has(peak.slug)) errors.push(`${peak.slug}: no weather snapshots produced`);
      }
    }
    const status = failures === peaks.length ? 'failed' : failures > 0 || errors.length > 0 ? 'partial' : 'success';
    const errorSummary = errors.length > 0 ? errors.slice(0, 12).join('; ').slice(0, 2000) : null;
    if (runId && supabase) {
      await finishRun(supabase, runId, {
        status,
        peaks_succeeded: succeeded.size,
        finished_at: new Date().toISOString(),
        error_summary: errorSummary,
      });
      if (status !== 'failed') await pruneOldRecords(supabase);
    }

    console.log(
      `\n${dryRun ? 'Computed' : 'Upserted'} snapshots for ${succeeded.size}/${peaks.length} peaks. ` +
        `Sync status: ${status}.`,
    );
    if (errors.length > 0) console.error(`Issues: ${errorSummary}`);
    if (status === 'failed' || (status === 'partial' && !dryRun)) process.exitCode = 1;
  } catch (error) {
    const message = formatError(error);
    if (runId && supabase) {
      await finishRun(supabase, runId, {
        status: 'failed',
        peaks_succeeded: succeeded.size,
        finished_at: new Date().toISOString(),
        error_summary: message.slice(0, 2000),
      });
    }
    throw error;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--probe')) {
    await runProbe();
    return;
  }
  await runSync(args.includes('--dry-run'));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
