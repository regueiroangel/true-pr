import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { Setup, Suggestion } from './Setup';
import { Signals } from './Signals';
import { Strip } from './Strip';
import { href } from '../router';
import { fieldVars } from '../lib/color';
import { GYM_COLORS, GYM_COLOR_NAMES } from '../lib/ids';
import { loadWidth } from '../lib/disc';
import { day, num } from '../lib/format';
import { assignWorkout, gymTags, localDate, normTag, workoutTags } from '../lib/assign';
import { currentGym, ensureGym, oneGym, removeGym, trainHereNow } from '../lib/setup';
import type { Gym } from '../lib/types';

export function Gyms() {
  const { config, setConfig, workouts, summaries, findings, suggestions, gym } = useApp();
  const [name, setName] = useState('');
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts) {
      const a = assignWorkout(w, config);
      const k = a.gymId ?? 'none';
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [workouts, config]);
  const titles = useMemo(() => Object.fromEntries(summaries.map((s) => [s.templateId, s.title])), [summaries]);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!normTag(name)) return;
    // The first gym takes the whole history: there is nowhere else a workout could be.
    setConfig((c) => (c.gyms.length === 0 && c.rules.length === 0 ? oneGym(c, name) : ensureGym(c, name).config));
    setName('');
  }

  const strip = useMemo(() => {
    if (config.gyms.length === 0 && findings.stretches.length > 1) {
      // Colour the preview strip from detected stretches (returns share the same colour before saving).
      const byWorkout = new Map<string, number>();
      for (const s of findings.stretches) {
        for (let i = s.from; i <= s.to; i++) byWorkout.set(findings.workouts[i].id, s.gym);
      }
      return workouts.map((w) => {
        const gIdx = byWorkout.get(w.id);
        const color = gIdx != null ? GYM_COLORS[gIdx % GYM_COLORS.length] : gym('none').color;
        return { id: w.id, date: localDate(w.start_time), color, name: gIdx != null ? `Gym ${gIdx + 1}` : 'No gym set' };
      });
    }
    return workouts
      .map((w) => ({ w, g: gym(assignWorkout(w, config).gymId ?? 'none') }))
      .map(({ w, g }) => ({ id: w.id, date: localDate(w.start_time), color: g.color, name: g.name }));
  }, [workouts, config, findings, gym]);
  const missing = counts.get('none') ?? 0;

  if (config.gyms.length === 0) {
    return (
      <div className="page page-wide">
        <Setup />
        <div className="page-head">
          <h1>Gyms</h1>
          <p>Answer the question above and every workout, past and future, finds its gym.</p>
        </div>
        <Strip items={strip} />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Gyms</h1>
        <p>New workouts go to the gym where you train now. When you move, press “I train here now” on the new one.</p>
      </div>
      <Strip items={strip} marks={suggestions.slice(0, 1).map((s) => s.date)} />
      <Suggestion />
      {findings.mixedStreams.length > 0 && (
        <p className="callout">
          Workouts under {findings.mixedStreams.map((k) => gym(k).name).join(' and ')} jump between machines too often for date ranges. Tag other gyms in Hevy with <code>#gymname</code> or link routines below.
        </p>
      )}
      <div className="gymlist">
        {config.gyms.map((g) => (
          <GymCard key={g.id} g={g} count={counts.get(g.id) ?? 0} titles={titles} of={Math.max(...config.gyms.map((x) => counts.get(x.id) ?? 0))} />
        ))}
      </div>
      <form className="inline-form" onSubmit={add}>
        <label className="sr-only" htmlFor="gym-name">
          Gym name
        </label>
        <input id="gym-name" placeholder="Another gym" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <button className="btn btn-primary" type="submit" disabled={!normTag(name)}>
          Add gym
        </button>
      </form>

      <section className="signals">
        <h2>How a workout finds its gym</h2>
        <p>
          The most specific answer wins: your own choice, then a hashtag, then the routine, then the date.{' '}
          <a href={href('workouts')}>{missing > 0 ? `See the ${missing} without a gym` : `See all ${workouts.length} workouts`}</a>
        </p>
        <Signals />
      </section>
    </div>
  );
}

function GymCard({ g, count, titles, of }: { g: Gym; count: number; titles: Record<string, string>; of: number }) {
  const { config, setConfig, workouts, setNotice } = useApp();
  const today = localDate(new Date().toISOString());
  const isCurrent = currentGym(config, today)?.id === g.id;
  const [tags, setTags] = useState((g.tags ?? []).join(' '));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(g.name);
  const [notes, setNotes] = useState(g.notes ?? '');
  const [color, setColor] = useState(g.color);
  const equipment = config.equipment.filter((e) => e.gymId === g.id);
  /** Two gyms in one colour could not be told apart: they swap. */
  const owner = color === g.color ? undefined : config.gyms.find((x) => x.id !== g.id && x.color === color);

  function edit() {
    setName(g.name);
    setNotes(g.notes ?? '');
    setTags((g.tags ?? []).join(' '));
    setColor(g.color);
    setEditing(true);
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!normTag(name)) return;
    const extra = tags.split(/[\s,#]+/).filter((t) => normTag(t));
    // Renaming a gym must not lose the workouts tagged with its old name.
    const old = normTag(g.name);
    if (old !== normTag(name) && !extra.some((t) => normTag(t) === old) && workouts.some((w) => workoutTags(w).some((t) => normTag(t) === old))) extra.push(old);
    setTags(extra.join(' '));
    setConfig((c) => ({ ...c, gyms: c.gyms.map((x) => (x.id === g.id ? { ...x, name: name.trim(), color, notes: notes.trim() || undefined, tags: extra } : x.color === color ? { ...x, color: g.color } : x)) }));
    setEditing(false);
  }
  function remove() {
    if (!window.confirm(`Delete ${g.name}? Its dates, routines, machines and choices made by hand are removed too. Your Hevy workouts are not touched.`)) return;
    setConfig((c) => removeGym(c, g.id));
  }

  return (
    <section className="gymcard" style={fieldVars(editing ? color : g.color)}>
      {editing ? (
        <form className="stack-form" onSubmit={save}>
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset className="color-pick">
            <legend>Colour</legend>
            <div className="plates">
              {GYM_COLORS.map((c, i) => (
                <label key={c} style={fieldVars(c)} title={GYM_COLOR_NAMES[i]}>
                  <input type="radio" name={`colour-${g.id}`} checked={color === c} onChange={() => setColor(c)} aria-label={GYM_COLOR_NAMES[i]} />
                </label>
              ))}
            </div>
            {owner && (
              <p className="small" role="status">
                {owner.name} has this colour now. When you save, they swap.
              </p>
            )}
          </fieldset>
          <label>
            Notes
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Address, opening hours, anything" />
          </label>
          <label>
            Other hashtags for this gym in Hevy
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="e.g. bf downtown" autoCapitalize="none" />
          </label>
          <div className="row">
            <button className="btn btn-primary" type="submit">
              Save gym
            </button>
            <button className="btn btn-ink" type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <header>
          <h2 style={{ fontStretch: `${loadWidth(of ? count / of : 1)}%` }}>{g.name}</h2>
          <p>
            {count} {count === 1 ? 'workout' : 'workouts'}. {isCurrent ? 'New ones go here.' : ''}
          </p>
          <p className="gymcard-tags">
            {gymTags(g).map((t) => (
              <code key={t}>#{t}</code>
            ))}
          </p>
        </header>
      )}
      {g.notes && !editing && <p>{g.notes}</p>}
      {equipment.length > 0 ? (
        <table className="equip-table">
          <thead>
            <tr>
              <th>Exercise</th>
              <th>Machine</th>
              <th>Load factor</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map((e) => (
              <tr key={e.templateId}>
                <td>
                  <a href={href('exercise', e.templateId)}>{titles[e.templateId] ?? e.templateId}</a>
                </td>
                <td>{e.machine || (e.estimated ? 'From your sessions' : 'Not named')}</td>
                <td>
                  {e.estimated && '≈'}
                  {num(e.factor, 3)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {!editing && (
        <div className="row">
          {!isCurrent && (
            <button
              className="btn btn-small btn-ink"
              onClick={() => {
                setConfig((c) => trainHereNow(c, g.id, today));
                setNotice(config.rules.length === 0 ? `All your workouts go to ${g.name}.` : `From ${day(today)}, new workouts go to ${g.name}. If you moved earlier, change the date below.`);
              }}
            >
              I train here now
            </button>
          )}
          <button className="btn btn-small btn-ink" onClick={edit}>
            Edit
          </button>
          <button className="btn btn-small btn-ink" onClick={remove}>
            Delete
          </button>
        </div>
      )}
    </section>
  );
}
