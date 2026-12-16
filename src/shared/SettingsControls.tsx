import type { CSSProperties, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { rangeFill } from './range-fill';
import './settings-controls.css';

export function CompactSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="compact-select"><select {...props} /><ChevronDown size={14} aria-hidden="true" /></span>;
}

export function VolumeRange({value, onChange, label}: {value: number; onChange: (value: number) => void; label: string}) {
  return <input className="filled-range" type="range" min="0" max="1" step="0.05"
    aria-label={label} aria-valuetext={Math.round(value * 100) + '%'} value={value}
    style={{'--range-fill': rangeFill(value, 0, 1)} as CSSProperties}
    onChange={event => onChange(event.currentTarget.valueAsNumber)} />;
}
