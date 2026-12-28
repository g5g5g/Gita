import fs from 'node:fs';
import path from 'node:path';
import type { NoteDuration, NoteTechnique, TabBeat, TabDocument, TabMeasure, TabNote, TabTrack } from '../../shared/types';
import { buildLinearSyncPoints, buildSyntheticWaveform } from '../../shared/sync';
import { parseAsciiTab, parseTabJson } from '../../shared/tabParsers';

const MIDI_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function midiToName(midi: number): string {
  return MIDI_NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12];
}

function durationFromAlphaTab(rawValue: unknown): { duration: NoteDuration; beats: number } {
  // alphaTab Duration enum: QuadrupleWhole=-2, DoubleWhole=-1, Whole=1, Half=2, Quarter=4, Eighth=8, Sixteenth=16, ThirtySecond=32
  const v = Number(rawValue);
  if (v <= 1) return { duration: 'w', beats: 4 };
  if (v === 2) return { duration: 'h', beats: 2 };
  if (v === 4) return { duration: 'q', beats: 1 };
  if (v === 8) return { duration: '8', beats: 0.5 };
  if (v === 16) return { duration: '16', beats: 0.25 };
  return { duration: '32', beats: 0.125 };
}

function convertAlphaTabScore(score: Record<string, unknown>, fallbackTitle: string): TabDocument {
  const title = typeof score.title === 'string' && score.title.trim() ? score.title.trim() : fallbackTitle;
  const artist = typeof score.artist === 'string' && score.artist.trim() ? score.artist.trim() : 'Guitar Pro File';
  const bpm = Math.max(30, Math.min(300, Number(score.tempo) || 120));

  const masterBars = Array.isArray(score.masterBars) ? (score.masterBars as Record<string, unknown>[]) : [];
  const firstMaster = masterBars[0] ?? {};
  const timeSignature = {
    numerator: Math.max(1, Number(firstMaster.timeSignatureNumerator) || 4),
    denominator: Math.max(1, Number(firstMaster.timeSignatureDenominator) || 4),
  };

  const rawTracks = Array.isArray(score.tracks) ? (score.tracks as Record<string, unknown>[]) : [];
  const tracks: TabTrack[] = [];

  for (let ti = 0; ti < rawTracks.length && ti < 10; ti++) {
    const rt = rawTracks[ti];
    const staves = Array.isArray(rt.staves) ? (rt.staves as Record<string, unknown>[]) : [];
    const staff = staves[0];
    if (!staff) continue;

    const stringTuning = (staff.stringTuning as { tunings?: number[] } | undefined)?.tunings;
    const isPercussion = Boolean(staff.isPercussion);
    const stringCount = isPercussion
      ? 6
      : Math.max(4, Math.min(8, Array.isArray(stringTuning) && stringTuning.length > 0 ? stringTuning.length : 6));
    const tuning = isPercussion
      ? ['HH', 'RD', 'SN', 'T1', 'T2', 'BD']
      : Array.isArray(stringTuning) && stringTuning.length > 0
        ? [...stringTuning].slice(0, stringCount).reverse().map(midiToName)
        : stringCount === 4
          ? ['E', 'A', 'D', 'G']
          : ['E', 'A', 'D', 'G', 'B', 'E'];

    const rawBars = Array.isArray(staff.bars) ? (staff.bars as Record<string, unknown>[]) : [];
    const measures: TabMeasure[] = rawBars.map((rb, bi) => {
      const mb = masterBars[bi] ?? {};
      const voices = Array.isArray(rb.voices) ? (rb.voices as Record<string, unknown>[]) : [];
      const voice = voices[0];
      const rawBeats = voice && Array.isArray(voice.beats) ? (voice.beats as Record<string, unknown>[]) : [];

      let offset = 0;
      let measureChord: string | undefined;
      const beats: TabBeat[] = rawBeats.map((beat) => {
        const d = durationFromAlphaTab(beat.duration);
        const dots = Number(beat.dots) || 0;
        const durationBeats = dots === 1 ? d.beats * 1.5 : d.beats;

        const rawNotes = Array.isArray(beat.notes) ? (beat.notes as Record<string, unknown>[]) : [];
        const notes: TabNote[] = rawNotes
          .filter((rn) => Number.isFinite(Number(rn.string)) && Number.isFinite(Number(rn.fret)))
          .map((rn) => {
            // alphaTab strings are 1-based from lowest (1 = low E) to highest (6 = high E)
            const oneBasedLow = Number(rn.string);
            const zeroBasedHigh = Math.max(0, Math.min(stringCount - 1, stringCount - oneBasedLow));
            const techs: NoteTechnique[] = [];
            if (rn.isHammerPullOrigin) techs.push('h');
            if (rn.hasBend) techs.push('b');
            if (Number(rn.slideOutType) > 0 || Number(rn.slideInType) > 0) techs.push('s');
            if (Number(rn.vibrato) > 0) techs.push('v');
            if (Number(rn.harmonicType) > 0) techs.push('harm');
            if (rn.isPalmMute) techs.push('pm');
            if (rn.isDead) techs.push('x');

            return {
              string: zeroBasedHigh,
              fret: Math.max(0, Math.round(Number(rn.fret))),
              tie: Boolean(rn.isTieDestination),
              dead: Boolean(rn.isDead),
              techniques: techs.length > 0 ? techs : undefined,
            };
          });

        const chordText = beat.chord && typeof beat.chord === 'object' && 'name' in (beat.chord as Record<string, unknown>)
          ? String((beat.chord as Record<string, unknown>).name ?? '')
          : undefined;
        if (chordText && !measureChord) measureChord = chordText;

        const res: TabBeat = {
          offset: Number(offset.toFixed(3)),
          durationBeats,
          duration: d.duration,
          dotted: dots === 1 || undefined,
          rest: Boolean(beat.isEmpty) || notes.length === 0,
          chord: chordText || undefined,
          notes,
        };
        offset += durationBeats;
        return res;
      });

      const secObj = mb.section as { text?: string } | undefined;
      const tempoAuto = Array.isArray(mb.tempoAutomations)
        ? (mb.tempoAutomations[0] as { value?: number } | undefined)?.value
        : undefined;

      return {
        number: bi + 1,
        section: secObj?.text || undefined,
        chord: measureChord,
        bpm: tempoAuto && tempoAuto >= 30 && tempoAuto <= 300 ? tempoAuto : undefined,
        repeatStart: Boolean(mb.isRepeatStart),
        repeatEnd: Number(mb.repeatCount) > 0,
        timeSignature:
          bi > 0 && Number(mb.timeSignatureNumerator) > 0
            ? {
                numerator: Number(mb.timeSignatureNumerator),
                denominator: Number(mb.timeSignatureDenominator) || 4,
              }
            : undefined,
        beats: beats.length > 0 ? beats : [{ offset: 0, durationBeats: timeSignature.numerator, duration: 'w', rest: true, notes: [] }],
      };
    });

    tracks.push({
      id: `trk-gp-${ti + 1}`,
      name: String(rt.name ?? `Track ${ti + 1}`),
      instrument: isPercussion ? 'Drums' : String(rt.shortName ?? rt.name ?? 'Guitar'),
      tuning,
      stringCount,
      isPercussion,
      capo: Number(staff.capo) || undefined,
      measures,
    });
  }

  if (tracks.length === 0) {
    throw new Error('В файле Guitar Pro не найдено ни одной поддерживаемой дорожки.');
  }

  const totalBars = Math.max(1, masterBars.length || Math.max(...tracks.map((t) => t.measures.length)));
  return {
    title,
    artist,
    bpm,
    timeSignature,
    totalBars,
    tracks,
    syncPoints: buildLinearSyncPoints(totalBars, bpm, timeSignature.numerator),
    waveform: buildSyntheticWaveform(`${artist}-${title}-${totalBars}`, 192),
  };
}

/**
 * Load a local tab file from disk.
 * Supports: .json / .coverflow.json, .txt (ASCII tab), .gp/.gp3/.gp4/.gp5/.gpx/.gp7/.gp8/.musicxml/.xml/.atex.
 */
export function loadLocalTabFile(filePath: string): TabDocument {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Файл табулатуры не найден: ${filePath}`);
  }
  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath, ext);

  if (ext === '.json') {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return parseTabJson(raw, baseName);
  }

  if (ext === '.txt' || ext === '.tab') {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return parseAsciiTab(raw, baseName);
  }

  if (['.gp', '.gp3', '.gp4', '.gp5', '.gpx', '.gp7', '.gp8', '.musicxml', '.mxml', '.xml', '.atex'].includes(ext)) {
    try {
      // Load alphaTab lazily so startup stays fast
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const alphaTab = require('@coderline/alphatab') as {
        importer: { ScoreLoader: { loadScoreFromBytes: (data: Uint8Array) => Record<string, unknown> } };
      };
      const buf = fs.readFileSync(filePath);
      const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf));
      return convertAlphaTabScore(score, baseName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Не удалось разобрать файл ${ext} через движок alphaTab: ${msg}`);
    }
  }

  throw new Error(
    `Неподдерживаемый формат табов (${ext}). Поддерживаются .gp3/.gp4/.gp5/.gpx/.gp7/.gp8, .musicxml, .txt (ASCII), .json.`
  );
}
