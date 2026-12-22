import type { RecordHit } from '../lib/records';
import { num, toUnit, weight, day } from '../lib/format';
import type { Config } from '../lib/types';
import { NO_GYM_KEY } from '../lib/records';
import { loadWidth } from '../lib/disc';

export function GymTag({ name, color, gymKey }: { name: string; color: string; gymKey?: string }) {
  return (
    <span className={`gymtag${gymKey === NO_GYM_KEY ? ' gymtag-none' : ''}`}>
      <span className="swatch" style={{ background: color }} aria-hidden="true" />
      {name}
    </span>
  );
}

/** A number whose letters are as wide as the load is heavy, next to the best of the group. */
export function Load({ value, of, unit, approx }: { value: number; of: number; unit: Config['unit']; approx?: boolean }) {
  return (
    <span className="load" style={{ fontStretch: `${loadWidth(of > 0 ? value / of : 1)}%` }}>
      {approx && <span title="Effective load: your estimate">≈</span>}
      {num(toUnit(value, unit))}
      <span className="load-unit"> {unit}</span>
    </span>
  );
}

/** A record value with the set that produced it. */
export function Rec({ hit, unit, kind, effective }: { hit: RecordHit | null; unit: Config['unit']; kind: 'weight' | 'e1rm' | 'volume'; effective?: boolean }) {
  if (!hit) return <span className="muted">–</span>;
  const main = kind === 'volume' ? `${num(toUnit(hit.value, unit), 0)} ${unit}` : weight(hit.value, unit);
  return (
    <span className="rec">
      <span className="rec-value">
        {effective && <span title="Effective load: your estimate">≈</span>}
        {main}
      </span>
      <span className="rec-set">
        {weight(hit.weightKg, unit)} × {hit.reps} on <span className="nowrap">{day(hit.date)}</span>
      </span>
    </span>
  );
}
