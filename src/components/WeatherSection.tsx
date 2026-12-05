import { useCallback } from 'react';
import type { PeakRow, WeatherSnapshotRow } from '../types/database';
import type { IsoDate } from '../types/domain';
import { useAsync } from '../hooks/useAsync';
import { formatLocalDateTime } from '../services/dateUtils';
import { parseModelDetails } from '../services/modelDetailService';
import { getWeatherForDate } from '../services/weatherService';
import { agreementLabel, isStale, recommendGear, windChillC } from '../services/weatherInsightsService';
import { AsyncContent } from './AsyncContent';
import { ModelDetailTable } from './ModelDetailTable';

function value(input: number | null, unit: string): string {
  return input === null ? '–' : `${input.toLocaleString('sk-SK')} ${unit}`;
}

function temperatures(min: number | null, max: number | null): string {
  return `${value(min, '°C')} až ${value(max, '°C')}`;
}

function Forecast({ peak, weather }: { peak: PeakRow; weather: WeatherSnapshotRow }) {
  const felt = windChillC(weather.temp_peak_min_c, weather.wind_speed_max_kmh);

  return (
    <>
      {isStale(weather.fetched_at) && (
        <p role="alert">Predpoveď môže byť zastaraná.</p>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Teplota</th>
              <th scope="col">Vrch ({peak.peak_elevation_m} m)</th>
              <th scope="col">Dolina ({peak.valley_elevation_m} m)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">min až max</th>
              <td>{temperatures(weather.temp_peak_min_c, weather.temp_peak_max_c)}</td>
              <td>{temperatures(weather.temp_valley_min_c, weather.temp_valley_max_c)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <dl>
        <dt>Inverzia</dt>
        <dd>
          {weather.temp_inversion === null
            ? 'Údaje nestačia na spoľahlivé určenie.'
            : weather.temp_inversion ? 'Teplotná inverzia je pravdepodobná.' : 'Teplotná inverzia sa nepotvrdila.'}
          {' · '}{weather.inversion_confidence === null ? 'istota neznáma' : `istota ${weather.inversion_confidence}%`}
        </dd>
        <dt>Poloha voči oblačnosti</dt>
        <dd>{{
          clear: 'Jasno',
          above_clouds: 'Vrchol je pravdepodobne nad oblačnosťou',
          in_clouds: 'Vrchol môže byť v oblačnosti',
          below_clouds: 'Vrchol je pravdepodobne pod oblačnosťou',
          uncertain: 'Poloha oblačnosti je neistá',
        }[weather.cloud_position ?? 'uncertain']}</dd>
        <dt>Pocitová teplota na vrchu (orientačne najhorší prípad)</dt>
        <dd>{felt === null ? 'neuplatňuje sa' : value(felt, '°C')}</dd>
        <dt>Vietor / nárazy na vrchu</dt>
        <dd>
          {value(weather.wind_speed_max_kmh, 'km/h')} / {value(weather.wind_gust_max_kmh, 'km/h')}
        </dd>
        <dt>Zrážky</dt>
        <dd>{value(weather.precipitation_mm, 'mm')}</dd>
        <dt>Nový sneh</dt>
        <dd>{value(weather.snowfall_cm, 'cm')}</dd>
        <dt>Oblačnosť</dt>
        <dd>{value(weather.cloud_cover_pct, '%')}</dd>
        <dt>Index zhody modelov</dt>
        <dd>
          {weather.model_agreement_index === null ? '–' : `${weather.model_agreement_index}/100`} (
          {agreementLabel(weather.model_agreement_index)})
        </dd>
      </dl>
      <ModelDetailTable models={parseModelDetails(weather.raw_payload)} />
      <h4>Odporúčaná výbava (orientačne, podľa predpovede)</h4>
      <ul>
        {recommendGear(weather).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p>
        <small>Aktualizované {formatLocalDateTime(new Date(weather.fetched_at))}.</small>
      </p>
    </>
  );
}

export function WeatherSection({ peak, date }: { peak: PeakRow; date: IsoDate }) {
  const load = useCallback(() => getWeatherForDate(peak.id, date), [peak.id, date]);
  const { state, reload } = useAsync(load);

  return (
    <section aria-labelledby="weather-heading">
      <h3 id="weather-heading">Počasie</h3>
      <AsyncContent state={state} onRetry={reload}>
        {(weather) =>
          weather ? (
            <Forecast peak={peak} weather={weather} />
          ) : (
            <p>Pre tento deň zatiaľ nemáme predpoveď.</p>
          )
        }
      </AsyncContent>
    </section>
  );
}
