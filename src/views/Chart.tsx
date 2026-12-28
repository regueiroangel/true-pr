import { useEffect, useMemo, useRef, useState } from 'react';
import { day, num, toUnit } from '../lib/format';
import { GymTag } from './parts';
import { niceTicks } from '../lib/ticks';
import { inkOn } from '../lib/color';

export interface Point {
  date: string;
  workoutId: string;
  gymKey: string;
  value: number; // kg
  topWeight: number;
  reps: number;
}

interface Props {
  points: Point[];
  gym: (key: string) => { name: string; color: string };
  unit: 'kg' | 'lbs';
  label: string;
  /** Highlighted workout, shared with the disc above the chart. */
  active: string | null;
  onActive: (workoutId: string | null) => void;
}

const H = 360;
const M = { top: 0, right: 0, bottom: 34, left: 48 };
/** Empty space inside a field so marks never touch its edge. */
const PAD = 14;

/** Best estimated 1RM per session over time. The gym you trained at is the field behind the line, and the line breaks when it changes. */
export function HistoryChart({ points, gym, unit, label, active, onActive }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (points.length === 0) return null;
    const t = points.map((p) => Date.parse(`${p.date}T00:00:00Z`));
    const t0 = Math.min(...t);
    const t1 = Math.max(...t);
    const vals = points.map((p) => toUnit(p.value, unit));
    const ticks = niceTicks(0, Math.max(...vals) * 1.12);
    const yMax = ticks[ticks.length - 1];
    const x = (ms: number) => M.left + PAD + (t1 === t0 ? (w - M.left - M.right) / 2 - PAD : ((ms - t0) / (t1 - t0)) * (w - M.left - M.right - 2 * PAD));
    const y = (v: number) => M.top + (1 - v / yMax) * (H - M.top - M.bottom);
    const xy = points.map((p, i) => ({ x: x(t[i]), y: y(vals[i]), p, v: vals[i] }));
    // Runs: consecutive sessions at the same gym. A field starts just before its first session.
    const runs: Array<{ gymKey: string; x0: number; x1: number; pts: typeof xy }> = [];
    for (const pt of xy) {
      const last = runs[runs.length - 1];
      if (last && last.gymKey === pt.p.gymKey) {
        last.pts.push(pt);
        continue;
      }
      const prev = last?.pts[last.pts.length - 1];
      const x0 = prev ? Math.max(pt.x - PAD, (prev.x + pt.x) / 2) : M.left;
      if (last) last.x1 = x0;
      runs.push({ gymKey: pt.p.gymKey, x0, x1: w - M.right, pts: [pt] });
    }
    // The best session at each gym gets its value printed.
    const best = new Set<number>();
    for (const k of new Set(points.map((p) => p.gymKey))) {
      let bi = -1;
      xy.forEach((pt, i) => {
        if (pt.p.gymKey === k && (bi < 0 || pt.v > xy[bi].v)) bi = i;
      });
      best.add(bi);
    }
    // Highest first: a label that would cover a higher one is left out, its ring stays.
    const labels: Array<{ pt: (typeof xy)[number]; lx: number | null; ink: string }> = [];
    for (const pt of [...best].map((i) => xy[i]).sort((a, b) => b.v - a.v)) {
      const run = runs.find((r) => r.pts.includes(pt))!;
      // Inside its own field when the field is wide enough to hold it.
      const lx = run.x1 - run.x0 > 88 ? Math.min(Math.max(pt.x, run.x0 + 44), run.x1 - 44) : Math.min(Math.max(pt.x, M.left + 44), w - 44);
      const covers = labels.some((l) => l.lx != null && Math.abs(l.lx - lx) < 84 && Math.abs(l.pt.y - pt.y) < 22);
      labels.push({ pt, lx: covers ? null : lx, ink: (runs.find((r) => lx >= r.x0 && lx < r.x1) ?? run).gymKey });
    }
    // Month ticks
    const months: Array<{ x: number; label: string }> = [];
    const d = new Date(t0);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const span = (t1 - t0) / (30 * 86_400_000);
    const every = span > 18 ? 3 : span > 8 ? 2 : 1;
    let k = 0;
    while (d.getTime() <= t1) {
      if (k++ % every === 0 && x(d.getTime()) < w - 24) months.push({ x: x(d.getTime()), label: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) + (d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : '') });
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return { xy, runs, labels, ticks, y, months };
  }, [points, unit, w]);

  if (!geo) return null;
  const gyms = [...new Set(points.map((p) => p.gymKey))];
  const at = active == null ? -1 : geo.xy.findIndex((pt) => pt.p.workoutId === active);
  const h = at >= 0 ? geo.xy[at] : null;
  const dense = points.length > (w - M.left - M.right) / 14;
  const inkOf = (k: string) => inkOn(gym(k).color);

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const mx = e.clientX - r.left;
    let best = 0;
    let bd = Infinity;
    geo!.xy.forEach((pt, i) => {
      const dd = Math.abs(pt.x - mx);
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    onActive(geo!.xy[best].p.workoutId);
  }

  return (
    <figure className="chart">
      <figcaption>
        <span>{label}</span>
        <span className="legend">
          {gyms.map((k) => (
            <GymTag key={k} name={gym(k).name} color={gym(k).color} gymKey={k} />
          ))}
        </span>
      </figcaption>
      <div className="chart-plot" ref={wrap}>
        <svg width={w} height={H} role="img" aria-label={`${label}. ${points.length} sessions. Table below.`}>
          {geo.runs.map((r, i) => (
            <g key={i} fill={inkOf(r.gymKey)} stroke={inkOf(r.gymKey)}>
              <rect x={r.x0} y={0} width={Math.max(1, r.x1 - r.x0 + (i < geo.runs.length - 1 ? 0.5 : 0))} height={H - M.bottom} style={{ fill: gym(r.gymKey).color }} stroke="none" />
              {geo.ticks.slice(1, -1).map((t) => (
                <line key={t} x1={r.x0} x2={r.x1} y1={geo.y(t)} y2={geo.y(t)} className="grid" />
              ))}
              <path d={r.pts.map((c, j) => `${j ? 'L' : 'M'}${c.x},${c.y}`).join('')} fill="none" strokeWidth="2.5" strokeLinejoin="round" />
              {r.pts.map((pt) => (
                <circle key={pt.p.workoutId} cx={pt.x} cy={pt.y} r={dense ? 2.5 : 4} stroke="none" />
              ))}
            </g>
          ))}
          {geo.ticks.map((t) => (
            <text key={t} x={M.left - 10} y={Math.min(H - M.bottom - 2, Math.max(8, geo.y(t)))} dy="0.32em" textAnchor="end" className="axis">
              {num(t, 0)}
            </text>
          ))}
          {geo.months.map((m) => (
            <text key={m.x} x={m.x} y={H - 10} textAnchor="middle" className="axis">
              {m.label}
            </text>
          ))}
          {!h &&
            geo.labels.map(({ pt, lx, ink }) => (
              <g key={pt.p.workoutId}>
                <circle cx={pt.x} cy={pt.y} r="8" fill="none" stroke={inkOf(pt.p.gymKey)} strokeWidth="2.5" />
                {lx != null && (
                  <text x={lx} y={pt.y - 20} textAnchor="middle" className="chart-best" fill={inkOf(ink)}>
                    {num(pt.v)} {unit}
                  </text>
                )}
              </g>
            ))}
          {h && (
            <g stroke={inkOf(h.p.gymKey)}>
              <line x1={h.x} x2={h.x} y1={0} y2={H - M.bottom} strokeWidth="1.5" />
              <circle cx={h.x} cy={h.y} r="8" fill={inkOf(h.p.gymKey)} stroke={gym(h.p.gymKey).color} strokeWidth="3" />
            </g>
          )}
          <rect x={M.left} y={0} width={w - M.left - M.right} height={H} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => onActive(null)} />
        </svg>
        {h && (
          <div className={`tooltip${h.y < 120 ? ' tooltip-below' : ''}`} style={{ left: Math.min(Math.max(h.x, 96), w - 96), top: h.y }}>
            <strong>
              {num(h.v)} {unit}
            </strong>
            {num(toUnit(h.p.topWeight, unit))} {unit} × {h.p.reps}, {day(h.p.date)}
            <br />
            {gym(h.p.gymKey).name}
          </div>
        )}
      </div>
    </figure>
  );
}
