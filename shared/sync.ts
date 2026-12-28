import type { SyncPoint, TabDocument, TabMeasure, TrimRange } from './types';

export interface MeasureTiming {
  bar: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  beatsPerBar: number;
  bpm: number;
}

/**
 * Clamp and normalize a trim range safely against totalBars >= 1.
 */
export function clampTrimRange(trim: Partial<TrimRange> | undefined, totalBars: number): TrimRange {
  const safeTotal = Math.max(1, Math.floor(totalBars || 1));
  if (!trim || trim.enabled === false) {
    return { enabled: false, startBar: 1, endBar: safeTotal };
  }
  let start = Math.floor(Number(trim.startBar) || 1);
  let end = Math.floor(Number(trim.endBar) || safeTotal);
  start = Math.max(1, Math.min(safeTotal, start));
  end = Math.max(1, Math.min(safeTotal, end));
  if (start > end) {
    [start, end] = [end, start];
  }
  const enabled = !(start === 1 && end === safeTotal) ? true : Boolean(trim.enabled);
  return { enabled, startBar: start, endBar: end };
}

/**
 * Compute per-measure timing table from BPM/time signatures and optional Songsterr syncPoints.
 * Guarantees strictly monotonic non-negative start/end times for smooth cursor interpolation.
 */
export function buildMeasureTimings(tab: Pick<TabDocument, 'bpm' | 'timeSignature' | 'totalBars' | 'syncPoints' | 'tracks'>): MeasureTiming[] {
  const totalBars = Math.max(1, tab.totalBars || 1);
  const referenceMeasures: TabMeasure[] = tab.tracks?.[0]?.measures ?? [];
  const defaultBpm = clampBpm(tab.bpm);
  const defaultTs = tab.timeSignature ?? { numerator: 4, denominator: 4 };

  // Build lookup of measure metadata
  const metaByBar = new Map<number, TabMeasure>();
  for (const m of referenceMeasures) {
    metaByBar.set(m.number, m);
  }

  // Sort & validate syncPoints if present
  const validSync = [...(tab.syncPoints ?? [])]
    .filter((p) => Number.isFinite(p.bar) && Number.isFinite(p.timeSec) && p.bar >= 1 && p.timeSec >= 0)
    .sort((a, b) => a.bar - b.bar);

  const timings: MeasureTiming[] = [];
  let cursorSec = validSync.length > 0 && validSync[0].bar === 1 ? validSync[0].timeSec : 0;
  let activeBpm = defaultBpm;
  let activeTs = defaultTs;

  // Map sync anchors by bar
  const syncMap = new Map<number, number>();
  for (const sp of validSync) {
    syncMap.set(Math.floor(sp.bar), sp.timeSec);
  }

  for (let bar = 1; bar <= totalBars; bar++) {
    const m = metaByBar.get(bar);
    if (m?.bpm && Number.isFinite(m.bpm)) {
      activeBpm = clampBpm(m.bpm);
    }
    if (m?.timeSignature && m.timeSignature.numerator > 0 && m.timeSignature.denominator > 0) {
      activeTs = m.timeSignature;
    }

    const beatsInBar = activeTs.numerator * (4 / activeTs.denominator);
    const defaultDuration = (beatsInBar * 60) / activeBpm;

    let startSec = cursorSec;
    if (syncMap.has(bar)) {
      const anchored = syncMap.get(bar)!;
      if (anchored >= (timings[timings.length - 1]?.startSec ?? 0)) {
        startSec = anchored;
      }
    }

    // If a later sync anchor exists, linearly interpolate bar durations between anchors
    let endSec = startSec + defaultDuration;
    const nextAnchor = validSync.find((sp) => sp.bar > bar);
    const prevAnchor = [...validSync].reverse().find((sp) => sp.bar <= bar);
    if (nextAnchor && prevAnchor && nextAnchor.bar > prevAnchor.bar && nextAnchor.timeSec > prevAnchor.timeSec) {
      const spanBars = nextAnchor.bar - prevAnchor.bar;
      const barDur = (nextAnchor.timeSec - prevAnchor.timeSec) / spanBars;
      startSec = prevAnchor.timeSec + (bar - prevAnchor.bar) * barDur;
      endSec = prevAnchor.timeSec + (bar + 1 - prevAnchor.bar) * barDur;
    }

    // Guarantee monotonicity
    if (timings.length > 0 && startSec < timings[timings.length - 1].endSec) {
      startSec = timings[timings.length - 1].endSec;
    }
    if (endSec <= startSec + 0.05) {
      endSec = startSec + defaultDuration;
    }

    timings.push({
      bar,
      startSec,
      endSec,
      durationSec: endSec - startSec,
      beatsPerBar: beatsInBar,
      bpm: activeBpm,
    });

    cursorSec = endSec;
  }

  return timings;
}

export function getTotalDurationFromTimings(timings: MeasureTiming[]): number {
  if (timings.length === 0) return 0;
  return timings[timings.length - 1].endSec;
}

/**
 * Convert trim bar range [startBar..endBar] into exact REAPER time bounds in seconds.
 */
export function trimRangeToSeconds(
  timings: MeasureTiming[],
  trim: TrimRange
): { startSec: number; endSec: number; durationSec: number; startBar: number; endBar: number } {
  if (timings.length === 0) {
    return { startSec: 0, endSec: 0, durationSec: 0, startBar: 1, endBar: 1 };
  }
  const safe = clampTrimRange(trim, timings.length);
  const startTiming = timings[safe.startBar - 1] ?? timings[0];
  const endTiming = timings[safe.endBar - 1] ?? timings[timings.length - 1];
  const startSec = trim.enabled ? startTiming.startSec : timings[0].startSec;
  const endSec = trim.enabled ? endTiming.endSec : timings[timings.length - 1].endSec;
  return {
    startSec,
    endSec,
    durationSec: Math.max(0, endSec - startSec),
    startBar: trim.enabled ? safe.startBar : 1,
    endBar: trim.enabled ? safe.endBar : timings.length,
  };
}

/**
 * Map a playback position (in seconds) to exact fractional bar & beat coordinates.
 */
export function secondsToBarPosition(
  timings: MeasureTiming[],
  timeSec: number
): { bar: number; beat: number; progressInBar: number; bpm: number; beatsPerBar: number } {
  if (timings.length === 0) {
    return { bar: 1, beat: 1, progressInBar: 0, bpm: 120, beatsPerBar: 4 };
  }
  const clamped = Math.max(0, timeSec);
  const last = timings[timings.length - 1];
  if (clamped >= last.endSec) {
    return {
      bar: last.bar,
      beat: last.beatsPerBar,
      progressInBar: 1,
      bpm: last.bpm,
      beatsPerBar: last.beatsPerBar,
    };
  }

  // Binary search for measure containing timeSec
  let lo = 0;
  let hi = timings.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = timings[mid];
    if (clamped < t.startSec) {
      hi = mid - 1;
    } else if (clamped >= t.endSec) {
      lo = mid + 1;
    } else {
      const progress = Math.max(0, Math.min(1, (clamped - t.startSec) / t.durationSec));
      const beat = Math.floor(progress * t.beatsPerBar) + 1;
      return {
        bar: t.bar,
        beat: Math.min(t.beatsPerBar, beat),
        progressInBar: progress,
        bpm: t.bpm,
        beatsPerBar: t.beatsPerBar,
      };
    }
  }

  const fallback = timings[Math.max(0, Math.min(timings.length - 1, lo))];
  return {
    bar: fallback.bar,
    beat: 1,
    progressInBar: 0,
    bpm: fallback.bpm,
    beatsPerBar: fallback.beatsPerBar,
  };
}

/**
 * Convert bar number (and optional 0-based beat offset inside the bar) to seconds.
 */
export function barToSeconds(timings: MeasureTiming[], bar: number, beatOffset = 0): number {
  if (timings.length === 0) return 0;
  const idx = Math.max(0, Math.min(timings.length - 1, Math.floor(bar) - 1));
  const t = timings[idx];
  const frac = Math.max(0, Math.min(1, beatOffset / Math.max(1, t.beatsPerBar)));
  return t.startSec + frac * t.durationSec;
}

/**
 * Build deterministic waveform envelope peaks [0.12..0.96] for visual timeline rendering
 * when audio PCM isn't decoded inside Electron (since audio lives in REAPER).
 */
export function buildSyntheticWaveform(seedStr: string, bins = 180): number[] {
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextRand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) % 1000) / 1000;
  };

  const out: number[] = [];
  for (let i = 0; i < bins; i++) {
    const pos = i / Math.max(1, bins - 1);
    // Musical envelope: gentle intro, energetic verse/chorus peaks, natural outro decay
    let sectionGain = 0.55;
    if (pos < 0.08) sectionGain = 0.25 + pos * 4;
    else if (pos < 0.28) sectionGain = 0.62;
    else if (pos < 0.58) sectionGain = 0.85;
    else if (pos < 0.78) sectionGain = 0.96;
    else if (pos < 0.92) sectionGain = 0.72;
    else sectionGain = Math.max(0.16, 0.72 * (1 - (pos - 0.92) / 0.09));

    const beatPulse = 0.78 + 0.22 * Math.sin(i * 0.9);
    const val = sectionGain * beatPulse * (0.68 + nextRand() * 0.32);
    out.push(Math.max(0.08, Math.min(0.98, Number(val.toFixed(3)))));
  }
  return out;
}

export function buildLinearSyncPoints(totalBars: number, bpm: number, beatsPerBar = 4): SyncPoint[] {
  const safeBpm = clampBpm(bpm);
  const barDur = (beatsPerBar * 60) / safeBpm;
  const pts: SyncPoint[] = [];
  for (let bar = 1; bar <= Math.max(1, totalBars); bar++) {
    pts.push({ bar, timeSec: Number(((bar - 1) * barDur).toFixed(4)) });
  }
  return pts;
}

function clampBpm(bpm: number | undefined): number {
  if (!bpm || !Number.isFinite(bpm)) return 120;
  return Math.max(30, Math.min(300, bpm));
}
