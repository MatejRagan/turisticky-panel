import { useCallback, useState, type CSSProperties } from 'react';
import { Backpack, ChevronDown, CircleHelp, Cloud, CloudSun, Compass, ExternalLink, Images, MapPinned, Snowflake, Thermometer, Wind } from 'lucide-react';
import type { PeakRow } from '../types/database';
import type { DarknessLimit, IsoDate } from '../types/domain';
import { useAsync } from '../hooks/useAsync';
import { addDays, formatDayLabel } from '../services/dateUtils';
import { evaluateClosure } from '../services/closureService';
import { calculateLatestStart } from '../services/latestStartService';
import { getPhotoReportCount } from '../services/photoReportsService';
import { clearWeatherCache, getWeatherRange } from '../services/weatherService';
import { agreementLabel, recommendGear } from '../services/weatherInsightsService';
import { formatTemperature, mapyComPeakUrl, STATUS_LABELS } from '../services/presentationUtils';
import { parseModelDetails } from '../services/modelDetailService';
import type { PeakDecision } from '../services/decisionEngine';
import { PhotoReportsSection } from './PhotoReportsSection';
import { ModelDetailTable } from './ModelDetailTable';
import { PeakHeroPlaceholder } from './peak/PeakHeroPlaceholder';
import { WeatherHeroTile } from './peak/WeatherHeroTile';
import { InversionProfileTile } from './peak/InversionProfileTile';
import { DaylightStartTile } from './peak/DaylightStartTile';
import { RouteInfoTab } from './peak/RouteInfoTab';

type TabId = 'conditions' | 'route' | 'terrain';

function gearIcon(item: string) {
  if (/sneh|mačk|nesmek|retiaz|ľad/i.test(item)) return Snowflake;
  if (/vietor|vetru/i.test(item)) return Wind;
  if (/bunda|dážď/i.test(item)) return Cloud;
  if (/čiap|rukav|kukla|termoska/i.test(item)) return Thermometer;
  return Compass;
}

export function PeakPanel({
  peak,
  date,
  decision,
  onPhotoUploaded,
  onBack,
  onSelectDate,
  initialTab = 'conditions',
}: {
  peak: PeakRow;
  date: IsoDate;
  decision?: PeakDecision;
  onPhotoUploaded?: () => void;
  onBack: () => void;
  onSelectDate: (date: IsoDate) => void;
  initialTab?: TabId;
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

  const latestStart = calculateLatestStart({
    date,
    latitude: peak.latitude,
    longitude: peak.longitude,
    ascentMinutes: peak.ascent_minutes,
    descentMinutes: peak.descent_minutes,
    safetyReserveMinutes: safetyReserve,
    valleyReserveMinutes: valleyReserve,
    darknessLimit,
  });
  const gear = weather ? recommendGear(weather, peak.exposure_tier) : decision?.recommendedGear ?? [];
  const reportsCount = photoCountState.state.status === 'ready' ? photoCountState.state.data : null;
  const status = decision?.status ?? 'unknown';

  const tabs: { id: TabId; label: string; Icon: typeof CloudSun; count?: number | null }[] = [
    { id: 'conditions', label: 'Podmienky', Icon: CloudSun },
    { id: 'route', label: 'Trasa & Info', Icon: MapPinned },
    { id: 'terrain', label: 'Terén', Icon: Images, count: reportsCount },
  ];

  const handleRetryWeather = () => {
    clearWeatherCache();
    reload();
  };

  return (
    <article className="peak-detail" aria-labelledby="peak-heading">
      <div className="sticky-detail-bar">
        <button type="button" className="back-to-list" onClick={onBack}>
          <ChevronDown className="back-arrow" size={17} />
          Späť na zoznam
        </button>
        <a
          className="detail-mapy-link"
          href={mapyComPeakUrl(peak)}
          target="_blank"
          rel="noreferrer"
          title="Plánovať trasu v Mapy.com"
        >
          Mapy.com
          <ExternalLink size={13} />
        </a>
      </div>

      <header className="peak-hero">
        <div
          className="peak-hero-media"
          aria-hidden="true"
          style={
            peak.hero_image_url
              ? { backgroundImage: `linear-gradient(0deg, rgba(10,20,20,.78), rgba(10,20,20,.06) 76%), url(${JSON.stringify(peak.hero_image_url)})` }
              : undefined
          }
        >
          {!peak.hero_image_url && <PeakHeroPlaceholder />}
        </div>
        <div className="peak-hero-content">
          <span className="hero-kicker">
            {peak.mountain_range} <span>·</span> {formatDayLabel(date)}
          </span>
          <h2 id="peak-heading">{peak.name}</h2>
          <div className="hero-meta">
            <strong>{peak.peak_elevation_m.toLocaleString('sk-SK')} m n. m.</strong>
            <span>{peak.region ?? peak.mountain_range}</span>
            <span className={`decision-badge decision-${status}`}>
              <i />
              {STATUS_LABELS[status]}
            </span>
          </div>
        </div>
      </header>

      {(closure.status === 'closed' || peak.temporary_closure_note) && (
        <div className="closure-banner" role="alert">
          <strong>Chodník je uzavretý</strong>
          <span>
            {peak.temporary_closure_note
              ?? peak.seasonal_closure_note
              ?? `Sezónna uzávera ${closure.status === 'closed' ? `${closure.closedFrom} – ${closure.closedUntil}` : ''}`}
          </span>
        </div>
      )}

      <nav
        className="peak-tabs"
        role="tablist"
        aria-label="Informácie o vrchu"
        style={{ '--tab-index': tabs.findIndex((tab) => tab.id === activeTab) } as CSSProperties}
      >
        <span className="tab-indicator" aria-hidden="true" />
        {tabs.map(({ id, label, Icon, count }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
            {id === 'terrain' && <small className="tab-count">{count ?? '–'}</small>}
          </button>
        ))}
      </nav>

      {activeTab === 'conditions' && (
        <div className="tab-content" role="tabpanel" key={`conditions-${date}`}>
          {state.status === 'loading' && <p className="widget-message" role="status">Načítavam horskú predpoveď…</p>}
          {state.status === 'error' && (
            <p className="widget-message" role="alert">
              Počasie sa nepodarilo načítať. <button type="button" onClick={handleRetryWeather}>Skúsiť znova</button>
            </p>
          )}
          {state.status === 'ready' && weatherRows.length === 0 && (
            <p className="widget-message">Pre toto obdobie zatiaľ nemáme predpoveď.</p>
          )}

          <WeatherHeroTile peak={peak} weather={weather} />
          <InversionProfileTile weather={weather} />
          <DaylightStartTile
            peak={peak}
            latestStart={latestStart}
            safetyReserve={safetyReserve}
            onSafetyReserve={setSafetyReserve}
            valleyReserve={valleyReserve}
            onValleyReserve={setValleyReserve}
            darknessLimit={darknessLimit}
            onDarknessLimit={setDarknessLimit}
          />

          <div className="detail-widget-grid">
            <section className="glass-tile gear-widget">
              <div className="tile-heading">
                <div>
                  <small>ODPORÚČANIE</small>
                  <h3>Výbava na túru</h3>
                </div>
                <Backpack size={19} />
              </div>
              {gear.length ? (
                <ul className="gear-list">
                  {gear.map((item) => {
                    const Icon = gearIcon(item);
                    return (
                      <li key={item}>
                        <Icon size={15} />
                        {item}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>Výbava sa doplní podľa aktuálnych podmienok.</p>
              )}
            </section>

            <section className="glass-tile agreement-widget">
              <div className="tile-heading">
                <div>
                  <small>ZHODA MODELOV</small>
                  <h3>Zhoda predpovede</h3>
                </div>
                <details className="help-popover">
                  <summary aria-label="Čo znamená zhoda modelov?"><CircleHelp size={18} /></summary>
                  <p>
                    ICON, ECMWF a GFS sú nezávislé meteorologické modely. Keď sa zhodujú, predpoveď býva stabilnejšia;
                    pri rozdieloch rátaj s väčšou neistotou.
                  </p>
                </details>
              </div>
              <strong>{weather?.model_agreement_index == null ? '–' : `${weather.model_agreement_index}%`}</strong>
              <p>{agreementLabel(weather?.model_agreement_index ?? null)}</p>
              <small>{weather?.source_models.length ? weather.source_models.join(' · ') : 'Zdrojové modely neznáme'}</small>
            </section>
          </div>

          <section className="forecast-widget glass-tile" aria-labelledby="forecast-heading">
            <div className="tile-heading">
              <div>
                <small>VÝHĽAD</small>
                <h3 id="forecast-heading">7-dňová predpoveď</h3>
              </div>
            </div>
            {weatherRows.length ? (
              <div className="forecast-strip">
                {weatherRows.map((row) => (
                  <button
                    type="button"
                    className="forecast-day"
                    key={row.forecast_date}
                    aria-pressed={row.forecast_date === date}
                    onClick={() => onSelectDate(row.forecast_date as IsoDate)}
                  >
                    <strong>{formatDayLabel(row.forecast_date as IsoDate)}</strong>
                    <b>{formatTemperature(row.temp_peak_day_c ?? row.temp_peak_max_c, '–')}</b>
                    <span>vietor {row.wind_peak_day_kmh == null ? '–' : `${Math.round(row.wind_peak_day_kmh)} km/h`}</span>
                    <small>zhoda {row.model_agreement_index == null ? '–' : `${row.model_agreement_index}%`}</small>
                  </button>
                ))}
              </div>
            ) : (
              <p>7-dňový výhľad nie je dostupný.</p>
            )}
          </section>

          {weather && (
            <details className="model-details glass-tile">
              <summary>Detail meteorologických modelov</summary>
              <ModelDetailTable models={parseModelDetails(weather.raw_payload)} />
            </details>
          )}
        </div>
      )}

      {activeTab === 'route' && <RouteInfoTab peak={peak} />}

      {activeTab === 'terrain' && (
        <div className="tab-content terrain-content" role="tabpanel" key="terrain">
          <PhotoReportsSection
            peak={peak}
            onUploaded={() => {
              onPhotoUploaded?.();
              photoCountState.reload();
            }}
          />
        </div>
      )}
    </article>
  );
}
