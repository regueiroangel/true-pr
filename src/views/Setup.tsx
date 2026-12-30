import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { day, num, weight } from '../lib/format';
import { localDate, normTag } from '../lib/assign';
import { currentGym, ensureGym, firstDay, gymHistory, historyProblem, prevDay, splitAt, type HistoryProblem, type Stay } from '../lib/setup';
import { openSuggestions, type ChangeSuggestion } from '../lib/insights';
import type { Config } from '../lib/types';

/** Gyms asked for at first. More can be added. */
const ROWS = 3;
/** Changes the question names at first, one less than the gyms: the latest ones. */
export const asked = (all: ChangeSuggestion[]): ChangeSuggestion[] => [...all].sort((a, b) => b.date.localeCompare(a.date)).slice(0, ROWS - 1);

const problemText = (p: HistoryProblem): string => {
  if (p.kind === 'now') return 'Name the gym where you train now.';
  if (p.kind === 'date') return `Add your last day at ${p.name.trim()}. A rough date is fine.`;
  if (p.kind === 'same') return `${p.name.trim()} is there twice in a row. Leave one of them empty.`;
  return `Your last day at ${p.name.trim()} has to be before your last day at ${p.after.trim()}.`;
};

/** One question for a first-time user: the last gyms. Answering it assigns every workout, past and future. */
export function Setup() {
  const { config, suggestions, meta } = useApp();
  // Latest first, like the rows of the form.
  const changes = useMemo(() => [...suggestions].sort((a, b) => b.date.localeCompare(a.date)), [suggestions]);
  if (config.gyms.length > 0) return null;
  const shown = asked(changes);

  return (
    <section className="setup" aria-label="Set up">
      <div className="setup-head">
        <h2>{shown.length > 0 ? `Did you change gyms around ${shown.map((c) => day(c.date)).join(' and ')}?` : 'Where do you train?'}</h2>
        {shown.map((c) => (
          <Evidence key={c.date} change={c} on={shown.length > 1} />
        ))}
        <p>Name your last gyms and every workout finds its own. New ones go to the first. Always the same gym? Fill in only that one.</p>
        {meta?.source === 'demo' && <p>This is a sample account. The names are filled in, so you only have to press the button.</p>}
      </div>
      <div className="setup-body">
        <HistoryForm key={changes.map((c) => c.date).join()} changes={changes} />
      </div>
    </section>
  );
}

/** The last gyms, latest first, with the days True PR found already filled in. */
function HistoryForm({ changes }: { changes: ChangeSuggestion[] }) {
  const { setConfig, meta } = useApp();
  const demo = meta?.source === 'demo';
  const today = localDate(new Date().toISOString());
  const blank = (i: number): Stay => ({ name: '', until: i > 0 && changes[i - 1] ? prevDay(changes[i - 1].date) : '' });
  const [stays, setStays] = useState<Stay[]>(() => Array.from({ length: ROWS }, (_, i) => ({ ...blank(i), name: demo ? (['New gym', 'Old gym'][i] ?? '') : '' })));
  const edit = (i: number, patch: Partial<Stay>) => setStays((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const problem = historyProblem(stays);
  const started = stays.some((s) => normTag(s.name));
  // Moves found before the ones on screen.
  const earlier = changes.slice(stays.length - 1).map((c) => prevDay(c.date));
  const start = problem ? null : firstDay(stays, earlier);
  const oldest = stays.findLast((s) => normTag(s.name))?.name.trim();
  const several = stays.slice(1).some((s) => normTag(s.name));

  return (
    <form
      className="history"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        setConfig((c) => {
          const next = gymHistory(c, stays, earlier);
          // With one gym there was no move at all. Otherwise only the days on screen are answered.
          const answered = several ? changes.slice(0, stays.length - 1) : changes;
          const ignored = [...next.ignored, ...openSuggestions(answered, next).map((s) => s.date)];
          return { ...(demo && normTag(stays[1].name) && c.equipment.length === 0 ? sampleMachines(next, stays[1].name, stays[0].name) : next), ignored };
        });
      }}
    >
      {stays.map((s, i) => (
        <fieldset key={i}>
          <legend>{i === 0 ? 'Where you train now' : i === 1 ? 'The gym before' : 'And before that'}</legend>
          <label>
            Gym name
            <input value={s.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder={i === 0 ? '' : 'Leave empty if none'} autoComplete="off" />
          </label>
          {i > 0 && (
            <label>
              Last day there
              <input type="date" value={s.until} max={today} onChange={(e) => edit(i, { until: e.target.value })} />
            </label>
          )}
        </fieldset>
      ))}
      <button className="link" type="button" onClick={() => setStays((l) => [...l, blank(l.length)])}>
        Add an earlier gym
      </button>
      <button className="btn btn-primary" type="submit" disabled={problem !== null}>
        {several ? 'Split my history' : 'Save gym'}
      </button>
      <p className="small" role="status">
        {started && problem ? problemText(problem) : start ? `${oldest} starts on ${day(start)}, the move found before it. Older workouts stay without a gym until you name one.` : ''}
      </p>
    </form>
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
function SplitForm({ change }: { change: ChangeSuggestion }) {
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

/** Why True PR asks. `on` names the day, for when there are several. */
function Evidence({ change, on = false }: { change: ChangeSuggestion; on?: boolean }) {
  const down = change.exercises.filter((e) => e.after < e.before).length;
  const n = change.exercises.length;
  const what = down === n ? 'fell by more than a third' : down === 0 ? 'rose by more than half' : 'changed by more than a third';
  const held = change.steady[0];
  return (
    <p>
      {on && `${day(change.date)}: `}
      {n} machine exercises {what} within days and stayed there.{' '}
      {held ? `Your ${held.title} did not (${held.change > 0 ? '+' : ''}${num(held.change * 100, 0)}%), so it was the machines, not you.` : 'Strength does not do that. Different machines do.'}
    </p>
  );
}
