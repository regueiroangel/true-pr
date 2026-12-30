import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { href } from '../router';
import { day, dayMonth, num, toUnit } from '../lib/format';
import { assignWorkout, localDate, normTag } from '../lib/assign';
import { fieldVars } from '../lib/color';
import { loadWidth } from '../lib/disc';
import { nextGymColor } from '../lib/ids';
import {
  assignVisit,
  currentGym,
  ensureGym,
  firstDay,
  gymHistory,
  historyProblem,
  moveBoundary,
  nextDay,
  overridePrecedence,
  prevDay,
  splitAt,
  trainHereFrom,
  type HistoryProblem,
  type Stay,
} from '../lib/setup';
import { dismissKey, openSuggestions, type ChangeSuggestion } from '../lib/insights';
import type { Config } from '../lib/types';

/** Minimum gym rows shown on first setup. More are added automatically when more stretches are found. */
const ROWS = 3;
/** Changes named in the first-run heading, latest first. */
export const asked = (all: ChangeSuggestion[]): ChangeSuggestion[] =>
  [...all]
    .filter((s) => s.kind === 'move' || s.kind === 'recent')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, ROWS - 1);

const problemText = (p: HistoryProblem): string => {
  if (p.kind === 'now') return 'Name the gym where you train now.';
  if (p.kind === 'date') return `Add your last day at ${p.name.trim()}. A rough date is fine.`;
  if (p.kind === 'same') return `${p.name.trim()} is there twice in a row. Leave one of them empty.`;
  return `Your last day at ${p.name.trim()} has to be before your last day at ${p.after.trim()}.`;
};

/** What a gym is called in the logbook until it has a name. */
const UNNAMED = ['Gym now', 'Gym before', 'Gym before that'];

/** One side of a change, as the logbook paints it. */
interface Side {
  name: string;
  color: string;
}

/** One question for a first-time user: the last gyms. Answering it assigns every workout, past and future. */
export function Setup() {
  const { config, suggestions, findings } = useApp();
  const changes = useMemo(
    () => [...suggestions].filter((s) => s.kind === 'move' || s.kind === 'recent').sort((a, b) => b.date.localeCompare(a.date)),
    [suggestions],
  );
  if (config.gyms.length > 0) return null;

  return <SetupPanel key={changes.map((c) => c.date).join()} changes={changes} mixed={findings.mixed} />;
}

function SetupPanel({ changes, mixed }: { changes: ChangeSuggestion[]; mixed: boolean }) {
  const { setConfig, meta, workouts } = useApp();
  const demo = meta?.source === 'demo';
  const today = localDate(new Date().toISOString());
  const rowCount = Math.max(ROWS, changes.length + 1);
  const blank = (i: number): Stay => ({ name: '', until: i > 0 && changes[i - 1] ? prevDay(changes[i - 1].date) : '' });
  const [stays, setStays] = useState<Stay[]>(() =>
    Array.from({ length: rowCount }, (_, i) => ({ ...blank(i), name: demo ? (['New gym', 'Old gym'][i] ?? '') : '' })),
  );
  const [touched, setTouched] = useState<Record<number, boolean>>({});
  const [nudged, setNudged] = useState<Record<number, boolean>>({});
  const [activeChange, setActiveChange] = useState(0);
  const workoutDates = useMemo(() => workouts.map((w) => localDate(w.start_time)), [workouts]);

  // Stretch index for each row (latest first) so returns (A -> B -> A) can mirror their gym name.
  const rowStretch = (i: number): number | null => {
    if (changes.length === 0) return null;
    if (i === 0) return changes[0].toStretch;
    if (i - 1 < changes.length) return changes[i - 1].fromStretch;
    return null;
  };

  // The colours the gyms get when saved: oldest first, one per name. A row nobody named or found has none.
  const colors: Array<string | null> = stays.map(() => null);
  const byGym = new Map<string, string>();
  for (let i = stays.length - 1; i >= 0; i--) {
    const stretch = rowStretch(i);
    const key = normTag(stays[i].name) || (stretch !== null ? `stretch ${stretch}` : '');
    if (!key) continue;
    if (!byGym.has(key)) byGym.set(key, nextGymColor([...byGym.values()]));
    colors[i] = byGym.get(key)!;
  }
  const side = (i: number): Side => ({ name: stays[i].name.trim() || (UNNAMED[i] ?? 'Earlier gym'), color: colors[i] ?? nextGymColor([]) });

  // Date span and workout count for each active row so the user immediately recognises each stay.
  const spans = stays.map((s, i) => {
    const active = i === 0 || Boolean(s.until) || Boolean(normTag(s.name)) || rowStretch(i) !== null;
    if (!active) return null;
    const to = i === 0 ? null : s.until || null;
    let from: string | null = null;
    for (let j = i + 1; j < stays.length; j++) {
      if (stays[j].until) {
        from = nextDay(stays[j].until);
        break;
      }
    }
    const count = workoutDates.filter((d) => (!from || d >= from) && (!to || d <= to)).length;
    const when = from && to ? `${dayMonth(from)} – ${dayMonth(to)}` : from ? `from ${dayMonth(from)}` : to ? `until ${dayMonth(to)}` : 'all workouts';
    return { from, to, count, when };
  });

  // Chronological segments for the live overview bar.
  const timeline = stays
    .map((_, i) => ({ i, span: spans[i], color: colors[i], name: side(i).name }))
    .filter((x): x is { i: number; span: NonNullable<(typeof spans)[number]>; color: string; name: string } => x.span !== null && x.color !== null && (x.i <= changes.length || Boolean(normTag(stays[x.i].name))))
    .reverse();

  const edit = (i: number, patch: Partial<Stay>) => {
    if (patch.name !== undefined) setTouched((t) => ({ ...t, [i]: true }));
    if (patch.until !== undefined && i > 0) setNudged((n) => ({ ...n, [i - 1]: false }));
    setStays((list) => {
      const next = list.map((s, j) => (j === i ? { ...s, ...patch } : s));
      if (patch.name !== undefined) {
        const sId = rowStretch(i);
        if (sId !== null) {
          for (let j = 0; j < next.length; j++) {
            if (j !== i && rowStretch(j) === sId && !touched[j]) next[j] = { ...next[j], name: patch.name };
          }
        }
      }
      return next;
    });
  };

  const nudge = (changeIdx: number, firstDayAtNew: string) => {
    if (changeIdx + 1 < stays.length) {
      setStays((list) => list.map((s, j) => (j === changeIdx + 1 ? { ...s, until: prevDay(firstDayAtNew) } : s)));
      setNudged((n) => ({ ...n, [changeIdx]: firstDayAtNew !== changes[changeIdx]?.date }));
    }
  };

  const problem = historyProblem(stays);
  const started = stays.some((s) => normTag(s.name));
  const earlier = changes.slice(stays.length - 1).map((c) => prevDay(c.date));
  const start = problem ? null : firstDay(stays, earlier);
  const oldest = stays.findLast((s) => normTag(s.name))?.name.trim();
  const several = stays.slice(1).some((s) => normTag(s.name));
  const shown = asked(changes);
  const currentIdx = Math.min(activeChange, Math.max(0, changes.length - 1));

  const heading =
    changes.length === 0
      ? 'Where do you train?'
      : changes.length <= 2
        ? `Did you change gyms around ${shown.map((c) => day(c.date)).join(' and ')}?`
        : `Your machines changed ${changes.length} times`;

  const logbook = (idx: number) => (
    <SplitLogbook
      key={changes[idx].date}
      change={changes[idx]}
      cutDate={stays[idx + 1]?.until ? nextDay(stays[idx + 1].until) : changes[idx].date}
      before={side(idx + 1)}
      after={side(idx)}
      onPick={(d) => nudge(idx, d)}
    />
  );

  return (
    <section className={`setup${changes.length > 0 ? ' setup-found' : ''}`} aria-label="Set up">
      <div className="setup-head">
        <h2>{heading}</h2>
        {timeline.length > 1 && (
          <div className="setup-bar" aria-label="Detected gym timeline">
            {timeline.map((seg) => (
              <div key={seg.i} className="setup-bar-seg" style={{ ...fieldVars(seg.color), flexGrow: Math.max(1, seg.span.count) }}>
                <strong>{seg.name}</strong>
                <span>
                  {seg.span.when} · {seg.span.count}
                </span>
              </div>
            ))}
          </div>
        )}
        {changes.length === 0 && (
          <div className="setup-why">
            {mixed ? (
              <p>
                Your workouts jump between machines too often for date ranges. Name your main gym here, then tag other gyms in Hevy with <code>#gymname</code> or tie routines to a gym in Gyms.
              </p>
            ) : (
              <p>Name your last gyms and every workout finds its own. New ones go to the first.</p>
            )}
          </div>
        )}
      </div>

      <div className="setup-body">
        <p>{demo ? 'Sample account: the names are filled in. Just press the button.' : changes.length > 0 ? 'Name your gyms below. Never moved? Fill in only the first one.' : 'Never moved? Fill in only the first one.'}</p>
        <form
          className="history"
          onSubmit={(e) => {
            e.preventDefault();
            if (problem) return;
            setConfig((c) => {
              const next = gymHistory(c, stays, earlier);
              const dismissed = several
                ? changes.filter((_, idx) => (idx + 1 < stays.length && !normTag(stays[idx + 1].name)) || nudged[idx])
                : changes;
              const extraIgnored = [...openSuggestions(dismissed, next).map((s) => dismissKey(s.kind, s.date))];
              for (let idx = 0; idx < changes.length; idx++) {
                if (nudged[idx]) extraIgnored.push(dismissKey('date', changes[idx].date));
              }
              const ignored = [...new Set([...next.ignored, ...extraIgnored])];
              return { ...(demo && normTag(stays[1]?.name ?? '') && c.equipment.length === 0 ? sampleMachines(next, stays[1].name, stays[0].name) : next), ignored };
            });
          }}
        >
          {stays.map((s, i) => {
            const sId = rowStretch(i);
            const isDetected = i <= changes.length && changes.length > 0;
            const twin = sId === null ? -1 : stays.findIndex((_, k) => k < i && rowStretch(k) === sId);
            const twinName = twin >= 0 && (stays[twin].name.trim() || (twin === 0 ? 'the gym where you train now' : 'the gym before'));
            const span = spans[i];
            const accent = colors[i];
            return (
              <fieldset key={i} className={accent ? 'stay-card' : undefined} style={accent ? ({ ['--stay' as string]: accent } as React.CSSProperties) : undefined}>
                <legend>
                  {accent && <span className="swatch" style={{ background: accent }} aria-hidden="true" />}
                  {i === 0 ? 'Where you train now' : i === 1 ? 'The gym before' : i === 2 ? 'And before that' : 'Before that'}
                </legend>
                {span && changes.length > 0 && (
                  <p className="small stay-meta">
                    {span.when} · {span.count} {span.count === 1 ? 'workout' : 'workouts'}
                  </p>
                )}
                <label>
                  Gym name
                  <input value={s.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder={i === 0 || isDetected ? 'Name this gym' : 'Optional'} autoComplete="off" />
                </label>
                {i > 0 && (
                  <label>
                    Last day there
                    <input type="date" value={s.until} max={today} onChange={(e) => edit(i, { until: e.target.value })} />
                  </label>
                )}
                {twinName && <p className="small history-note">Your weights match {twinName}, so it is probably the same gym.</p>}
              </fieldset>
            );
          })}
          <button className="link" type="button" onClick={() => setStays((l) => [...l, blank(l.length)])}>
            Add an earlier gym
          </button>
          <button className="btn btn-primary" type="submit" disabled={problem !== null}>
            {several ? 'Split my history' : 'Save gym'}
          </button>
          <p className="small" role="status">
            {started && problem
              ? problemText(problem)
              : start
                ? `${oldest} starts on ${day(start)}, the move found before it. Older workouts stay without a gym until you name one.`
                : ''}
          </p>
        </form>
      </div>

      {changes.length > 0 && (
        <div className="setup-log">
          {changes.length > 1 && (
            <div className="move-tabs" role="tablist" aria-label="Detected gym changes">
              {changes.map((c, idx) => (
                <button
                  key={c.date}
                  type="button"
                  role="tab"
                  aria-selected={currentIdx === idx}
                  className={currentIdx === idx ? 'on' : undefined}
                  onClick={() => setActiveChange(idx)}
                >
                  <span className="logbook-pair" aria-hidden="true">
                    <span style={{ background: side(idx + 1).color }} />
                    <span style={{ background: side(idx).color }} />
                  </span>
                  <span>{day(c.date)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="setup-why">
            <Evidence change={changes[currentIdx]} />
          </div>
          {logbook(currentIdx)}
        </div>
      )}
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
function SplitLogbook({ change, cutDate, before, after, onPick }: { change: ChangeSuggestion; cutDate: string; before: Side; after: Side; onPick?: (date: string) => void }) {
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
        Best set of each workout ({unit}).{onPick && ' Wrong day? Tap another workout to move the cut.'}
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

  const add = (c: Config, ...keys: string[]): Config => ({ ...c, ignored: [...new Set([...c.ignored, ...keys])] });
  const dismiss = () => setConfig((c) => add(c, dismissKey(s.kind, s.date)));

  // The fields take the colours the gyms have, or would get when saved.
  const known = (n: string) => config.gyms.find((g) => normTag(g.name) === normTag(n));
  const before: Side =
    s.kind === 'move'
      ? { name: old.trim() || UNNAMED[1], color: known(old)?.color ?? nextGymColor(config.gyms.map((g) => g.color)) }
      : { name: matchedFrom?.name ?? gym('none').name, color: matchedFrom?.color ?? gym('none').color };
  const after: Side = {
    name: name.trim() || (s.kind === 'move' ? UNNAMED[0] : 'Another gym'),
    color: known(name)?.color ?? nextGymColor([...config.gyms.map((g) => g.color), before.color]),
  };

  const gymInput = (label: string, { color }: Side, value: string, set: (v: string) => void) => (
    <label>
      <span>
        <span className="swatch" style={{ background: color }} aria-hidden="true" />
        {label}
      </span>
      <input value={value} onChange={(e) => set(e.target.value)} placeholder="Gym name" list="gym-names" autoComplete="off" />
    </label>
  );
  const names = (
    <datalist id="gym-names">
      {config.gyms
        .filter((g) => s.kind === 'move' || g.id !== matchedFrom?.id)
        .map((g) => (
          <option key={g.id} value={g.name} />
        ))}
    </datalist>
  );
  const valid = Boolean(normTag(name)) && normTag(name) !== normTag(matchedFrom?.name ?? '');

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
          <button className="link" type="button" onClick={dismiss}>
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
    const apply = (asVisit: boolean) => {
      if (!valid) return;
      setConfig((c) => {
        const { config: ensured, gym: target } = ensureGym(c, name);
        const next = asVisit ? assignVisit(ensured, recentIds, target.id) : overridePrecedence(trainHereFrom(ensured, target.id, cutDate), workouts, cutDate, null, target.id);
        return cutDate !== s.date ? add(next, dismissKey('recent', s.date), dismissKey('date', s.date)) : next;
      });
    };
    return (
      <Ask
        s={s}
        title={count === 1 ? 'Your last workout looks like another gym' : `Your last ${count} workouts look like another gym`}
        cutDate={cutDate}
        before={before}
        after={after}
        onPick={setCutDate}
      >
        <form
          className="ask-form"
          onSubmit={(e) => {
            e.preventDefault();
            apply(false);
          }}
        >
          {gymInput('Which gym?', after, name, setName)}
          {names}
          <div className="ask-row ask-pair">
            <button className="btn btn-primary" type="submit" disabled={!valid}>
              I train here now
            </button>
            <button className="btn" type="button" disabled={!valid} onClick={() => apply(true)}>
              Just a visit
            </button>
          </div>
        </form>
        <button className="link" type="button" onClick={dismiss}>
          Same gym
        </button>
      </Ask>
    );
  }

  if (s.kind === 'visit') {
    const span = s.date === s.toDate ? day(s.date) : `${day(s.date)} to ${day(s.toDate)}`;
    return (
      <Ask
        s={s}
        title={
          matchedTo ? (
            <>
              {span} looks like a workout at <span className="whole">{matchedTo.name}</span>
            </>
          ) : (
            `${span} looks like a visit to another gym`
          )
        }
        cutDate={s.date}
        before={before}
        after={after}
      >
        {matchedTo ? (
          <div className="ask-row">
            <button className="btn btn-primary" type="button" onClick={() => setConfig((c) => assignVisit(c, s.workoutIds, matchedTo.id))}>
              Put it at {matchedTo.name}
            </button>
            <button className="link" type="button" onClick={dismiss}>
              Keep at {matchedFrom ? matchedFrom.name : 'the same gym'}
            </button>
          </div>
        ) : (
          <>
            <form
              className="ask-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!valid) return;
                setConfig((c) => {
                  const { config: next, gym: target } = ensureGym(c, name);
                  return assignVisit(next, s.workoutIds, target.id);
                });
              }}
            >
              {gymInput('Which gym was it?', after, name, setName)}
              {names}
              <button className="btn btn-primary" type="submit" disabled={!valid}>
                Assign visit
              </button>
            </form>
            <button className="link" type="button" onClick={dismiss}>
              No, same gym
            </button>
          </>
        )}
      </Ask>
    );
  }

  const same = Boolean(normTag(old)) && normTag(old) === normTag(name);
  const ready = Boolean(normTag(old)) && Boolean(normTag(name)) && !same;
  return (
    <Ask s={s} title={`Did you change gyms around ${day(s.date)}?`} cutDate={cutDate} before={before} after={after} onPick={setCutDate}>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          setConfig((c) => {
            let next = splitAt(c, cutDate, old, name);
            const afterGym = next.gyms.find((g) => normTag(g.name) === normTag(name));
            if (afterGym) next = overridePrecedence(next, workouts, cutDate, null, afterGym.id);
            if (cutDate !== s.date) next = add(next, dismissKey(s.kind, s.date), dismissKey('date', s.date));
            return demo && c.equipment.length === 0 ? sampleMachines(next, old, name) : next;
          });
        }}
      >
        {gymInput(`Until ${day(prevDay(cutDate))}`, before, old, setOld)}
        {gymInput(`From ${day(cutDate)}`, after, name, setName)}
        {names}
        <button className="btn btn-primary" type="submit" disabled={!ready}>
          Split my history
        </button>
        {same && (
          <p className="small" role="status">
            Use two different names.
          </p>
        )}
      </form>
      <button className="link" type="button" onClick={dismiss}>
        No, I stayed at the same gym
      </button>
    </Ask>
  );
}

/** A question, its proof and its answers, in the same places for the four kinds of suggestion. */
function Ask({
  s,
  title,
  cutDate,
  before,
  after,
  onPick,
  children,
}: {
  s: ChangeSuggestion;
  title: React.ReactNode;
  cutDate: string;
  before: Side;
  after: Side;
  onPick?: (date: string) => void;
  children: React.ReactNode;
}) {
  // The logbook already shows the machines that changed most: only the others are listed.
  const shown = new Set(s.logbook.rows.length > 0 ? s.logbook.columns.map((c) => c.templateId) : []);
  const others = s.exercises.filter((e) => !shown.has(e.templateId)).slice(0, 4);
  return (
    <section className="suggest setup-found" aria-label="Gym change">
      <div className="setup-head">
        <h2>{title}</h2>
        <div className="setup-why">
          <Evidence change={s} />
        </div>
      </div>
      <div className="setup-log">
        <SplitLogbook change={s} cutDate={cutDate} before={before} after={after} onPick={onPick} />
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
      <div className="setup-body">{children}</div>
    </section>
  );
}

/** 0.08 -> "+8%", -0.42 -> "−42%" */
const signed = (x: number): string => {
  const p = Math.round(x * 100);
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`;
};

/** Plain-English summary of why True PR asks, built directly from the fitted shifts. */
function Evidence({ change, on = false }: { change: ChangeSuggestion; on?: boolean }) {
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
      {on && `${day(change.date)}: `}
      {countText}
      {countText && '. '}
      {control}
      {wide && ` The move was between ${day(change.window[0])} and ${day(change.window[1])}.`}
    </p>
  );
}
