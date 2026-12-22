import { describe, expect, it } from 'vitest';
import { niceTicks } from '../src/lib/ticks';

describe('chart axis', () => {
  it('always reaches the highest value, so no point is drawn outside the chart', () => {
    for (const max of [1, 7, 42, 45.8 * 1.08, 99, 101.9 * 1.08, 640]) {
      const ticks = niceTicks(0, max);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    }
  });

  it('adds no empty step when the value falls on a tick', () => {
    expect(niceTicks(0, 40)).toEqual([0, 10, 20, 30, 40]);
  });
});
