import type { TabBeat, TabDocument, TabMeasure, TabNote, TabTrack } from './types';
import { buildLinearSyncPoints, buildSyntheticWaveform } from './sync';

function n(string: number, fret: number, extra: Partial<TabNote> = {}): TabNote {
  return { string, fret, ...extra };
}

function beat(
  offset: number,
  durationBeats: number,
  duration: TabBeat['duration'],
  notes: TabNote[],
  extra: Partial<TabBeat> = {}
): TabBeat {
  return { offset, durationBeats, duration, notes, ...extra };
}

function buildMidnightDriveLead(): TabMeasure[] {
  const measures: TabMeasure[] = [];

  // Intro (Bars 1-4): E minor atmospheric arpeggio + hammer-on hook
  measures.push(
    {
      number: 1,
      section: 'Intro',
      chord: 'Em',
      beats: [
        beat(0, 0.5, '8', [n(5, 0)]),
        beat(0.5, 0.5, '8', [n(4, 2)]),
        beat(1, 0.5, '8', [n(3, 2)]),
        beat(1.5, 0.5, '8', [n(2, 0)]),
        beat(2, 0.5, '8', [n(1, 0)]),
        beat(2.5, 0.5, '8', [n(0, 0)]),
        beat(3, 0.5, '8', [n(1, 3, { techniques: ['h'] })]),
        beat(3.5, 0.5, '8', [n(1, 0, { techniques: ['p'] })]),
      ],
    },
    {
      number: 2,
      chord: 'C',
      beats: [
        beat(0, 0.5, '8', [n(4, 3)]),
        beat(0.5, 0.5, '8', [n(3, 2)]),
        beat(1, 0.5, '8', [n(2, 0)]),
        beat(1.5, 0.5, '8', [n(1, 1)]),
        beat(2, 1, 'q', [n(0, 0, { techniques: ['v'] })]),
        beat(3, 0.5, '8', [n(1, 1)]),
        beat(3.5, 0.5, '8', [n(2, 0)]),
      ],
    },
    {
      number: 3,
      chord: 'G',
      beats: [
        beat(0, 0.5, '8', [n(5, 3)]),
        beat(0.5, 0.5, '8', [n(4, 2)]),
        beat(1, 0.5, '8', [n(3, 0)]),
        beat(1.5, 0.5, '8', [n(2, 0)]),
        beat(2, 0.5, '8', [n(1, 3)]),
        beat(2.5, 0.5, '8', [n(0, 3)]),
        beat(3, 1, 'q', [n(0, 2, { techniques: ['s'] })]),
      ],
    },
    {
      number: 4,
      chord: 'D',
      beats: [
        beat(0, 0.5, '8', [n(3, 0)]),
        beat(0.5, 0.5, '8', [n(2, 2)]),
        beat(1, 0.5, '8', [n(1, 3)]),
        beat(1.5, 0.5, '8', [n(0, 2)]),
        beat(2, 0.5, '8', [n(0, 3, { techniques: ['h'] })]),
        beat(2.5, 0.5, '8', [n(0, 2, { techniques: ['p'] })]),
        beat(3, 1, 'q', [n(1, 3, { techniques: ['v'] })]),
      ],
    }
  );

  // Verse Groove (Bars 5-12): Tight melodic E minor riff
  const versePatterns: { chord: string; section?: string; beats: TabBeat[] }[] = [
    {
      chord: 'Em',
      section: 'Verse Groove',
      beats: [
        beat(0, 0.5, '8', [n(2, 9, { techniques: ['s'] })]),
        beat(0.5, 0.5, '8', [n(1, 8)]),
        beat(1, 0.5, '8', [n(1, 10, { techniques: ['h'] })]),
        beat(1.5, 0.5, '8', [n(1, 8, { techniques: ['p'] })]),
        beat(2, 1, 'q', [n(2, 9, { techniques: ['v'] })]),
        beat(3, 0.5, '8', [n(3, 9)]),
        beat(3.5, 0.5, '8', [n(2, 7)]),
      ],
    },
    {
      chord: 'C',
      beats: [
        beat(0, 1, 'q', [n(2, 9, { techniques: ['b'], bendSemitones: 2 })]),
        beat(1, 0.5, '8', [n(2, 7)]),
        beat(1.5, 0.5, '8', [n(3, 10)]),
        beat(2, 0.5, '8', [n(3, 9)]),
        beat(2.5, 0.5, '8', [n(3, 7)]),
        beat(3, 1, 'q', [n(4, 7, { techniques: ['v'] })]),
      ],
    },
    {
      chord: 'G',
      beats: [
        beat(0, 0.5, '8', [n(3, 5)]),
        beat(0.5, 0.5, '8', [n(3, 7, { techniques: ['h'] })]),
        beat(1, 0.5, '8', [n(2, 4)]),
        beat(1.5, 0.5, '8', [n(2, 7)]),
        beat(2, 0.5, '8', [n(1, 8)]),
        beat(2.5, 0.5, '8', [n(0, 7)]),
        beat(3, 1, 'q', [n(0, 10, { techniques: ['b'], bendSemitones: 2 })]),
      ],
    },
    {
      chord: 'D',
      beats: [
        beat(0, 0.5, '8', [n(0, 10)]),
        beat(0.5, 0.5, '8', [n(0, 7)]),
        beat(1, 0.5, '8', [n(1, 10)]),
        beat(1.5, 0.5, '8', [n(1, 8)]),
        beat(2, 0.5, '8', [n(2, 9)]),
        beat(2.5, 0.5, '8', [n(2, 7)]),
        beat(3, 1, 'q', [n(3, 7, { techniques: ['v'] })]),
      ],
    },
  ];
  for (let rep = 0; rep < 2; rep++) {
    versePatterns.forEach((p, idx) => {
      measures.push({
        number: 5 + rep * 4 + idx,
        section: rep === 0 ? p.section : undefined,
        chord: p.chord,
        beats: p.beats,
      });
    });
  }

  // Chorus (Bars 13-16): Big octave lead + soaring double stops
  measures.push(
    {
      number: 13,
      section: 'Chorus',
      chord: 'Em',
      repeatStart: true,
      beats: [
        beat(0, 1, 'q', [n(3, 9), n(1, 12)]),
        beat(1, 0.5, '8', [n(3, 9), n(1, 12)]),
        beat(1.5, 0.5, '8', [n(3, 7), n(1, 10)]),
        beat(2, 1, 'q', [n(3, 5), n(1, 8)]),
        beat(3, 1, 'q', [n(3, 7), n(1, 10, { techniques: ['s'] })]),
      ],
    },
    {
      number: 14,
      chord: 'C',
      beats: [
        beat(0, 1.5, 'q', [n(3, 10), n(1, 13, { techniques: ['v'] })], { dotted: true }),
        beat(1.5, 0.5, '8', [n(1, 12)]),
        beat(2, 0.5, '8', [n(1, 10)]),
        beat(2.5, 0.5, '8', [n(2, 12)]),
        beat(3, 1, 'q', [n(2, 9, { techniques: ['v'] })]),
      ],
    },
    {
      number: 15,
      chord: 'G',
      beats: [
        beat(0, 1, 'q', [n(1, 12), n(0, 10)]),
        beat(1, 0.5, '8', [n(0, 12)]),
        beat(1.5, 0.5, '8', [n(0, 15, { techniques: ['h'] })]),
        beat(2, 1, 'q', [n(0, 14, { techniques: ['b'], bendSemitones: 2 })]),
        beat(3, 1, 'q', [n(0, 12, { techniques: ['v'] })]),
      ],
    },
    {
      number: 16,
      chord: 'B7',
      repeatEnd: true,
      beats: [
        beat(0, 0.5, '8', [n(0, 11)]),
        beat(0.5, 0.5, '8', [n(1, 12)]),
        beat(1, 0.5, '8', [n(2, 11)]),
        beat(1.5, 0.5, '8', [n(1, 12)]),
        beat(2, 1, 'q', [n(0, 14, { techniques: ['v'] })]),
        beat(3, 0.5, '8', [n(0, 12)]),
        beat(3.5, 0.5, '8', [n(0, 11)]),
      ],
    }
  );

  // Lead Hook / Solo (Bars 17-24): Expressive phrasing for guitar cover demo
  const soloMeasures: TabMeasure[] = [
    {
      number: 17,
      section: 'Lead Hook',
      chord: 'Em',
      beats: [
        beat(0, 0.5, '8', [n(2, 12)]),
        beat(0.5, 0.5, '8', [n(2, 14, { techniques: ['b'], bendSemitones: 2 })]),
        beat(1, 0.5, '8', [n(1, 12)]),
        beat(1.5, 0.5, '8', [n(0, 12)]),
        beat(2, 0.5, '8', [n(1, 15, { techniques: ['p'] })]),
        beat(2.5, 0.5, '8', [n(1, 12)]),
        beat(3, 0.5, '8', [n(2, 14)]),
        beat(3.5, 0.5, '8', [n(2, 12)]),
      ],
    },
    {
      number: 18,
      chord: 'C',
      beats: [
        beat(0, 1, 'q', [n(1, 13, { techniques: ['b'], bendSemitones: 2 })]),
        beat(1, 0.5, '8', [n(1, 13)]),
        beat(1.5, 0.5, '8', [n(1, 12)]),
        beat(2, 1, 'q', [n(1, 15, { techniques: ['v'] })]),
        beat(3, 1, 'q', [n(2, 12)]),
      ],
    },
    {
      number: 19,
      chord: 'G',
      beats: [
        beat(0, 0.25, '16', [n(0, 12)]),
        beat(0.25, 0.25, '16', [n(0, 15, { techniques: ['h'] })]),
        beat(0.5, 0.25, '16', [n(0, 12, { techniques: ['p'] })]),
        beat(0.75, 0.25, '16', [n(1, 15)]),
        beat(1, 0.5, '8', [n(1, 12)]),
        beat(1.5, 0.5, '8', [n(2, 14)]),
        beat(2, 1, 'q', [n(0, 15, { techniques: ['b'], bendSemitones: 2 })]),
        beat(3, 1, 'q', [n(0, 15, { techniques: ['v'] })]),
      ],
    },
    {
      number: 20,
      chord: 'D',
      beats: [
        beat(0, 1, 'q', [n(0, 14, { techniques: ['s'] })]),
        beat(1, 0.5, '8', [n(0, 12)]),
        beat(1.5, 0.5, '8', [n(1, 15)]),
        beat(2, 1, 'q', [n(1, 13, { techniques: ['s'] })]),
        beat(3, 1, 'q', [n(1, 15, { techniques: ['v'] })]),
      ],
    },
    {
      number: 21,
      chord: 'Am',
      beats: [
        beat(0, 0.5, '8', [n(1, 10)]),
        beat(0.5, 0.5, '8', [n(1, 13)]),
        beat(1, 0.5, '8', [n(0, 12)]),
        beat(1.5, 0.5, '8', [n(0, 10)]),
        beat(2, 0.5, '8', [n(1, 12)]),
        beat(2.5, 0.5, '8', [n(2, 12)]),
        beat(3, 1, 'q', [n(2, 14, { techniques: ['v'] })]),
      ],
    },
    {
      number: 22,
      chord: 'C',
      beats: [
        beat(0, 0.5, '8', [n(0, 12)]),
        beat(0.5, 0.5, '8', [n(0, 15)]),
        beat(1, 1, 'q', [n(0, 17, { techniques: ['b'], bendSemitones: 2 })]),
        beat(2, 0.5, '8', [n(0, 15)]),
        beat(2.5, 0.5, '8', [n(0, 12)]),
        beat(3, 1, 'q', [n(1, 15, { techniques: ['v'] })]),
      ],
    },
    {
      number: 23,
      chord: 'B7',
      beats: [
        beat(0, 0.5, '8', [n(0, 14)]),
        beat(0.5, 0.5, '8', [n(0, 11)]),
        beat(1, 0.5, '8', [n(1, 12)]),
        beat(1.5, 0.5, '8', [n(2, 11)]),
        beat(2, 0.5, '8', [n(3, 13)]),
        beat(2.5, 0.5, '8', [n(2, 11)]),
        beat(3, 1, 'q', [n(1, 12, { techniques: ['b'], bendSemitones: 1 })]),
      ],
    },
    {
      number: 24,
      section: 'Outro',
      chord: 'Em',
      beats: [
        beat(0, 2, 'h', [n(5, 0), n(4, 2), n(3, 2), n(2, 0), n(1, 0), n(0, 0)]),
        beat(2, 2, 'h', [n(0, 12, { techniques: ['harm'] }), n(1, 12, { techniques: ['harm'] })]),
      ],
    },
  ];
  measures.push(...soloMeasures);

  return measures;
}

function buildMidnightDriveRhythm(): TabMeasure[] {
  const chords: { chord: string; rootStr: number; rootFret: number; fifthStr: number; fifthFret: number; section?: string; pm?: boolean }[] = [
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, section: 'Intro', pm: false },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5 },
    { chord: 'G', rootStr: 5, rootFret: 3, fifthStr: 4, fifthFret: 5 },
    { chord: 'D', rootStr: 4, rootFret: 5, fifthStr: 3, fifthFret: 7 },
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, section: 'Verse Groove', pm: true },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5, pm: true },
    { chord: 'G', rootStr: 5, rootFret: 3, fifthStr: 4, fifthFret: 5, pm: true },
    { chord: 'D', rootStr: 4, rootFret: 5, fifthStr: 3, fifthFret: 7, pm: true },
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, pm: true },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5, pm: true },
    { chord: 'G', rootStr: 5, rootFret: 3, fifthStr: 4, fifthFret: 5, pm: true },
    { chord: 'D', rootStr: 4, rootFret: 5, fifthStr: 3, fifthFret: 7, pm: true },
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, section: 'Chorus' },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5 },
    { chord: 'G', rootStr: 5, rootFret: 3, fifthStr: 4, fifthFret: 5 },
    { chord: 'B7', rootStr: 4, rootFret: 2, fifthStr: 3, fifthFret: 4 },
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, section: 'Lead Hook' },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5 },
    { chord: 'G', rootStr: 5, rootFret: 3, fifthStr: 4, fifthFret: 5 },
    { chord: 'D', rootStr: 4, rootFret: 5, fifthStr: 3, fifthFret: 7 },
    { chord: 'Am', rootStr: 4, rootFret: 0, fifthStr: 3, fifthFret: 2 },
    { chord: 'C', rootStr: 4, rootFret: 3, fifthStr: 3, fifthFret: 5 },
    { chord: 'B7', rootStr: 4, rootFret: 2, fifthStr: 3, fifthFret: 4 },
    { chord: 'Em', rootStr: 5, rootFret: 0, fifthStr: 4, fifthFret: 2, section: 'Outro' },
  ];

  return chords.map((c, idx) => {
    if (idx === 23) {
      return {
        number: 24,
        section: c.section,
        chord: c.chord,
        beats: [beat(0, 4, 'w', [n(5, 0), n(4, 2), n(3, 2)])],
      };
    }
    const beats: TabBeat[] = [];
    for (let i = 0; i < 8; i++) {
      const accented = i === 0 || i === 3 || i === 6;
      const notes = accented
        ? [n(c.rootStr, c.rootFret), n(c.fifthStr, c.fifthFret)]
        : [n(c.rootStr, c.rootFret, c.pm ? { techniques: ['pm'] } : {})];
      beats.push(
        beat(i * 0.5, 0.5, '8', notes, {
          palmMute: Boolean(c.pm && !accented),
        })
      );
    }
    return { number: idx + 1, section: c.section, chord: c.chord, beats };
  });
}

function buildMidnightDriveBass(): TabMeasure[] {
  const roots: { chord: string; s: number; f: number; section?: string }[] = [
    { chord: 'Em', s: 3, f: 0, section: 'Intro' },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'G', s: 3, f: 3 },
    { chord: 'D', s: 2, f: 5 },
    { chord: 'Em', s: 3, f: 0, section: 'Verse Groove' },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'G', s: 3, f: 3 },
    { chord: 'D', s: 2, f: 5 },
    { chord: 'Em', s: 3, f: 0 },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'G', s: 3, f: 3 },
    { chord: 'D', s: 2, f: 5 },
    { chord: 'Em', s: 3, f: 0, section: 'Chorus' },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'G', s: 3, f: 3 },
    { chord: 'B7', s: 2, f: 2 },
    { chord: 'Em', s: 3, f: 0, section: 'Lead Hook' },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'G', s: 3, f: 3 },
    { chord: 'D', s: 2, f: 5 },
    { chord: 'Am', s: 2, f: 0 },
    { chord: 'C', s: 2, f: 3 },
    { chord: 'B7', s: 2, f: 2 },
    { chord: 'Em', s: 3, f: 0, section: 'Outro' },
  ];

  return roots.map((r, idx) => ({
    number: idx + 1,
    section: r.section,
    chord: r.chord,
    beats:
      idx === 23
        ? [beat(0, 4, 'w', [n(3, 0)])]
        : [
            beat(0, 1, 'q', [n(r.s, r.f)]),
            beat(1, 0.5, '8', [n(r.s, r.f)]),
            beat(1.5, 0.5, '8', [n(Math.max(0, r.s - 1), r.f + 2)]),
            beat(2, 1, 'q', [n(r.s, r.f)]),
            beat(3, 0.5, '8', [n(Math.max(0, r.s - 1), r.f + 2)]),
            beat(3.5, 0.5, '8', [n(r.s, r.f + 3 <= 12 ? r.f + 3 : r.f)]),
          ],
  }));
}

export function createMidnightDriveDemoTab(): TabDocument {
  const bpm = 124;
  const totalBars = 24;
  const tracks: TabTrack[] = [
    {
      id: 'trk-lead',
      name: 'Lead Guitar (Overdrive)',
      instrument: 'Electric Guitar',
      tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
      stringCount: 6,
      measures: buildMidnightDriveLead(),
    },
    {
      id: 'trk-rhythm',
      name: 'Rhythm Guitar (Crunch)',
      instrument: 'Electric Guitar',
      tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
      stringCount: 6,
      measures: buildMidnightDriveRhythm(),
    },
    {
      id: 'trk-bass',
      name: 'Bass (Finger)',
      instrument: 'Electric Bass',
      tuning: ['E', 'A', 'D', 'G'],
      stringCount: 4,
      measures: buildMidnightDriveBass(),
    },
  ];

  return {
    title: 'Midnight Drive (Demo Riff)',
    artist: 'Gita Studio',
    bpm,
    key: 'Em',
    timeSignature: { numerator: 4, denominator: 4 },
    totalBars,
    tracks,
    syncPoints: buildLinearSyncPoints(totalBars, bpm, 4),
    waveform: buildSyntheticWaveform('midnight-drive-demo-v1', 192),
  };
}

export function createAcousticWarmupDemoTab(): TabDocument {
  const bpm = 96;
  const totalBars = 16;
  const progression = [
    { chord: 'Am', bass: 4, bassFret: 0, hi: 2 },
    { chord: 'F', bass: 5, bassFret: 1, hi: 2 },
    { chord: 'C', bass: 4, bassFret: 3, hi: 0 },
    { chord: 'G', bass: 5, bassFret: 3, hi: 0 },
  ];

  const measures: TabMeasure[] = [];
  for (let i = 0; i < totalBars; i++) {
    const p = progression[i % progression.length];
    const section = i === 0 ? 'Arpeggio A' : i === 8 ? 'Bridge' : i === 15 ? 'Ending' : undefined;
    if (i === 15) {
      measures.push({
        number: 16,
        section,
        chord: 'Am',
        beats: [beat(0, 4, 'w', [n(4, 0), n(3, 2), n(2, 2), n(1, 1), n(0, 0)])],
      });
    } else {
      measures.push({
        number: i + 1,
        section,
        chord: p.chord,
        beats: [
          beat(0, 0.5, '8', [n(p.bass, p.bassFret)]),
          beat(0.5, 0.5, '8', [n(3, 2)]),
          beat(1, 0.5, '8', [n(2, p.hi)]),
          beat(1.5, 0.5, '8', [n(1, 1)]),
          beat(2, 0.5, '8', [n(0, i % 2 === 0 ? 0 : 3)]),
          beat(2.5, 0.5, '8', [n(1, 1)]),
          beat(3, 0.5, '8', [n(2, p.hi)]),
          beat(3.5, 0.5, '8', [n(3, 2)]),
        ],
      });
    }
  }

  return {
    title: 'Acoustic Warmup — Arpeggio',
    artist: 'Gita Session',
    bpm,
    key: 'Am',
    timeSignature: { numerator: 4, denominator: 4 },
    totalBars,
    tracks: [
      {
        id: 'trk-acoustic',
        name: 'Steel String Acoustic',
        instrument: 'Acoustic Guitar',
        tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
        stringCount: 6,
        measures,
      },
    ],
    syncPoints: buildLinearSyncPoints(totalBars, bpm, 4),
    waveform: buildSyntheticWaveform('acoustic-warmup-demo-v1', 160),
  };
}
