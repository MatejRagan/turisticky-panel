import { supabase } from './supabaseClient';
import type { PhotoReportInsert, PhotoReportRow } from '../types/database';
import { compressPhoto, readPhotoMetadata } from './imageUploadService';
import { TtlCache } from './ttlCache';

const PHOTO_SUMMARY_TTL_MS = 2 * 60 * 1_000;
const recentSummariesCache = new TtlCache<number, PhotoReportSummary[]>(PHOTO_SUMMARY_TTL_MS);

export function invalidatePhotoSummaryCache(): void {
  recentSummariesCache.clear();
}

/**
 * Data access for terrain photo reports.
 * RLS only exposes approved reports and only allows inserts with
 * is_approved = true, so this service never sets it to false.
 * Uploading the image file to the "terrain-photos" bucket is handled
 * separately (Phase 4); here we only work with the table rows.
 */

const DEFAULT_LIMIT = 50;

/** Approved reports for one peak, newest photo first. */
export async function getPhotoReportsForPeak(
  peakId: string,
  limit: number = DEFAULT_LIMIT,
): Promise<PhotoReportRow[]> {
  const { data, error } = await supabase
    .from('photo_reports')
    .select('*')
    .eq('peak_id', peakId)
    .eq('is_approved', true)
    .order('taken_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`photoReportsService.getPhotoReportsForPeak failed: ${error.message}`);
  }
  return data;
}

/** Input for a new report; is_approved is fixed by the service. */
export type NewPhotoReport = Omit<PhotoReportInsert, 'id' | 'is_approved' | 'created_at'>;

export type PhotoReportSummary = Pick<PhotoReportRow, 'peak_id' | 'taken_at' | 'taken_at_exact'>;

/** Exact count of visible approved reports for a peak. */
export async function getPhotoReportCount(peakId: string): Promise<number> {
  const { count, error } = await supabase
    .from('photo_reports')
    .select('id', { count: 'exact', head: true })
    .eq('peak_id', peakId)
    .eq('is_approved', true);
  if (error) throw new Error(`photoReportsService.getPhotoReportCount failed: ${error.message}`);
  return count ?? 0;
}

/** Small, recent-first photo projection used to color map markers. */
export async function getRecentPhotoSummaries(limit = 1000): Promise<PhotoReportSummary[]> {
  return recentSummariesCache.getOrLoad(limit, async () => {
    const { data, error } = await supabase
      .from('latest_peak_photos')
      .select('peak_id, taken_at, taken_at_exact')
      .order('taken_at', { ascending: false })
      .limit(limit);

    if (error?.code === 'PGRST205' || error?.code === '42P01') {
      const fallback = await supabase
        .from('photo_reports')
        .select('peak_id, taken_at, taken_at_exact')
        .eq('is_approved', true)
        .order('taken_at', { ascending: false })
        .limit(limit);
      if (fallback.error) {
        throw new Error(`photoReportsService.getRecentPhotoSummaries failed: ${fallback.error.message}`);
      }
      return fallback.data;
    }
    if (error) {
      throw new Error(`photoReportsService.getRecentPhotoSummaries failed: ${error.message}`);
    }
    return data;
  });
}

/** Creates a new report row and returns the stored row. */
export async function createPhotoReport(report: NewPhotoReport): Promise<PhotoReportRow> {
  const { data, error } = await supabase
    .from('photo_reports')
    .insert({ ...report, is_approved: true })
    .select('*')
    .single();

  if (error) {
    throw new Error(`photoReportsService.createPhotoReport failed: ${error.message}`);
  }
  return data;
}

export type TerrainPhotoInput = Omit<NewPhotoReport, 'image_path' | 'image_url' | 'taken_at' | 'taken_at_exact' | 'exif_lat' | 'exif_lon'> & {
  file: File;
  takenAtFallback: string;
};

/** Compresses, uploads and records a public terrain photo report. */
export async function uploadTerrainPhoto(input: TerrainPhotoInput): Promise<PhotoReportRow> {
  const [file, metadata] = await Promise.all([
    compressPhoto(input.file),
    readPhotoMetadata(input.file),
  ]);
  const fileExtension = file.type === 'image/webp' ? 'webp' : 'jpg';
  const imagePath = `${input.peak_id}/${crypto.randomUUID()}.${fileExtension}`;
  const { error: uploadError } = await supabase.storage
    .from('terrain-photos')
    .upload(imagePath, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    throw new Error(`Fotografiu sa nepodarilo nahrať: ${uploadError.message}`);
  }

  const { data: publicUrl } = supabase.storage.from('terrain-photos').getPublicUrl(imagePath);
  const created = await createPhotoReport({
    peak_id: input.peak_id,
    image_path: imagePath,
    image_url: publicUrl.publicUrl,
    taken_at: metadata.takenAt ?? input.takenAtFallback,
    taken_at_exact: metadata.takenAtExact,
    exif_lat: metadata.latitude,
    exif_lon: metadata.longitude,
    surface_condition: input.surface_condition,
    recommended_gear: input.recommended_gear,
    note: input.note,
    author_name: input.author_name,
  });
  invalidatePhotoSummaryCache();
  return created;
}
