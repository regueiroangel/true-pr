import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { Strip } from './Strip';
import { Suggestion } from './Setup';
import { GymSelect } from './GymSelect';
import { fieldVars } from '../lib/color';
import { href } from '../router';
import { assignWorkout, findOverlaps, gymTags, localDate, reason, routinesUsed, unknownTags } from '../lib/assign';
import { ensureGym } from '../lib/setup';
import { newId } from '../lib/ids';
import { day } from '../lib/format';
import type { DateRule } from '../lib/types';

export function Assign() {
  const { config, setConfig, workouts, suggestions, gym } = useApp();
  const overlaps = useMemo(() => findOverlaps(config.rules), [config.rules]);
  const [showAll, setShowAll] = useState(false);
  const [allRoutines, setAllRoutines] = useState(false);
  const routines = useMemo(() => routinesUsed(workouts), [workouts]);
  const unknown = useMemo(() => unknownTags(workouts, config.gyms), [workouts, config.gyms]);

  if (config.gyms.length === 0) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Where you trained</h1>
        </div>
        <p className="empty">
          Name your gym first. <a href={href('records')}>Set it up</a>
        </p>
      </div>
    );
  }

  const assigned = workouts.map((w) => ({ w, a: assignWorkout(w, config), date: localDate(w.start_time) }));
  const unassigned = assigned.filter((x) => x.a.gymId == null).length;
  const shown = showAll ? assigned : assigned.slice(0, 40);

  function addRule(r: Partial<DateRule> = {}) {
    setConfig((c) => ({ ...c, rules: [...c.rules, { id: newId('rule'), gymId: r.gymId ?? c.gyms[0].id, from: r.from ?? null, to: r.to ?? null, createdAt: Date.now() }] }));
  }
  function updateRule(id: string, patch: Partial<DateRule>) {
    setConfig((c) => ({ ...c, rules: c.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  }
  function removeRule(id: string) {
    setConfig((c) => ({ ...c, rules: c.rules.filter((r) => r.id !== id) }));
  }
  /** A routine kept after a move starts counting on the day its gym did. */
  function setRoutine(routineId: string, gymId: string) {
    setConfig((c) => {
      const rest = c.routines.filter((r) => r.routineId !== routineId);
      if (!gymId) return { ...c, routines: rest };
      const starts = c.rules.filter((r) => r.gymId === gymId).map((r) => r.from);
      const from = starts.length === 0 || starts.includes(null) ? null : starts.sort()[0];
      return { ...c, routines: [...rest, { routineId, gymId, from }] };
    });
  }
  function setRoutineFrom(routineId: string, from: string | null) {
    setConfig((c) => ({ ...c, routines: c.routines.map((r) => (r.routineId === routineId ? { ...r, from } : r)) }));
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Where you trained</h1>
        <p>
          Every workout finds its gym by itself, new ones too. True PR looks at four things and stops at the first that answers: your choice for that
          workout, a gym hashtag in Hevy, its routine, its date.
        </p>
      </div>

      <Strip
        items={assigned.map(({ w, a, date }) => ({ id: w.id, date, color: gym(a.gymId ?? 'none').color, name: gym(a.gymId ?? 'none').name }))}
        mark={config.rules.length === 0 ? suggestions[0]?.date : null}
      />

      <Suggestion />

      <section className="rules">
        <h2>Date ranges</h2>
        {config.rules.length === 0 && <p className="muted">No ranges yet. Add one per gym, for example “Old gym, until 7 Sep 2026”. A range without an end also covers the workouts you have not done yet.</p>}
        <ul className="rulelist">
          {config.rules.map((r) => (
            <li key={r.id} className="rule" style={fieldVars(gym(r.gymId).color)}>
              <label>
                Gym
                <select value={r.gymId} onChange={(e) => updateRule(r.id, { gymId: e.target.value })}>
                  {config.gyms.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input type="date" value={r.from ?? ''} onChange={(e) => updateRule(r.id, { from: e.target.value || null })} />
              </label>
              <label>
                To
                <input type="date" value={r.to ?? ''} onChange={(e) => updateRule(r.id, { to: e.target.value || null })} />
              </label>
              <span className="rule-desc small">
                {r.from ? day(r.from) : 'Any time before'} to {r.to ? day(r.to) : 'now'}
                {r.from && r.to && r.to < r.from ? '. “To” is before “From”: this range matches nothing.' : ''}
              </span>
              <button className="btn btn-small btn-danger" onClick={() => removeRule(r.id)} aria-label={`Delete range for ${gym(r.gymId).name}`}>
                Delete
              </button>
            </li>
          ))}
        </ul>
        <button className="btn" onClick={() => addRule()}>
          Add date range
        </button>
        {overlaps.length > 0 && (
          <p className="callout">
            {overlaps.length === 1 ? 'Two ranges overlap' : `${overlaps.length} pairs of ranges overlap`}: {overlaps.map((o) => `${gym(o.a.gymId).name} and ${gym(o.b.gymId).name}`).join('; ')}.
            The range that starts later wins on shared days.
          </p>
        )}
      </section>

      <section className="rules">
        <h2>Hashtags in Hevy</h2>
        <p className="lead">
          Training somewhere else for a day? Write the gym as a hashtag in the workout description or title when you save it in Hevy. Capitals, accents and hyphens
          do not matter.
        </p>
        <ul className="taglist">
          {config.gyms.map((g) => (
            <li key={g.id} style={fieldVars(g.color)}>
              {gymTags(g).map((t) => (
                <code key={t}>#{t}</code>
              ))}
            </li>
          ))}
        </ul>
        {unknown.length > 0 && (
          <div className="unknown">
            <p>Hashtags in your workouts that are not a gym yet. Is one of them a gym?</p>
            <div className="row">
              {unknown.slice(0, 6).map((t) => (
                <button key={t.tag} className="btn btn-small" onClick={() => setConfig((c) => ensureGym(c, t.tag).config)}>
                  Add #{t.tag} ({t.count})
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {routines.length > 0 && (
        <section className="rules">
          <h2>Routines</h2>
          <p className="lead">If you always do a routine at the same gym, say so once. It beats the date.</p>
          <ul className="routines">
            {(allRoutines ? routines : routines.slice(0, 6)).map((r) => {
              const set = config.routines.find((x) => x.routineId === r.routineId);
              return (
                <li key={r.routineId}>
                  <span>
                    <strong>{r.title}</strong>
                    <span className="muted small">
                      {r.count} {r.count === 1 ? 'workout' : 'workouts'}, last on {day(r.lastDate)}
                    </span>
                  </span>
                  <label>
                    Always at
                    <select value={set?.gymId ?? ''} onChange={(e) => setRoutine(r.routineId, e.target.value)} className="gymselect" style={{ ['--gym' as string]: gym(set?.gymId ?? 'none').color }}>
                      <option value="">No fixed gym</option>
                      {config.gyms.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {set && (
                    <label>
                      Since
                      <input type="date" value={set.from ?? ''} onChange={(e) => setRoutineFrom(r.routineId, e.target.value || null)} />
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          {!allRoutines && routines.length > 6 && (
            <button className="btn" onClick={() => setAllRoutines(true)}>
              Show all {routines.length} routines
            </button>
          )}
        </section>
      )}

      <section className="wlist">
        <h2>Workouts</h2>
        <p className="muted">
          {workouts.length - unassigned} of {workouts.length} assigned.
          {Object.keys(config.overrides).length > 0 && (
            <>
              {' '}
              {Object.keys(config.overrides).length} set by hand.{' '}
              <button className="link" onClick={() => setConfig((c) => ({ ...c, overrides: {} }))}>
                Clear choices made by hand
              </button>
            </>
          )}
        </p>
        <table className="wtable">
          <thead>
            <tr>
              <th>Date</th>
              <th>Workout</th>
              <th>Gym</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ w, a, date }) => (
              <tr key={w.id}>
                <td className="nowrap">{day(date)}</td>
                <td>{w.title}</td>
                <td>
                  <GymSelect w={w} id={`ov-${w.id}`} label={`Gym for ${w.title} on ${day(date)}`} />
                </td>
                <td className="why small">{reason(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!showAll && assigned.length > shown.length && (
          <button className="btn" onClick={() => setShowAll(true)}>
            Show all {assigned.length} workouts
          </button>
        )}
      </section>
    </div>
  );
}
