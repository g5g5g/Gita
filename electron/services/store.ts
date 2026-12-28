import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppSettings,
  HotkeyConfig,
  Project,
  ProjectWithTab,
  TabDocument,
  TakeRecord,
} from '../../shared/types';
import { clampTrimRange, buildMeasureTimings, getTotalDurationFromTimings } from '../../shared/sync';
import { detectTuningLabel } from '../../shared/music';
import { createAcousticWarmupDemoTab, createMidnightDriveDemoTab } from '../../shared/demoTabs';

interface StoreSchema {
  version: number;
  settings: AppSettings;
  projects: Project[];
}

export const DEFAULT_HOTKEYS: HotkeyConfig = {
  localStop: 'Space',
  localRestart: 'R',
  localDone: 'Ctrl+Enter',
  globalStop: 'F8',
  globalRestart: 'F9',
  globalDone: 'F10',
  enableGlobal: true,
};

function detectDefaultReaperPath(): string {
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\REAPER (x64)\\reaper.exe',
      'C:\\Program Files (x86)\\REAPER\\reaper.exe',
      path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'REAPER', 'reaper.exe'),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    return 'C:\\Program Files\\REAPER (x64)\\reaper.exe';
  }
  if (process.platform === 'darwin') {
    return '/Applications/REAPER.app/Contents/MacOS/REAPER';
  }
  return '/usr/local/bin/reaper';
}

export function createDefaultSettings(): AppSettings {
  return {
    reaperPath: detectDefaultReaperPath(),
    reaperHost: '127.0.0.1',
    reaperPort: 8080,
    reaperMode: 'auto',
    autoLaunchReaper: true,
    inputTracks: [
      {
        id: 'trk-guitar-1',
        name: 'Guitar DI',
        inputChannel: 2,
        isStereo: false,
        arm: true,
        monitor: true,
        color: '#FF5A67',
      },
    ],
    defaultCountInBeats: 3,
    metronomeEnabled: true,
    mockSynthBacking: true,
    tabTheme: 'dark',
    hotkeys: { ...DEFAULT_HOTKEYS },
    ytDlpCustomPath: '',
    autoDownloadAudio: true,
    fxPresets: [],
    tunerDeviceId: '',
  };
}

function writeFileAtomic(filePath: string, data: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, data, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export class CoverFlowStore {
  private readonly userDataDir: string;
  private readonly storePath: string;
  private readonly projectsDir: string;
  private readonly coversDir: string;
  private coverCache = new Map<string, string>();
  private data: StoreSchema;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.storePath = path.join(userDataDir, 'coverflow-store.json');
    this.projectsDir = path.join(userDataDir, 'projects');
    this.coversDir = path.join(userDataDir, 'covers');
    fs.mkdirSync(this.projectsDir, { recursive: true });
    fs.mkdirSync(this.coversDir, { recursive: true });
    this.data = this.load();
  }

  public getCoversDir(): string {
    return this.coversDir;
  }

  private getCoverMime(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.gif') return 'image/gif';
    if (ext === '.bmp') return 'image/bmp';
    return 'image/jpeg';
  }

  private hydrateCover(project: Project): Project {
    const copy = structuredClone(project);
    if (copy.coverFile) {
      const safeName = path.basename(copy.coverFile);
      const cached = this.coverCache.get(safeName);
      if (cached) {
        copy.coverImage = cached;
        return copy;
      }
      const fullPath = path.join(this.coversDir, safeName);
      if (fs.existsSync(fullPath)) {
        try {
          const b64 = fs.readFileSync(fullPath).toString('base64');
          const url = `data:${this.getCoverMime(safeName)};base64,${b64}`;
          this.coverCache.set(safeName, url);
          copy.coverImage = url;
          return copy;
        } catch {
          // ignore broken image read
        }
      }
    }
    copy.coverImage = null;
    return copy;
  }

  private removeCoverFile(coverFile?: string | null): void {
    if (!coverFile) return;
    const safeName = path.basename(coverFile);
    this.coverCache.delete(safeName);
    const full = path.join(this.coversDir, safeName);
    try {
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore
    }
  }

  public getUserDataDir(): string {
    return this.userDataDir;
  }

  public getAudioCacheDir(): string {
    const dir = path.join(this.userDataDir, 'audio-cache');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private getTabPath(projectId: string): string {
    const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.projectsDir, `${safeId}.tab.json`);
  }

  private load(): StoreSchema {
    if (fs.existsSync(this.storePath)) {
      try {
        const raw = fs.readFileSync(this.storePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreSchema>;
        if (parsed && Array.isArray(parsed.projects)) {
          const defaults = createDefaultSettings();
          const mergedSettings: AppSettings = {
            ...defaults,
            ...(parsed.settings ?? {}),
            hotkeys: {
              ...DEFAULT_HOTKEYS,
              ...(parsed.settings?.hotkeys ?? {}),
            },
            inputTracks:
              Array.isArray(parsed.settings?.inputTracks) && parsed.settings!.inputTracks.length > 0
                ? parsed.settings!.inputTracks
                : defaults.inputTracks,
            fxPresets: Array.isArray(parsed.settings?.fxPresets) ? parsed.settings!.fxPresets : [],
          };
          return {
            version: 2,
            settings: mergedSettings,
            projects: parsed.projects.map((p) => ({
              ...p,
              hasMissingAudio: p.audioPath ? !fs.existsSync(p.audioPath) : false,
              trim: clampTrimRange(p.trim, p.totalBars),
              syncOffsetMs: Number.isFinite(Number(p.syncOffsetMs)) ? Number(p.syncOffsetMs) : 0,
              playbackRate: Number.isFinite(Number(p.playbackRate))
                ? Math.max(0.5, Math.min(1, Number(p.playbackRate)))
                : 1,
              preRollBars: p.preRollBars === 1 || p.preRollBars === 2 ? p.preRollBars : 0,
              barNotes: Array.isArray(p.barNotes) ? p.barNotes : [],
              selectedFxPresetId: p.selectedFxPresetId ?? null,
            })),
          };
        }
      } catch {
        // Corruption recovery: back up broken store instead of crashing
        const backupPath = `${this.storePath}.corrupt-${Date.now()}.bak`;
        try {
          fs.copyFileSync(this.storePath, backupPath);
        } catch {
          // ignore backup failure
        }
      }
    }

    const seeded = this.seedInitialStore();
    this.saveData(seeded);
    return seeded;
  }

  private seedInitialStore(): StoreSchema {
    const now = new Date();
    const earlier = new Date(now.getTime() - 1000 * 60 * 60 * 26);

    const demo1Tab = createMidnightDriveDemoTab();
    const demo1Timings = buildMeasureTimings(demo1Tab);
    const demo1Dur = getTotalDurationFromTimings(demo1Timings);
    const demo1Id = 'demo-midnight-drive';
    writeFileAtomic(this.getTabPath(demo1Id), JSON.stringify(demo1Tab));

    const demo2Tab = createAcousticWarmupDemoTab();
    const demo2Timings = buildMeasureTimings(demo2Tab);
    const demo2Dur = getTotalDurationFromTimings(demo2Timings);
    const demo2Id = 'demo-acoustic-warmup';
    writeFileAtomic(this.getTabPath(demo2Id), JSON.stringify(demo2Tab));

    const demoProjects: Project[] = [
      {
        id: demo1Id,
        title: demo1Tab.title,
        artist: demo1Tab.artist,
        source: 'demo',
        status: 'in_progress',
        audioPath: null,
        audioDurationSec: demo1Dur,
        bpm: demo1Tab.bpm,
        key: demo1Tab.key,
        timeSignature: demo1Tab.timeSignature,
        totalBars: demo1Tab.totalBars,
        trackCount: demo1Tab.tracks.length,
        selectedTrackIndex: 0,
        trim: { enabled: false, startBar: 1, endBar: demo1Tab.totalBars },
        countInBeats: 3,
        takes: [
          {
            id: 'take-demo-1',
            number: 1,
            createdAt: earlier.toISOString(),
            startBar: 13,
            endBar: 20,
            durationSec: 15.5,
            status: 'kept',
            mode: 'mock',
            note: 'Демо-дубль припева и соло',
          },
        ],
        createdAt: earlier.toISOString(),
        updatedAt: now.toISOString(),
        lastRecordedAt: earlier.toISOString(),
        syncOffsetMs: 0,
        playbackRate: 1,
        preRollBars: 0,
        tuningLabel: detectTuningLabel(demo1Tab.tracks[0]?.tuning),
        barNotes: [
          { bar: 5, text: 'перегруз', color: 'coral' },
          { bar: 13, text: 'октавы · нек', color: 'cyan' },
          { bar: 17, text: 'соло · бэнд', color: 'amber' },
        ],
      },
      {
        id: demo2Id,
        title: demo2Tab.title,
        artist: demo2Tab.artist,
        source: 'demo',
        status: 'done',
        audioPath: null,
        audioDurationSec: demo2Dur,
        bpm: demo2Tab.bpm,
        key: demo2Tab.key,
        timeSignature: demo2Tab.timeSignature,
        totalBars: demo2Tab.totalBars,
        trackCount: demo2Tab.tracks.length,
        selectedTrackIndex: 0,
        trim: { enabled: false, startBar: 1, endBar: demo2Tab.totalBars },
        countInBeats: 5,
        takes: [
          {
            id: 'take-demo-2',
            number: 1,
            createdAt: earlier.toISOString(),
            startBar: 1,
            endBar: 16,
            durationSec: demo2Dur,
            status: 'kept',
            mode: 'mock',
            note: 'Чистый проход без ошибок',
          },
        ],
        createdAt: earlier.toISOString(),
        updatedAt: earlier.toISOString(),
        lastRecordedAt: earlier.toISOString(),
        syncOffsetMs: 0,
        playbackRate: 1,
        preRollBars: 0,
        tuningLabel: detectTuningLabel(demo2Tab.tracks[0]?.tuning),
        barNotes: [{ bar: 9, text: 'арпеджио тише', color: 'emerald' }],
      },
    ];

    return {
      version: 2,
      settings: createDefaultSettings(),
      projects: demoProjects,
    };
  }

  private saveData(data: StoreSchema): void {
    writeFileAtomic(this.storePath, JSON.stringify(data, null, 2));
  }

  private persist(): void {
    this.saveData(this.data);
  }

  public getSettings(): AppSettings {
    return structuredClone(this.data.settings);
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.data.settings,
      ...patch,
      hotkeys: {
        ...this.data.settings.hotkeys,
        ...(patch.hotkeys ?? {}),
      },
      inputTracks:
        patch.inputTracks && patch.inputTracks.length > 0
          ? patch.inputTracks.map((t) => ({
              ...t,
              inputChannel: Math.max(1, Math.min(64, Math.floor(Number(t.inputChannel) || 1))),
            }))
          : this.data.settings.inputTracks,
      reaperPort:
        patch.reaperPort !== undefined
          ? Math.max(1, Math.min(65535, Math.floor(Number(patch.reaperPort) || 8080)))
          : this.data.settings.reaperPort,
      defaultCountInBeats:
        patch.defaultCountInBeats !== undefined
          ? Math.max(1, Math.min(16, Math.floor(Number(patch.defaultCountInBeats) || 3)))
          : this.data.settings.defaultCountInBeats,
    };
    this.data.settings = next;
    this.persist();
    return structuredClone(next);
  }

  public listProjects(): Project[] {
    return this.data.projects
      .map((p) => ({
        ...this.hydrateCover(p),
        hasMissingAudio: p.audioPath ? !fs.existsSync(p.audioPath) : false,
      }))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public getProject(id: string): ProjectWithTab | null {
    const project = this.data.projects.find((p) => p.id === id);
    if (!project) return null;

    const tabPath = this.getTabPath(id);
    let tab: TabDocument | null = null;
    if (fs.existsSync(tabPath)) {
      try {
        tab = JSON.parse(fs.readFileSync(tabPath, 'utf-8')) as TabDocument;
      } catch {
        tab = null;
      }
    }
    if (!tab) {
      tab = createMidnightDriveDemoTab();
      tab.title = project.title;
      tab.artist = project.artist;
    }

    return {
      ...this.hydrateCover(project),
      hasMissingAudio: project.audioPath ? !fs.existsSync(project.audioPath) : false,
      tab,
    };
  }

  public createProject(params: {
    title: string;
    artist: string;
    source: Project['source'];
    tab: TabDocument;
    songsterrUrl?: string;
    songsterrSongId?: number;
    youtubeUrl?: string;
    youtubeVideoId?: string;
    audioPath?: string | null;
    audioDurationSec?: number;
    selectedTrackIndex?: number;
  }): ProjectWithTab {
    const id = `proj-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const timings = buildMeasureTimings(params.tab);
    const computedDur = getTotalDurationFromTimings(timings);
    const durationSec = params.audioDurationSec && params.audioDurationSec > 0
      ? params.audioDurationSec
      : computedDur;

    writeFileAtomic(this.getTabPath(id), JSON.stringify(params.tab));

    const project: Project = {
      id,
      title: params.title.trim() || 'Новый кавер',
      artist: params.artist.trim() || 'Неизвестный исполнитель',
      source: params.source,
      status: 'draft',
      songsterrUrl: params.songsterrUrl,
      songsterrSongId: params.songsterrSongId,
      youtubeUrl: params.youtubeUrl,
      youtubeVideoId: params.youtubeVideoId,
      audioPath: params.audioPath ?? null,
      audioDurationSec: durationSec,
      bpm: params.tab.bpm,
      key: params.tab.key,
      timeSignature: params.tab.timeSignature,
      totalBars: params.tab.totalBars,
      trackCount: params.tab.tracks.length,
      selectedTrackIndex: Math.max(
        0,
        Math.min(params.tab.tracks.length - 1, params.selectedTrackIndex ?? 0)
      ),
      trim: { enabled: false, startBar: 1, endBar: params.tab.totalBars },
      countInBeats: this.data.settings.defaultCountInBeats,
      takes: [],
      createdAt: now,
      updatedAt: now,
      hasMissingAudio: params.audioPath ? !fs.existsSync(params.audioPath) : false,
      syncOffsetMs: 0,
      playbackRate: 1,
      preRollBars: 0,
      barNotes: [],
      selectedFxPresetId: null,
      tuningLabel: detectTuningLabel(
        params.tab.tracks[params.selectedTrackIndex ?? 0]?.tuning ?? params.tab.tracks[0]?.tuning,
        params.tab.tracks[params.selectedTrackIndex ?? 0]?.isPercussion
      ),
    };

    this.data.projects.unshift(project);
    this.persist();
    return { ...structuredClone(project), tab: params.tab };
  }

  public updateProject(id: string, patch: Partial<Project>): Project | null {
    const idx = this.data.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const current = this.data.projects[idx];
    const cleanPatch = { ...patch };
    // Never persist hydrated base64 image data URL directly into JSON store
    delete cleanPatch.coverImage;
    const updated: Project = {
      ...current,
      ...cleanPatch,
      id: current.id,
      title:
        cleanPatch.title !== undefined
          ? cleanPatch.title.trim() || current.title
          : current.title,
      artist:
        cleanPatch.artist !== undefined
          ? cleanPatch.artist.trim() || current.artist
          : current.artist,
      bpm:
        cleanPatch.bpm !== undefined && Number.isFinite(Number(cleanPatch.bpm))
          ? Math.max(30, Math.min(300, Math.round(Number(cleanPatch.bpm))))
          : current.bpm,
      trim: cleanPatch.trim ? clampTrimRange(cleanPatch.trim, current.totalBars) : current.trim,
      selectedTrackIndex:
        cleanPatch.selectedTrackIndex !== undefined
          ? Math.max(0, Math.min(Math.max(0, current.trackCount - 1), cleanPatch.selectedTrackIndex))
          : current.selectedTrackIndex,
      countInBeats:
        cleanPatch.countInBeats !== undefined
          ? Math.max(1, Math.min(16, Math.round(cleanPatch.countInBeats)))
          : current.countInBeats,
      syncOffsetMs:
        cleanPatch.syncOffsetMs !== undefined
          ? Math.max(-2000, Math.min(2000, Math.round(Number(cleanPatch.syncOffsetMs) || 0)))
          : (current.syncOffsetMs ?? 0),
      playbackRate:
        cleanPatch.playbackRate !== undefined
          ? Math.max(0.5, Math.min(1, Number(cleanPatch.playbackRate) || 1))
          : (current.playbackRate ?? 1),
      preRollBars:
        cleanPatch.preRollBars !== undefined
          ? (cleanPatch.preRollBars === 1 || cleanPatch.preRollBars === 2 ? cleanPatch.preRollBars : 0)
          : (current.preRollBars ?? 0),
      barNotes: cleanPatch.barNotes !== undefined ? cleanPatch.barNotes : (current.barNotes ?? []),
      updatedAt: new Date().toISOString(),
    };
    this.data.projects[idx] = updated;
    this.persist();
    return this.hydrateCover(updated);
  }

  public saveProjectCoverBuffer(id: string, buffer: Buffer, ext: '.png' | '.jpg' | '.webp' | '.gif' | '.bmp'): Project | null {
    const idx = this.data.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const current = this.data.projects[idx];
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    const fileName = `${safeId}-${Date.now()}${ext}`;
    fs.mkdirSync(this.coversDir, { recursive: true });
    const targetPath = path.join(this.coversDir, fileName);
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);

    // Clean up previous custom cover file
    this.removeCoverFile(current.coverFile);

    const updated: Project = {
      ...current,
      coverFile: fileName,
      coverIcon: null,
      updatedAt: new Date().toISOString(),
    };
    this.data.projects[idx] = updated;
    this.persist();
    return this.hydrateCover(updated);
  }

  public clearProjectCover(id: string): Project | null {
    const idx = this.data.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const current = this.data.projects[idx];
    this.removeCoverFile(current.coverFile);
    const updated: Project = {
      ...current,
      coverFile: null,
      updatedAt: new Date().toISOString(),
    };
    this.data.projects[idx] = updated;
    this.persist();
    return this.hydrateCover(updated);
  }

  public deleteProject(id: string): boolean {
    const idx = this.data.projects.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    const [removed] = this.data.projects.splice(idx, 1);
    this.removeCoverFile(removed?.coverFile);
    const tabPath = this.getTabPath(id);
    try {
      if (fs.existsSync(tabPath)) fs.unlinkSync(tabPath);
    } catch {
      // ignore
    }
    this.persist();
    return true;
  }

  public addTake(projectId: string, takeInput: Omit<TakeRecord, 'id' | 'number'>): Project | null {
    const idx = this.data.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return null;
    const p = this.data.projects[idx];
    const nextNum = p.takes.reduce((max, t) => Math.max(max, t.number), 0) + 1;
    const record: TakeRecord = {
      ...takeInput,
      id: `take-${crypto.randomBytes(4).toString('hex')}`,
      number: nextNum,
    };
    p.takes.unshift(record);
    p.lastRecordedAt = record.createdAt;
    if (record.status === 'kept') {
      p.status = 'done';
    } else if (p.status === 'draft') {
      p.status = 'in_progress';
    }
    p.updatedAt = new Date().toISOString();
    this.persist();
    return structuredClone(p);
  }

  /**
   * Clear references to cached audio files after cache wipe, preserving all project metadata & tabs.
   */
  public markCacheCleared(cacheDir: string): void {
    const normalized = path.resolve(cacheDir).toLowerCase();
    for (const p of this.data.projects) {
      if (p.audioPath) {
        const resolved = path.resolve(p.audioPath).toLowerCase();
        if (resolved.startsWith(normalized) || !fs.existsSync(p.audioPath)) {
          p.hasMissingAudio = true;
        }
      }
    }
    this.persist();
  }
}
