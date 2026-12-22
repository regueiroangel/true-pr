/**
 * Geometry of a record disc. Pure, so it can be tested without a DOM.
 *
 * One exercise is one disc. Each gym owns an equal sector, oldest gym first, starting at the bottom and
 * going clockwise: with two gyms the old one is the left half and the new one the right half.
 * A sector's radius is proportional to the best weight there. Its grooves are the sessions, first session
 * nearest the hole, and a groove is wider when the session was heavier.
 */
export interface Session {
  workoutId: string;
  date: string;
  /** What the groove width shows, in kg. */
  value: number;
}

export interface Groove {
  r: number;
  width: number;
  /** The best session in this groove. Several sessions share a groove when there is no room for one each. */
  session: Session;
  ids: string[];
  count: number;
  isRecord: boolean;
}

export const OUTER = 100;
/** Black area around the hole, without grooves. */
export const LABEL = 24;

export function grooves(sessions: Session[], recordId: string | null, maxGrooves: number): Groove[] {
  const n = sessions.length;
  if (n === 0) return [];
  const slots = Math.max(1, Math.min(n, Math.floor(maxGrooves)));
  const pitch = (OUTER - LABEL - 4) / slots;
  const top = Math.max(...sessions.map((s) => s.value));
  const low = Math.min(...sessions.map((s) => s.value));
  const out: Groove[] = [];
  for (let i = 0; i < slots; i++) {
    const group = sessions.slice(Math.floor((i * n) / slots), Math.floor(((i + 1) * n) / slots));
    const best = group.find((s) => s.workoutId === recordId) ?? group.reduce((a, b) => (b.value > a.value ? b : a));
    const load = top > low ? (best.value - low) / (top - low) : 1;
    out.push({
      r: LABEL + pitch * (i + 0.5),
      width: Math.min(pitch, 9) * (0.14 + 0.5 * load),
      session: best,
      ids: group.map((s) => s.workoutId),
      count: group.length,
      isRecord: best.workoutId === recordId,
    });
  }
  return out;
}

const pt = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;
};

/** Degrees clockwise from the top. */
export function sectorAngles(index: number, total: number): [number, number] {
  const step = 360 / total;
  return [180 + index * step, 180 + (index + 1) * step];
}

export function arc(r: number, from: number, to: number): string {
  if (to - from >= 360) return `M${pt(r, 0)}A${r} ${r} 0 1 1 ${pt(r, 180)}A${r} ${r} 0 1 1 ${pt(r, 0)}Z`;
  return `M${pt(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(r, to)}`;
}

export function wedge(r: number, from: number, to: number): string {
  if (to - from >= 360) return arc(r, 0, 360);
  return `M0 0L${pt(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(r, to)}Z`;
}

/** Which sector and radius (in disc units, before the sector's own scale) a point is over. */
export function locate(x: number, y: number, total: number): { index: number; r: number } {
  const deg = (Math.atan2(x, -y) * 180) / Math.PI; // clockwise from the top, -180..180
  const fromBottom = (((deg - 180) % 360) + 360) % 360;
  return { index: Math.min(total - 1, Math.floor(fromBottom / (360 / total))), r: Math.hypot(x, y) };
}

export interface DiscPart {
  key: string;
  name: string;
  color: string;
  sessions: Session[];
  /** Workout that holds the record at this gym: its groove is white. */
  recordId: string | null;
  /** Radius as a fraction of the largest sector. */
  ratio: number;
  /** Radius to outline with a dashed line, as a fraction of the largest sector. */
  ghost?: number;
}

type Hit = { value: number; workoutId: string } | null;
interface GymLike {
  gymKey: string;
  firstDate: string | null;
  raw: { bestWeight: Hit };
  effective: { bestWeight: Hit };
}

/** Oldest gym first, so time runs left to right. */
export function byAge<T extends GymLike>(gyms: T[]): T[] {
  return [...gyms].sort((a, b) => (a.firstDate ?? '').localeCompare(b.firstDate ?? ''));
}

/**
 * The disc of one exercise: one sector per gym, sized by best weight. In effective mode logged and effective
 * weights share one scale, and `ghost` marks where the logged weight reaches.
 */
export function discParts(
  gyms: GymLike[],
  series: Array<{ workoutId: string; date: string; gymKey: string; e1rm: number }>,
  gym: (key: string) => { name: string; color: string },
  mode: 'raw' | 'effective' = 'raw',
): DiscPart[] {
  const best = (g: GymLike, m: 'raw' | 'effective') => g[m].bestWeight?.value ?? 0;
  const max = Math.max(...gyms.flatMap((g) => (mode === 'raw' ? [best(g, 'raw')] : [best(g, 'raw'), best(g, 'effective')])), 1e-9);
  return gyms.map((g) => ({
    key: g.gymKey,
    name: gym(g.gymKey).name,
    color: gym(g.gymKey).color,
    sessions: series.filter((p) => p.gymKey === g.gymKey).map((p) => ({ workoutId: p.workoutId, date: p.date, value: p.e1rm })),
    recordId: g[mode].bestWeight?.workoutId ?? null,
    ratio: best(g, mode) / max,
    ghost: mode === 'effective' ? best(g, 'raw') / max : undefined,
  }));
}

/** Letter width that carries a load: 62% (condensed) for a small fraction of the best, 125% (expanded) at the best. */
export function loadWidth(fraction: number): number {
  const f = Math.min(1, Math.max(0, fraction));
  return Math.round(62 + 63 * Math.max(0, (f - 0.25) / 0.75));
}
