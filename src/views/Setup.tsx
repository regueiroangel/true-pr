import { useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { day, num, weight } from '../lib/format';
import { normTag } from '../lib/assign';
import { ensureGym, oneGym, prevDay, splitAt } from '../lib/setup';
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
          <p>
            {change.exercises.length} exercises fell by more than a third that day and stayed down. Strength does not do that. Different machines do.
          </p>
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
            if (normTag(name)) setConfig((c) => oneGym(c, name));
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
  const [before, setBefore] = useState(config.gyms[0]?.name ?? (demo ? 'Old gym' : ''));
  const [after, setAfter] = useState(config.gyms[1]?.name ?? (demo ? 'New gym' : ''));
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

/** The same question for someone who already has gyms (Where page). Hidden once a range answers it. */
export function Suggestion() {
  const { suggestions, config } = useApp();
  const s = suggestions[0];
  if (!s) return null;
  // Any range that starts or ends between the last session before the drop and the drop describes this change.
  const last = s.exercises.reduce((m, e) => (e.beforeDate > m ? e.beforeDate : m), '');
  const answered = config.rules.some((r) => (r.from != null && r.from > last && r.from <= s.date) || (r.to != null && r.to >= last && r.to < s.date));
  if (answered) return null;

  return (
    <section className="suggest">
      <h2>Did you change gyms around {day(s.date)}?</h2>
      <p>
        {s.exercises.length} exercises had their best estimated 1RM fall by more than a third and stay down. Strength does not usually do that in many lifts at
        once. Different equipment does.
      </p>
      <ul className="droplist">
        {s.exercises.slice(0, 6).map((e) => (
          <li key={e.templateId}>
            <a href={href('exercise', e.templateId)}>{e.title}</a>: {weight(e.before, config.unit)} to {weight(e.after, config.unit)} e1RM (
            {num(((e.after - e.before) / e.before) * 100, 0)}%)
          </li>
        ))}
      </ul>
      <SplitForm change={s} />
    </section>
  );
}
