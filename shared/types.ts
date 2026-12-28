// Shared strict domain types for CoverFlow (Main, Preload, Renderer)

export type ProjectSource = 'songsterr' | 'local' | 'demo';
export type ProjectStatus = 'draft' | 'in_progress' | 'done';
export type ReaperMode = 'auto' | 'mock' | 'real';
export type TabTheme = 'dark' | 'paper';
export type TransportMode = 'practice' | 'record';
export type PreRollBars = 0 | 1 | 2;
export type BarNoteColor = 'cyan' | 'amber' | 'coral' | 'emerald' | 'violet';

export interface BarNote {
  /** 1-based measure number */
  bar: number;
  text: string;
  color: BarNoteColor;
}

export interface FxPreset {
  id: string;
  name: string;
  filePath: string;
  color?: string;
}

export type NoteDuration = 'w' | 'h' | 'q' | '8' | '16' | '32';

export type NoteTechnique =
  | 'h' // hammer-on
  | 'p' // pull-off
  | 'b' // bend
  | 's' // slide up/down
  | 'v' // vibrato
  | 'pm' // palm mute
  | 'harm' // harmonic
  | 'x' // dead/muted note
  | 't'; // tap

export interface TabNote {
  /** 0 = highest string (e.g. high E on 6-string guitar), N-1 = lowest string */
  string: number;
  fret: number;
  /** True if tied to previous note */
  tie?: boolean;
  dead?: boolean;
  techniques?: NoteTechnique[];
  bendSemitones?: number;
}

export interface TabBeat {
  /** Beat index within measure in quarter-note offsets (0, 0.5, 1, ...) */
  offset: number;
  /** Duration in quarter notes (e.g. 1 = quarter, 0.5 = eighth) */
  durationBeats: number;
  duration: NoteDuration;
  dotted?: boolean;
  rest?: boolean;
  chord?: string;
  notes: TabNote[];
  palmMute?: boolean;
  text?: string;
}

export interface TabMeasure {
  /** 1-based original song measure number */
  number: number;
  timeSignature?: { numerator: number; denominator: number };
  bpm?: number;
  section?: string;
  chord?: string;
  repeatStart?: boolean;
  repeatEnd?: boolean;
  beats: TabBeat[];
}

export interface TabTrack {
  id: string;
  name: string;
  instrument: string;
  /** MIDI/Display tuning labels from lowest string to highest, e.g. ['E','A','D','G','B','E'] */
  tuning: string[];
  stringCount: number;
  isPercussion?: boolean;
  capo?: number;
  measures: TabMeasure[];
}

export interface SyncPoint {
  /** 1-based measure number */
  bar: number;
  /** Position in seconds in the backing audio */
  timeSec: number;
}

export interface TabDocument {
  title: string;
  artist: string;
  bpm: number;
  key?: string;
  timeSignature: { numerator: number; denominator: number };
  totalBars: number;
  tracks: TabTrack[];
  syncPoints: SyncPoint[];
  /** Optional synthetic waveform envelope values [0..1] for timeline display */
  waveform?: number[];
}

export interface TrimRange {
  enabled: boolean;
  /** 1-based inclusive start bar */
  startBar: number;
  /** 1-based inclusive end bar */
  endBar: number;
}

export interface TakeRecord {
  id: string;
  number: number;
  createdAt: string;
  startBar: number;
  endBar: number;
  durationSec: number;
  status: 'kept' | 'discarded';
  mode: 'reaper' | 'mock';
  note?: string;
}

export interface Project {
  id: string;
  title: string;
  artist: string;
  source: ProjectSource;
  status: ProjectStatus;
  songsterrUrl?: string;
  songsterrSongId?: number;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  audioPath?: string | null;
  audioDurationSec: number;
  bpm: number;
  key?: string;
  timeSignature: { numerator: number; denominator: number };
  totalBars: number;
  trackCount: number;
  selectedTrackIndex: number;
  trim: TrimRange;
  countInBeats: number;
  takes: TakeRecord[];
  createdAt: string;
  updatedAt: string;
  lastRecordedAt?: string;
  hasMissingAudio?: boolean;
  // v2.0 fields (all optional for seamless migration of existing stores)
  syncOffsetMs?: number;
  playbackRate?: number;
  preRollBars?: PreRollBars;
  barNotes?: BarNote[];
  selectedFxPresetId?: string | null;
  tuningLabel?: string;
  waveformPeaks?: number[];
  // Custom avatar & built-in icon preset fields
  /** Relative filename stored inside <userData>/covers/ */
  coverFile?: string | null;
  /** Hydrated base64 data URL returned by main process for safe CSP rendering */
  coverImage?: string | null;
  /** One of 20 built-in icon preset IDs from shared/covers.ts */
  coverIcon?: string | null;
  /** One of the curated gradient color IDs from shared/covers.ts */
  coverColor?: string | null;
}

export interface ProjectWithTab extends Project {
  tab: TabDocument;
}

export interface InputTrackConfig {
  id: string;
  name: string;
  /** 1-based audio interface channel number (default 2 = Input 2 mono) */
  inputChannel: number;
  isStereo: boolean;
  arm: boolean;
  monitor: boolean;
  color: string;
}

export interface HotkeyConfig {
  localStop: string;
  localRestart: string;
  localDone: string;
  globalStop: string;
  globalRestart: string;
  globalDone: string;
  enableGlobal: boolean;
}

export interface AppSettings {
  reaperPath: string;
  reaperHost: string;
  reaperPort: number;
  reaperMode: ReaperMode;
  autoLaunchReaper: boolean;
  inputTracks: InputTrackConfig[];
  defaultCountInBeats: number;
  metronomeEnabled: boolean;
  mockSynthBacking: boolean;
  tabTheme: TabTheme;
  hotkeys: HotkeyConfig;
  ytDlpCustomPath: string;
  autoDownloadAudio: boolean;
  // v2.0 fields
  fxPresets?: FxPreset[];
  tunerDeviceId?: string;
}

export type ReaperConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'http_only'
  | 'connected_lua'
  | 'mock';

export interface ReaperTelemetry {
  connectionState: ReaperConnectionState;
  isMock: boolean;
  playState: 0 | 1 | 2 | 5; // 0=stop, 1=play, 2=pause, 5=record
  playPositionSec: number;
  cursorPositionSec: number;
  guitarPeakDb: number;
  trackCount: number;
  armedCount: number;
  bridgeVersion?: string;
  reaperVersion?: string;
  lastError?: string;
  sessionReady: boolean;
  activeTrimStartSec: number;
  activeTrimEndSec: number;
  mockDeletedTakesCount?: number;
  mockRecordedItemsCount?: number;
  playrate?: number;
  repeatEnabled?: boolean;
  isPreRoll?: boolean;
  activeFxPresetId?: string | null;
  updatedAt: number;
}

export interface YtDlpStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
  source: 'bundled' | 'system' | 'custom' | 'missing';
  ffmpegInstalled: boolean;
  ffmpegPath: string | null;
}

export interface DownloadProgress {
  taskId: string;
  projectId?: string;
  phase: 'idle' | 'downloading' | 'converting' | 'done' | 'error' | 'cancelled';
  percent: number;
  speed?: string;
  message: string;
  outputPath?: string;
  error?: string;
}

export interface CacheStats {
  totalBytes: number;
  fileCount: number;
  cacheDir: string;
}

export type SongsterrErrorCode =
  | 'INVALID_URL'
  | 'OFFLINE'
  | 'NETWORK_ERROR'
  | 'NOT_FOUND'
  | 'API_CHANGED'
  | 'NO_YOUTUBE';

export interface SongsterrImportResult {
  ok: boolean;
  errorCode?: SongsterrErrorCode;
  errorMessage?: string;
  songId?: number;
  title?: string;
  artist?: string;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  tab?: TabDocument;
  warning?: string;
}

export interface CreateLocalProjectPayload {
  title: string;
  artist: string;
  tabFilePath?: string;
  audioFilePath?: string;
  bpm?: number;
}

export interface CreateSongsterrProjectPayload {
  songsterrUrl: string;
  overrideYoutubeUrl?: string;
  overrideAudioPath?: string;
  downloadAudio?: boolean;
  selectedTrackIndex?: number;
}

export interface HotkeyEvent {
  action: 'stop' | 'restart' | 'done';
  source: 'global';
  combo: string;
}

export interface LuaInstallResult {
  ok: boolean;
  installedPath?: string;
  sourcePath?: string;
  message: string;
}

export interface CoverFlowAPI {
  // Projects & History
  listProjects: () => Promise<Project[]>;
  getProject: (id: string) => Promise<ProjectWithTab | null>;
  createDemoProject: () => Promise<ProjectWithTab>;
  createSongsterrProject: (payload: CreateSongsterrProjectPayload) => Promise<{
    ok: boolean;
    project?: ProjectWithTab;
    importResult?: SongsterrImportResult;
    error?: string;
  }>;
  createLocalProject: (payload: CreateLocalProjectPayload) => Promise<{
    ok: boolean;
    project?: ProjectWithTab;
    error?: string;
  }>;
  updateProject: (id: string, patch: Partial<Project>) => Promise<Project | null>;
  deleteProject: (id: string) => Promise<boolean>;
  uploadProjectCover: (projectId: string) => Promise<{
    ok: boolean;
    cancelled?: boolean;
    project?: Project | null;
    error?: string;
  }>;
  clearProjectCover: (projectId: string) => Promise<{
    ok: boolean;
    project?: Project | null;
  }>;
  addTake: (projectId: string, take: Omit<TakeRecord, 'id' | 'number'>) => Promise<Project | null>;
  fetchSongsterrPreview: (url: string) => Promise<SongsterrImportResult>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<{ settings: AppSettings; hotkeyWarnings: string[] }>;
  resetHotkeys: () => Promise<HotkeyConfig>;

  // File dialogs
  pickTabFile: () => Promise<string | null>;
  pickAudioFile: () => Promise<string | null>;
  pickReaperExe: () => Promise<string | null>;
  pickRfxChainFile: () => Promise<string | null>;
  revealPath: (targetPath: string) => Promise<boolean>;

  // yt-dlp & Audio Cache
  checkYtDlp: () => Promise<YtDlpStatus>;
  downloadYtDlp: () => Promise<{ ok: boolean; status: YtDlpStatus; error?: string }>;
  downloadProjectAudio: (projectId: string, youtubeUrl: string) => Promise<{ ok: boolean; audioPath?: string; error?: string }>;
  cancelDownload: (taskId: string) => Promise<void>;
  getCacheStats: () => Promise<CacheStats>;
  clearAudioCache: () => Promise<{ ok: boolean; deletedFiles: number; freedBytes: number }>;

  // REAPER Bridge
  getReaperTelemetry: () => Promise<ReaperTelemetry>;
  testReaperConnection: () => Promise<ReaperTelemetry>;
  launchReaper: () => Promise<{ ok: boolean; message: string }>;
  installLuaBridge: () => Promise<LuaInstallResult>;
  prepareSession: (projectId: string) => Promise<{ ok: boolean; mode: 'reaper' | 'mock'; message: string; telemetry: ReaperTelemetry }>;
  setTimeSelection: (startSec: number, endSec: number, moveCursor?: boolean) => Promise<{ ok: boolean }>;
  startPractice: (startSec: number, endSec: number, loop?: boolean) => Promise<{ ok: boolean }>;
  startRecording: (startSec: number, endSec: number, preRollBars?: PreRollBars, barDurationSec?: number) => Promise<{ ok: boolean }>;
  setPlayrate: (rate: number, preservePitch?: boolean) => Promise<{ ok: boolean; playrate: number }>;
  applyFxChain: (preset: FxPreset | null) => Promise<{ ok: boolean; message?: string }>;
  scanFxChains: () => Promise<FxPreset[]>;
  getAudioWaveform: (projectId: string, bins?: number) => Promise<{ peaks: number[]; isReal: boolean }>;
  stopTransport: () => Promise<{ ok: boolean }>;
  restartTake: (startSec: number) => Promise<{ ok: boolean; deletedItems: number }>;
  markTakeDone: (takeName: string) => Promise<{ ok: boolean; keptItems: number }>;
  seekPosition: (sec: number) => Promise<{ ok: boolean }>;
  updateInputTracks: (tracks: InputTrackConfig[]) => Promise<{ ok: boolean }>;

  // Events
  onReaperTelemetry: (cb: (telemetry: ReaperTelemetry) => void) => () => void;
  onDownloadProgress: (cb: (progress: DownloadProgress) => void) => () => void;
  onGlobalHotkey: (cb: (evt: HotkeyEvent) => void) => () => void;
  onWindowStateChange: (cb: (msg: string) => void) => () => void;
}

declare global {
  interface Window {
    coverflow: CoverFlowAPI;
  }
}
