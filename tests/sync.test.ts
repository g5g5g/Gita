import { describe, expect, it } from 'vitest';
import {
  barToSeconds,
  buildMeasureTimings,
  buildSyntheticWaveform,
  clampTrimRange,
  getTotalDurationFromTimings,
  secondsToBarPosition,
  trimRangeToSeconds,
} from '../shared/sync';
import { createMidnightDriveDemoTab } from '../shared/demoTabs';

describe('sync & trim math', () => {
  it('clamps out-of-bounds and inverted trim ranges cleanly', () => {
    expect(clampTrimRange({ enabled: true, startBar: 12, endBar: 5 }, 24)).toEqual({
      enabled: true,
      startBar: 5,
      endBar: 12,
    });
    expect(clampTrimRange({ enabled: true, startBar: -3, endBar: 99 }, 16)).toEqual({
      enabled: true,
      startBar: 1,
      endBar: 16,
    });
    expect(clampTrimRange({ enabled: false, startBar: 4, endBar: 8 }, 24)).toEqual({
      enabled: false,
      startBar: 1,
      endBar: 24,
    });
  });

  it('builds strictly monotonic measure timings at constant BPM', () => {
    const tab = createMidnightDriveDemoTab();
    const timings = buildMeasureTimings(tab);
    expect(timings).toHaveLength(24);
    expect(timings[0].startSec).toBe(0);
    // At 124 BPM, 4 beats = 240/124 ≈ 1.9355s
    expect(timings[0].durationSec).toBeCloseTo(240 / 124, 3);
    for (let i = 1; i < timings.length; i++) {
      expect(timings[i].startSec).toBeGreaterThanOrEqual(timings[i - 1].endSec);
    }
    expect(getTotalDurationFromTimings(timings)).toBeCloseTo((24 * 240) / 124, 2);
  });

  it('converts bar trim range into exact seconds and back', () => {
    const tab = createMidnightDriveDemoTab();
    const timings = buildMeasureTimings(tab);
    const bounds = trimRangeToSeconds(timings, { enabled: true, startBar: 5, endBar: 12 });
    expect(bounds.startBar).toBe(5);
    expect(bounds.endBar).toBe(12);
    expect(bounds.durationSec).toBeCloseTo((8 * 240) / 124, 2);

    const pos = secondsToBarPosition(timings, bounds.startSec + 0.01);
    expect(pos.bar).toBe(5);
    expect(pos.beat).toBe(1);

    const roundTripSec = barToSeconds(timings, 13, 2);
    const midPos = secondsToBarPosition(timings, roundTripSec + 0.01);
    expect(midPos.bar).toBe(13);
    expect(midPos.beat).toBe(3);
  });

  it('handles Songsterr sync anchor interpolation monotonically', () => {
    const timings = buildMeasureTimings({
      bpm: 120,
      timeSignature: { numerator: 4, denominator: 4 },
      totalBars: 8,
      syncPoints: [
        { bar: 1, timeSec: 2.5 },
        { bar: 5, timeSec: 12.5 },
      ],
      tracks: [],
    });
    expect(timings[0].startSec).toBeCloseTo(2.5, 2);
    expect(timings[4].startSec).toBeCloseTo(12.5, 2);
    expect(timings[2].startSec).toBeCloseTo(7.5, 2);
  });

  it('generates deterministic bounded synthetic waveform envelope', () => {
    const a = buildSyntheticWaveform('seed-1', 64);
    const b = buildSyntheticWaveform('seed-1', 64);
    expect(a).toEqual(b);
    expect(a).toHaveLength(64);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(0.08);
      expect(v).toBeLessThanOrEqual(0.98);
    }
  });
});
