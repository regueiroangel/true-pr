/** Colour maths for gym fields: every gym is a flat field of colour with black or white ink on it. */

export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** White when it reads at 4.5:1 or better, otherwise black. Any opaque colour passes with one of the two. */
export function inkOn(hex: string): '#ffffff' | '#000000' {
  return 1.05 / (luminance(hex) + 0.05) >= 4.5 ? '#ffffff' : '#000000';
}

/** The CSS custom properties a gym field needs. */
export function fieldVars(hex: string): React.CSSProperties {
  return { ['--gym' as string]: hex, ['--ink' as string]: inkOn(hex) };
}
