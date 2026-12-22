import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { artName, href, setArt } from '../router';
import { GymTag, Load } from './parts';
import { Setup } from './Setup';
import { Latest } from './Latest';
import { Disc, fieldBackground } from './Disc';
import { NO_GYM_KEY, sessionSeries, type ExerciseSummary, type SetRow } from '../lib/records';
import { byAge, discParts } from '../lib/disc';
import { fieldVars } from '../lib/color';
import { day, weight } from '../lib/format';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';

/** How far apart the best weights are across gyms: 0 = one gym, close to 1 = very different machines. */
function spread(s: ExerciseSummary): number {
  const v = s.byGym.map((g) => g.raw.bestWeight?.value ?? 0).filter(Boolean);
  return v.length > 1 ? 1 - Math.min(...v) / Math.max(...v) : 0;
}

export function Records() {
  const { summaries, config, gym, workouts, rows, duplicates } = useApp();
  const [q, setQ] = useState('');
  const [onlyMixed, setOnlyMixed] = useState(false);
  const currentGym = useMemo(() => {
    const latest = summaries.flatMap((s) => s.byGym).sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? ''))[0];
    return latest?.gymKey ?? null;
  }, [summaries]);

  const filtered = summaries.filter((s) => (!q || s.title.toLowerCase().includes(q.toLowerCase())) && (!onlyMixed || s.byGym.length > 1));
  const mixedCount = summaries.filter((s) => s.byGym.length > 1).length;
  // The record that a change of gym distorts most hangs first, and larger.
  const lead = q ? undefined : filtered.reduce<ExerciseSummary | undefined>((a, s) => (spread(s) > (a ? spread(a) : 0) ? s : a), undefined);
  const list = lead ? [lead, ...filtered.filter((s) => s !== lead)] : filtered;

  return (
    <div className="page page-wide">
      <Setup />
      <Latest />
      <div className="page-head">
        <h1>Records by gym</h1>
        <p>
          {workouts.length} workouts, {summaries.length} weighted exercises. Each disc is an exercise, each colour a gym, each groove a session. The
          larger the disc, the heavier your best weight there.
        </p>
      </div>
      <div className="filters">
        <label className="search">
          <span className="sr-only">Search exercises</span>
          <input type="search" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyMixed} onChange={(e) => setOnlyMixed(e.target.checked)} /> Only exercises done at more than one gym ({mixedCount})
        </label>
      </div>
      {duplicates.length > 0 && (
        <p className="callout">
          {duplicates.length === 1 ? 'One exercise looks' : `${duplicates.length} exercises look`} like a copy made for another gym:{' '}
          {duplicates.slice(0, 5).map((d, i) => (
            <span key={d.from.templateId}>
              {i > 0 && ', '}
              <a href={href('exercise', d.from.templateId)}>{d.from.title}</a>
            </span>
          ))}
          . Open it to join both histories.
        </p>
      )}
      {list.length === 0 ? (
        <p className="empty">{q ? `No exercise matches “${q}”.` : 'No weighted sets yet. Log a workout with weight and reps in Hevy, then sync.'}</p>
      ) : (
        <ul className="wall">
          {list.map((s) => (
            <Poster key={s.templateId} s={s} rows={rows} currentGym={currentGym} unit={config.unit} gym={gym} lead={s === lead} />
          ))}
        </ul>
      )}
      <p className="muted small">
        Estimated 1RM uses {E1RM_FORMULA_LABEL}. {config.includeWarmups ? 'Warm-up sets included.' : 'Warm-up sets excluded.'}
      </p>
    </div>
  );
}

interface PosterProps {
  s: ExerciseSummary;
  rows: SetRow[];
  currentGym: string | null;
  unit: 'kg' | 'lbs';
  gym: ReturnType<typeof useApp>['gym'];
  lead: boolean;
}

function Poster({ s, rows, currentGym, unit, gym, lead }: PosterProps) {
  const overallGym = s.overallGymKey.bestWeight;
  const here = s.byGym.find((g) => g.gymKey === currentGym);
  const stale = s.byGym.length > 1 && overallGym && here && overallGym !== currentGym && currentGym !== NO_GYM_KEY;
  const gyms = byAge(s.byGym);
  const series = useMemo(() => sessionSeries(rows, s.templateId), [rows, s.templateId]);
  const parts = useMemo(() => discParts(byAge(s.byGym), series, gym), [s, series, gym]);
  const max = s.overall.bestWeight?.value ?? 0;

  return (
    <li className={`poster${lead ? ' poster-lead' : ''}`}>
      <a href={href('exercise', s.templateId)} onClick={() => setArt(s.templateId)}>
        <div className={`art art-${Math.min(gyms.length, 3)}`} style={{ background: fieldBackground(parts) }}>
          <div className="art-disc" style={{ viewTransitionName: artName(s.templateId) }}>
            <Disc parts={parts} maxGrooves={lead ? 48 : 22} />
          </div>
          {gyms.length < 3 &&
            gyms.map((g) => (
              <div className="art-text" key={g.gymKey} style={fieldVars(gym(g.gymKey).color)}>
                <span>{gym(g.gymKey).name}</span>
                {g.raw.bestWeight && <Load value={g.raw.bestWeight.value} of={max} unit={unit} />}
              </div>
            ))}
        </div>
        <h2>{s.title}</h2>
        {stale && here?.raw.bestWeight && s.overall.bestWeight && (
          <p className="verdict">
            One record for all gyms would say {weight(s.overall.bestWeight.value, unit)}. At {gym(currentGym!).name}, the one to beat is{' '}
            {weight(here.raw.bestWeight.value, unit)}.
          </p>
        )}
        <dl className="caption">
          {gyms.map((g) => (
            <div key={g.gymKey}>
              <dt>
                <GymTag name={gym(g.gymKey).name} color={gym(g.gymKey).color} gymKey={g.gymKey} />
                {g.equipment.machine && <span className="muted"> {g.equipment.machine}</span>}
              </dt>
              <dd>
                {g.raw.bestWeight ? `${weight(g.raw.bestWeight.weightKg, unit)} × ${g.raw.bestWeight.reps} on ${day(g.raw.bestWeight.date)}` : '–'}
                {g.raw.bestE1rm && <span className="nowrap">, e1RM {weight(g.raw.bestE1rm.value, unit)}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </a>
    </li>
  );
}
