export function newId(prefix: string): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Gym colours, in fixed order: competition-plate hues (validated for colour-vision deficiency, all pairs). */
export const GYM_COLORS = ['#1F4BFF', '#DE2A17', '#FFC21A', '#007F55', '#FF9EC7'];
export const NO_GYM_COLOR = '#C6CBD1';

export function nextGymColor(used: string[]): string {
  return GYM_COLORS.find((c) => !used.includes(c)) ?? GYM_COLORS[used.length % GYM_COLORS.length];
}
