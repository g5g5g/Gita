import type { TabTrack } from './types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

/**
 * Correct Russian grammatical declension (1 проект / 2 проекта / 5 проектов).
 */
export function ruPlural(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.floor(count)) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return many;
  if (n1 > 1 && n1 < 5) return few;
  if (n1 === 1) return one;
  return many;
}

export function formatRuCount(count: number, one: string, few: string, many: string): string {
  return `${count} ${ruPlural(count, one, few, many)}`;
}

/**
 * Derive a YouTube cover thumbnail URL from a video ID.
 */
export function getYouTubeThumbnailUrl(videoId?: string | null): string | null {
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId.trim())) return null;
  return `https://i.ytimg.com/vi/${videoId.trim()}/hqdefault.jpg`;
}

function normalizeNoteName(raw: string): string {
  const clean = (raw ?? '').trim().replace(/[0-9]+$/, '');
  if (!clean) return 'E';
  const upper = clean[0].toUpperCase() + (clean[1] === '#' || clean[1] === 'b' ? clean[1] : '');
  const sem = NOTE_TO_SEMITONE[upper];
  if (sem === undefined) return 'E';
  return NOTE_NAMES[sem];
}

/**
 * Detect human-friendly tuning preset label from low-to-high tuning array.
 */
export function detectTuningLabel(tuning: string[] | undefined, isPercussion?: boolean): string {
  if (isPercussion) return 'Drums';
  if (!tuning || tuning.length === 0) return 'E Standard';
  const norm = tuning.map(normalizeNoteName).join(' ');

  const known: Record<string, string> = {
    'E A D G B E': 'E Standard',
    'D A D G B E': 'Drop D',
    'D# G# C# F# A# D#': 'Eb Standard',
    'C# G# C# F# A# D#': 'Drop C#',
    'D G C F A D': 'D Standard',
    'C G C F A D': 'Drop C',
    'C F A# D# G C': 'C Standard',
    'B F# B E G# C#': 'Drop B',
    'B E A D F# B': 'B Standard',
    'D G D G B D': 'Open G',
    'D A D F# A D': 'Open D',
    'E A D G B D': 'Drop D Hi',
    'D A D G A D': 'DADGAD',
    'E A D G': 'Bass E',
    'D A D G': 'Bass Drop D',
    'D# G# C# F#': 'Bass Eb',
    'D G C F': 'Bass D',
    'B E A D G': '5-str. Bass',
    'B E A D G B E': '7-str. Std',
    'A E A D G B E': '7-str. Drop A',
  };

  return known[norm] ?? norm;
}

export interface TargetStringSpec {
  /** 1-based guitar string number (6 = lowest thick string on 6-str guitar) */
  stringNumber: number;
  label: string;
  noteName: string;
  octave: number;
  midi: number;
  freq: number;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Map a low-to-high string tuning array to exact MIDI/frequency targets for the chromatic tuner.
 */
export function tuningToTargetStrings(tuning: string[] | undefined, stringCount = 6): TargetStringSpec[] {
  const safeCount = Math.max(4, Math.min(8, stringCount || 6));
  const raw =
    tuning && tuning.length > 0
      ? tuning.slice(0, safeCount)
      : safeCount === 4
        ? ['E', 'A', 'D', 'G']
        : safeCount === 5
          ? ['B', 'E', 'A', 'D', 'G']
          : safeCount === 7
            ? ['B', 'E', 'A', 'D', 'G', 'B', 'E']
            : ['E', 'A', 'D', 'G', 'B', 'E'];

  // Reference standard MIDI pitches low -> high
  const baseMidis =
    raw.length === 4
      ? [28, 33, 38, 43]
      : raw.length === 5
        ? [23, 28, 33, 38, 43]
        : raw.length === 7
          ? [35, 40, 45, 50, 55, 59, 64]
          : raw.length === 8
            ? [30, 35, 40, 45, 50, 55, 59, 64]
            : [40, 45, 50, 55, 59, 64];

  return raw.map((noteRaw, idx) => {
    const clean = normalizeNoteName(noteRaw);
    const targetSem = NOTE_TO_SEMITONE[clean] ?? 4;
    const baseMidi = baseMidis[idx] ?? 40 + idx * 5;
    // Pick nearest MIDI matching targetSem within [-6..+5] of reference standard pitch
    let bestMidi = baseMidi;
    let bestDiff = 999;
    for (let m = baseMidi - 6; m <= baseMidi + 5; m++) {
      if (((m % 12) + 12) % 12 === targetSem) {
        const diff = Math.abs(m - baseMidi);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestMidi = m;
        }
      }
    }
    const octave = Math.floor(bestMidi / 12) - 1;
    const isHighE = raw.length >= 6 && idx === raw.length - 1 && clean === 'E';
    return {
      stringNumber: raw.length - idx,
      label: isHighE ? 'e' : clean,
      noteName: clean,
      octave,
      midi: bestMidi,
      freq: Number(midiToFreq(bestMidi).toFixed(2)),
    };
  });
}

export interface PitchNoteInfo {
  note: string;
  octave: number;
  label: string;
  midi: number;
  cents: number;
  freq: number;
  inTune: boolean;
}

export function freqToNoteInfo(freqHz: number): PitchNoteInfo {
  const safeFreq = Math.max(20, Math.min(2000, freqHz));
  const midiFloat = 69 + 12 * Math.log2(safeFreq / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return {
    note,
    octave,
    label: `${note}${octave}`,
    midi,
    cents: Math.max(-50, Math.min(50, cents)),
    freq: safeFreq,
    inTune: Math.abs(cents) <= 5,
  };
}

export function findClosestTargetString(freqHz: number, targets: TargetStringSpec[]): TargetStringSpec | null {
  if (targets.length === 0 || !Number.isFinite(freqHz) || freqHz <= 0) return null;
  let best = targets[0];
  let bestDist = Infinity;
  for (const t of targets) {
    const dist = Math.abs(1200 * Math.log2(freqHz / t.freq));
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

/**
 * Pure normalized autocorrelation pitch detector optimized for guitar/bass range (40 Hz .. 1200 Hz).
 * Zero external dependencies — deterministic and unit-testable.
 */
export function detectPitchAutocorrelation(
  buffer: Float32Array,
  sampleRate: number,
  minFreq = 40,
  maxFreq = 1200
): { freq: number; clarity: number; rms: number } | null {
  const size = buffer.length;
  if (size < 512 || !Number.isFinite(sampleRate) || sampleRate <= 0) return null;

  // Compute RMS energy gate
  let sumSq = 0;
  for (let i = 0; i < size; i++) {
    const v = buffer[i];
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / size);
  if (rms < 0.008) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxLag = Math.min(Math.floor(size * 0.6), Math.ceil(sampleRate / minFreq));
  if (maxLag <= minLag + 2) return null;

  const windowSize = size - maxLag;
  const corr = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < windowSize; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      sum += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    corr[lag] = denom > 1e-8 ? sum / denom : 0;
  }

  // Pick the first strong peak after the signal drops below 0.5 (prevents octave-too-low errors)
  let dipped = false;
  let peakLag = -1;
  let peakVal = -1;

  for (let lag = minLag; lag <= maxLag - 1; lag++) {
    const v = corr[lag];
    if (v < 0.5) dipped = true;
    if (dipped && v > 0.72 && v >= corr[lag - 1] && v >= corr[lag + 1]) {
      peakLag = lag;
      peakVal = v;
      break;
    }
  }

  // Fallback to global maximum if signal is very clean/short
  if (peakLag === -1) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (corr[lag] > peakVal) {
        peakVal = corr[lag];
        peakLag = lag;
      }
    }
  }

  if (peakLag <= 0 || peakVal < 0.58) return null;

  // Parabolic interpolation for sub-sample cent precision
  const prev = corr[peakLag - 1] ?? peakVal;
  const curr = corr[peakLag];
  const next = corr[peakLag + 1] ?? peakVal;
  const denom = 2 * (2 * curr - prev - next);
  const shift = Math.abs(denom) > 1e-6 ? (next - prev) / denom : 0;
  const refinedLag = Math.max(minLag, peakLag + Math.max(-0.5, Math.min(0.5, shift)));
  const freq = sampleRate / refinedLag;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) return null;

  return { freq, clarity: peakVal, rms };
}

export interface SectionSpan {
  label: string;
  startBar: number;
  endBar: number;
}

/**
 * Extract contiguous named sections from a track for waveform markers & click-to-trim.
 */
export function extractSections(track: TabTrack | undefined, totalBars: number): SectionSpan[] {
  const safeTotal = Math.max(1, totalBars || 1);
  if (!track || !track.measures || track.measures.length === 0) return [];

  const markers: { label: string; startBar: number }[] = [];
  for (const m of track.measures) {
    const label = m.section?.trim();
    if (label) {
      if (markers.length === 0 || markers[markers.length - 1].startBar !== m.number) {
        markers.push({ label, startBar: Math.max(1, Math.min(safeTotal, m.number)) });
      }
    }
  }

  if (markers.length === 0) return [];
  markers.sort((a, b) => a.startBar - b.startBar);

  return markers.map((mk, idx) => {
    const nextStart = markers[idx + 1]?.startBar;
    const endBar = nextStart ? Math.max(mk.startBar, nextStart - 1) : safeTotal;
    return {
      label: mk.label,
      startBar: mk.startBar,
      endBar,
    };
  });
}

export function getSectionAtBar(track: TabTrack | undefined, totalBars: number, bar: number): string | null {
  const spans = extractSections(track, totalBars);
  for (const s of spans) {
    if (bar >= s.startBar && bar <= s.endBar) return s.label;
  }
  return null;
}

export function computeDbFromRms(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0.0001) return -60;
  return Math.max(-60, Math.min(6, 20 * Math.log10(rms)));
}
