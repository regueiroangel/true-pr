import { useEffect, useMemo, useRef, useState } from 'react';
import { day, num, toUnit } from '../lib/format';
import { NO_GYM_KEY } from '../lib/records';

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
}

const H = 240;
const M = { top: 12, right: 16, bottom: 28, left: 44 };

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** Best estimated 1RM per session over time, one colour per gym, line broken at each gym change. */
export function HistoryChart({ points, gym, unit, label }: Props) {
  const wrap = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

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
    const ticks = niceTicks(0, Math.max(...vals) * 1.08);
    const yMax = ticks[ticks.length - 1];
    const x = (ms: number) => M.left + (t1 === t0 ? (w - M.left - M.right) / 2 : ((ms - t0) / (t1 - t0)) * (w - M.left - M.right));
    const y = (v: number) => M.top + (1 - v / yMax) * (H - M.top - M.bottom);
    const xy = points.map((p, i) => ({ x: x(t[i]), y: y(vals[i]), p, v: vals[i] }));
    // Segments: consecutive points at the same gym.
    const segs: Array<{ gymKey: string; d: string }> = [];
    let cur: typeof xy = [];
    for (const pt of xy) {
      if (cur.length && cur[cur.length - 1].p.gymKey !== pt.p.gymKey) {
        segs.push({ gymKey: cur[0].p.gymKey, d: cur.map((c, i) => `${i ? 'L' : 'M'}${c.x},${c.y}`).join('') });
        cur = [];
      }
      cur.push(pt);
    }
    if (cur.length) segs.push({ gymKey: cur[0].p.gymKey, d: cur.map((c, i) => `${i ? 'L' : 'M'}${c.x},${c.y}`).join('') });
    // Month ticks
    const months: Array<{ x: number; label: string }> = [];
    const d = new Date(t0);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const span = (t1 - t0) / (30 * 86_400_000);
    const every = span > 18 ? 3 : span > 8 ? 2 : 1;
    let k = 0;
    while (d.getTime() <= t1) {
      if (k++ % every === 0) months.push({ x: x(d.getTime()), label: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) + (d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : '') });
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return { xy, segs, ticks, y, months };
  }, [points, unit, w]);

  if (!geo) return null;
  const gyms = [...new Set(points.map((p) => p.gymKey))];
  const h = hover != null ? geo.xy[hover] : null;
  const dense = points.length > (w - M.left - M.right) / 14;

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
    setHover(best);
  }

  return (
    <figure className="chart" ref={wrap}>
      <figcaption>
        <span>{label}</span>
        <span className="legend">
          {gyms.map((k) => (
            <span key={k} className="legend-item">
              <svg width="12" height="12" aria-hidden="true">
                <circle cx="6" cy="6" r="4.5" fill={k === NO_GYM_KEY ? 'var(--surface)' : gym(k).color} stroke={gym(k).color} strokeWidth="2" />
              </svg>
              {gym(k).name}
            </span>
          ))}
        </span>
      </figcaption>
      <svg ref={svgRef} width={w} height={H} role="img" aria-label={`${label}. ${points.length} sessions. Table below.`}>
        {geo.ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={w - M.right} y1={geo.y(t)} y2={geo.y(t)} className="grid" />
            <text x={M.left - 8} y={geo.y(t)} dy="0.32em" textAnchor="end" className="axis">
              {num(t, 0)}
            </text>
          </g>
        ))}
        {geo.months.map((m) => (
          <text key={m.x} x={m.x} y={H - 8} textAnchor="middle" className="axis">
            {m.label}
          </text>
        ))}
        {geo.segs.map((s, i) => (
          <path key={i} d={s.d} fill="none" stroke={gym(s.gymKey).color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={s.gymKey === NO_GYM_KEY ? '4 4' : undefined} />
        ))}
        {h && <line x1={h.x} x2={h.x} y1={M.top} y2={H - M.bottom} className="crosshair" />}
        {geo.xy.map((pt, i) => (
          <circle
            key={pt.p.workoutId}
            cx={pt.x}
            cy={pt.y}
            r={hover === i ? 6 : dense ? 3 : 4}
            fill={pt.p.gymKey === NO_GYM_KEY ? 'var(--surface)' : gym(pt.p.gymKey).color}
            stroke={pt.p.gymKey === NO_GYM_KEY ? gym(pt.p.gymKey).color : 'var(--surface)'}
            strokeWidth="2"
          />
        ))}
        <rect x={M.left} y={0} width={w - M.left - M.right} height={H} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div
          className={`tooltip${h.y < 90 ? ' tooltip-below' : ''}`}
          style={{ left: Math.min(Math.max(h.x + 4, 90), w - 90), top: (svgRef.current?.getBoundingClientRect().top ?? 0) - (wrap.current?.getBoundingClientRect().top ?? 0) + h.y }}
          role="status"
        >
          <strong>
            {num(h.v)} {unit}
          </strong>{' '}
          e1RM
          <br />
          {num(toUnit(h.p.topWeight, unit))} {unit} × {h.p.reps}, {day(h.p.date)}
          <br />
          {gym(h.p.gymKey).name}
        </div>
      )}
    </figure>
  );
}
