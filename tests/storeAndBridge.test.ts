import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CoverFlowStore } from '../electron/services/store';
import { MockReaperSimulator, ensureCoverFlowStartupLua } from '../electron/services/reaperBridge';
import { createMidnightDriveDemoTab } from '../shared/demoTabs';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coverflow-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CoverFlowStore & MockReaperSimulator', () => {
  it('seeds two demo projects on first launch and persists updates atomically', () => {
    const dir = makeTempDir();
    const store = new CoverFlowStore(dir);
    const list = store.listProjects();
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.some((p) => p.id === 'demo-midnight-drive')).toBe(true);

    const created = store.createProject({
      title: 'Test Riff',
      artist: 'Unit Tester',
      source: 'local',
      tab: createMidnightDriveDemoTab(),
    });
    store.updateProject(created.id, { trim: { enabled: true, startBar: 4, endBar: 10 } });

    const reloaded = new CoverFlowStore(dir);
    const proj = reloaded.getProject(created.id);
    expect(proj?.trim).toEqual({ enabled: true, startBar: 4, endBar: 10 });
    expect(proj?.tab.tracks).toHaveLength(3);
  });

  it('recovers gracefully from a corrupted store JSON file', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'coverflow-store.json'), '{NOT VALID JSON', 'utf-8');

    const store = new CoverFlowStore(dir);
    expect(store.listProjects().length).toBeGreaterThanOrEqual(2);
    const files = fs.readdirSync(dir);
    expect(files.some((f) => f.includes('.corrupt-'))).toBe(true);
  });

  it('supports atomic discard-and-restart take cycle in MockReaperSimulator', () => {
    const sim = new MockReaperSimulator();
    sim.setupSession({
      startSec: 10,
      endSec: 30,
      durationSec: 60,
      inputTracks: [
        { id: 't1', name: 'Guitar DI', inputChannel: 2, isStereo: false, arm: true, monitor: true, color: '#D73A49' },
        { id: 't2', name: 'Room Mic', inputChannel: 3, isStereo: false, arm: true, monitor: false, color: '#2B7DE9' },
      ],
    });
    expect(sim.trackCount).toBe(3); // Track 1 backing + 2 input tracks
    expect(sim.armedCount).toBe(2);

    sim.startRecord(10, 30);
    expect(sim.playState).toBe(5);
    expect(sim.tick(Date.now() + 200).mockRecordedItemsCount).toBe(1);

    // Failed take restart: deletes active recording item and rewinds cursor straight to 10s
    const restarted = sim.restartTake(10);
    expect(restarted.deletedItems).toBe(1);
    expect(sim.deletedTakesCount).toBe(1);
    expect(sim.playState).toBe(0);
    expect(sim.playPositionSec).toBe(10);
    expect(sim.tick().mockRecordedItemsCount).toBe(0);

    // Clean take kept on DONE
    sim.startRecord(10, 30);
    const done = sim.markTakeDone('Demo — Take 1');
    expect(done.keptItems).toBe(1);
    expect(sim.keptItems).toHaveLength(1);
    expect(sim.keptItems[0].name).toBe('Demo — Take 1');
  });

  it('creates and idempotently updates REAPER __startup.lua without overwriting user code', () => {
    const dir = makeTempDir();
    const first = ensureCoverFlowStartupLua(dir);
    expect(first.action).toBe('created');
    expect(fs.readFileSync(first.startupPath, 'utf-8')).toContain('_G.COVERFLOW_SILENT = true');

    const second = ensureCoverFlowStartupLua(dir);
    expect(second.action).toBe('already_present');

    // Append onto an existing user startup script
    const customDir = makeTempDir();
    const customPath = path.join(customDir, '__startup.lua');
    fs.writeFileSync(customPath, '-- My custom REAPER startup\nlocal foo = 42\n', 'utf-8');
    const appended = ensureCoverFlowStartupLua(customDir);
    expect(appended.action).toBe('updated');
    const content = fs.readFileSync(customPath, 'utf-8');
    expect(content).toContain('-- My custom REAPER startup');
    expect(content).toContain('local foo = 42');
    expect(content).toContain('-- BEGIN CoverFlow Bridge Autostart');
    expect(content).toContain('-- END CoverFlow Bridge Autostart');
  });
});
