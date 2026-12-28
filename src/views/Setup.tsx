import { useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { day, num, weight } from '../lib/format';
import { normTag } from '../lib/assign';
import { currentGym, ensureGym, oneGym, prevDay, splitAt } from '../lib/setup';
import type { ChangeSuggestion } from '../lib/insights';
import type { Config } from '../lib/types';

/** One question for a first-time user. Answering it assigns every workout, past and future. */
export function Setup() {
  const { config, setConfig, suggestions, meta } = useApp();
  const [single, setSingle] = useState(false);
  const [name, setName] = useState('');
  if (config.gyms.length > 0) return null;
  const change = suggestions[0];

  if (change && !single) {
    return (
      <section className="setup" aria-label="Set up">
        <div className="setup-head">
          <h2>Did you change gyms around {day(change.date)}?</h2>
          <Evidence change={change} />
          {meta?.source === 'demo' && <p>This is a sample account. The names are filled in, so you only have to press the button.</p>}
        </div>
        <div className="setup-body">
          <SplitForm change={change} />
          <button className="link" onClick={() => setSingle(true)}>
            No, I always trained at the same gym
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="setup" aria-label="Set up">
      <div className="setup-head">
        <h2>Where do you train?</h2>
        <p>All your workouts go to this gym, and new ones too when you log them in Hevy. You can add more gyms later.</p>
      </div>
      <div className="setup-body">
        <form
          className="split"
          onSubmit={(e) => {
            e.preventDefault();
            if (normTag(name)) setConfig((c) => ({ ...oneGym(c, name), ignored: suggestions.map((s) => s.date) }));
          }}
        >
          <label>
            Gym name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <button className="btn btn-primary" type="submit" disabled={!normTag(name)}>
            Save gym
          </button>
        </form>
        {change && (
          <button className="link" onClick={() => setSingle(false)}>
            I changed gyms around {day(change.date)}
          </button>
        )}
      </div>
    </section>
  );
}

/** Two machines of the sample account, so effective load has something to show. */
function sampleMachines(c: Config, before: string, after: string): Config {
  const a = ensureGym(c, before);
  const b = ensureGym(a.config, after);
  return {
    ...b.config,
    equipment: [
      ...b.config.equipment,
      { gymId: a.gym.id, templateId: 'DEMO-CURL', machine: 'Cable tower, 2:1', factor: 0.5 },
      { gymId: b.gym.id, templateId: 'DEMO-CURL', machine: 'Single pulley', factor: 1 },
    ],
  };
}

/** Names on both sides of a change. A name that already exists reuses that gym. */
export function SplitForm({ change }: { change: ChangeSuggestion }) {
  const { config, setConfig, meta } = useApp();
  const demo = meta?.source === 'demo';
  // Someone with gyms already: the one they were at that day comes first.
  const then = currentGym(config, prevDay(change.date));
  const [before, setBefore] = useState(then?.name ?? (demo ? 'Old gym' : ''));
  const [after, setAfter] = useState(demo && !then ? 'New gym' : '');
  const a = normTag(before);
  const b = normTag(after);

  return (
    <form
      className="split"
      onSubmit={(e) => {
        e.preventDefault();
        if (!a || !b || a === b) return;
        setConfig((c) => {
          const next = splitAt(c, change.date, before, after);
          return demo && c.equipment.length === 0 ? sampleMachines(next, before, after) : next;
        });
      }}
    >
      <label>
        Until {day(prevDay(change.date))}
        <input value={before} onChange={(e) => setBefore(e.target.value)} placeholder="Gym before" list="gym-names" autoComplete="off" />
      </label>
      <label>
        From {day(change.date)}
        <input value={after} onChange={(e) => setAfter(e.target.value)} placeholder="Gym now" list="gym-names" autoComplete="off" />
      </label>
      <datalist id="gym-names">
        {config.gyms.map((g) => (
          <option key={g.id} value={g.name} />
        ))}
      </datalist>
      <button className="btn btn-primary" type="submit" disabled={!a || !b || a === b}>
        Split my history
      </button>
      {a && a === b ? <span className="small">Use two different names.</span> : null}
    </form>
  );
}

/** The same question for someone who already has gyms, for a move not answered yet. */
export function Suggestion() {
  const { suggestions, config, setConfig } = useApp();
  const s = suggestions[0];
  if (!s) return null;
  return (
    <section className="suggest">
      <h2>Did you change gyms around {day(s.date)}?</h2>
      <Evidence change={s} />
      <ul className="droplist">
        {s.exercises.slice(0, 6).map((e) => (
          <li key={e.templateId}>
            <a href={href('exercise', e.templateId)}>{e.title}</a>: {weight(e.before, config.unit)} to {weight(e.after, config.unit)} e1RM ({num(((e.after - e.before) / e.before) * 100, 0)}%)
          </li>
        ))}
      </ul>
      <SplitForm key={s.date} change={s} />
      <button className="link" onClick={() => setConfig((c) => ({ ...c, ignored: [...c.ignored, s.date] }))}>
        No, I stayed at the same gym
      </button>
    </section>
  );
}

/** Why True PR asks. */
function Evidence({ change }: { change: ChangeSuggestion }) {
  const down = change.exercises.filter((e) => e.after < e.before).length;
  const n = change.exercises.length;
  const what = down === n ? 'fell by more than a third' : down === 0 ? 'rose by more than half' : 'changed by more than a third';
  const held = change.steady[0];
  return (
    <p>
      {n} machine exercises {what} within days and stayed there.{' '}
      {held ? `Your ${held.title} did not (${held.change > 0 ? '+' : ''}${num(held.change * 100, 0)}%), so it was the machines, not you.` : 'Strength does not do that. Different machines do.'}
    </p>
  );
}
