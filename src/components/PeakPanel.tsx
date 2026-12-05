import { useCallback } from 'react';
import type { PeakRow, WeatherSnapshotRow } from '../types/database';
import type { IsoDate } from '../types/domain';
import { useAsync } from '../hooks/useAsync';
import { formatDayLabel, formatLocalTime, toLocalIsoDate } from '../services/dateUtils';
import { evaluateClosure } from '../services/closureService';
import { calculateLatestStart } from '../services/latestStartService';
import { getWeatherRange } from '../services/weatherService';
import { agreementLabel, windChillC } from '../services/weatherInsightsService';
import { PhotoReportsSection } from './PhotoReportsSection';
import { WebcamsSection } from './WebcamsSection';
import { ModelDetailTable } from './ModelDetailTable';
import { parseModelDetails } from '../services/modelDetailService';
import type { PeakDecision } from '../services/decisionEngine';

const STATUS_LABELS: Record<PeakDecision['status'], string> = {
  green: 'Vhodné podmienky', orange: 'Zvýšená opatrnosť', red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník', unknown: 'Chýbajúce alebo staré údaje',
};
const CLOUD_LABELS: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, string> = {
  clear: 'Jasno', above_clouds: 'Nad oblakmi', in_clouds: 'V oblačnosti',
  below_clouds: 'Pod oblačnosťou', uncertain: 'Neistá poloha oblačnosti',
};

function addDays(date: IsoDate, count: number): IsoDate {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + count);
  return toLocalIsoDate(value) as IsoDate;
}

function temperature(value: number | null): string {
  return value === null ? '–' : `${value.toLocaleString('sk-SK', { maximumFractionDigits: 1 })}°`;
}

function wind(value: number | null, gust: number | null): string {
  if (value === null && gust === null) return '–';
  return `${value === null ? '–' : Math.round(value)} / ${gust === null ? '–' : Math.round(gust)} km/h`;
}

function InversionProfile({ weather }: { weather: WeatherSnapshotRow | null }) {
  const position = weather?.cloud_position ?? 'uncertain';
  const cloudY: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, number> = {
    clear: 128, above_clouds: 91, in_clouds: 55, below_clouds: 22, uncertain: 68,
  };
  const y = cloudY[position];
  return (
    <div className="inversion-widget glass-tile">
      <div className="tile-heading"><div><small>ATMOSFÉRA</small><h3>Inverzia a oblačnosť</h3></div><strong>{weather?.inversion_confidence == null ? 'Istota –' : `Istota ${weather.inversion_confidence}%`}</strong></div>
      <svg className="inversion-profile" viewBox="0 0 320 150" role="img" aria-label={`${CLOUD_LABELS[position]}; ${weather?.temp_inversion === null || weather?.temp_inversion === undefined ? 'teplotná inverzia neurčená' : weather.temp_inversion ? 'teplotná inverzia pravdepodobná' : 'bez potvrdenej teplotnej inverzie'}`}>
        <defs><linearGradient id="mountain-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--mountain-highlight)"/><stop offset="1" stopColor="var(--mountain-fill)"/></linearGradient></defs>
        <path d="M0 130 62 91 103 108 164 30 220 96 258 72 320 119V150H0Z" fill="url(#mountain-fill)" />
        <path d={`M0 ${y} C45 ${y - 11} 73 ${y + 10} 112 ${y} S184 ${y - 10} 222 ${y} S281 ${y + 9} 320 ${y - 2} V${Math.min(147, y + 16)} C281 ${y + 25} 260 ${y + 12} 222 ${y + 16} S151 ${y + 24} 112 ${y + 16} S42 ${y + 9} 0 ${y + 18}Z`} fill="var(--cloud-band)" opacity="0.8" />
        <circle cx="164" cy="30" r="5" fill="var(--accent)" stroke="var(--surface-solid)" strokeWidth="3" />
        <path d={weather?.temp_inversion ? 'M180 104 C210 80 239 82 266 59' : 'M180 88 C210 91 239 96 266 104'} fill="none" stroke="var(--info)" strokeWidth="2.5" strokeDasharray={weather?.temp_inversion === null ? '4 4' : undefined} />
        <text x="169" y="23" className="profile-label">VRCHOL</text><text x="8" y="145" className="profile-label">DOLINA</text>
      </svg>
      <div className="profile-caption"><span>{CLOUD_LABELS[position]}</span><span>{weather?.temp_inversion == null ? 'Inverzia neurčená' : weather.temp_inversion ? 'Teplotná inverzia pravdepodobná' : 'Bez potvrdenej inverzie'}</span></div>
    </div>
  );
}

function WeatherHero({ peak, weather }: { peak: PeakRow; weather: WeatherSnapshotRow | null }) {
  const peakFeels = weather ? windChillC(weather.temp_peak_min_c, weather.wind_speed_max_kmh) : null;
  const valleyFeels = weather ? windChillC(weather.temp_valley_min_c, null) : null;
  return (
    <section className="weather-hero glass-tile" aria-label="Porovnanie vrcholu a doliny">
      <div className="tile-heading"><div><small>PREDPOVEĎ · {weather ? formatDayLabel(weather.forecast_date as IsoDate) : 'bez dát'}</small><h3>Vrchol vs. dolina</h3></div><span className="weather-source">Open-Meteo</span></div>
      <div className="weather-columns">
        <div className="weather-column"><span className="weather-place">Vrchol <small>{peak.peak_elevation_m} m</small></span><strong className="hero-temp">{temperature(weather?.temp_peak_min_c ?? null)}</strong><dl><div><dt>Pocitovo</dt><dd>{temperature(peakFeels)}</dd></div><div><dt>Vietor</dt><dd>{wind(weather?.wind_speed_max_kmh ?? null, weather?.wind_gust_max_kmh ?? null)}</dd></div></dl></div>
        <div className="weather-column"><span className="weather-place">Dolina <small>{peak.valley_elevation_m} m</small></span><strong className="hero-temp">{temperature(weather?.temp_valley_min_c ?? null)}</strong><dl><div><dt>Pocitovo</dt><dd>{temperature(valleyFeels)}</dd></div><div><dt>Vietor</dt><dd>Nie je dostupný</dd></div></dl></div>
      </div>
      {weather && <small className="weather-updated">Aktualizované {new Date(weather.fetched_at).toLocaleString('sk-SK')}</small>}
    </section>
  );
}

export function PeakPanel({ peak, date, decision, onPhotoUploaded }: {
  peak: PeakRow; date: IsoDate; decision?: PeakDecision; onPhotoUploaded?: () => void;
}) {
  const from = date;
  const to = addDays(date, 6);
  const load = useCallback(() => getWeatherRange(peak.id, from, to), [peak.id, from, to]);
  const { state, reload } = useAsync(load);
  const weatherRows = state.status === 'ready' ? state.data : [];
  const weather = weatherRows.find((row) => row.forecast_date === date) ?? null;
  const closure = evaluateClosure(date, peak.seasonal_closure_start, peak.seasonal_closure_end);
  const latestStart = calculateLatestStart({ date, latitude: peak.latitude, longitude: peak.longitude, ascentMinutes: peak.ascent_minutes, descentMinutes: peak.descent_minutes });
  const gear = decision?.recommendedGear ?? [];

  return (
    <article className="peak-detail" aria-labelledby="peak-heading">
      <header className="peak-detail-header">
        <div className="peak-detail-title"><small>{peak.mountain_range} <span className="peak-detail-date">· {formatDayLabel(date)}</span></small><h2 id="peak-heading">{peak.name}</h2><p>{peak.peak_elevation_m.toLocaleString('sk-SK')} m n. m. <span>·</span> {peak.region ?? peak.mountain_range}</p></div>
        {decision && <span className={`decision-badge decision-${decision.status}`}><i />{STATUS_LABELS[decision.status]}</span>}
        {decision && <p className="decision-verdict">{decision.reasons[0] ?? STATUS_LABELS[decision.status]}</p>}
      </header>
      {(closure.status === 'closed' || peak.temporary_closure_note) && <div className="closure-banner" role="alert"><strong>Chodník je uzavretý</strong><span>{peak.temporary_closure_note ?? peak.seasonal_closure_note ?? `Sezónna uzávera ${closure.status === 'closed' ? `${closure.closedFrom} – ${closure.closedUntil}` : ''}`}</span></div>}

      {state.status === 'loading' && <p className="widget-message" role="status">Načítavam horskú predpoveď…</p>}
      {state.status === 'error' && <p className="widget-message" role="alert">Počasie sa nepodarilo načítať. <button type="button" onClick={reload}>Skúsiť znova</button></p>}
      {state.status === 'ready' && weatherRows.length === 0 && <p className="widget-message">Pre toto obdobie zatiaľ nemáme predpoveď.</p>}
      <WeatherHero peak={peak} weather={weather} />
      <InversionProfile weather={weather} />

      <div className="detail-widget-grid">
        <section className="glass-tile start-widget"><small>DENNÉ SVETLO</small><h3>Najneskorší bezpečný štart</h3><strong className="start-time">{formatLocalTime(latestStart.latestStart)}</strong><p>{latestStart.status === 'ok' ? 'Odporúčaný najneskorší odchod, aby túra vyšla do tmy s rezervou.' : 'Na túru by bolo potrebné vyraziť pred východom slnka.'}</p><small>Východ {formatLocalTime(latestStart.sunrise)} · Západ {formatLocalTime(latestStart.sunset)}</small></section>
        <section className="glass-tile gear-widget"><small>ODPORÚČANIE</small><h3>Výbava na túru</h3>{gear.length ? <div className="gear-tags">{gear.map((item) => <span className="gear-tag" key={item}>{item}</span>)}</div> : <p>Výbava sa doplní podľa aktuálnych podmienok.</p>}</section>
        <section className="glass-tile agreement-widget"><small>ISTOTA PREDPOVEDE</small><h3>Zhoda modelov</h3><strong>{weather?.model_agreement_index == null ? '–' : `${weather.model_agreement_index}%`}</strong><p>{agreementLabel(weather?.model_agreement_index ?? null)}</p><small>{weather?.source_models.length ? weather.source_models.join(' · ') : 'Zdrojové modely neznáme'}</small></section>
      </div>

      <section className="forecast-widget glass-tile" aria-labelledby="forecast-heading"><div className="tile-heading"><div><small>VÝHĽAD</small><h3 id="forecast-heading">7-dňová predpoveď</h3></div></div>{weatherRows.length ? <div className="forecast-strip">{weatherRows.map((row) => <div className="forecast-day" key={row.forecast_date}><strong>{formatDayLabel(row.forecast_date as IsoDate)}</strong><b>{temperature(row.temp_peak_min_c)}</b><span>vietor {row.wind_speed_max_kmh == null ? '–' : `${Math.round(row.wind_speed_max_kmh)} km/h`}</span><small>zhoda {row.model_agreement_index == null ? '–' : `${row.model_agreement_index}%`}</small></div>)}</div> : <p>7-dňový výhľad nie je dostupný.</p>}</section>

      {weather && <details className="model-details glass-tile"><summary>Detail meteorologických modelov</summary><ModelDetailTable models={parseModelDetails(weather.raw_payload)} /></details>}
      <PhotoReportsSection peak={peak} onUploaded={onPhotoUploaded} />
      <WebcamsSection peakId={peak.id} />
    </article>
  );
}
