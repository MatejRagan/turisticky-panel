import { useMemo, useState } from 'react';
import { ArrowUpRight, Clock3, Mountain, Route, Search } from 'lucide-react';
import type { PeakRow, WeatherSnapshotRow } from '../types/database';
import type { DecisionStatus, PeakDecision } from '../services/decisionEngine';
import type { PeakMapFeature } from '../services/mapGeoService';
import { PeakFilters, type HikeDuration } from './PeakFilters';

type DetailTab = 'conditions' | 'route';
type ConditionFilter = 'all' | DecisionStatus;
const STATUS: Record<DecisionStatus, string> = { green: 'Vhodné', orange: 'Opatrnosť', red: 'Nevhodné', closed: 'Uzavreté', unknown: 'Bez dát' };
const STATUS_COLORS: Record<DecisionStatus, string> = { green: '#347a50', orange: '#b56b32', red: '#a63d42', closed: '#48535b', unknown: '#79838a' };
interface Props {
  peaks: PeakRow[];
  features: PeakMapFeature[];
  decisions: ReadonlyMap<string, PeakDecision>;
  temperatures: ReadonlyMap<string, number | null>;
  onlyOpen: boolean; onOnlyOpen: (value: boolean) => void;
  aboveClouds: boolean; onAboveClouds: (value: boolean) => void;
  mountainRange: string; mountainRanges: string[]; onMountainRange: (value: string) => void;
  duration: HikeDuration; onDuration: (value: HikeDuration) => void;
  onChoose: (peak: PeakRow, tab: DetailTab) => void;
}
function factPreview(peak: PeakRow): string | null {
  if (!Array.isArray(peak.fun_facts)) return null;
  const fact = peak.fun_facts[0];
  if (typeof fact !== 'object' || fact === null || Array.isArray(fact)) return null;
  return typeof fact.text === 'string' ? fact.text : null;
}
function formatTemp(value: WeatherSnapshotRow['temp_peak_day_c'] | undefined): string {
  return value == null ? '–°' : `${value.toLocaleString('sk-SK', { maximumFractionDigits: 1 })}°`;
}
function durationText(peak: PeakRow): string {
  const mins = peak.ascent_minutes + peak.descent_minutes;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`;
}
export function DiscoverView(props: Props) {
  const [query, setQuery] = useState('');
  const [condition, setCondition] = useState<ConditionFilter>('all');
  const peakById = useMemo(() => new Map(props.peaks.map((peak) => [peak.id, peak])), [props.peaks]);
  const visible = useMemo(() => props.features.filter((feature) => {
    if (condition !== 'all' && feature.properties.decision.status !== condition) return false;
    if (!query.trim()) return true;
    const peak = peakById.get(feature.properties.id);
    if (!peak) return false;
    const searchText = `${peak.name} ${peak.mountain_range} ${peak.region ?? ''}`.toLocaleLowerCase('sk');
    return searchText.includes(query.trim().toLocaleLowerCase('sk'));
  }), [condition, peakById, props.features, query]);

  return <section className="discover-overlay" aria-label="Objavuj slovenské vrchy">
    <header className="discover-header"><div><span className="discover-kicker">ŠVAJČIARSKY OUTDOOR VÝBER</span><h1>Objavuj slovenské vrchy</h1><p>{visible.length} miest na ďalšiu túru</p></div><div className="discover-search"><Search size={17}/><input aria-label="Hľadať v katalógu" placeholder="Názov, pohorie alebo región" value={query} onChange={(event) => setQuery(event.target.value)}/></div></header>
    <div className="discover-filter-row"><PeakFilters onlyOpen={props.onlyOpen} onOnlyOpen={props.onOnlyOpen} aboveClouds={props.aboveClouds} onAboveClouds={props.onAboveClouds} mountainRange={props.mountainRange} mountainRanges={props.mountainRanges} onMountainRange={props.onMountainRange} duration={props.duration} onDuration={props.onDuration} extraActive={condition !== 'all'} onResetExtra={() => setCondition('all')}/><label className="condition-filter">Stav podmienok<select value={condition} onChange={(event) => setCondition(event.target.value as ConditionFilter)}><option value="all">Všetky stavy</option>{Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
    {visible.length === 0 ? <div className="discover-empty"><Mountain size={30}/><h2>Nenašli sa vrchy pre tento výber</h2><p>Skús zmeniť vyhľadávanie alebo filtre.</p></div> : <div className="discover-grid">{visible.map((feature) => {
      const peak = peakById.get(feature.properties.id);
      if (!peak) return null;
      const status = feature.properties.decision.status;
      const preview = factPreview(peak);
      const temp = props.temperatures.get(peak.id);
      return <article className="discover-card" key={peak.id}>
        <button type="button" className="discover-card-main" onClick={() => props.onChoose(peak, 'conditions')} aria-label={`Otvoriť podmienky pre ${peak.name}`}>
          <div className="discover-image">{peak.hero_image_url ? <img src={peak.hero_image_url} alt={`Vrchol ${peak.name}`} loading="lazy"/> : <div className="discover-image-placeholder"><Mountain size={45}/><span>{peak.mountain_range}</span></div>}<span className={`discover-status decision-${status}`}><i style={{ backgroundColor: STATUS_COLORS[status] }}/>{STATUS[status]}</span><span className="discover-elevation">{peak.peak_elevation_m.toLocaleString('sk-SK')} m</span></div>
          <div className="discover-card-copy"><span className="discover-range">{peak.mountain_range}</span><h2>{peak.name}</h2><div className="discover-stats"><span><Clock3 size={14}/>{durationText(peak)}</span><span><Route size={14}/>{peak.distance_km} km</span><strong>{formatTemp(temp)}</strong></div>{preview && <p className="discover-fact"><b>{Array.isArray(peak.fun_facts) && typeof peak.fun_facts[0] === 'object' && peak.fun_facts[0] !== null && !Array.isArray(peak.fun_facts[0]) && typeof peak.fun_facts[0].title === 'string' ? peak.fun_facts[0].title : 'Zaujímavosť'}</b>{preview}</p>}</div>
        </button>
        <div className="discover-card-actions"><button type="button" onClick={() => props.onChoose(peak, 'conditions')}>Podmienky<ArrowUpRight size={14}/></button><button type="button" onClick={() => props.onChoose(peak, 'route')}>Trasa & Info<ArrowUpRight size={14}/></button></div>
      </article>;
    })}</div>}
  </section>;
}
export type { DetailTab };
