import { useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { fieldVars } from '../lib/color';
import { findOverlaps, gymTags, routinesUsed, unknownTags } from '../lib/assign';
import { ensureGym } from '../lib/setup';
import { newId } from '../lib/ids';
import { day } from '../lib/format';
import type { DateRule } from '../lib/types';

function Signal({ title, state, open, children }: { title: string; state: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="signal" open={open}>
      <summary>
        <h3>{title}</h3>
        <span className="muted">{state}</span>
      </summary>
      <div className="signal-body">{children}</div>
    </details>
  );
}

/** The three ways a workout finds its gym by itself: date, hashtag, routine. */
export function Signals() {
  const { config, setConfig, workouts, gym } = useApp();
  const overlaps = useMemo(() => findOverlaps(config.rules), [config.rules]);
  const [allRoutines, setAllRoutines] = useState(false);
  const routines = useMemo(() => routinesUsed(workouts), [workouts]);
  const unknown = useMemo(() => unknownTags(workouts, config.gyms), [workouts, config.gyms]);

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
    <>
      <Signal title="By date" state={config.rules.length === 0 ? 'No dates yet' : `${config.rules.length} ${config.rules.length === 1 ? 'range' : 'ranges'}`} open>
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
      </Signal>

      <Signal title="By hashtag in Hevy" state={config.gyms.map((g) => `#${gymTags(g)[0]}`).join(' ')} open={unknown.length > 0}>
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
      </Signal>

      {routines.length > 0 && (
        <Signal title="By routine" state={config.routines.length === 0 ? 'None fixed' : `${config.routines.length} fixed`} open={config.routines.length > 0}>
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
        </Signal>
      )}

    </>
  );
}
