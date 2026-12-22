import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { Strip } from './Strip';
import { fieldVars } from '../lib/color';
import { href } from '../router';
import { assignWorkout, findOverlaps, localDate } from '../lib/assign';
import { newId } from '../lib/ids';
import { day, num, weight } from '../lib/format';
import { NO_GYM, type DateRule } from '../lib/types';

function prevDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function Assign() {
  const { config, setConfig, workouts, suggestions, gym } = useApp();
  const overlaps = useMemo(() => findOverlaps(config.rules), [config.rules]);
  const [showAll, setShowAll] = useState(false);

  if (config.gyms.length === 0) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Where you trained</h1>
        </div>
        <p className="empty">
          Add a gym first. <a href={href('gyms')}>Add gyms</a>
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
  function setOverride(workoutId: string, value: string) {
    setConfig((c) => {
      const overrides = { ...c.overrides };
      if (value === '') delete overrides[workoutId];
      else overrides[workoutId] = value;
      return { ...c, overrides };
    });
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Where you trained</h1>
        <p>
          Date ranges assign workouts to gyms. Both dates are included. If ranges overlap, the one that starts later wins. A choice on a single workout
          beats any range.
        </p>
      </div>

      <Strip
        items={assigned.map(({ w, a, date }) => ({ id: w.id, date, color: gym(a.gymId ?? 'none').color, name: gym(a.gymId ?? 'none').name }))}
        mark={config.rules.length === 0 ? suggestions[0]?.date : null}
      />

      {suggestions.length > 0 && <Suggestion />}

      <section className="rules">
        <h2>Date ranges</h2>
        {config.rules.length === 0 && <p className="muted">No ranges yet. Add one per gym, for example “Old gym, until 7 Sep 2026”.</p>}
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
            </tr>
          </thead>
          <tbody>
            {shown.map(({ w, a, date }) => (
              <tr key={w.id}>
                <td className="nowrap">{day(date)}</td>
                <td>{w.title}</td>
                <td>
                  <label className="sr-only" htmlFor={`ov-${w.id}`}>
                    Gym for {w.title} on {day(date)}
                  </label>
                  <select id={`ov-${w.id}`} value={config.overrides[w.id] ?? ''} onChange={(e) => setOverride(w.id, e.target.value)} style={{ ['--gym' as string]: gym(a.gymId ?? 'none').color }} className="gymselect">
                    <option value="">{a.source === 'override' ? 'Follow date ranges' : `By date: ${a.gymId ? gym(a.gymId).name : 'no gym'}`}</option>
                    {config.gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                    <option value={NO_GYM}>No gym</option>
                  </select>
                </td>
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

function Suggestion() {
  const { suggestions, config, setConfig } = useApp();
  const s = suggestions[0];
  const [before, setBefore] = useState(config.gyms[0]?.id ?? '');
  const [after, setAfter] = useState(config.gyms[1]?.id ?? config.gyms[0]?.id ?? '');
  // Any range that starts or ends between the last session before the drop and the drop describes this change.
  const last = s.exercises.reduce((m, e) => (e.beforeDate > m ? e.beforeDate : m), '');
  const already = config.rules.some((r) => (r.from != null && r.from > last && r.from <= s.date) || (r.to != null && r.to >= last && r.to < s.date));

  if (already) return null; // answered

  function apply() {
    const now = Date.now();
    setConfig((c) => ({
      ...c,
      rules: [
        ...c.rules,
        { id: newId('rule'), gymId: before, from: null, to: prevDay(s.date), createdAt: now },
        { id: newId('rule'), gymId: after, from: s.date, to: null, createdAt: now + 1 },
      ],
    }));
  }

  return (
    <section className="suggest">
      <h2>Possible gym or equipment change on {day(s.date)}</h2>
      <p>
        On {day(s.date)}, {s.exercises.length} exercises had their best estimated 1RM fall by more than a third compared with the session before. Strength does not
        usually drop like that in many lifts on one day. Different equipment does.
      </p>
      <ul className="droplist">
        {s.exercises.slice(0, 6).map((e) => (
          <li key={e.templateId}>
            <a href={href('exercise', e.templateId)}>{e.title}</a>: {weight(e.before, config.unit)} to {weight(e.after, config.unit)} e1RM (
            {num(((e.after - e.before) / e.before) * 100, 0)}%)
          </li>
        ))}
      </ul>
      {config.gyms.length < 2 ? (
        <p className="muted small">
          Add a second gym to split your history here. <a href={href('gyms')}>Add gym</a>
        </p>
      ) : (
        <div className="split">
          <label>
            Until {day(prevDay(s.date))}
            <select value={before} onChange={(e) => setBefore(e.target.value)}>
              {config.gyms.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            From {day(s.date)}
            <select value={after} onChange={(e) => setAfter(e.target.value)}>
              {config.gyms.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" onClick={apply} disabled={before === after}>
            Split history on {day(s.date)}
          </button>
          {before === after && <span className="muted small">Pick two different gyms.</span>}
        </div>
      )}
    </section>
  );
}
