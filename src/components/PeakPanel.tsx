import { useCallback, useState, type CSSProperties } from 'react';
import { Backpack, ChevronDown, CircleHelp, Cloud, CloudSun, Compass, ExternalLink, Images, MapPinned, Mountain, Snowflake, Sunrise, Sunset, Thermometer, Wind } from 'lucide-react';
import type { PeakRow, WeatherSnapshotRow } from '../types/database';
import type { DarknessLimit, IsoDate } from '../types/domain';
import { useAsync } from '../hooks/useAsync';
import { formatDayLabel, formatLocalTime, toLocalIsoDate } from '../services/dateUtils';
import { evaluateClosure } from '../services/closureService';
import { calculateLatestStart } from '../services/latestStartService';
import { getPhotoReportCount } from '../services/photoReportsService';
import { getWeatherRange } from '../services/weatherService';
import { agreementLabel, recommendGear, windChillC } from '../services/weatherInsightsService';
import { PhotoReportsSection } from './PhotoReportsSection';
import { ModelDetailTable } from './ModelDetailTable';
import { parseModelDetails } from '../services/modelDetailService';
import type { PeakDecision } from '../services/decisionEngine';

const STATUS_LABELS: Record<PeakDecision['status'], string> = {
  green: 'Vhodné podmienky', orange: 'Zvýšená opatrnosť', red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník', unknown: 'Chýbajúce alebo staré údaje',
};
const CLOUD_SUMMARIES: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, string> = {
  clear: 'Jasná obloha – dobrá šanca na výhľady',
  above_clouds: 'Vrchol nad oblakmi – šanca na slnko a výhľady',
  in_clouds: 'Vrchol v hmle alebo oblačnosti',
  below_clouds: 'Oblačnosť je nad vrcholom',
  uncertain: 'Nejednoznačná oblačnosť – modely sa nezhodujú',
};
const TERRAIN_LABELS = { forest: 'Lesný vrch', ridge: 'Hrebeň', alpine: 'Vysokohorský terén' } as const;
type TabId = 'conditions' | 'route' | 'terrain';

function addDays(date: IsoDate, count: number): IsoDate {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + count);
  return toLocalIsoDate(value) as IsoDate;
}
function temperature(value: number | null): string { return value === null ? '–' : `${value.toLocaleString('sk-SK', { maximumFractionDigits: 1 })}°`; }
function wind(value: number | null, gust: number | null): string | null {
  if (value === null && gust === null) return null;
  return `${value === null ? '–' : Math.round(value)} / ${gust === null ? '–' : Math.round(gust)} km/h`;
}
function range(min: number | null, max: number | null): string {
  return `${min === null ? '–' : Math.round(min)}° / ${max === null ? '–' : Math.round(max)}°`;
}
function factsFrom(value: PeakRow['fun_facts']): { title: string; text: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((fact) => {
    if (typeof fact !== 'object' || fact === null || Array.isArray(fact)) return [];
    const title = fact.title;
    const text = fact.text;
    return typeof title === 'string' && typeof text === 'string' ? [{ title, text }] : [];
  }).slice(0, 5);
}
function timePosition(value: Date): number { return (value.getHours() * 60 + value.getMinutes()) / 1440 * 100; }

function PlaceholderMountain() {
  return <div className="hero-placeholder" aria-hidden="true"><svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="alpine-sky" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#7c9f9b"/><stop offset=".55" stopColor="#536f6d"/><stop offset="1" stopColor="#273c3c"/></linearGradient><linearGradient id="alpine-ridge" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#dce4d9"/><stop offset="1" stopColor="#62786d"/></linearGradient></defs><rect width="1200" height="520" fill="url(#alpine-sky)"/><circle cx="930" cy="116" r="58" fill="#f2dfb5" opacity=".8"/><path d="M0 400 230 180l110 128 210-236 235 286 160-183 255 245v100H0Z" fill="url(#alpine-ridge)"/><path d="m0 437 275-177 180 153 240-188 220 205 136-110 149 120v80H0Z" fill="#243b35" opacity=".8"/></svg></div>;
}

function InversionProfile({ weather }: { weather: WeatherSnapshotRow | null }) {
  const position = weather?.cloud_position ?? 'uncertain';
  const uncertain = position === 'uncertain';
  const cloudY: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, number> = { clear: 128, above_clouds: 91, in_clouds: 55, below_clouds: 22, uncertain: 68 };
  const y = cloudY[position];
  return <section className="glass-tile inversion-widget">
    <div className="tile-heading"><div><small>ATMOSFÉRA</small><h3>Inverzia a oblačnosť</h3></div><details className="help-popover"><summary aria-label="Čo je teplotná inverzia?"><CircleHelp size={18}/></summary><p>Pri inverzii je vo vyššej vrstve vzduch teplejší než pod ním, preto sa hmla môže držať v dolinách. Porovnávame teploty vo výškových hladinách 925, 850 a 700 hPa s oblačnosťou a vlhkosťou modelov.</p></details></div>
    <svg className={`inversion-profile${uncertain ? ' is-uncertain' : ''}`} viewBox="0 0 320 150" role="img" aria-label={`${CLOUD_SUMMARIES[position]}; ${weather?.temp_inversion == null ? 'teplotná inverzia neurčená' : weather.temp_inversion ? 'teplotná inverzia pravdepodobná' : 'bez potvrdenej teplotnej inverzie'}`}>
      <defs><linearGradient id="mountain-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--mountain-highlight)"/><stop offset="1" stopColor="var(--mountain-fill)"/></linearGradient></defs>
      <path d="M0 130 62 91 103 108 164 30 220 96 258 72 320 119V150H0Z" fill="url(#mountain-fill)" />
      {!uncertain && <path d={`M0 ${y} C45 ${y - 11} 73 ${y + 10} 112 ${y} S184 ${y - 10} 222 ${y} S281 ${y + 9} 320 ${y - 2} V${Math.min(147, y + 16)} C281 ${y + 25} 260 ${y + 12} 222 ${y + 16} S151 ${y + 24} 112 ${y + 16} S42 ${y + 9} 0 ${y + 18}Z`} fill="var(--cloud-band)" opacity="0.8" />}
      {uncertain && <path d="M12 67 C69 48 93 86 143 66 S225 48 308 71" fill="none" stroke="var(--muted)" strokeWidth="11" strokeDasharray="3 12" strokeLinecap="round" opacity=".65"/>}
      <circle cx="164" cy="30" r="5" fill="var(--accent)" stroke="var(--surface-solid)" strokeWidth="3" />
      <text x="169" y="23" className="profile-label">VRCHOL</text><text x="8" y="145" className="profile-label">DOLINA</text>
    </svg>
    <div className="profile-caption"><strong>{CLOUD_SUMMARIES[position]}</strong><span>{uncertain ? 'Poloha oblačnosti nie je istá' : weather?.temp_inversion ? 'Pravdepodobná teplotná inverzia' : 'Bez potvrdenej teplotnej inverzie'}</span></div>
  </section>;
}

function WeatherHero({ peak, weather }: { peak: PeakRow; weather: WeatherSnapshotRow | null }) {
  const peakTemperature = weather?.temp_peak_day_c ?? null;
  const valleyTemperature = weather?.temp_valley_day_c ?? null;
  const peakWind = weather ? wind(weather.wind_peak_day_kmh, weather.gust_peak_day_kmh) : null;
  const valleyWind = weather ? wind(weather.wind_valley_day_kmh, weather.gust_valley_day_kmh) : null;
  const peakFeels = weather ? windChillC(peakTemperature, weather.wind_peak_day_kmh) ?? peakTemperature : null;
  const valleyFeels = weather ? windChillC(valleyTemperature, weather.wind_valley_day_kmh) ?? valleyTemperature : null;
  const mood = weather?.cloud_position === 'above_clouds' ? 'above-clouds' : (peakTemperature !== null && peakTemperature <= 0) ? 'frost' : (weather?.wind_peak_day_kmh ?? 0) >= 50 ? 'windy' : 'neutral';
  return <section className={`glass-tile weather-hero weather-mood-${mood}`} aria-label="Porovnanie vrcholu a doliny">
    <div className="tile-heading"><div><small>PREDPOVEĎ · {weather ? formatDayLabel(weather.forecast_date as IsoDate) : 'bez dát'}</small><h3>Vrchol vs. dolina</h3></div><CloudSun size={20} aria-hidden="true"/></div>
    <div className="weather-columns">
      <div className="weather-column"><span className="weather-place">Vrchol <small>{peak.peak_elevation_m} m</small></span><strong className="hero-temp">{temperature(peakTemperature)}</strong><small className="temp-range">{range(weather?.temp_peak_min_c ?? null, weather?.temp_peak_max_c ?? null)}</small><dl><div><dt>Pocitovo</dt><dd>{temperature(peakFeels)}</dd></div><div><dt>Vietor / nárazy</dt><dd>{peakWind ?? '–'}</dd></div></dl></div>
      <div className="weather-column"><span className="weather-place">Dolina <small>{peak.valley_elevation_m} m</small></span><strong className="hero-temp">{temperature(valleyTemperature)}</strong><small className="temp-range">{range(weather?.temp_valley_min_c ?? null, weather?.temp_valley_max_c ?? null)}</small><dl><div><dt>Pocitovo</dt><dd>{temperature(valleyFeels)}</dd></div>{valleyWind && <div><dt>Vietor / nárazy</dt><dd>{valleyWind}</dd></div>}</dl></div>
    </div>
    <p className="window-caption">Priemer teploty a maximum vetra v turistickom okne 08:00–16:00.</p>
  </section>;
}

function daylightWidth(start: Date, end: Date): number { return Math.max(0, timePosition(end) - timePosition(start)); }

export function PeakPanel({ peak, date, decision, onPhotoUploaded, onBack, onSelectDate, initialTab = 'conditions' }: {
  peak: PeakRow; date: IsoDate; decision?: PeakDecision; onPhotoUploaded?: () => void;
  onBack: () => void; onSelectDate: (date: IsoDate) => void; initialTab?: TabId;
}) {
  const from = date;
  const to = addDays(date, 6);
  const load = useCallback(() => getWeatherRange(peak.id, from, to), [peak.id, from, to]);
  const { state, reload } = useAsync(load);
  const photoCountLoad = useCallback(() => getPhotoReportCount(peak.id), [peak.id]);
  const photoCountState = useAsync(photoCountLoad);
  const weatherRows = state.status === 'ready' ? state.data : [];
  const weather = weatherRows.find((row) => row.forecast_date === date) ?? null;
  const closure = evaluateClosure(date, peak.seasonal_closure_start, peak.seasonal_closure_end);
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [safetyReserve, setSafetyReserve] = useState(60);
  const [valleyReserve, setValleyReserve] = useState(30);
  const [darknessLimit, setDarknessLimit] = useState<DarknessLimit>('sunset');
  const latestStart = calculateLatestStart({ date, latitude: peak.latitude, longitude: peak.longitude, ascentMinutes: peak.ascent_minutes, descentMinutes: peak.descent_minutes, safetyReserveMinutes: safetyReserve, valleyReserveMinutes: valleyReserve, darknessLimit });
  const gear = weather ? recommendGear(weather, peak.exposure_tier) : decision?.recommendedGear ?? [];
  const reportsCount = photoCountState.state.status === 'ready' ? photoCountState.state.data : null;
  const facts = factsFrom(peak.fun_facts);
  const tabs: { id: TabId; label: string; Icon: typeof CloudSun; count?: number | null }[] = [
    { id: 'conditions', label: 'Podmienky', Icon: CloudSun },
    { id: 'route', label: 'Trasa & Info', Icon: MapPinned },
    { id: 'terrain', label: 'Terén', Icon: Images, count: reportsCount },
  ];
  const status = decision?.status ?? 'unknown';
  const sunX = timePosition(latestStart.sunrise);
  const setX = timePosition(latestStart.sunset);
  const latestX = timePosition(latestStart.latestStart);
  const duskX = timePosition(latestStart.civilDusk);

  return <article className="peak-detail" aria-labelledby="peak-heading">
    <div className="sticky-detail-bar"><button type="button" className="back-to-list" onClick={onBack}><ChevronDown className="back-arrow" size={17}/>Späť na zoznam</button></div>
    <header className="peak-hero" style={peak.hero_image_url ? { backgroundImage: `linear-gradient(0deg, rgba(10,20,20,.78), rgba(10,20,20,.06) 76%), url(${JSON.stringify(peak.hero_image_url)})` } : undefined}>
      {!peak.hero_image_url && <PlaceholderMountain/>}
      <div className="peak-hero-content"><span className="hero-kicker">{peak.mountain_range} <span>·</span> {formatDayLabel(date)}</span><h2 id="peak-heading">{peak.name}</h2><div className="hero-meta"><strong>{peak.peak_elevation_m.toLocaleString('sk-SK')} m n. m.</strong><span>{peak.region ?? peak.mountain_range}</span><span className={`decision-badge decision-${status}`}><i/>{STATUS_LABELS[status]}</span></div></div>
    </header>
    {(closure.status === 'closed' || peak.temporary_closure_note) && <div className="closure-banner" role="alert"><strong>Chodník je uzavretý</strong><span>{peak.temporary_closure_note ?? peak.seasonal_closure_note ?? `Sezónna uzávera ${closure.status === 'closed' ? `${closure.closedFrom} – ${closure.closedUntil}` : ''}`}</span></div>}
    <nav className="peak-tabs" role="tablist" aria-label="Informácie o vrchu" style={{ '--tab-index': tabs.findIndex((tab) => tab.id === activeTab) } as CSSProperties}>
      <span className="tab-indicator" aria-hidden="true"/>
      {tabs.map(({ id, label, Icon, count }) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => setActiveTab(id)}><Icon size={16}/><span>{label}</span>{id === 'terrain' && <small className="tab-count">{count ?? '–'}</small>}</button>)}
    </nav>
    {activeTab === 'conditions' && <div className="tab-content" role="tabpanel" key={`conditions-${date}`}>
      {state.status === 'loading' && <p className="widget-message" role="status">Načítavam horskú predpoveď…</p>}
      {state.status === 'error' && <p className="widget-message" role="alert">Počasie sa nepodarilo načítať. <button type="button" onClick={reload}>Skúsiť znova</button></p>}
      {state.status === 'ready' && weatherRows.length === 0 && <p className="widget-message">Pre toto obdobie zatiaľ nemáme predpoveď.</p>}
      <WeatherHero peak={peak} weather={weather}/>
      <InversionProfile weather={weather}/>
      <section className="glass-tile start-widget"><div className="tile-heading"><div><small>DENNÉ SVETLO</small><h3>Najneskorší bezpečný štart</h3></div><Sunrise size={20}/></div><strong className="start-time">{formatLocalTime(latestStart.latestStart)}</strong><p className="start-context">Štart: {peak.starting_point_name} ({peak.distance_km} km · výstup {peak.ascent_minutes} min + zostup {peak.descent_minutes} min + {safetyReserve + valleyReserve} min rezerva)</p><div className="daylight-timeline" aria-label={`Východ ${formatLocalTime(latestStart.sunrise)}, bezpečný štart do ${formatLocalTime(latestStart.latestStart)}, západ ${formatLocalTime(latestStart.sunset)}, súmrak ${formatLocalTime(latestStart.civilDusk)}`}><span className="timeline-daylight" style={{ left: `${sunX}%`, width: `${daylightWidth(latestStart.sunrise, latestStart.sunset)}%` }}/><span className="timeline-safe" style={{ left: `${sunX}%`, width: `${Math.max(0, latestX - sunX)}%` }}/><i className="timeline-mark sunrise-mark" style={{ left: `${sunX}%` }}/><i className="timeline-mark start-mark" style={{ left: `${latestX}%` }}/><i className="timeline-mark sunset-mark" style={{ left: `${setX}%` }}/><i className="timeline-mark dusk-mark" style={{ left: `${duskX}%` }}/></div><div className="timeline-labels"><span><Sunrise size={13}/>Východ {formatLocalTime(latestStart.sunrise)}</span><span><Sunset size={13}/>Západ {formatLocalTime(latestStart.sunset)}</span><span>Bezpečný štart do {formatLocalTime(latestStart.latestStart)}</span></div><details className="reserve-settings"><summary><ChevronDown size={14}/>Upraviť rezervy a hranicu tmy</summary><div className="reserve-controls"><label>Rezerva na túru<select value={safetyReserve} onChange={(event) => setSafetyReserve(Number(event.target.value))}><option value={30}>30 min</option><option value={60}>60 min</option><option value={90}>90 min</option><option value={120}>120 min</option></select></label><label>Les a dolina<select value={valleyReserve} onChange={(event) => setValleyReserve(Number(event.target.value))}><option value={0}>Bez rezervy</option><option value={30}>30 min</option><option value={60}>60 min</option><option value={90}>90 min</option></select></label><label>Výpočet podľa<select value={darknessLimit} onChange={(event) => setDarknessLimit(event.target.value as DarknessLimit)}><option value="sunset">Západu slnka</option><option value="civilDusk">Súmraku</option></select></label></div></details><p className="daylight-note">{latestStart.status === 'ok' ? 'Čas počíta s výstupom, zostupom a zvolenou rezervou.' : 'Na túru by bolo potrebné vyraziť pred východom slnka.'}</p></section>
      <div className="detail-widget-grid"><section className="glass-tile gear-widget"><div className="tile-heading"><div><small>ODPORÚČANIE</small><h3>Výbava na túru</h3></div><Backpack size={19}/></div>{gear.length ? <ul className="gear-list">{gear.map((item) => {const Icon = /sneh|mačk|nesmek|retiaz|ľad/i.test(item) ? Snowflake : /vietor|vetru/i.test(item) ? Wind : /bunda|dážď/i.test(item) ? Cloud : /čiap|rukav|kukla|termoska/i.test(item) ? Thermometer : Compass; return <li key={item}><Icon size={15}/>{item}</li>;})}</ul> : <p>Výbava sa doplní podľa aktuálnych podmienok.</p>}</section><section className="glass-tile agreement-widget"><div className="tile-heading"><div><small>ZHODA MODELOV</small><h3>Zhoda predpovede</h3></div><details className="help-popover"><summary aria-label="Čo znamená zhoda modelov?"><CircleHelp size={18}/></summary><p>ICON, ECMWF a GFS sú nezávislé meteorologické modely. Keď sa zhodujú, predpoveď býva stabilnejšia; pri rozdieloch rátaj s väčšou neistotou.</p></details></div><strong>{weather?.model_agreement_index == null ? '–' : `${weather.model_agreement_index}%`}</strong><p>{agreementLabel(weather?.model_agreement_index ?? null)}</p><small>{weather?.source_models.length ? weather.source_models.join(' · ') : 'Zdrojové modely neznáme'}</small></section></div>
      <section className="forecast-widget glass-tile" aria-labelledby="forecast-heading"><div className="tile-heading"><div><small>VÝHĽAD</small><h3 id="forecast-heading">7-dňová predpoveď</h3></div></div>{weatherRows.length ? <div className="forecast-strip">{weatherRows.map((row) => <button type="button" className="forecast-day" key={row.forecast_date} aria-pressed={row.forecast_date === date} onClick={() => onSelectDate(row.forecast_date as IsoDate)}><strong>{formatDayLabel(row.forecast_date as IsoDate)}</strong><b>{temperature(row.temp_peak_day_c ?? row.temp_peak_max_c)}</b><span>vietor {row.wind_peak_day_kmh == null ? '–' : `${Math.round(row.wind_peak_day_kmh)} km/h`}</span><small>zhoda {row.model_agreement_index == null ? '–' : `${row.model_agreement_index}%`}</small></button>)}</div> : <p>7-dňový výhľad nie je dostupný.</p>}</section>
      {weather && <details className="model-details glass-tile"><summary>Detail meteorologických modelov</summary><ModelDetailTable models={parseModelDetails(weather.raw_payload)}/></details>}
    </div>}
    {activeTab === 'route' && <div className="tab-content route-content" role="tabpanel" key="route">
      <figure className="route-hero-image">{peak.hero_image_url ? <img src={peak.hero_image_url} alt={`Vrchol ${peak.name}`}/> : <PlaceholderMountain/>}{(peak.hero_image_caption || peak.hero_image_credit) && <figcaption>{peak.hero_image_caption && <span>{peak.hero_image_caption}</span>}{peak.hero_image_credit && <small>Foto: {peak.hero_image_credit}</small>}</figcaption>}</figure>
      <section className="glass-tile route-card"><div className="tile-heading"><div><small>TRASA</small><h3>Praktické informácie</h3></div><Mountain size={20}/></div><dl className="route-facts"><div><dt>Nástupný bod</dt><dd>{peak.starting_point_name}</dd></div><div><dt>Vzdialenosť</dt><dd>{peak.distance_km} km</dd></div><div><dt>Výstup / zostup</dt><dd>{peak.ascent_minutes} / {peak.descent_minutes} min</dd></div><div><dt>Prevýšenie</dt><dd>+{peak.peak_elevation_m - peak.valley_elevation_m} m</dd></div><div><dt>Typ terénu</dt><dd>{TERRAIN_LABELS[peak.exposure_tier]}</dd></div><div><dt>Sezónna uzávera</dt><dd>{peak.seasonal_closure_start && peak.seasonal_closure_end ? `${peak.seasonal_closure_start} – ${peak.seasonal_closure_end}${peak.seasonal_closure_note ? ` · ${peak.seasonal_closure_note}` : ''}` : peak.seasonal_closure_note ?? 'Nie je zaznamenaná'}</dd></div></dl><a className="route-map-button" href={`https://mapy.com/turisticka?x=${peak.longitude}&y=${peak.latitude}&z=14&source=coor&id=${peak.longitude}%2C${peak.latitude}`} target="_blank" rel="noreferrer">Otvoriť trasu v Mapy.com<ExternalLink size={16}/></a></section>
      <section className="glass-tile fun-facts"><small>OBJAVTE VIAC</small><h3>Top 5 zaujímavostí</h3>{facts.length ? <ol>{facts.map((fact, index) => <li key={`${fact.title}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{fact.title}</strong><p>{fact.text}</p></div></li>)}</ol> : <p>Zaujímavosti o tomto vrchu pripravujeme.</p>}</section>
    </div>}
    {activeTab === 'terrain' && <div className="tab-content terrain-content" role="tabpanel" key="terrain"><PhotoReportsSection peak={peak} onUploaded={() => { onPhotoUploaded?.(); photoCountState.reload(); }}/></div>}
  </article>;
}
