export function newId(prefix: string): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Gym colours, in fixed order. The first five are competition-plate hues, checked for colour-vision deficiency in
 * all pairs. Green comes third so three-gym histories pair blue, red and green with consistent white ink.
 */
export const GYM_COLORS = ['#1F4BFF', '#DE2A17', '#007F55', '#FFC21A', '#FF9EC7', '#6B2FB3', '#7FD8FF', '#8A4B14'];
export const NO_GYM_COLOR = '#C6CBD1';

export function nextGymColor(used: string[]): string {
  return GYM_COLORS.find((c) => !used.includes(c)) ?? GYM_COLORS[used.length % GYM_COLORS.length];
}
