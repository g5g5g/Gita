import type {
  NoteDuration,
  NoteTechnique,
  SyncPoint,
  TabBeat,
  TabDocument,
  TabMeasure,
  TabNote,
  TabTrack,
} from './types';
import { buildLinearSyncPoints, buildSyntheticWaveform } from './sync';

export interface ParsedSongsterrUrl {
  songId: number;
  trackIndex?: number;
  canonicalUrl: string;
}

const MIDI_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Parse Songsterr URL or numeric ID cleanly.
 * Supports:
 * - https://www.songsterr.com/a/wsa/metallica-master-of-puppets-tab-s455118
 * - https://www.songsterr.com/a/wsa/song-name-tab-s455118t2
 * - https://www.songsterr.com/a/wa/song?id=455118
 * - 455118
 */
export function parseSongsterrUrl(raw: string): ParsedSongsterrUrl | null {
  const input = (raw ?? '').trim();
  if (!input) return null;

  // Bare numeric song ID
  if (/^\d{2,10}$/.test(input)) {
    const songId = Number(input);
    return { songId, canonicalUrl: `https://www.songsterr.com/a/wa/song?id=${songId}` };
  }

  let url: URL;
  try {
    url = new URL(input.startsWith('http') ? input : `https://${input}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'songsterr.com' && !host.endsWith('.songsterr.com')) {
    return null;
  }

  // Pattern 1: /a/wsa/...-s123456 or -s123456t2
  const slugMatch = url.pathname.match(/-s(\d{2,10})(?:t(\d+))?(?:[/?#]|$)/i);
  if (slugMatch) {
    const songId = Number(slugMatch[1]);
    const trackIndex = slugMatch[2] !== undefined ? Number(slugMatch[2]) : undefined;
    return { songId, trackIndex, canonicalUrl: url.toString() };
  }

  // Pattern 2: ?id=123456
  const idParam = url.searchParams.get('id');
  if (idParam && /^\d{2,10}$/.test(idParam)) {
    const songId = Number(idParam);
    const trackParam = url.searchParams.get('track');
    return {
      songId,
      trackIndex: trackParam && /^\d+$/.test(trackParam) ? Number(trackParam) : undefined,
      canonicalUrl: url.toString(),
    };
  }

  return null;
}

export function extractYouTubeVideoId(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const embed = u.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
      if (embed) return embed[1];
    }
  } catch {
    return null;
  }
  return null;
}

function midiToNoteName(midi: number): string {
  const idx = ((Math.round(midi) % 12) + 12) % 12;
  return MIDI_NOTE_NAMES[idx];
}

function durationFromSongsterrBeat(rawDuration: unknown): {
  duration: NoteDuration;
  durationBeats: number;
  dotted: boolean;
} {
  // Songsterr uses [numerator, denominator] fraction of a whole note (e.g. [1,4] = quarter)
  if (Array.isArray(rawDuration) && rawDuration.length >= 2) {
    const num = Number(rawDuration[0]) || 1;
    const den = Number(rawDuration[1]) || 4;
    const quarterBeats = (num / den) * 4;
    if (quarterBeats >= 3.5) return { duration: 'w', durationBeats: 4, dotted: false };
    if (quarterBeats >= 2.5) return { duration: 'h', durationBeats: 3, dotted: true };
    if (quarterBeats >= 1.8) return { duration: 'h', durationBeats: 2, dotted: false };
    if (quarterBeats >= 1.35) return { duration: 'q', durationBeats: 1.5, dotted: true };
    if (quarterBeats >= 0.85) return { duration: 'q', durationBeats: 1, dotted: false };
    if (quarterBeats >= 0.65) return { duration: '8', durationBeats: 0.75, dotted: true };
    if (quarterBeats >= 0.4) return { duration: '8', durationBeats: 0.5, dotted: false };
    if (quarterBeats >= 0.2) return { duration: '16', durationBeats: 0.25, dotted: false };
    return { duration: '32', durationBeats: 0.125, dotted: false };
  }
  return { duration: 'q', durationBeats: 1, dotted: false };
}

function mapSongsterrNote(raw: Record<string, unknown>, stringCount: number): TabNote | null {
  if (raw.rest) return null;
  const rawStr = Number(raw.string);
  const fret = Number(raw.fret);
  if (!Number.isFinite(rawStr) || !Number.isFinite(fret)) return null;

  // Songsterr indexes string 0 as highest string (e.g. high E)
  const string = Math.max(0, Math.min(stringCount - 1, Math.round(rawStr)));
  const techniques: NoteTechnique[] = [];
  if (raw.hp) techniques.push('h');
  if (raw.bend) techniques.push('b');
  if (raw.slide) techniques.push('s');
  if (raw.vibrato) techniques.push('v');
  if (raw.harmonic) techniques.push('harm');
  if (raw.dead) techniques.push('x');

  return {
    string,
    fret: Math.max(0, Math.round(fret)),
    tie: Boolean(raw.tie),
    dead: Boolean(raw.dead),
    techniques: techniques.length > 0 ? techniques : undefined,
    bendSemitones: typeof raw.bend === 'object' && raw.bend ? 2 : undefined,
  };
}

/**
 * Convert raw Songsterr track JSON + metadata into normalized CoverFlow TabDocument.
 * Tolerant to partial/optional fields across Songsterr revision versions.
 */
export function normalizeSongsterrTrack(
  rawTrack: Record<string, unknown>,
  metaTrack: Record<string, unknown>,
  fallbackBpm = 120,
  fallbackTs = { numerator: 4, denominator: 4 }
): TabTrack {
  const rawTuning = Array.isArray(rawTrack.tuning)
    ? rawTrack.tuning
    : Array.isArray(metaTrack.tuning)
      ? metaTrack.tuning
      : [64, 59, 55, 50, 45, 40];

  const isPercussion = Boolean(metaTrack.instrumentId === 1024 || String(metaTrack.instrument ?? '').toLowerCase().includes('drum'));
  const stringCount = isPercussion
    ? 6
    : Math.max(4, Math.min(8, rawTuning.length || Number(metaTrack.strings) || 6));

  // Songsterr tuning is high->low MIDI; CoverFlow stores low->high labels for display stack reversal
  const tuningLabels = isPercussion
    ? ['HH', 'RD', 'SN', 'T1', 'T2', 'BD']
    : [...rawTuning]
        .slice(0, stringCount)
        .reverse()
        .map((m) => (typeof m === 'number' ? midiToNoteName(m) : String(m)));

  const rawMeasures = Array.isArray(rawTrack.measures) ? (rawTrack.measures as Record<string, unknown>[]) : [];
  const measures: TabMeasure[] = rawMeasures.map((m, idx) => {
    const rawVoices = Array.isArray(m.voices) ? (m.voices as Record<string, unknown>[]) : [];
    const primaryVoice = rawVoices[0];
    const rawBeats = primaryVoice && Array.isArray(primaryVoice.beats)
      ? (primaryVoice.beats as Record<string, unknown>[])
      : Array.isArray(m.beats)
        ? (m.beats as Record<string, unknown>[])
        : [];

    let offset = 0;
    const beats: TabBeat[] = [];
    let measureChord: string | undefined;

    for (const rb of rawBeats) {
      const dur = durationFromSongsterrBeat(rb.duration);
      const rawNotes = Array.isArray(rb.notes) ? (rb.notes as Record<string, unknown>[]) : [];
      const notes = rawNotes
        .map((rn) => mapSongsterrNote(rn, stringCount))
        .filter((x): x is TabNote => x !== null);

      const chordText = typeof rb.chord === 'string'
        ? rb.chord
        : rb.chord && typeof rb.chord === 'object' && 'text' in (rb.chord as Record<string, unknown>)
          ? String((rb.chord as Record<string, unknown>).text ?? '')
          : undefined;

      if (chordText && !measureChord) measureChord = chordText;

      beats.push({
        offset: Number(offset.toFixed(3)),
        durationBeats: dur.durationBeats,
        duration: dur.duration,
        dotted: dur.dotted || undefined,
        rest: notes.length === 0 || Boolean(rb.rest),
        chord: chordText || undefined,
        notes,
        palmMute: Boolean(rb.palmMute),
        text: typeof rb.text === 'string' ? rb.text : undefined,
      });
      offset += dur.durationBeats;
    }

    const ts = Array.isArray(m.signature) && m.signature.length >= 2
      ? { numerator: Number(m.signature[0]) || fallbackTs.numerator, denominator: Number(m.signature[1]) || fallbackTs.denominator }
      : undefined;

    const section = typeof m.marker === 'object' && m.marker && 'text' in (m.marker as Record<string, unknown>)
      ? String((m.marker as Record<string, unknown>).text ?? '')
      : typeof m.section === 'string'
        ? m.section
        : undefined;

    const bpm = Number(m.tempo);
    return {
      number: idx + 1,
      timeSignature: ts,
      bpm: Number.isFinite(bpm) && bpm >= 30 && bpm <= 300 ? bpm : undefined,
      section: section || undefined,
      chord: measureChord || (typeof m.chord === 'string' ? m.chord : undefined),
      repeatStart: Boolean(m.repeatStart),
      repeatEnd: Boolean(m.repeat),
      beats: beats.length > 0 ? beats : [{ offset: 0, durationBeats: fallbackTs.numerator, duration: 'w', rest: true, notes: [] }],
    };
  });

  // Extract default BPM/TS hint if present
  void fallbackBpm;

  return {
    id: `trk-ss-${String(metaTrack.partId ?? metaTrack.hash ?? metaTrack.name ?? '0')}`,
    name: String(metaTrack.name ?? metaTrack.instrument ?? 'Guitar Track'),
    instrument: String(metaTrack.instrument ?? 'Electric Guitar'),
    tuning: tuningLabels,
    stringCount,
    isPercussion,
    capo: typeof rawTrack.frettingCapo === 'number' ? rawTrack.frettingCapo : undefined,
    measures,
  };
}

/**
 * Parse Songsterr video-points response into sorted SyncPoint[] and extract linked YouTube videoId.
 */
export function parseSongsterrVideoPoints(raw: unknown): {
  youtubeVideoId?: string;
  youtubeUrl?: string;
  syncPoints: SyncPoint[];
} {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { syncPoints: [] };
  }

  // Prefer the first video entry with the most sync points
  const sortedEntries = [...raw]
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .sort((a, b) => {
      const lenA = Array.isArray(a.points) ? a.points.length : 0;
      const lenB = Array.isArray(b.points) ? b.points.length : 0;
      return lenB - lenA;
    });

  const best = sortedEntries[0];
  if (!best) return { syncPoints: [] };

  const videoId = typeof best.videoId === 'string' ? extractYouTubeVideoId(best.videoId) : null;
  const rawPoints = Array.isArray(best.points) ? best.points : [];
  const syncPoints: SyncPoint[] = [];

  for (let i = 0; i < rawPoints.length; i++) {
    const val = rawPoints[i];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      syncPoints.push({ bar: i + 1, timeSec: val });
    } else if (Array.isArray(val) && val.length >= 2) {
      const bar = Number(val[0]);
      const sec = Number(val[1]);
      if (Number.isFinite(bar) && Number.isFinite(sec) && bar >= 1 && sec >= 0) {
        syncPoints.push({ bar: Math.floor(bar), timeSec: sec });
      }
    }
  }

  return {
    youtubeVideoId: videoId ?? undefined,
    youtubeUrl: videoId ? `https://www.youtube.com/watch?v=${videoId}` : undefined,
    syncPoints: syncPoints.sort((a, b) => a.bar - b.bar),
  };
}

export function buildSongsterrTabDocument(params: {
  title: string;
  artist: string;
  bpm: number;
  tracks: TabTrack[];
  syncPoints: SyncPoint[];
}): TabDocument {
  const bpm = Math.max(30, Math.min(300, params.bpm || 120));
  const totalBars = Math.max(
    1,
    ...params.tracks.map((t) => t.measures.length),
    1
  );
  const firstTs = params.tracks[0]?.measures[0]?.timeSignature ?? { numerator: 4, denominator: 4 };
  return {
    title: params.title,
    artist: params.artist,
    bpm,
    timeSignature: firstTs,
    totalBars,
    tracks: params.tracks,
    syncPoints: params.syncPoints.length > 0 ? params.syncPoints : buildLinearSyncPoints(totalBars, bpm, firstTs.numerator),
    waveform: buildSyntheticWaveform(`${params.artist}-${params.title}-${totalBars}`, 192),
  };
}
