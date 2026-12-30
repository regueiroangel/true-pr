import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { GymField, useSideBySide } from './GymField';
import { day, dayMonth, num, toUnit } from '../lib/format';
import { assignWorkout, localDate, normTag } from '../lib/assign';
import { fieldVars } from '../lib/color';
import { loadWidth } from '../lib/disc';
import { nextGymColor } from '../lib/ids';
import {
  assignVisit,
  currentGym,
  ensureGym,
  gymHistory,
  historyProblem,
  moveBoundary,
  nextDay,
  overridePrecedence,
  prevDay,
  settle,
  splitAt,
  trainHereFrom,
  type Stay,
} from '../lib/setup';
import { dismissKey, openSuggestions, type ChangeSuggestion } from '../lib/insights';
import type { Config } from '../lib/types';

/** One side of a change, as the logbook paints it. */
interface Side {
  name: string;
  color: string;
}

/** One question for a first-time user: which gyms. Answering it assigns every workout, past and future. */
export function Setup() {
  const { config, suggestions, findings } = useApp();
  const changes = useMemo(
    () => [...suggestions].filter((s) => s.kind === 'move' || s.kind === 'recent').sort((a, b) => b.date.localeCompare(a.date)),
    [suggestions],
  );
  if (config.gyms.length > 0) return null;

  return <SetupPanel key={changes.map((c) => c.date).join()} changes={changes} mixed={findings.mixed} />;
}

/** A gym on screen. Rows are kept latest first, as `gymHistory` takes them, and shown oldest first. */
interface Row extends Stay {
  key: number;
  /** The change found on the day this stay ended. Absent for a gym added by hand, and for the gym of today. */
  change: ChangeSuggestion | null;
  /** Rows with the same number have the same machines: someone went back to a gym. */
  stretch: number | null;
  typed?: boolean;
  /** The day was chosen on a workout, so there is nothing left to ask about it. */
  picked?: boolean;
}

/** "around 4 Jun and 8 Sep 2026": the year once when it is the same. */
function around(changes: ChangeSuggestion[]): string {
  const dates = changes.map((c) => c.date).sort();
  const once = new Set(dates.map((d) => d.slice(0, 4))).size === 1;
  return dates.map((d, i) => (once && i < dates.length - 1 ? dayMonth(d) : day(d))).join(' and ');
}

const workoutsIn = (n: number) => `${n} ${n === 1 ? 'workout' : 'workouts'}`;

function SetupPanel({ changes, mixed }: { changes: ChangeSuggestion[]; mixed: boolean }) {
  const { setConfig, meta, workouts } = useApp();
  const demo = meta?.source === 'demo';
  const today = localDate(new Date().toISOString());
  const dates = useMemo(() => workouts.map((w) => localDate(w.start_time)).sort(), [workouts]);
  const [rows, setRows] = useState<Row[]>(() => [
    { key: 0, name: demo ? 'New gym' : '', until: '', change: null, stretch: changes[0]?.toStretch ?? null },
    ...changes.map((c, i) => ({ key: i + 1, name: demo && i === 0 ? 'Old gym' : '', until: prevDay(c.date), change: c, stretch: c.fromStretch })),
  ]);
  /** The rows before each change taken out, to put it back. */
  const [undo, setUndo] = useState<Row[][]>([]);
  const [opened, setOpened] = useState<string | null>();
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const wide = useSideBySide(rows.length);

  const found = rows.flatMap((r) => r.change ?? []);
  const only = found.length === 1;
  // Side by side there is room for the proof of one change under the fields. One under another, it opens between them.
  const open = opened === undefined ? (wide ? (found[0]?.date ?? null) : null) : opened;

  // The colours the gyms are saved with: oldest first, one per gym.
  const colors: string[] = [];
  const byGym = new Map<string, string>();
  for (let i = rows.length - 1; i >= 0; i--) {
    const { name, stretch, key } = rows[i];
    const gym = normTag(name) || (stretch !== null ? `stretch ${stretch}` : `row ${key}`);
    if (!byGym.has(gym)) byGym.set(gym, nextGymColor([...byGym.values()]));
    colors[i] = byGym.get(gym)!;
  }
  const last = rows.length - 1;
  const unnamed = (i: number) => (i === 0 ? 'Gym now' : last === 1 ? 'Gym before' : `${['First', 'Second', 'Third', 'Fourth', 'Fifth'][last - i] ?? 'Another'} gym`);
  const side = (i: number): Side => ({ name: rows[i].name.trim() || unnamed(i), color: colors[i] });
  const label = (i: number) => (last === 0 ? 'You train at' : i === 0 ? 'Now you train at' : i < last ? 'Then you moved to' : last === 1 ? 'Before, you trained at' : 'First you trained at');
  /** First day at the gym of a row: the day after the last one at the gym before. */
  const since = (i: number): string => (rows[i + 1]?.until ? nextDay(rows[i + 1].until) : '');

  const settled = settle(rows.map(({ name, until }, i) => ({ name, until, color: colors[i] })));
  const problem = ((): { row: number; at: 'name' | 'since'; text: string } | null => {
    const p = historyProblem(settled);
    if (p?.kind === 'now') return { row: 0, at: 'name', text: 'Write the name of the gym where you train now.' };
    for (let i = 0; i < last; i++) {
      const from = since(i);
      const needed = rows[i + 1].change || normTag(rows[i + 1].name);
      if (!from && needed) return { row: i, at: 'since', text: 'Add your first day here. A rough date is fine.' };
      if (from > today) return { row: i, at: 'since', text: 'That day has not come yet.' };
      if (from && i > 0 && rows[i].until && from > rows[i].until) return { row: i, at: 'since', text: `That is after you started at ${side(i - 1).name}.` };
    }
    if (p?.kind === 'same') return { row: rows.findIndex((r) => r.name === p.name), at: 'name', text: `${p.name.trim()} is there twice in a row.` };
    return null;
  })();
  const several = byGym.size > 1;

  function rename(i: number, name: string) {
    setRows((list) => list.map((r, j) => (j === i ? { ...r, name, typed: true } : r.stretch !== null && r.stretch === list[i].stretch && !r.typed ? { ...r, name } : r)));
  }
  /** `from`: first day at the gym of row `i`, so the gym before ends the day before. */
  function start(i: number, from: string, picked = false) {
    setRows((list) => list.map((r, j) => (j === i + 1 ? { ...r, until: from ? prevDay(from) : '', picked: picked && from !== r.change?.date } : r)));
  }
  /** There was no change at the end of row `i`: both sides are one gym. */
  function join(i: number) {
    setUndo((u) => [...u, rows]);
    setRows((list) => list.flatMap((r, j) => (j === i ? [] : j === i - 1 && !normTag(r.name) ? [{ ...r, name: list[i].name }] : [r])));
    setOpened(undefined);
  }
  function putBack() {
    const before = undo[undo.length - 1];
    setRows(before.map((r) => ({ ...r, name: rows.find((x) => x.key === r.key)?.name || r.name })));
    setUndo((u) => u.slice(0, -1));
    setOpened(undefined);
  }
  function addEarlier() {
    const key = Math.max(...rows.map((r) => r.key)) + 1;
    setRows((list) => [...list, { key, name: '', until: '', change: null, stretch: null }]);
    setAdded(key);
    setUndo([]);
    setTried(false);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem) {
      setTried(true);
      form.current?.querySelector<HTMLElement>(`[data-row="${rows[problem.row].key}"] input${problem.at === 'since' ? '[type=date]' : ''}`)?.focus();
      return;
    }
    setConfig((c) => {
      const next = gymHistory(c, settled);
      // Answered: taken out, the same gym on both sides, a side without a name, or a day chosen on a workout.
      // A date typed by hand stays open, so Gyms can offer the day it finds.
      const answered = changes.filter((ch) => {
        const i = rows.findIndex((r) => r.change === ch);
        if (i < 0 || rows[i].picked) return true;
        const [a, b] = [normTag(rows[i].name), normTag(rows[i - 1].name)];
        return !a || !b || a === b;
      });
      const ignored = [
        ...next.ignored,
        ...openSuggestions(answered, next).map((s) => dismissKey(s.kind, s.date)),
        ...rows.flatMap((r) => (r.picked && r.change ? [dismissKey('date', r.change.date)] : [])),
      ];
      const sample = demo && normTag(rows[1]?.name ?? '') && c.equipment.length === 0;
      return { ...(sample ? sampleMachines(next, rows[1].name, rows[0].name) : next), ignored: [...new Set(ignored)] };
    });
  }

  const proof = (i: number) => {
    const c = rows[i].change!;
    return (
      <div className="setup-proof" id="setup-proof">
        {!only && <Evidence change={c} />}
        <SplitLogbook
          key={c.date}
          change={c}
          cutDate={rows[i].until ? nextDay(rows[i].until) : c.date}
          before={side(i)}
          after={side(i - 1)}
          named={Boolean(normTag(rows[i - 1].name))}
          onPick={(d) => start(i - 1, d, true)}
        />
        {!only && (
          <button className="link" type="button" onClick={() => join(i)}>
            I did not change gyms around {day(c.date)}
          </button>
        )}
      </div>
    );
  };
  const openRow = rows.findIndex((r) => r.change && r.change.date === open);

  return (
    <section className="setup" aria-label="Set up">
      <form ref={form} onSubmit={save} noValidate>
        <div className="setup-head">
          <h2>{found.length === 0 ? (last === 0 ? 'Where do you train?' : 'Where have you trained?') : found.length > 2 ? `Did you change gyms ${found.length} times?` : `Did you change gyms around ${around(found)}?`}</h2>
          {only ? (
            <Evidence change={found[0]} />
          ) : mixed && found.length === 0 ? (
            <p>
              Your workouts jump between machines too often for date ranges. Name your main gym here, then tag other gyms in Hevy with <code>#gymname</code> or tie routines to a gym in Gyms.
            </p>
          ) : (
            <p>{found.length === 0 ? 'Write its name and every workout goes there, new ones too.' : 'Write the name of each gym on its colour, and every workout finds its own.'}</p>
          )}
        </div>
        <button className="setup-earlier" type="button" onClick={addEarlier}>
          Add an earlier gym
        </button>
        <div className={`gymfields${wide ? ' is-row' : ''}`}>
          {rows
            .map((r, i) => {
              const from = since(i) || null;
              const to = r.until || null;
              const undated = i < last && !from;
              const inside = undated || (i > 0 && !to) ? [] : dates.filter((d) => (!from || d >= from) && (!to || d <= to));
              const twin = r.stretch === null ? -1 : rows.findIndex((x, j) => j < i && x.stretch === r.stretch);
              const count = workoutsIn(inside.length);
              return (
                <Fragment key={r.key}>
                  {i < last && rows[i + 1].change && (
                    <div className="seam">
                      <button type="button" aria-expanded={open === rows[i + 1].change!.date} aria-controls={open === rows[i + 1].change!.date ? 'setup-proof' : undefined} onClick={() => setOpened(open === rows[i + 1].change!.date ? null : rows[i + 1].change!.date)}>
                        Is {dayMonth(since(i) || rows[i + 1].change!.date)} right?
                      </button>
                    </div>
                  )}
                  {!wide && i < last && openRow === i + 1 && proof(i + 1)}
                    <GymField
                      row={r.key}
                      label={label(i)}
                      name={r.name}
                      fallback={unnamed(i)}
                      color={colors[i]}
                      onName={(v) => rename(i, v)}
                      focus={r.key === added}
                      problem={tried && problem?.row === i ? problem : null}
                      since={i < last ? { value: from ?? '', max: today, onChange: (v) => start(i, v) } : undefined}
                      says={
                        undated || (i > 0 && !to) ? null : i === last && to ? (
                          <>
                            {count}, <span className="nowrap">until {day(to)}</span>
                          </>
                        ) : last === 0 ? (
                          `All ${count}`
                        ) : (
                          count
                        )
                      }
                      note={
                        !problem && !normTag(r.name) && inside.length > 0
                          ? `Without a name, ${inside.length === 1 ? 'this workout stays' : `these ${count} stay`} without a gym.`
                          : i > 0 && normTag(r.name) && normTag(r.name) === normTag(rows[i - 1].name)
                            ? 'The same name on both sides, so there was no change.'
                            : twin >= 0 && `Same machines as ${twin === 0 && !normTag(rows[0].name) ? 'the gym where you train now' : side(twin).name}, so probably the same gym.`
                      }
                      stay={{ dates: inside, from, to }}
                    >
                      {i === last && i > 0 && !r.change && (
                        <button
                          className="link"
                          type="button"
                          onClick={() => {
                            setRows((list) => list.slice(0, -1));
                            setTried(false);
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </GymField>
                </Fragment>
              );
            })
            .reverse()}
        </div>
        <div className="setup-below">
          <div className="setup-answer">
            {demo && last > 0 && <p>Sample account: the names are filled in. Just press the button.</p>}
            <div className="ask-row">
              <button className="btn btn-primary" type="submit">
                {several ? 'Split my history' : 'Save gym'}
              </button>
              {only && (
                <button className="btn" type="button" onClick={() => join(rows.findIndex((r) => r.change))}>
                  No, same gym
                </button>
              )}
            </div>
            {undo.length > 0 && (
              <p>
                {undo.length === 1 ? 'One change' : `${undo.length} changes`} taken out.{' '}
                <button className="link" type="button" onClick={putBack}>
                  Put it back
                </button>
              </p>
            )}
          </div>
          {wide && openRow > 0 && proof(openRow)}
        </div>
      </form>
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

/** "Bicep Curl (Cable)" as a name and what it is done with, so a narrow column can set them on two lines. */
const titleParts = (title: string): [string, string] => {
  const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(title.trim());
  return m ? [m[1], m[2]] : [title, ''];
};

/**
 * Real workouts around the cut on the fields of their gyms. Picking a row makes it the first workout at the new gym:
 * the new gym's field slides up or down to it. A visit has a third field, back at the usual gym.
 */
function SplitLogbook({ change, cutDate, before, after, named = true, onPick }: { change: ChangeSuggestion; cutDate: string; before: Side; after: Side; named?: boolean; onPick?: (date: string) => void }) {
  const { unit } = useApp().config;
  const group = useId();
  const body = useRef<HTMLTableSectionElement>(null);
  const drawn = useRef<{ cut: string; tops: Map<string, number> } | null>(null);

  useLayoutEffect(() => {
    const trs = [...(body.current?.rows ?? [])];
    const tops = new Map(trs.map((tr) => [tr.dataset.line!, tr.offsetTop]));
    const last = drawn.current;
    drawn.current = { cut: cutDate, tops };
    if (!last || last.cut === cutDate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shift = (tr: HTMLTableRowElement) => (last.tops.get(tr.dataset.line!) ?? tr.offsetTop) - tr.offsetTop;
    const slid = trs.filter((tr) => shift(tr) !== 0 && !tr.classList.contains('logbook-band'));
    // Two shadows, because the space can be taller than the row that fills it.
    const fill = (y: number, color: string) => `0 ${y / 2}px 0 ${color}, 0 ${y}px 0 ${color}`;
    for (const tr of trs) {
      const by = shift(tr);
      if (!by) continue;
      // The rows make room for the band as it passes: the first and the last one paint the space that opens and the one that closes.
      const [from, to] = [Math.max(by, 0), Math.max(-by, 0)];
      const edges = (open: number, close: number) =>
        [tr === slid[0] && fill(-open, before.color), tr === slid[slid.length - 1] && fill(close, after.color)].filter(Boolean).join(', ') || 'none';
      tr.animate(
        [
          { transform: `translateY(${by}px)`, boxShadow: edges(from, to) },
          { transform: 'none', boxShadow: edges(to, from) },
        ],
        { duration: 320, easing: 'cubic-bezier(0.7, 0, 0.15, 1)' },
      );
    }
  }, [cutDate]);

  const { columns, rows } = change.logbook;
  if (columns.length === 0 || rows.length === 0) return null;

  const visit = change.kind === 'visit';
  const cutAt = rows.findIndex((r) => r.date >= cutDate);
  const start = cutAt < 0 ? rows.length : cutAt;
  const back = visit ? rows.findIndex((r, i) => i >= start && r.date > change.toDate) : -1;
  const end = back < 0 ? rows.length : back;
  const picked = cutAt >= 0 && cutDate >= rows[0].date ? rows[cutAt].workoutId : null;

  // The year is said once, under the first date of each year, and only when there is more than one.
  const years = new Set([...rows.map((r) => r.date), cutDate].map((d) => d.slice(0, 4)));
  const short = years.size > 1 ? day : dayMonth;
  const heaviest = columns.map((_, c) => Math.max(...rows.map((r) => r.sets[c]?.weightKg ?? 0)));

  const band = (line: string, s: Side, when: string) => (
    <tr key={line} data-line={line} className="logbook-band" style={fieldVars(s.color)}>
      <th scope="rowgroup" colSpan={columns.length + (onPick ? 2 : 1)}>
        <span>
          <strong>{s.name}</strong>
          <small>{when}</small>
        </span>
      </th>
    </tr>
  );
  const seam = band('after', after, visit ? (change.date === change.toDate ? short(change.date) : `${short(change.date)} to ${short(change.toDate)}`) : `from ${short(cutDate)}`);

  return (
    <table className="logbook">
      <caption>
        Best set of each workout, in {unit}.{onPick && ` Wrong day? Tap your first workout at ${named ? after.name : 'the new gym'}.`}
      </caption>
      <thead>
        <tr>
          {onPick && (
            <th scope="col" className="logbook-pick">
              <span className="sr-only">First there</span>
            </th>
          )}
          <th scope="col" className="logbook-date">
            Date
          </th>
          {columns.map((c) => {
            const [name, gear] = titleParts(c.title);
            return (
              <th key={c.templateId} scope="col">
                {name} <small>{c.free ? 'Free weight' : gear}</small>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody ref={body}>
        {band('before', before, `until ${short(visit ? change.eve : prevDay(cutDate))}`)}
        {rows.map((r, i) => (
          <Fragment key={r.workoutId}>
            {i === start && seam}
            {i === end && band('back', before, 'after that')}
            <tr
              data-line={r.workoutId}
              className={onPick && 'logbook-row'}
              style={fieldVars(i >= start && i < end ? after.color : before.color)}
              onClick={onPick && (() => onPick(r.date))}
            >
              {onPick && (
                <td className="logbook-pick">
                  <input
                    type="radio"
                    name={group}
                    checked={r.workoutId === picked}
                    aria-label={`First workout at ${after.name}: ${day(r.date)}`}
                    onChange={() => onPick(r.date)}
                  />
                </td>
              )}
              <td className="logbook-date">
                {dayMonth(r.date)}
                {years.size > 1 && r.date.slice(0, 4) !== rows[i - 1]?.date.slice(0, 4) && <small>{r.date.slice(0, 4)}</small>}
              </td>
              {r.sets.map((s, c) => (
                <td key={columns[c].templateId}>
                  {s ? (
                    <>
                      <strong style={{ fontStretch: `${loadWidth(heaviest[c] ? s.weightKg / heaviest[c] : 1)}%` }}>{num(toUnit(s.weightKg, unit))}</strong> <span className="nowrap">× {s.reps}</span>
                    </>
                  ) : (
                    '–'
                  )}
                </td>
              ))}
            </tr>
          </Fragment>
        ))}
        {start === rows.length && seam}
      </tbody>
    </table>
  );
}

/** One question for someone who already has gyms: recent move, rough date correction, new move or short visit. */
export function Suggestion() {
  const { suggestions } = useApp();
  const s = suggestions[0];
  if (!s) return null;
  return <SuggestionCard key={`${s.kind}-${s.date}`} s={s} />;
}

function SuggestionCard({ s }: { s: ChangeSuggestion }) {
  const { config, setConfig, workouts, findings, gym, meta } = useApp();
  const demo = meta?.source === 'demo';
  const [cutDate, setCutDate] = useState(s.date);
  const matchedTo = config.gyms.find((g) => g.id === s.toGymId);
  const matchedFrom = config.gyms.find((g) => g.id === s.fromGymId);
  const then = currentGym(config, prevDay(s.date)) ?? matchedFrom;
  /** Name of the new, recent or visited gym. */
  const [name, setName] = useState(matchedTo?.name ?? (demo && s.kind === 'move' && !then ? 'New gym' : ''));
  /** Name of the gym before: only a move asks for it. */
  const [old, setOld] = useState(then?.name ?? (demo ? 'Old gym' : ''));
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const add = (c: Config, ...keys: string[]): Config => ({ ...c, ignored: [...new Set([...c.ignored, ...keys])] });
  const dismiss = () => setConfig((c) => add(c, dismissKey(s.kind, s.date)));

  // The fields take the colours the gyms have, or would get when saved.
  const known = (n: string) => config.gyms.find((g) => normTag(g.name) === normTag(n));
  const before: Side =
    s.kind === 'move'
      ? { name: old.trim() || 'Gym before', color: known(old)?.color ?? nextGymColor(config.gyms.map((g) => g.color)) }
      : { name: matchedFrom?.name ?? gym('none').name, color: matchedFrom?.color ?? gym('none').color };
  const after: Side = {
    name: name.trim() || 'New gym',
    color: known(name)?.color ?? nextGymColor([...config.gyms.map((g) => g.color), before.color]),
  };
  const others = (not: string) => config.gyms.filter((g) => normTag(g.name) !== normTag(not));

  const missing = ((): { on: 'before' | 'after'; text: string } | null => {
    if (s.kind === 'move' && !normTag(old)) return { on: 'before', text: 'Write the name of the gym before.' };
    if (!normTag(name)) return { on: 'after', text: 'Write or choose its name.' };
    if (normTag(name) === normTag(before.name)) return { on: 'after', text: 'Both sides have the same name. If you never left, say so below.' };
    return null;
  })();
  const problem = (on: 'before' | 'after') => (tried && missing?.on === on ? { at: 'name' as const, text: missing.text } : null);
  /** Runs an answer, or points at the name it lacks. */
  const answer = (fn: () => void) => {
    if (!missing) return fn();
    setTried(true);
    form.current?.querySelector<HTMLElement>(`[data-row="${missing.on}"] input`)?.focus();
  };

  if (s.kind === 'date' && matchedFrom && matchedTo && s.currentStart) {
    const current = s.currentStart;
    const early = cutDate < current;
    const [lo, hi, target] = early ? [cutDate, prevDay(current), matchedTo] : [current, prevDay(cutDate), matchedFrom];
    const moving = workouts.filter((w) => {
      const d = localDate(w.start_time);
      return d >= lo && d <= hi && assignWorkout(w, config).gymId !== target.id;
    }).length;
    return (
      <Ask
        s={s}
        title={
          <>
            Did you move to <span className="whole">{matchedTo.name}</span> on <span className="nowrap">{day(s.date)}</span>, not <span className="nowrap">{day(current)}</span>?
          </>
        }
        cutDate={cutDate}
        before={before}
        after={after}
        onPick={setCutDate}
      >
        {moving > 0 && (
          <p>
            {moving === 1 ? '1 workout goes' : `${moving} workouts go`} to {target.name}. The rest stay as they are.
          </p>
        )}
        <div className="ask-row">
          <button
            className="btn btn-primary"
            type="button"
            disabled={cutDate === current}
            onClick={() =>
              setConfig((c) => {
                const next = overridePrecedence(moveBoundary(c, matchedFrom.id, matchedTo.id, current, cutDate), workouts, lo, hi, target.id);
                return cutDate !== s.date ? add(next, dismissKey('date', s.date)) : next;
              })
            }
          >
            Use {day(cutDate)}
          </button>
          <button className="btn" type="button" onClick={dismiss}>
            Keep {day(current)}
          </button>
        </div>
      </Ask>
    );
  }

  if (s.kind === 'recent') {
    const fromStream = findings.workouts.filter((w) => w.gymKey === s.streamKey && w.date >= cutDate).map((w) => w.id);
    const recentIds = fromStream.length > 0 ? fromStream : s.workoutIds;
    const count = recentIds.length;
    const apply = (asVisit: boolean) =>
      answer(() =>
        setConfig((c) => {
          const { config: ensured, gym: target } = ensureGym(c, name, after.color);
          const next = asVisit ? assignVisit(ensured, recentIds, target.id) : overridePrecedence(trainHereFrom(ensured, target.id, cutDate), workouts, cutDate, null, target.id);
          return cutDate !== s.date ? add(next, dismissKey('recent', s.date), dismissKey('date', s.date)) : next;
        }),
      );
    return (
      <Ask
        s={s}
        title={count === 1 ? 'Your last workout looks like another gym' : `Your last ${count} workouts look like another gym`}
        cutDate={cutDate}
        before={before}
        after={after}
        onPick={setCutDate}
        formRef={form}
        onSubmit={() => apply(false)}
        fields={
          <GymField row="after" label={count === 1 ? 'You trained at' : 'You trained them at'} name={name} fallback="New gym" color={after.color} onName={setName} known={others(before.name)} problem={problem('after')} says={`${workoutsIn(count)}, since ${day(cutDate)}`} />
        }
      >
        <div className="ask-row">
          <button className="btn btn-primary" type="submit">
            I train here now
          </button>
          <button className="btn" type="button" onClick={() => apply(true)}>
            Just a visit
          </button>
          <button className="btn" type="button" onClick={dismiss}>
            No, same gym
          </button>
        </div>
      </Ask>
    );
  }

  if (s.kind === 'visit') {
    const span = s.date === s.toDate ? day(s.date) : `${day(s.date)} to ${day(s.toDate)}`;
    if (matchedTo)
      return (
        <Ask
          s={s}
          title={
            <>
              {span} looks like a workout at <span className="whole">{matchedTo.name}</span>
            </>
          }
          cutDate={s.date}
          before={before}
          after={after}
        >
          <div className="ask-row">
            <button className="btn btn-primary" type="button" onClick={() => setConfig((c) => assignVisit(c, s.workoutIds, matchedTo.id))}>
              Put it at {matchedTo.name}
            </button>
            <button className="btn" type="button" onClick={dismiss}>
              Keep at {matchedFrom ? matchedFrom.name : 'the same gym'}
            </button>
          </div>
        </Ask>
      );
    return (
      <Ask
        s={s}
        title={`${span} looks like a visit to another gym`}
        cutDate={s.date}
        before={before}
        after={after}
        formRef={form}
        onSubmit={() =>
          answer(() =>
            setConfig((c) => {
              const { config: next, gym: target } = ensureGym(c, name, after.color);
              return assignVisit(next, s.workoutIds, target.id);
            }),
          )
        }
        fields={<GymField row="after" label="You trained at" name={name} fallback="New gym" color={after.color} onName={setName} known={others(before.name)} problem={problem('after')} says={`${workoutsIn(s.workoutIds.length)}, ${span}`} />}
      >
        <div className="ask-row">
          <button className="btn btn-primary" type="submit">
            Save the visit
          </button>
          <button className="btn" type="button" onClick={dismiss}>
            No, same gym
          </button>
        </div>
      </Ask>
    );
  }

  return (
    <Ask
      s={s}
      title={`Did you change gyms around ${day(s.date)}?`}
      cutDate={cutDate}
      before={before}
      after={after}
      onPick={setCutDate}
      formRef={form}
      onSubmit={() =>
        answer(() =>
          setConfig((c) => {
            let next = splitAt(ensureGym(c, old, before.color).config, cutDate, old, name);
            const afterGym = next.gyms.find((g) => normTag(g.name) === normTag(name));
            if (afterGym) next = overridePrecedence(next, workouts, cutDate, null, afterGym.id);
            if (cutDate !== s.date) next = add(next, dismissKey(s.kind, s.date), dismissKey('date', s.date));
            return demo && c.equipment.length === 0 ? sampleMachines(next, old, name) : next;
          }),
        )
      }
      fields={
        <>
          <GymField row="before" label="Before, you trained at" name={old} fallback="Gym before" color={before.color} onName={setOld} known={others(name)} problem={problem('before')} says={`Until ${day(prevDay(cutDate))}`} />
          <GymField row="after" label="Then you moved to" name={name} fallback="New gym" color={after.color} onName={setName} known={others(old)} problem={problem('after')} since={{ value: cutDate, onChange: (d) => setCutDate(d || s.date) }} />
        </>
      }
    >
      <div className="ask-row">
        <button className="btn btn-primary" type="submit">
          Split my history
        </button>
        <button className="btn" type="button" onClick={dismiss}>
          No, same gym
        </button>
      </div>
    </Ask>
  );
}

/** A question, the gyms it is about, its answers and its proof, in the same places for the four kinds of suggestion. */
function Ask({
  s,
  title,
  cutDate,
  before,
  after,
  onPick,
  fields,
  formRef,
  onSubmit,
  children,
}: {
  s: ChangeSuggestion;
  title: React.ReactNode;
  cutDate: string;
  before: Side;
  after: Side;
  onPick?: (date: string) => void;
  fields?: React.ReactNode;
  formRef?: React.Ref<HTMLFormElement>;
  onSubmit?: () => void;
  children: React.ReactNode;
}) {
  const wide = useSideBySide(2);
  // The logbook already shows the machines that changed most: only the others are listed.
  const shown = new Set(s.logbook.rows.length > 0 ? s.logbook.columns.map((c) => c.templateId) : []);
  const others = s.exercises.filter((e) => !shown.has(e.templateId)).slice(0, 4);
  return (
    <section className="suggest" aria-label="Gym change">
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        <div className="setup-head">
          <h2>{title}</h2>
          <Evidence change={s} />
        </div>
        {fields && <div className={`gymfields${wide ? ' is-row' : ''}`}>{fields}</div>}
        <div className="setup-below">
          <div className="setup-answer">{children}</div>
          <div className="setup-proof">
            <SplitLogbook change={s} cutDate={cutDate} before={before} after={after} named={after.name !== 'New gym'} onPick={onPick} />
            {others.length > 0 && (
              <p className="small shifts">
                {shown.size > 0 ? 'Also changed: ' : 'Changed: '}
                {others.map((e, i) => (
                  <Fragment key={e.templateId}>
                    {i > 0 && ', '}
                    <a href={href('exercise', e.templateId)}>{e.title}</a> <strong className="nowrap">{signed(e.ratio - 1)}</strong>
                  </Fragment>
                ))}
              </p>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}

/** 0.08 -> "+8%", -0.42 -> "−42%" */
const signed = (x: number): string => {
  const p = Math.round(x * 100);
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`;
};

/** Plain-English summary of why True PR asks, built directly from the fitted shifts. */
function Evidence({ change }: { change: ChangeSuggestion }) {
  const list = change.exercises;
  const n = list.length;
  const total = Math.max(n, change.totalMachines);
  const pcts = list.map((e) => Math.round((e.ratio - 1) * 100));
  const down = pcts.filter((p) => p < 0).length;
  const up = pcts.filter((p) => p > 0).length;
  const minP = Math.min(...pcts);
  const maxP = Math.max(...pcts);
  const ratios = list.map((e) => e.ratio);
  const spread = ratios.length > 1 ? Math.max(...ratios) / Math.max(1e-6, Math.min(...ratios)) : 1;

  let what: string;
  if (n === 0) what = 'Your machines shifted';
  else if (down === n) {
    const a = Math.abs(maxP);
    const b = Math.abs(minP);
    what = a === b ? `fell by ${a}%` : `fell by ${a}% to ${b}%`;
  } else if (up === n) {
    what = minP === maxP ? `rose by ${minP}%` : `rose by ${minP}% to ${maxP}%`;
  } else {
    what = `shifted, from ${signed(minP / 100)} to ${signed(maxP / 100)}`;
  }

  const countText = n === 0 ? '' : total > n ? `${n} of ${total} machine exercises ${what}` : `${n} machine ${n === 1 ? 'exercise' : 'exercises'} ${what}`;
  const held = change.steady[0];
  let control: string;
  if (change.freeDrift != null) {
    control = `Your free weights moved ${signed(change.freeDrift)} too; that part is already taken out.`;
  } else if (held) {
    control = `Your ${held.title} held (${signed(held.change)}), so it was the machines, not you.`;
  } else if (spread > 1.35) {
    control = 'Your machines changed by different amounts; losing strength does not do that.';
  } else {
    control = 'Strength does not do that. Different machines do.';
  }

  const wide = change.kind !== 'visit' && change.window[0] !== change.window[1];
  return (
    <p>
      {countText}
      {countText && '. '}
      {control}
      {wide && ` The move was between ${day(change.window[0])} and ${day(change.window[1])}.`}
    </p>
  );
}
