import { describe, expect, it } from 'vitest';
import { grooves, loadWidth, locate, sectorAngles, OUTER, LABEL } from '../src/lib/disc';
import { inkOn, luminance } from '../src/lib/color';
import { GYM_COLORS, NO_GYM_COLOR } from '../src/lib/ids';

const sessions = Array.from({ length: 10 }, (_, i) => ({ workoutId: `w${i}`, date: `2026-01-${String(i + 1).padStart(2, '0')}`, value: 20 + i }));

describe('disc geometry', () => {
  it('cuts one groove per session, oldest nearest the hole', () => {
    const g = grooves(sessions, 'w9', 60);
    expect(g).toHaveLength(10);
    expect(g.map((x) => x.session.workoutId)).toEqual(sessions.map((s) => s.workoutId));
    expect(g[0].r).toBeGreaterThan(LABEL);
    expect(g[9].r).toBeLessThan(OUTER);
    expect(g[9].width).toBeGreaterThan(g[0].width);
    expect(g.filter((x) => x.isRecord)).toHaveLength(1);
  });

  it('groups sessions when there is no room, without losing any or hiding the record', () => {
    const g = grooves(sessions, 'w4', 3);
    expect(g).toHaveLength(3);
    expect(g.reduce((n, x) => n + x.count, 0)).toBe(10);
    expect(g.filter((x) => x.isRecord).map((x) => x.session.workoutId)).toEqual(['w4']);
  });

  it('puts the older of two gyms on the left', () => {
    expect(sectorAngles(0, 2)).toEqual([180, 360]);
    expect(locate(-10, 0, 2)).toEqual({ index: 0, r: 10 });
    expect(locate(10, 0, 2)).toEqual({ index: 1, r: 10 });
    expect(locate(3, 4, 1)).toEqual({ index: 0, r: 5 });
  });

  it('widens letters with the load, within the range of the typeface', () => {
    expect(loadWidth(1)).toBe(125);
    expect(loadWidth(0)).toBe(62);
    expect(loadWidth(0.5)).toBeGreaterThan(loadWidth(0.4));
  });
});

describe('ink on gym fields', () => {
  it('reads at 4.5:1 or better on every gym colour', () => {
    for (const c of [...GYM_COLORS, NO_GYM_COLOR, '#1E5AA8', '#C8283B', '#A87A00', '#6A4C93', '#2F8F4E', '#8A949A']) {
      const l = luminance(c);
      const ratio = inkOn(c) === '#ffffff' ? 1.05 / (l + 0.05) : (l + 0.05) / 0.05;
      expect(ratio, c).toBeGreaterThanOrEqual(4.5);
    }
  });
});
