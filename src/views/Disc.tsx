import { memo, useId, useMemo } from 'react';
import { arc, grooves, locate, OUTER, sectorAngles, wedge, type DiscPart } from '../lib/disc';

interface Props {
  parts: DiscPart[];
  /** Grooves that fit on a full-size sector. More sessions than this share grooves. */
  maxGrooves?: number;
  /** Workout to light up. */
  active?: string | null;
  onActive?: (workoutId: string | null) => void;
  label?: string;
  className?: string;
}

/** Half-widths, in degrees, of the stacked wedges that make the light on the rubber. */
const LOBE = [26, 23.5, 21, 19, 17, 15, 13, 11, 9.2, 7.5, 5.8, 4.2, 2.8, 1.4];

/** A record disc: black rubber with one groove per session. See lib/disc.ts for what each dimension means. */
export const Disc = memo(function Disc({ parts, maxGrooves = 60, active, onActive, label, className }: Props) {
  const id = useId();
  const cut = useMemo(
    () =>
      parts.map((p, i) => {
        const [from, to] = sectorAngles(i, parts.length);
        return { p, from, to, body: wedge(OUTER, from, to), grooves: grooves(p.sessions, p.recordId, Math.max(5, maxGrooves * Math.max(p.ratio, 0.3))) };
      }),
    [parts, maxGrooves],
  );

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!onActive) return;
    const b = e.currentTarget.getBoundingClientRect();
    const k = 204 / b.width;
    const at = locate((e.clientX - b.left) * k - 102, (e.clientY - b.top) * k - 102, parts.length);
    const c = cut[at.index];
    const r = at.r / (c.p.ratio || 1);
    if (r > OUTER + 2 || c.grooves.length === 0) return onActive(null);
    onActive(c.grooves.reduce((a, g) => (Math.abs(g.r - r) < Math.abs(a.r - r) ? g : a)).session.workoutId);
  }

  return (
    <svg
      viewBox="-102 -102 204 204"
      className={`disc${onActive ? ' disc-live' : ''}${active ? ' has-active' : ''}${className ? ` ${className}` : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={() => onActive?.(null)}
    >
      {cut.map(({ p, from, to, body, grooves: gs }, i) => (
        <g key={p.key} style={{ ['--groove' as string]: p.color }}>
          <g className="disc-part" style={{ transform: `scale(${p.ratio})` }}>
            <clipPath id={`${id}-${i}`}>
              <path d={body} />
            </clipPath>
            <path d={body} />
            <g clipPath={`url(#${id}-${i})`}>
              <g className="disc-light">
                {LOBE.flatMap((w) => [<path key={w} d={wedge(OUTER, -w, w)} />, <path key={-w} d={wedge(OUTER, 180 - w, 180 + w)} />])}
              </g>
            </g>
            {gs.map((g) => {
              const on = active != null && g.ids.includes(active);
              return <path key={g.r} d={arc(g.r, from, to)} className={`groove${g.isRecord ? ' groove-record' : ''}${on ? ' groove-on' : ''}`} strokeWidth={on || g.isRecord ? Math.max(g.width, 1.1) : g.width} />;
            })}
          </g>
          {p.ghost != null && Math.abs(p.ghost - p.ratio) > 0.01 && (
            <path d={arc(OUTER * p.ghost, from, to)} className={`disc-ghost${p.ghost < p.ratio ? ' disc-ghost-in' : ''}`} />
          )}
        </g>
      ))}
      <circle r="4.2" className="disc-hole" />
    </svg>
  );
});

/** Fields behind a disc: one flat colour per gym, meeting at the disc's hole. */
export function fieldBackground(parts: Array<{ color: string }>): string {
  if (parts.length === 1) return parts[0].color;
  if (parts.length === 2) return `linear-gradient(90deg, ${parts[0].color} 50%, ${parts[1].color} 0)`;
  // The 0.08% between stops blends the slanted edge, which would be jagged otherwise.
  const step = 100 / parts.length;
  return `conic-gradient(from 180deg, ${parts.map((p, i) => `${p.color} ${i * step + (i ? 0.08 : 0)}% ${(i + 1) * step}%`).join(', ')})`;
}
