import { useEffect, useId, useState, type ReactNode } from 'react';
import { fieldVars } from '../lib/color';
import { normTag } from '../lib/assign';
import type { Gym } from '../lib/types';

/** Whether a media query holds now. */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const read = () => setOn(m.matches);
    read();
    m.addEventListener('change', read);
    return () => m.removeEventListener('change', read);
  }, [query]);
  return on;
}

/** Whether `count` gyms fit side by side with room for a name on each. Otherwise they go one under another. */
export const useSideBySide = (count: number): boolean => useMedia(`(min-width: ${Math.max(820, count * 290)}px)`);

const ms = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
/** More lines than this read as a solid block. */
const MOST = 110;

/** The workouts of one stay: a black line each, as in the history strip. */
function Ticks({ dates, from, to }: { dates: string[]; from: string | null; to: string | null }) {
  if (dates.length === 0) return <span className="ticks" aria-hidden="true" />;
  const [t0, t1] = [ms(from ?? dates[0]), ms(to ?? dates[dates.length - 1])];
  const every = Math.ceil(dates.length / MOST);
  const width = dates.length > 60 ? 1.5 : dates.length > 30 ? 2 : 3;
  return (
    <svg className="ticks" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {dates
        .filter((_, i) => i % every === 0)
        .map((d, i) => {
          // A little inside the edges, so a line never sits on the seam.
          const x = t1 > t0 ? 1.5 + ((ms(d) - t0) / (t1 - t0)) * 97 : 50;
          return <line key={i} x1={x} x2={x} y1="0" y2="100" strokeWidth={width} />;
        })}
    </svg>
  );
}

interface Props {
  /** Finds it in the form, to focus what is missing. */
  row: number | string;
  /** Reads on into the name: "Now you train at". */
  label: string;
  name: string;
  /** What to call it before it has a name. */
  fallback: string;
  color: string;
  onName: (name: string) => void;
  /** What is missing here, on a black plate under the box it is about. */
  problem?: { at: 'name' | 'since'; text: string } | null;
  /** First day there. Absent when it is not asked. */
  since?: { value: string; min?: string; max?: string; onChange: (day: string) => void };
  /** How many workouts and when, in words. */
  says?: ReactNode;
  note?: ReactNode;
  /** Workout days in this stay, oldest first, and its edges. */
  stay?: { dates: string[]; from: string | null; to: string | null };
  /** Gyms to choose with a tap instead of typing. */
  known?: Gym[];
  /** Focus the name when it appears. */
  focus?: boolean;
  /** Something to do with this gym. */
  children?: ReactNode;
}

/** One gym as a field of its colour, with its name written on it. Fields in a row are a history, oldest first. */
export function GymField({ row, label, name, fallback, color, onName, problem, since, says, note, stay, known = [], focus, children }: Props) {
  const id = useId();
  const plate = problem && (
    <p className="plate-note" id={`${id}-problem`} role="alert">
      {problem.text}
    </p>
  );
  const described = (at: 'name' | 'since') => ({ 'aria-invalid': problem?.at === at || undefined, 'aria-describedby': problem?.at === at ? `${id}-problem` : undefined });
  return (
    <div className="gymfield" role="group" data-row={row} aria-label={name.trim() || fallback} style={{ ...fieldVars(color), flexGrow: stay ? Math.max(1, stay.dates.length) : 1 }}>
      <div className="gymfield-ask">
        <label className="gymfield-name">
          {label}
          <input value={name} onChange={(e) => onName(e.target.value)} placeholder="Gym name" autoComplete="off" autoCapitalize="words" spellCheck={false} autoFocus={focus} {...described('name')} />
        </label>
        {problem?.at === 'name' && plate}
        {known.length > 0 && (
          <div className="gymfield-known">
            {known.map((g) => (
              <button key={g.id} type="button" aria-pressed={normTag(g.name) === normTag(name)} onClick={() => onName(g.name)}>
                <span className="swatch" style={{ background: g.color }} aria-hidden="true" />
                {g.name}
              </button>
            ))}
          </div>
        )}
        {(since || says) && (
          <div className="gymfield-when">
            {since && (
              <label>
                Since
                <input
                  type="date"
                  aria-label={`Since: first day at ${name.trim() || fallback}`}
                  value={since.value}
                  min={since.min}
                  max={since.max}
                  onChange={(e) => since.onChange(e.target.value)}
                  {...described('since')}
                />
              </label>
            )}
            {says && <span>{says}</span>}
          </div>
        )}
        {problem?.at === 'since' && plate}
        {note && <p className="gymfield-note">{note}</p>}
        {children}
      </div>
      {stay && <Ticks {...stay} />}
    </div>
  );
}
