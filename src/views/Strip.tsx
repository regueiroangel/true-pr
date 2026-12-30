import { useMemo } from 'react';
import { day } from '../lib/format';

interface Item {
  id: string;
  date: string;
  color: string;
  name: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The whole training history as one picture: a field per gym, a black line per workout. */
export function Strip({ items, marks = [] }: { items: Item[]; marks?: string[] }) {
  const geo = useMemo(() => {
    const s = [...items].sort((a, b) => a.date.localeCompare(b.date));
    if (s.length === 0) return null;
    const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
    const t0 = ms(s[0].date) - 2 * 86_400_000;
    const t1 = ms(s[s.length - 1].date) + 2 * 86_400_000;
    const x = (t: number) => ((t - t0) / (t1 - t0)) * 100;
    const runs: Array<{ from: number; color: string; name: string }> = [];
    for (const i of s) {
      const last = runs[runs.length - 1];
      if (!last) runs.push({ from: 0, color: i.color, name: i.name });
      else if (last.name !== i.name || last.color !== i.color) runs.push({ from: x(ms(i.date) - 86_400_000), color: i.color, name: i.name });
    }
    const months: Array<{ x: number; label: string; year: number | null }> = [];
    const d = new Date(t0);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const total = (t1 - t0) / (30.4 * 86_400_000);
    const every = Math.max(1, Math.ceil(total / 8));
    // The year goes under the first month shown of each year, when there is more than one.
    const years = new Date(t0).getUTCFullYear() !== new Date(t1).getUTCFullYear();
    let year: number | null = null;
    for (let k = 0; d.getTime() < t1; k++) {
      if (k % every === 0 && x(d.getTime()) < 88) {
        const y = d.getUTCFullYear();
        months.push({ x: x(d.getTime()), label: MONTHS[d.getUTCMonth()], year: years && y !== year ? y : null });
        year = y;
      }
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return { s, runs, months, x: (date: string) => x(ms(date)) };
  }, [items]);

  if (!geo) return null;
  const { s, runs, months, x } = geo;
  return (
    <figure className="strip">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${s.length} workouts from ${day(s[0].date)} to ${day(s[s.length - 1].date)}, coloured by gym.`}>
        {runs.map((r, i) => (
          <rect key={i} x={r.from} width={(runs[i + 1]?.from ?? 100) - r.from + (i < runs.length - 1 ? 0.05 : 0)} height="100" className="strip-field" style={{ fill: r.color }} />
        ))}
        {s.map((i) => (
          <line key={i.id} x1={x(i.date)} x2={x(i.date)} y1="0" y2="100" className="strip-line">
            <title>{`${day(i.date)}, ${i.name}`}</title>
          </line>
        ))}
        {marks.map((m) => (
          <line key={m} x1={x(m)} x2={x(m)} y1="0" y2="100" className="strip-mark" />
        ))}
      </svg>
      {/* A browser that translates the page would turn "Oct" into "Octubre de": the months stay as they are, and each is cut at the next. */}
      <figcaption aria-hidden="true" translate="no" className="notranslate">
        {months.map((m, i) => (
          <span key={m.x} style={{ left: `${m.x}%`, maxWidth: `${(months[i + 1]?.x ?? 100) - m.x}%` }}>
            {m.label}
            {m.year && <small>{m.year}</small>}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
