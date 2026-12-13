import { CloudSun, Compass, Layers3, Moon, Sun } from 'lucide-react';
import type { PeakRow } from '../../types/database';
import type { IsoDate } from '../../types/domain';
import type { ThemePreference } from '../../hooks/useMapTheme';
import type { PeakDecision } from '../../services/decisionEngine';
import { formatDayLabel } from '../../services/dateUtils';
import { PeakSearchBox } from '../PeakSearchBox';
import type { TileProvider } from './PeakMapCanvas';

export type ExperienceMode = 'conditions' | 'discover';

const MAPY_KEY = import.meta.env.VITE_MAPY_API_KEY;

function dayName(index: number): string {
  return ['Dnes', 'Zajtra', '+2 dni'][index] ?? `+${index} dní`;
}

export function ThemeMenu({
  preference,
  onChange,
}: {
  preference: ThemePreference;
  onChange: (value: ThemePreference) => void;
}) {
  const options: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Systém' },
    { value: 'light', label: 'Svetlá' },
    { value: 'dark', label: 'Tmavá' },
  ];
  return (
    <details className="hud-menu theme-menu">
      <summary aria-label="Vzhľad aplikácie" title="Vzhľad aplikácie">
        {preference === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
        <span className="control-text">Vzhľad</span>
      </summary>
      <div className="hud-menu-popover" role="group" aria-label="Farebná téma">
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            aria-pressed={preference === option.value}
            onClick={(event) => {
              onChange(option.value);
              event.currentTarget.closest('details')?.removeAttribute('open');
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    </details>
  );
}

export function LayerMenu({
  provider,
  onChange,
}: {
  provider: TileProvider;
  onChange: (value: TileProvider) => void;
}) {
  const options: { value: TileProvider; label: string; disabled?: boolean }[] = [
    { value: 'mapy', label: 'Mapy.com Outdoor', disabled: !MAPY_KEY },
    { value: 'freemap', label: 'Freemap.sk Outdoor' },
  ];
  return (
    <details className="hud-menu layer-menu">
      <summary aria-label="Mapové vrstvy" title="Mapové vrstvy">
        <Layers3 size={16} />
        <span className="control-text">Mapa</span>
      </summary>
      <div className="hud-menu-popover" role="group" aria-label="Mapová vrstva">
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            disabled={option.disabled}
            aria-pressed={provider === option.value}
            onClick={(event) => {
              onChange(option.value);
              event.currentTarget.closest('details')?.removeAttribute('open');
            }}
          >
            {option.label}
          </button>
        ))}
        {!MAPY_KEY && <small>Mapy.com vyžaduje VITE_MAPY_API_KEY.</small>}
      </div>
    </details>
  );
}

export function ExperienceSwitcher({
  mode,
  onChange,
}: {
  mode: ExperienceMode;
  onChange: (mode: ExperienceMode) => void;
}) {
  return (
    <div className="experience-switcher" role="group" aria-label="Režim aplikácie">
      <button type="button" aria-pressed={mode === 'conditions'} onClick={() => onChange('conditions')}>
        <CloudSun size={16} />
        Podmienky
      </button>
      <button type="button" aria-pressed={mode === 'discover'} onClick={() => onChange('discover')}>
        <Compass size={16} />
        Objavuj
      </button>
    </div>
  );
}

export function DaySwitcher({
  dates,
  date,
  onChange,
}: {
  dates: IsoDate[];
  date: IsoDate;
  onChange: (date: IsoDate) => void;
}) {
  return (
    <div className="day-switcher" role="group" aria-label="Výber dňa">
      {dates.slice(0, 3).map((value, index) => (
        <button type="button" key={value} aria-pressed={date === value} onClick={() => onChange(value)}>
          <span>{dayName(index)}</span>
          <small>{index === 0 ? '' : formatDayLabel(value)}</small>
        </button>
      ))}
    </div>
  );
}

export function MapyLogo() {
  return (
    <a className="mapy-logo" href="https://mapy.com/" target="_blank" rel="noreferrer" aria-label="Mapy.com">
      <img src="https://api.mapy.com/img/api/logo.svg" alt="Mapy.com" />
    </a>
  );
}

export function EntranceOverlay({
  closing,
  summary,
  peaks,
  decisions,
  catalogLoading,
  onChoosePeak,
  onDismiss,
}: {
  closing: boolean;
  summary: string;
  peaks: PeakRow[];
  decisions: ReadonlyMap<string, PeakDecision>;
  catalogLoading: boolean;
  onChoosePeak: (peak: PeakRow) => void;
  onDismiss: () => void;
}) {
  return (
    <div
      className={`entrance-overlay${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="entrance-title"
      aria-hidden={closing}
    >
      <section className="entrance-card">
        <p className="entrance-eyebrow">Slovenské pohoria</p>
        <h1 id="entrance-title">Rozhodovací panel pred túrou</h1>
        <p className="entrance-subtitle">
          Slovenské pohoria <span>•</span> Počasie, inverzia a podmienky do 5 sekúnd
        </p>
        <p className="entrance-summary">{summary}</p>
        <PeakSearchBox peaks={peaks} decisions={decisions} onChoose={onChoosePeak} loading={catalogLoading} />
        <button type="button" className="open-map-button" onClick={onDismiss}>
          Otvoriť mapu
        </button>
      </section>
    </div>
  );
}
