import { supabase } from './supabaseClient';
import type { WebcamRow } from '../types/database';

/** Active webcams for one peak, sorted by name. */
export async function getWebcamsForPeak(peakId: string): Promise<WebcamRow[]> {
  const { data, error } = await supabase
    .from('webcams')
    .select('*')
    .eq('peak_id', peakId)
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (error) {
    throw new Error(`webcamsService.getWebcamsForPeak failed: ${error.message}`);
  }
  return data;
}
