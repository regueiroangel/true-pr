/** Round y-axis values from at or below `min` up to at or above `max`. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; out.length === 0 || out[out.length - 1] < max; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
