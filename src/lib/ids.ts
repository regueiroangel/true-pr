export function newId(prefix: string): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Gym colours, in fixed order: the first three gyms are blue, red and yellow. The first five are competition-plate
 * hues, checked for colour-vision deficiency in all pairs. The rest are for people with more gyms: distinct, but told
 * apart by name as well.
 */
export const GYM_COLORS = ['#1F4BFF', '#DE2A17', '#FFC21A', '#007F55', '#FF9EC7', '#6B2FB3', '#7FD8FF', '#8A4B14'];
/** What each one is called where it is chosen, in the same order. */
export const GYM_COLOR_NAMES = ['Blue', 'Red', 'Yellow', 'Green', 'Pink', 'Purple', 'Sky blue', 'Brown'];
export const NO_GYM_COLOR = '#C6CBD1';

export function nextGymColor(used: string[]): string {
  return GYM_COLORS.find((c) => !used.includes(c)) ?? GYM_COLORS[used.length % GYM_COLORS.length];
}
