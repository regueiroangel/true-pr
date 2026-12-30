import type { Config } from './types';

export const KG_PER_LB = 0.45359237;

export function toUnit(kg: number, unit: Config['unit']): number {
  return unit === 'lbs' ? kg / KG_PER_LB : kg;
}

export function fromUnit(v: number, unit: Config['unit']): number {
  return unit === 'lbs' ? v * KG_PER_LB : v;
}

/** 27.5 -> "27.5", 100 -> "100", 104.938 -> "104.9". Quarter steps stay whole: 13.75 -> "13.75", as in Hevy. */
export function num(n: number, digits = 1): string {
  if (digits === 1 && Math.abs(n * 4 - Math.round(n * 4)) < 1e-6) return String(Math.round(n * 4) / 4);
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return String(r);
}

export function weight(kg: number, unit: Config['unit'], digits = 1): string {
  return `${num(toUnit(kg, unit), digits)} ${unit}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-09-08" -> "8 Sep 2026" */
export function day(ymd: string | null | undefined): string {
  if (!ymd) return '–';
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-09-08" -> "8 Sep", where the year is already clear. */
export const dayMonth = (ymd: string): string => day(ymd).replace(/ \d{4}$/, '');

export function pct(a: number, b: number): string {
  if (!(b > 0)) return '–';
  const p = Math.round(((a - b) / b) * 100);
  return `${p > 0 ? '+' : ''}${p}%`;
}
