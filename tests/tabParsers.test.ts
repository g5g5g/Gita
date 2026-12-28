import { describe, expect, it } from 'vitest';
import { createBlankAudioOnlyTab, parseAsciiTab, parseTabJson } from '../shared/tabParsers';
import { createMidnightDriveDemoTab } from '../shared/demoTabs';

describe('tabParsers', () => {
  it('parses valid CoverFlow JSON tabs and rejects malformed files', () => {
    const demo = createMidnightDriveDemoTab();
    const parsed = parseTabJson(JSON.stringify(demo));
    expect(parsed.title).toBe(demo.title);
    expect(parsed.tracks).toHaveLength(3);
    expect(parsed.totalBars).toBe(24);

    expect(() => parseTabJson('{broken')).toThrow();
    expect(() => parseTabJson('{"title":"No tracks"}')).toThrow();
  });

  it('parses 6-string ASCII tablature with chords, BPM hint, and techniques', () => {
    const ascii = `
BPM: 130
   Em            G
e|---0---3h5---|---3~---------|
B|---0---3-----|---0----------|
G|---0---4-----|---0----------|
D|---2---------|---0----------|
A|---2---------|---2----------|
E|---0---------|---3----------|
`;
    const tab = parseAsciiTab(ascii, 'My Riff');
    expect(tab.bpm).toBe(130);
    expect(tab.tracks[0].stringCount).toBe(6);
    expect(tab.totalBars).toBe(2);
    expect(tab.tracks[0].measures[0].beats.some((b) => b.notes.some((n) => n.techniques?.includes('h')))).toBe(true);
    expect(tab.tracks[0].measures[1].beats.some((b) => b.notes.some((n) => n.techniques?.includes('v')))).toBe(true);
  });

  it('rejects non-tablature text files clearly', () => {
    expect(() => parseAsciiTab('Hello world, this is just lyrics.')).toThrow();
  });

  it('creates blank audio-only template sized by duration and BPM', () => {
    const blank = createBlankAudioOnlyTab('Backing Jam', 'Local', 60, 120);
    // 120 BPM => 2s per bar => 30 bars for 60s
    expect(blank.totalBars).toBe(30);
    expect(blank.tracks[0].measures).toHaveLength(30);
  });
});
