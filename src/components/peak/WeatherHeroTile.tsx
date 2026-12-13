import { CloudSun } from 'lucide-react';
import type { PeakRow, WeatherSnapshotRow } from '../../types/database';
import type { IsoDate } from '../../types/domain';
import { formatDayLabel } from '../../services/dateUtils';
import { formatTemperature, formatTempRange, formatWindPair } from '../../services/presentationUtils';
import { windChillC } from '../../services/weatherInsightsService';

export function WeatherHeroTile({ peak, weather }: { peak: PeakRow; weather: WeatherSnapshotRow | null }) {
  const peakTemperature = weather?.temp_peak_day_c ?? null;
  const valleyTemperature = weather?.temp_valley_day_c ?? null;
  const peakWind = weather ? formatWindPair(weather.wind_peak_day_kmh, weather.gust_peak_day_kmh) : null;
  const valleyWind = weather ? formatWindPair(weather.wind_valley_day_kmh, weather.gust_valley_day_kmh) : null;
  const peakFeels = weather ? windChillC(peakTemperature, weather.wind_peak_day_kmh) ?? peakTemperature : null;
  const valleyFeels = weather ? windChillC(valleyTemperature, weather.wind_valley_day_kmh) ?? valleyTemperature : null;
  const mood = weather?.cloud_position === 'above_clouds'
    ? 'above-clouds'
    : (peakTemperature !== null && peakTemperature <= 0)
      ? 'frost'
      : (weather?.wind_peak_day_kmh ?? 0) >= 50
        ? 'windy'
        : 'neutral';

  return (
    <section className={`glass-tile weather-hero weather-mood-${mood}`} aria-label="Porovnanie vrcholu a doliny">
      <div className="tile-heading">
        <div>
          <small>PREDPOVEĎ · {weather ? formatDayLabel(weather.forecast_date as IsoDate) : 'bez dát'}</small>
          <h3>Vrchol vs. dolina</h3>
        </div>
        <CloudSun size={20} aria-hidden="true" />
      </div>
      <div className="weather-columns">
        <div className="weather-column">
          <span className="weather-place">Vrchol <small>{peak.peak_elevation_m} m</small></span>
          <strong className="hero-temp">{formatTemperature(peakTemperature, '–')}</strong>
          <small className="temp-range">{formatTempRange(weather?.temp_peak_min_c ?? null, weather?.temp_peak_max_c ?? null)}</small>
          <dl>
            <div>
              <dt>Pocitovo</dt>
              <dd>{formatTemperature(peakFeels, '–')}</dd>
            </div>
            <div>
              <dt>Vietor / nárazy</dt>
              <dd>{peakWind ?? '–'}</dd>
            </div>
          </dl>
        </div>
        <div className="weather-column">
          <span className="weather-place">Dolina <small>{peak.valley_elevation_m} m</small></span>
          <strong className="hero-temp">{formatTemperature(valleyTemperature, '–')}</strong>
          <small className="temp-range">{formatTempRange(weather?.temp_valley_min_c ?? null, weather?.temp_valley_max_c ?? null)}</small>
          <dl>
            <div>
              <dt>Pocitovo</dt>
              <dd>{formatTemperature(valleyFeels, '–')}</dd>
            </div>
            {valleyWind && (
              <div>
                <dt>Vietor / nárazy</dt>
                <dd>{valleyWind}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>
      <p className="window-caption">Priemer teploty a maximum vetra v turistickom okne 08:00–16:00.</p>
    </section>
  );
}
