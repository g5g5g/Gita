import type { NoteDuration, TabBeat, TabDocument, TabMeasure, TabNote, TabTrack } from './types';
import { buildLinearSyncPoints, buildSyntheticWaveform } from './sync';

/**
 * Validate and normalize a raw JSON object as a CoverFlow TabDocument.
 */
export function parseTabJson(rawText: string, fallbackTitle = 'Imported Tab'): TabDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Файл JSON повреждён или имеет неверный синтаксис.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ожидался JSON-объект с описанием табулатуры.');
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.tracks) || obj.tracks.length === 0) {
    throw new Error('В JSON-файле отсутствуют дорожки (поле tracks).');
  }

  const bpm = Math.max(30, Math.min(300, Number(obj.bpm) || 120));
  const tsRaw = obj.timeSignature as { numerator?: number; denominator?: number } | undefined;
  const timeSignature = {
    numerator: Math.max(1, Math.min(16, Number(tsRaw?.numerator) || 4)),
    denominator: [2, 4, 8, 16].includes(Number(tsRaw?.denominator)) ? Number(tsRaw?.denominator) : 4,
  };

  const tracks: TabTrack[] = obj.tracks.map((t, ti) => {
    const tr = (t ?? {}) as Record<string, unknown>;
    const stringCount = Math.max(4, Math.min(8, Number(tr.stringCount) || (Array.isArray(tr.tuning) ? tr.tuning.length : 6)));
    const tuning = Array.isArray(tr.tuning) && tr.tuning.length > 0
      ? tr.tuning.map(String).slice(0, stringCount)
      : stringCount === 4
        ? ['E', 'A', 'D', 'G']
        : ['E', 'A', 'D', 'G', 'B', 'E'];

    const rawMeasures = Array.isArray(tr.measures) ? (tr.measures as Record<string, unknown>[]) : [];
    const measures: TabMeasure[] = rawMeasures.map((m, mi) => {
      const rawBeats = Array.isArray(m.beats) ? (m.beats as Record<string, unknown>[]) : [];
      const beats: TabBeat[] = rawBeats.map((b, bi) => {
        const rawNotes = Array.isArray(b.notes) ? (b.notes as Record<string, unknown>[]) : [];
        const notes: TabNote[] = rawNotes
          .filter((n) => n && Number.isFinite(Number(n.string)) && Number.isFinite(Number(n.fret)))
          .map((n) => ({
            string: Math.max(0, Math.min(stringCount - 1, Number(n.string))),
            fret: Math.max(0, Math.min(28, Number(n.fret))),
            tie: Boolean(n.tie),
            dead: Boolean(n.dead),
            techniques: Array.isArray(n.techniques) ? (n.techniques as TabNote['techniques']) : undefined,
          }));
        return {
          offset: Number.isFinite(Number(b.offset)) ? Number(b.offset) : bi * 0.5,
          durationBeats: Math.max(0.125, Number(b.durationBeats) || 0.5),
          duration: (['w', 'h', 'q', '8', '16', '32'].includes(String(b.duration)) ? String(b.duration) : '8') as NoteDuration,
          rest: notes.length === 0 || Boolean(b.rest),
          chord: typeof b.chord === 'string' ? b.chord : undefined,
          notes,
          palmMute: Boolean(b.palmMute),
        };
      });
      return {
        number: Number(m.number) || mi + 1,
        section: typeof m.section === 'string' ? m.section : undefined,
        chord: typeof m.chord === 'string' ? m.chord : undefined,
        bpm: Number.isFinite(Number(m.bpm)) ? Number(m.bpm) : undefined,
        repeatStart: Boolean(m.repeatStart),
        repeatEnd: Boolean(m.repeatEnd),
        beats: beats.length > 0 ? beats : [{ offset: 0, durationBeats: timeSignature.numerator, duration: 'w', rest: true, notes: [] }],
      };
    });

    return {
      id: typeof tr.id === 'string' ? tr.id : `trk-${ti + 1}`,
      name: typeof tr.name === 'string' ? tr.name : `Track ${ti + 1}`,
      instrument: typeof tr.instrument === 'string' ? tr.instrument : 'Electric Guitar',
      tuning,
      stringCount,
      isPercussion: Boolean(tr.isPercussion),
      measures: measures.length > 0 ? measures : [{ number: 1, beats: [{ offset: 0, durationBeats: 4, duration: 'w', rest: true, notes: [] }] }],
    };
  });

  const totalBars = Math.max(1, Number(obj.totalBars) || Math.max(...tracks.map((t) => t.measures.length)));
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle;
  const artist = typeof obj.artist === 'string' && obj.artist.trim() ? obj.artist.trim() : 'Локальный проект';
  const syncPoints = Array.isArray(obj.syncPoints) && obj.syncPoints.length > 0
    ? (obj.syncPoints as { bar: number; timeSec: number }[]).filter(
        (p) => Number.isFinite(p?.bar) && Number.isFinite(p?.timeSec)
      )
    : buildLinearSyncPoints(totalBars, bpm, timeSignature.numerator);

  return {
    title,
    artist,
    bpm,
    key: typeof obj.key === 'string' ? obj.key : undefined,
    timeSignature,
    totalBars,
    tracks,
    syncPoints,
    waveform: Array.isArray(obj.waveform)
      ? (obj.waveform as number[])
      : buildSyntheticWaveform(`${artist}-${title}`, 180),
  };
}

/**
 * Parse standard ASCII guitar/bass tablature text (.txt) into CoverFlow TabDocument.
 * Supports 6-string guitar and 4-string bass blocks, barlines `|`, chord lines above staff,
 * BPM hints (`BPM: 128`), and techniques (`h`, `p`, `b`, `/`, `\`, `~`, `x`).
 */
export function parseAsciiTab(rawText: string, fallbackTitle = 'ASCII Tab', fallbackBpm = 120): TabDocument {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let detectedBpm = fallbackBpm;
  const bpmMatch = rawText.match(/(?:BPM|tempo)\s*[:=]\s*(\d{2,3})/i);
  if (bpmMatch) {
    detectedBpm = Math.max(30, Math.min(300, Number(bpmMatch[1])));
  }

  const tabLineRegex = /^([A-Ga-g][#b]?)\s*\|(.*)\|?\s*$/;
  interface StaffBlock {
    strings: { label: string; content: string }[];
    chordLine: string;
  }

  const blocks: StaffBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(tabLineRegex);
    if (m) {
      const group: { label: string; content: string }[] = [];
      const chordLine = i > 0 && !tabLineRegex.test(lines[i - 1]) ? lines[i - 1] : '';
      let j = i;
      while (j < lines.length) {
        const gm = lines[j].match(tabLineRegex);
        if (!gm) break;
        group.push({ label: gm[1].toUpperCase(), content: gm[2] });
        j++;
      }
      if (group.length >= 4 && group.length <= 8) {
        blocks.push({ strings: group, chordLine });
        i = j;
        continue;
      }
    }
    i++;
  }

  if (blocks.length === 0) {
    throw new Error(
      'Не удалось распознать строки табулатуры (ожидаются блоки вида e|--0--2--| ... E|--0--0--|).'
    );
  }

  const stringCount = blocks[0].strings.length;
  const tuning = [...blocks[0].strings].reverse().map((s) => s.label);
  const measures: TabMeasure[] = [];

  for (const block of blocks) {
    // Split each string line by '|' into measures
    const splitLines = block.strings.map((s) => {
      const trimmed = s.content.replace(/\|$/, '');
      return trimmed.split('|');
    });
    const measureCount = Math.max(...splitLines.map((arr) => arr.length));
    const chordParts = block.chordLine.trim()
      ? block.chordLine.replace(/^[^|]*\|/, '').split('|')
      : [];

    for (let mi = 0; mi < measureCount; mi++) {
      const segs = splitLines.map((arr) => arr[mi] ?? '');
      const width = Math.max(...segs.map((s) => s.length));
      if (width === 0) continue;

      // Scan columns left-to-right for notes
      const colNotes = new Map<number, TabNote[]>();
      for (let si = 0; si < Math.min(stringCount, segs.length); si++) {
        const line = segs[si];
        let col = 0;
        while (col < line.length) {
          const ch = line[col];
          if (ch >= '0' && ch <= '9') {
            let numStr = ch;
            if (col + 1 < line.length && line[col + 1] >= '0' && line[col + 1] <= '9') {
              numStr += line[col + 1];
              col++;
            }
            const nextCh = line[col + 1] ?? '';
            const techs: TabNote['techniques'] = [];
            if (nextCh === 'h') techs.push('h');
            else if (nextCh === 'p') techs.push('p');
            else if (nextCh === 'b') techs.push('b');
            else if (nextCh === '/' || nextCh === '\\') techs.push('s');
            else if (nextCh === '~') techs.push('v');

            const list = colNotes.get(col) ?? [];
            list.push({
              string: si,
              fret: Number(numStr),
              techniques: techs.length > 0 ? techs : undefined,
            });
            colNotes.set(col, list);
          } else if (ch === 'x' || ch === 'X') {
            const list = colNotes.get(col) ?? [];
            list.push({ string: si, fret: 0, dead: true, techniques: ['x'] });
            colNotes.set(col, list);
          }
          col++;
        }
      }

      const sortedCols = [...colNotes.keys()].sort((a, b) => a - b);
      const beats: TabBeat[] =
        sortedCols.length > 0
          ? sortedCols.map((c, idx) => {
              const offset = Number(((idx / Math.max(1, sortedCols.length)) * 4).toFixed(3));
              const durationBeats = Number((4 / Math.max(1, sortedCols.length)).toFixed(3));
              const duration: NoteDuration =
                durationBeats >= 3
                  ? 'w'
                  : durationBeats >= 1.8
                    ? 'h'
                    : durationBeats >= 0.9
                      ? 'q'
                      : durationBeats >= 0.45
                        ? '8'
                        : '16';
              return { offset, durationBeats, duration, notes: colNotes.get(c)! };
            })
          : [{ offset: 0, durationBeats: 4, duration: 'w', rest: true, notes: [] }];

      const rawChord = chordParts[mi]?.trim().split(/\s+/)[0];
      const cleanChord = rawChord && /^[A-G][#b]?[a-zA-Z0-9/]*$/.test(rawChord) ? rawChord : undefined;

      measures.push({
        number: measures.length + 1,
        chord: cleanChord,
        beats,
      });
    }
  }

  const totalBars = Math.max(1, measures.length);
  return {
    title: fallbackTitle,
    artist: 'Локальный ASCII-таб',
    bpm: detectedBpm,
    timeSignature: { numerator: 4, denominator: 4 },
    totalBars,
    tracks: [
      {
        id: 'trk-ascii-1',
        name: stringCount === 4 ? 'Bass Tab' : 'Guitar Tab',
        instrument: stringCount === 4 ? 'Electric Bass' : 'Guitar',
        tuning,
        stringCount,
        measures,
      },
    ],
    syncPoints: buildLinearSyncPoints(totalBars, detectedBpm, 4),
    waveform: buildSyntheticWaveform(`ascii-${fallbackTitle}-${totalBars}`, 180),
  };
}

/**
 * Create a clean placeholder TabDocument when a user imports audio-only in offline mode.
 */
export function createBlankAudioOnlyTab(title: string, artist: string, durationSec: number, bpm = 120): TabDocument {
  const safeBpm = Math.max(30, Math.min(300, bpm || 120));
  const barSec = (4 * 60) / safeBpm;
  const totalBars = Math.max(4, Math.min(256, Math.ceil((durationSec || 60) / barSec)));
  const measures: TabMeasure[] = [];
  for (let i = 1; i <= totalBars; i++) {
    measures.push({
      number: i,
      section: i === 1 ? 'Audio Only' : undefined,
      beats: [{ offset: 0, durationBeats: 4, duration: 'w', rest: true, notes: [] }],
    });
  }
  return {
    title,
    artist,
    bpm: safeBpm,
    timeSignature: { numerator: 4, denominator: 4 },
    totalBars,
    tracks: [
      {
        id: 'trk-audio-guide',
        name: 'Guitar Guide (пустой шаблон)',
        instrument: 'Electric Guitar',
        tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
        stringCount: 6,
        measures,
      },
    ],
    syncPoints: buildLinearSyncPoints(totalBars, safeBpm, 4),
    waveform: buildSyntheticWaveform(`${title}-${artist}-${totalBars}`, 180),
  };
}
