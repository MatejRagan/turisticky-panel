import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import type { PeakRow } from '../types/database';
import type { DecisionStatus, PeakDecision } from '../services/decisionEngine';
import { searchPeaks } from '../services/peakSearchService';

const STATUS_COLORS: Record<DecisionStatus, string> = {
  green: '#347a50',
  orange: '#b56b32',
  red: '#a63d42',
  closed: '#48535b',
  unknown: '#79838a',
};

const STATUS_LABELS: Record<DecisionStatus, string> = {
  green: 'Vhodné podmienky',
  orange: 'Zvýšená opatrnosť',
  red: 'Nevhodné podmienky',
  closed: 'Uzavretý chodník',
  unknown: 'Neznámy stav',
};

interface Props {
  peaks: readonly PeakRow[];
  decisions: ReadonlyMap<string, PeakDecision>;
  onChoose: (peak: PeakRow) => void;
  loading?: boolean;
}

export function PeakSearchBox({ peaks, decisions, onChoose, loading = false }: Props) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const results = useMemo(() => searchPeaks(peaks, query), [peaks, query]);
  const showResults = isOpen && query.trim().length > 0;

  function choose(peak: PeakRow): void {
    setQuery(peak.name);
    setIsOpen(false);
    setActiveIndex(-1);
    onChoose(peak);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showResults || results.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => index <= 0 ? results.length - 1 : index - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[activeIndex < 0 ? 0 : activeIndex]);
    }
  }

  return (
    <div
      className="peak-search"
      onBlurCapture={(event) => {
        const nextFocused = event.relatedTarget;
        if (!(nextFocused instanceof Node) || !event.currentTarget.contains(nextFocused)) setIsOpen(false);
      }}
    >
      <label htmlFor="peak-search-input">Hľadať vrch</label>
      <div className="peak-search-field">
        <input
          ref={inputRef}
          id="peak-search-input"
          type="text"
          disabled={loading}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showResults}
          aria-controls={showResults ? listboxId : undefined}
          aria-activedescendant={showResults && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
          autoComplete="off"
          placeholder={loading ? 'Načítavam vrchy…' : 'Názov, pohorie alebo región'}
          value={query}
          onFocus={() => { if (query.trim()) setIsOpen(true); }}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
        />
        {query && (
          <button
            type="button"
            className="peak-search-clear"
            aria-label="Vymazať vyhľadávanie"
            onClick={() => {
              setQuery('');
              setIsOpen(false);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {showResults && (
        <div className="peak-search-results" id={listboxId} role="listbox" aria-label="Výsledky vyhľadávania">
          {results.length === 0 ? <p className="peak-search-empty">Nenašli sa žiadne vrchy.</p> : results.map((peak, index) => {
            const status = decisions.get(peak.id)?.status ?? 'unknown';
            return (
              <button
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                id={`${listboxId}-option-${index}`}
                className={`peak-search-result${activeIndex === index ? ' is-active' : ''}`}
                key={peak.id}
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(peak)}
              >
                <span
                  className="peak-search-status"
                  style={{ backgroundColor: STATUS_COLORS[status] }}
                  role="img"
                  aria-label={STATUS_LABELS[status]}
                  title={STATUS_LABELS[status]}
                />
                <span className="peak-search-result-copy">
                  <strong>{peak.name}</strong>
                  <small>{peak.mountain_range}{peak.region ? ` · ${peak.region}` : ''}</small>
                </span>
                <span className="peak-search-elevation">{peak.peak_elevation_m.toLocaleString('sk-SK')} m</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
