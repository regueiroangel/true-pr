import type { RecordHit } from '../lib/records';
import { num, toUnit, weight, day } from '../lib/format';
import type { Config } from '../lib/types';
import { NO_GYM_KEY } from '../lib/records';

export function GymTag({ name, color, gymKey }: { name: string; color: string; gymKey?: string }) {
  return (
    <span className={`gymtag${gymKey === NO_GYM_KEY ? ' gymtag-none' : ''}`}>
      <span className="swatch" style={{ background: gymKey === NO_GYM_KEY ? 'transparent' : color, borderColor: color }} aria-hidden="true" />
      {name}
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
        {effective && <span className="approx" title="Effective load: your estimate">≈</span>}
        {main}
      </span>
      <span className="rec-set">
        {weight(hit.weightKg, unit)} × {hit.reps} on {day(hit.date)}
      </span>
    </span>
  );
}
