import { useEffect, useState } from 'react';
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

const TATRAS_WELCOME_PHOTO =
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Krivan10Slovakia3.JPG/1280px-Krivan10Slovakia3.JPG?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail';
const PROMPT_DURATION_MS = 2000;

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
  const [phase, setPhase] = useState<'prompt' | 'banner'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 'banner';
    }
    return 'prompt';
  });

  useEffect(() => {
    if (phase !== 'prompt') return undefined;
    const timer = window.setTimeout(() => setPhase('banner'), PROMPT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (phase === 'prompt') {
        setPhase('banner');
      } else {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss, phase]);

  const backdropUrl =
    peaks.find((peak) => peak.slug === 'krivan')?.hero_image_url ?? TATRAS_WELCOME_PHOTO;

  return (
    <div
      className={`entrance-overlay${closing ? ' is-closing' : ''} is-phase-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="entrance-title"
      aria-hidden={closing}
      onClick={phase === 'prompt' ? () => setPhase('banner') : undefined}
    >
      <div
        className="entrance-photo"
        style={{ backgroundImage: `url("${backdropUrl}")` }}
        aria-hidden="true"
      />
      <div className="entrance-scrim" aria-hidden="true" />

      <div className="entrance-prompt" aria-hidden={phase !== 'prompt'}>
        <p className="entrance-prompt-eyebrow">Slovenské vrcholy</p>
        <p className="entrance-prompt-headline">Nájdi si svoj pravý vrchol.</p>
      </div>

      <section
        className="entrance-card"
        aria-hidden={phase !== 'banner'}
        onClick={(event) => event.stopPropagation()}
      >
        <p className="entrance-eyebrow">Slovenské vrcholy</p>
        <h1 id="entrance-title">Nájdi si svoj pravý vrchol</h1>
        <p className="entrance-subtitle">
          Počasie, inverzia a podmienky na horách do 5 sekúnd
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
