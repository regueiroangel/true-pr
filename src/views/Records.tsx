import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { GymTag, Rec } from './parts';
import { Setup } from './Setup';
import { NO_GYM_KEY, type ExerciseSummary } from '../lib/records';
import { weight } from '../lib/format';
import { E1RM_FORMULA_LABEL } from '../lib/e1rm';

export function Records() {
  const { summaries, config, gym, workouts } = useApp();
  const [q, setQ] = useState('');
  const [onlyMixed, setOnlyMixed] = useState(false);
  const currentGym = useMemo(() => {
    const latest = summaries.flatMap((s) => s.byGym).sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? ''))[0];
    return latest?.gymKey ?? null;
  }, [summaries]);

  const list = summaries.filter((s) => (!q || s.title.toLowerCase().includes(q.toLowerCase())) && (!onlyMixed || s.byGym.length > 1));
  const mixedCount = summaries.filter((s) => s.byGym.length > 1).length;

  return (
    <div className="page">
      <Setup />
      <div className="page-head">
        <h1>Records by gym</h1>
        <p className="muted">
          {workouts.length} workouts, {summaries.length} weighted exercises. Estimated 1RM uses {E1RM_FORMULA_LABEL}.{' '}
          {config.includeWarmups ? 'Warm-up sets included.' : 'Warm-up sets excluded.'}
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
      {list.length === 0 ? (
        <p className="empty">{q ? `No exercise matches “${q}”.` : 'No weighted sets yet. Log a workout with weight and reps in Hevy, then sync.'}</p>
      ) : (
        <ul className="exlist">
          {list.map((s) => (
            <ExerciseRow key={s.templateId} s={s} currentGym={currentGym} unit={config.unit} gym={gym} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ExerciseRow({ s, currentGym, unit, gym }: { s: ExerciseSummary; currentGym: string | null; unit: 'kg' | 'lbs'; gym: ReturnType<typeof useApp>['gym'] }) {
  const overallGym = s.overallGymKey.bestWeight;
  const here = s.byGym.find((g) => g.gymKey === currentGym);
  const stale = s.byGym.length > 1 && overallGym && here && overallGym !== currentGym && currentGym !== NO_GYM_KEY;
  return (
    <li className="exrow">
      <a className="exrow-link" href={href('exercise', s.templateId)}>
        <div className="exrow-head">
          <h3>{s.title}</h3>
          {s.equipment && <span className="muted small">{s.equipment.replace('_', ' ')}</span>}
        </div>
        {stale && here?.raw.bestWeight && s.overall.bestWeight && (
          <p className="verdict">
            A gym-blind tracker shows {weight(s.overall.bestWeight.value, unit)}, set at {gym(overallGym).name}. At {gym(currentGym!).name} your best is{' '}
            {weight(here.raw.bestWeight.value, unit)}.
          </p>
        )}
        <div className="gymcols">
          {s.byGym.map((g) => {
            const info = gym(g.gymKey);
            return (
              <div className="gymcol" key={g.gymKey} style={{ ['--gym' as string]: info.color }}>
                <div className="gymcol-head">
                  <GymTag name={info.name} color={info.color} gymKey={g.gymKey} />
                  {g.equipment.machine && <span className="muted small">{g.equipment.machine}</span>}
                </div>
                <dl className="mini">
                  <div>
                    <dt>Best weight</dt>
                    <dd>
                      <Rec hit={g.raw.bestWeight} unit={unit} kind="weight" />
                    </dd>
                  </div>
                  <div>
                    <dt>Best e1RM</dt>
                    <dd>
                      <Rec hit={g.raw.bestE1rm} unit={unit} kind="e1rm" />
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      </a>
    </li>
  );
}
