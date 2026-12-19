export function newId(prefix: string): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Gym colours, in fixed order (validated for colour-vision deficiency on the app surface). */
export const GYM_COLORS = ['#1E5AA8', '#C8283B', '#A87A00', '#6A4C93', '#2F8F4E'];
export const NO_GYM_COLOR = '#8A949A';

export function nextGymColor(used: string[]): string {
  return GYM_COLORS.find((c) => !used.includes(c)) ?? GYM_COLORS[used.length % GYM_COLORS.length];
}
