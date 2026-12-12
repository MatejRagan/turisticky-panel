import { RotateCcw } from 'lucide-react';

export type HikeDuration = 'all' | 'short' | 'medium' | 'long';
interface Props {
  onlyOpen: boolean; onOnlyOpen: (value: boolean) => void;
  aboveClouds: boolean; onAboveClouds: (value: boolean) => void;
  mountainRange: string; mountainRanges: string[]; onMountainRange: (value: string) => void;
  duration: HikeDuration; onDuration: (value: HikeDuration) => void;
  extraActive?: boolean; onResetExtra?: () => void;
}
export function PeakFilters(props: Props) {
  const active = props.onlyOpen || props.aboveClouds || props.mountainRange !== 'all' || props.duration !== 'all' || props.extraActive === true;
  return <div className="peak-filters">
    <div className="quick-filters">
      <label><input type="checkbox" checked={props.onlyOpen} onChange={(event) => props.onOnlyOpen(event.target.checked)}/>Len otvorené</label>
      <label><input type="checkbox" checked={props.aboveClouds} onChange={(event) => props.onAboveClouds(event.target.checked)}/>Nad oblakmi</label>
    </div>
    <div className="advanced-filters">
      <label>Pohorie<select value={props.mountainRange} onChange={(event) => props.onMountainRange(event.target.value)}><option value="all">Všetky pohoria</option>{props.mountainRanges.map((range) => <option value={range} key={range}>{range}</option>)}</select></label>
      <label>Dĺžka túry<select value={props.duration} onChange={(event) => props.onDuration(event.target.value as HikeDuration)}><option value="all">Všetky časy</option><option value="short">Do 3 h</option><option value="medium">3 – 5 h</option><option value="long">5+ h</option></select></label>
      {active && <button type="button" className="reset-filters" onClick={() => { props.onOnlyOpen(false); props.onAboveClouds(false); props.onMountainRange('all'); props.onDuration('all'); props.onResetExtra?.(); }}><RotateCcw size={14}/>Reset filtrov</button>}
    </div>
  </div>;
}
