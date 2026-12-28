import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectPitchAutocorrelation,
  detectTuningLabel,
  extractSections,
  findClosestTargetString,
  formatRuCount,
  freqToNoteInfo,
  getYouTubeThumbnailUrl,
  ruPlural,
  tuningToTargetStrings,
} from '../shared/music';
import { createMidnightDriveDemoTab } from '../shared/demoTabs';
import { MockReaperSimulator } from '../electron/services/reaperBridge';
import { CoverFlowStore } from '../electron/services/store';
import { scanReaperFxChains } from '../electron/services/fxScanner';
import { COVER_COLOR_PRESETS, COVER_ICON_PRESETS } from '../shared/covers';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coverflow-v2-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('v2.0 music, pitch, declension & section helpers', () => {
  it('declines Russian nouns correctly', () => {
    expect(formatRuCount(1, 'проект', 'проекта', 'проектов')).toBe('1 проект');
    expect(formatRuCount(2, 'проект', 'проекта', 'проектов')).toBe('2 проекта');
    expect(formatRuCount(5, 'проект', 'проекта', 'проектов')).toBe('5 проектов');
    expect(formatRuCount(11, 'дубль', 'дубля', 'дублей')).toBe('11 дублей');
    expect(formatRuCount(21, 'дубль', 'дубля', 'дублей')).toBe('21 дубль');
    expect(ruPlural(3, 'такт', 'такта', 'тактов')).toBe('такта');
    expect(ruPlural(14, 'такт', 'такта', 'тактов')).toBe('тактов');
  });

  it('detects common guitar and bass tunings accurately', () => {
    expect(detectTuningLabel(['E', 'A', 'D', 'G', 'B', 'E'])).toBe('E Standard');
    expect(detectTuningLabel(['D', 'A', 'D', 'G', 'B', 'E'])).toBe('Drop D');
    expect(detectTuningLabel(['D', 'G', 'C', 'F', 'A', 'D'])).toBe('D Standard');
    expect(detectTuningLabel(['E', 'A', 'D', 'G'])).toBe('Bass E');
    expect(detectTuningLabel(['E'], true)).toBe('Drums');
  });

  it('maps frequencies to notes/cents and detects synthetic sine wave pitch via autocorrelation', () => {
    const sr = 44100;
    const len = 4096;
    const targetHz = 146.83; // D3
    const samples = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      samples[i] = 0.5 * Math.sin((2 * Math.PI * targetHz * i) / sr);
    }

    const detected = detectPitchAutocorrelation(samples, sr);
    expect(detected).not.toBeNull();
    expect(detected!.freq).toBeCloseTo(targetHz, 0);

    const info = freqToNoteInfo(detected!.freq);
    expect(info.note).toBe('D');
    expect(info.octave).toBe(3);
    expect(info.inTune).toBe(true);

    // Drop D target strings match D2 (73.42 Hz)
    const dropD = tuningToTargetStrings(['D', 'A', 'D', 'G', 'B', 'E'], 6);
    expect(dropD[0].label).toBe('D');
    expect(dropD[5].label).toBe('e');
    const closest = findClosestTargetString(73.4, dropD);
    expect(closest?.stringNumber).toBe(6);
  });

  it('extracts section spans and YouTube thumbnail URLs', () => {
    const demo = createMidnightDriveDemoTab();
    const sections = extractSections(demo.tracks[0], demo.totalBars);
    expect(sections.length).toBeGreaterThanOrEqual(4);
    expect(sections[0]).toEqual({ label: 'Intro', startBar: 1, endBar: 4 });
    expect(sections[sections.length - 1].endBar).toBe(demo.totalBars);

    expect(getYouTubeThumbnailUrl('aqz-KE-bpKQ')).toBe('https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg');
    expect(getYouTubeThumbnailUrl('bad')).toBeNull();
  });
});

describe('v2.0 MockReaperSimulator (Practice Loop, Playrate, Pre-roll Auto-punch, FX)', () => {
  it('loops practice playback without recording or adding takes', () => {
    const sim = new MockReaperSimulator();
    sim.setupSession({
      startSec: 10,
      endSec: 12,
      durationSec: 40,
      inputTracks: [{ id: 'g1', name: 'Guitar DI', inputChannel: 2, isStereo: false, arm: true, monitor: true, color: '#EF4D5E' }],
    });
    sim.startPractice(10, 12, true);
    expect(sim.playState).toBe(1);
    expect(sim.repeatEnabled).toBe(true);

    // Advance past end of trim window -> should loop back cleanly without creating any take items
    sim.playPositionSec = 11.95;
    const t = sim.tick(Date.now() + 200);
    expect(t.playState).toBe(1);
    expect(t.playPositionSec).toBe(10);
    expect(t.mockRecordedItemsCount).toBe(0);
  });

  it('scales playback speed and simulates pre-roll auto-punch recording', () => {
    const sim = new MockReaperSimulator();
    sim.setupSession({
      startSec: 10,
      endSec: 20,
      durationSec: 40,
      inputTracks: [{ id: 'g1', name: 'Guitar DI', inputChannel: 2, isStereo: false, arm: true, monitor: true, color: '#EF4D5E' }],
    });
    expect(sim.setPlayrate(0.5)).toBe(0.5);

    sim.startRecord(10, 20, 1, 2);
    expect(sim.playState).toBe(1); // Playing pre-roll before punch-in
    expect(sim.playPositionSec).toBe(8);
    expect(sim.tick(Date.now()).isPreRoll).toBe(true);

    // Cross punch boundary at 10s -> automatically enters RECORDING state (playState = 5)
    sim.playPositionSec = 10.01;
    const punched = sim.tick(Date.now() + 50);
    expect(punched.playState).toBe(5);
    expect(punched.isPreRoll).toBe(false);
    expect(punched.mockRecordedItemsCount).toBe(1);

    sim.setFxPreset('fx-lead');
    expect(sim.tick(Date.now() + 60).activeFxPresetId).toBe('fx-lead');
  });
});

describe('v2.0 Store migration & FX Chain scanner', () => {
  it('migrates v1 store safely and persists syncOffsetMs, playbackRate, preRollBars, barNotes & fxPresets', () => {
    const dir = makeTempDir();
    const store = new CoverFlowStore(dir);
    const created = store.createProject({
      title: 'Everlong',
      artist: 'Foo Fighters',
      source: 'local',
      tab: createMidnightDriveDemoTab(),
    });

    store.updateProject(created.id, {
      syncOffsetMs: -15,
      playbackRate: 0.75,
      preRollBars: 2,
      barNotes: [{ bar: 9, text: 'перегруз', color: 'coral' }],
      selectedFxPresetId: 'fx-crunch',
    });
    store.updateSettings({
      fxPresets: [{ id: 'fx-crunch', name: 'Crunch', filePath: 'C:\\FX\\Crunch.RfxChain', color: '#F59E0B' }],
    });

    const reloaded = new CoverFlowStore(dir);
    const p = reloaded.getProject(created.id);
    expect(p?.syncOffsetMs).toBe(-15);
    expect(p?.playbackRate).toBe(0.75);
    expect(p?.preRollBars).toBe(2);
    expect(p?.barNotes).toEqual([{ bar: 9, text: 'перегруз', color: 'coral' }]);
    expect(p?.selectedFxPresetId).toBe('fx-crunch');
    expect(reloaded.getSettings().fxPresets).toHaveLength(1);
  });

  it('scans .RfxChain files recursively and ignores unrelated files', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'Clean.RfxChain'), 'BYPASS 0 0\n', 'utf-8');
    fs.mkdirSync(path.join(dir, 'Guitar'));
    fs.writeFileSync(path.join(dir, 'Guitar', 'Lead.rfxchain'), 'BYPASS 0 0\n', 'utf-8');
    fs.writeFileSync(path.join(dir, 'readme.txt'), 'ignore me', 'utf-8');

    const chains = scanReaperFxChains(dir);
    expect(chains.map((c) => c.name).sort()).toEqual(['Clean', 'Lead']);
  });

  it('exposes 20 built-in cover icons and manages custom avatar files cleanly without bloating store JSON', () => {
    expect(COVER_ICON_PRESETS).toHaveLength(20);
    expect(new Set(COVER_ICON_PRESETS.map((i) => i.id)).size).toBe(20);
    expect(COVER_COLOR_PRESETS.length).toBeGreaterThanOrEqual(8);

    const dir = makeTempDir();
    const store = new CoverFlowStore(dir);
    const created = store.createProject({
      title: 'Cover Test',
      artist: 'Tester',
      source: 'local',
      tab: createMidnightDriveDemoTab(),
    });

    // Save custom PNG avatar buffer
    const fakePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 1]);
    const withCover = store.saveProjectCoverBuffer(created.id, fakePng, '.png');
    expect(withCover?.coverImage?.startsWith('data:image/png;base64,')).toBe(true);
    expect(withCover?.coverFile).toBeTruthy();
    const savedCoverPath = path.join(store.getCoversDir(), withCover!.coverFile!);
    expect(fs.existsSync(savedCoverPath)).toBe(true);

    // Ensure JSON store does NOT persist base64 coverImage
    const rawJson = fs.readFileSync(path.join(dir, 'coverflow-store.json'), 'utf-8');
    expect(rawJson).not.toContain('data:image/png;base64');

    // Update icon & card metadata
    const edited = store.updateProject(created.id, {
      title: 'Renamed Cover',
      bpm: 145,
      tuningLabel: 'Drop D',
      status: 'in_progress',
      coverIcon: 'guitar',
      coverColor: 'coral',
    });
    expect(edited?.title).toBe('Renamed Cover');
    expect(edited?.bpm).toBe(145);
    expect(edited?.tuningLabel).toBe('Drop D');
    expect(edited?.coverIcon).toBe('guitar');
    expect(edited?.coverColor).toBe('coral');

    // Clear cover removes file from disk
    const cleared = store.clearProjectCover(created.id);
    expect(cleared?.coverImage).toBeNull();
    expect(cleared?.coverFile).toBeNull();
    expect(fs.existsSync(savedCoverPath)).toBe(false);

    // Deleting project removes its cover file too
    const withCover2 = store.saveProjectCoverBuffer(created.id, fakePng, '.png');
    const path2 = path.join(store.getCoversDir(), withCover2!.coverFile!);
    expect(fs.existsSync(path2)).toBe(true);
    expect(store.deleteProject(created.id)).toBe(true);
    expect(fs.existsSync(path2)).toBe(false);
  });
});
