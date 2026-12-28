import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { Setup } from './Setup';
import { Load } from './parts';
import { assignWorkout, localDate, routinesUsed } from '../lib/assign';
import { fieldVars } from '../lib/color';
import { day, fromUnit, num, toUnit, weight } from '../lib/format';
import { goalFor, nextRoutine, type Goal } from '../lib/targets';
import type { ExerciseSummary, SetRow } from '../lib/records';

const ALL = 'all';

/** The page to open in the gym: for each exercise of the next workout, the sets that would be a record there. */
export function Next() {
  const { workouts, rows, config, gym, home, summaries } = useApp();
  const today = localDate(new Date().toISOString());
  const [gymChoice, setGym] = useState<string | null>(null);
  const at = gymChoice && config.gyms.some((g) => g.id === gymChoice) ? gymChoice : home;
  // Routines done at this gym; if there is none yet, all of them.
  const routines = useMemo(() => {
    const here = routinesUsed(workouts.filter((w) => assignWorkout(w, config).gymId === at));
    return (here.length ? here : routinesUsed(workouts)).slice(0, 8);
  }, [workouts, config, at]);
  const guess = useMemo(() => nextRoutine(routines, today), [routines, today]);
  const [routineChoice, setRoutine] = useState<string | null>(null);
  const pick = routineChoice === ALL || routines.some((r) => r.routineId === routineChoice) ? routineChoice : (guess ?? ALL);

  const list = useMemo(() => {
    const byId = new Map(summaries.map((s) => [s.templateId, s]));
    if (pick === ALL) return summaries;
    const w = workouts.find((x) => x.routine_id === pick);
    const ids = [...new Set((w?.exercises ?? []).map((e) => config.merges[e.exercise_template_id] ?? e.exercise_template_id))];
    return ids.map((id) => byId.get(id)).filter((s): s is ExerciseSummary => s != null);
  }, [summaries, workouts, pick, config.merges]);

  const byExercise = useMemo(() => {
    const m = new Map<string, SetRow[]>();
    for (const r of rows) {
      const l = m.get(r.templateId);
      if (l) l.push(r);
      else m.set(r.templateId, [r]);
    }
    return m;
  }, [rows]);

  if (config.gyms.length === 0) {
    return (
      <div className="page page-wide">
        <Setup />
        <div className="page-head">
          <h1>What to beat</h1>
          <p>Name your gym first. Then this page lists, for your next workout, the sets that would be a record there.</p>
        </div>
      </div>
    );
  }

  const g = gym(at ?? 'none');
  return (
    <div className="page page-wide next">
      <section className="next-head" style={fieldVars(g.color)}>
        <h1>What to beat at {g.name}</h1>
        <div className="next-pick">
          {config.gyms.length > 1 && (
            <label>
              Gym
              <select value={at ?? ''} onChange={(e) => setGym(e.target.value)}>
                {config.gyms.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {routines.length > 0 && (
            <label>
              Workout
              <select value={pick ?? ALL} onChange={(e) => setRoutine(e.target.value)}>
                {routines.map((r) => (
                  <option key={r.routineId} value={r.routineId}>
                    {r.title}
                    {r.routineId === guess ? ' (next)' : ''}
                  </option>
                ))}
                <option value={ALL}>All exercises</option>
              </select>
            </label>
          )}
        </div>
      </section>
      <p className="next-lede">Any one of these sets is a record. Weights are steps you already use there.</p>
      {list.length === 0 ? (
        <p className="empty">No weighted exercises in this workout.</p>
      ) : (
        <ul className="goals">
          {list.map((s) => (
            <GoalRow key={s.templateId} s={s} at={at} rows={byExercise.get(s.templateId) ?? []} />
          ))}
        </ul>
      )}
      <p className="muted small">Repetitions come from Hevy’s table for estimated 1RM. They tell you what counts as a record, not what you should lift today.</p>
    </div>
  );
}

function GoalRow({ s, at, rows }: { s: ExerciseSummary; at: string | null; rows: SetRow[] }) {
  const { config, gym } = useApp();
  const { unit } = config;
  const here = useMemo(() => (s.anywhere ? rows : rows.filter((r) => r.gymKey === at)), [s.anywhere, rows, at]);
  const goal = useMemo(() => goalFor(here, fromUnit(unit === 'lbs' ? 5 : 2.5, unit)), [here, unit]);
  return (
    <li>
      <div className="goal-name">
        <h2>
          <a href={href('exercise', s.templateId)}>{s.title}</a>
        </h2>
        {goal ? <LastTime goal={goal} unit={unit} anywhere={s.anywhere} /> : null}
      </div>
      {goal ? <Targets goal={goal} unit={unit} /> : <Start s={s} at={at} name={gym(at ?? 'none').name} />}
    </li>
  );
}

function LastTime({ goal, unit, anywhere }: { goal: Goal; unit: 'kg' | 'lbs'; anywhere: boolean }) {
  const { last, best } = goal;
  const same = last.every((r) => r.weightKg === last[0].weightKg);
  const sets = same ? `${weight(last[0].weightKg, unit)} × ${last.map((r) => r.reps).join(', ')}` : last.map((r) => `${num(toUnit(r.weightKg, unit))} × ${r.reps}`).join(', ');
  return (
    <p className="small muted">
      Last time: {sets}, on {day(last[0].date)}.{' '}
      {best.bestE1rm ? `Record: ${weight(best.bestE1rm.weightKg, unit)} × ${best.bestE1rm.reps}` : `Record: ${weight(best.bestWeight!.weightKg, unit)}`}
      {anywhere ? ', at any gym.' : '.'}
    </p>
  );
}

export function Targets({ goal, unit }: { goal: Goal; unit: 'kg' | 'lbs' }) {
  const top = Math.max(...goal.targets.map((t) => t.weightKg));
  return (
    <ul className="targets">
      {goal.targets.map((t) => (
        <li key={t.weightKg}>
          <Load value={t.weightKg} of={top} unit={unit} />
          <span className="target-reps">
            {goal.best.bestE1rm ? `× ${t.reps}` : 'for any reps'}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** First time at this gym: an equivalent of the last weight elsewhere, if the machines have been compared. */
function Start({ s, at, name }: { s: ExerciseSummary; at: string | null; name: string }) {
  const { config, gym } = useApp();
  const from = s.byGym.find((g) => g.equipment.calibrated && g.raw.bestWeight);
  const here = config.equipment.find((e) => e.templateId === s.templateId && e.gymId === at);
  if (from?.raw.bestWeight && here) {
    const kg = (from.raw.bestWeight.weightKg * from.equipment.factor) / here.factor;
    return (
      <p className="goal-start">
        First time at {name}. Your best at {gym(from.gymKey).name} is about {weight(kg, config.unit)} × {from.raw.bestWeight.reps} here.
      </p>
    );
  }
  return <p className="goal-start">First time at {name}. Whatever you lift is the mark to beat.</p>;
}
