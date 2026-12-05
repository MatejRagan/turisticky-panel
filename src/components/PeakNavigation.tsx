import { useState } from 'react';
import type { PeakRow } from '../types/database';
import type { IsoDate, Selection } from '../types/domain';
import { formatDayLabel } from '../services/dateUtils';

interface Props {
  peaks: PeakRow[];
  dates: IsoDate[];
  selection: Selection;
  onSelect: (next: Selection) => void;
}

export function PeakNavigation({ peaks, dates, selection, onSelect }: Props) {
  const [range, setRange] = useState('');
  const ranges = [...new Set(peaks.map((peak) => peak.mountain_range))];
  const visible = range ? peaks.filter((peak) => peak.mountain_range === range) : peaks;
  const selected = peaks.find((peak) => peak.slug === selection.peakSlug);
  // Keep the current peak in the list even when the range filter would hide it.
  const options = selected && !visible.includes(selected) ? [selected, ...visible] : visible;

  return (
    <nav aria-label="Výber túry">
      <label>
        Pohorie
        <select value={range} onChange={(event) => setRange(event.target.value)}>
          <option value="">Všetky pohoria</option>
          {ranges.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Vrch
        <select
          value={selected?.slug ?? ''}
          onChange={(event) => onSelect({ ...selection, peakSlug: event.target.value || null })}
        >
          <option value="">Vyber vrch…</option>
          {options.map((peak) => (
            <option key={peak.id} value={peak.slug}>
              {peak.name} ({peak.peak_elevation_m} m)
            </option>
          ))}
        </select>
      </label>
      <label>
        Dátum
        <select
          value={selection.date}
          onChange={(event) => onSelect({ ...selection, date: event.target.value })}
        >
          {dates.map((date) => (
            <option key={date} value={date}>
              {formatDayLabel(date)}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
