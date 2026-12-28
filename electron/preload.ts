import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  CoverFlowAPI,
  CreateLocalProjectPayload,
  CreateSongsterrProjectPayload,
  DownloadProgress,
  FxPreset,
  HotkeyEvent,
  InputTrackConfig,
  PreRollBars,
  Project,
  ReaperTelemetry,
  TakeRecord,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_evt: Electron.IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: CoverFlowAPI = {
  // Projects & History
  listProjects: () => ipcRenderer.invoke('projects:list'),
  getProject: (id: string) => ipcRenderer.invoke('projects:get', id),
  createDemoProject: () => ipcRenderer.invoke('projects:createDemo'),
  createSongsterrProject: (payload: CreateSongsterrProjectPayload) =>
    ipcRenderer.invoke('projects:createSongsterr', payload),
  createLocalProject: (payload: CreateLocalProjectPayload) =>
    ipcRenderer.invoke('projects:createLocal', payload),
  updateProject: (id: string, patch: Partial<Project>) =>
    ipcRenderer.invoke('projects:update', id, patch),
  deleteProject: (id: string) => ipcRenderer.invoke('projects:delete', id),
  uploadProjectCover: (projectId: string) => ipcRenderer.invoke('projects:uploadCover', projectId),
  clearProjectCover: (projectId: string) => ipcRenderer.invoke('projects:clearCover', projectId),
  addTake: (projectId: string, take: Omit<TakeRecord, 'id' | 'number'>) =>
    ipcRenderer.invoke('projects:addTake', projectId, take),
  fetchSongsterrPreview: (url: string) => ipcRenderer.invoke('songsterr:preview', url),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  resetHotkeys: () => ipcRenderer.invoke('settings:resetHotkeys'),

  // Dialogs
  pickTabFile: () => ipcRenderer.invoke('dialog:pickTab'),
  pickAudioFile: () => ipcRenderer.invoke('dialog:pickAudio'),
  pickReaperExe: () => ipcRenderer.invoke('dialog:pickReaperExe'),
  pickRfxChainFile: () => ipcRenderer.invoke('dialog:pickRfxChain'),
  revealPath: (targetPath: string) => ipcRenderer.invoke('shell:reveal', targetPath),

  // yt-dlp & Audio Cache
  checkYtDlp: () => ipcRenderer.invoke('ytdlp:check'),
  downloadYtDlp: () => ipcRenderer.invoke('ytdlp:download'),
  downloadProjectAudio: (projectId: string, youtubeUrl: string) =>
    ipcRenderer.invoke('ytdlp:downloadAudio', projectId, youtubeUrl),
  cancelDownload: (taskId: string) => ipcRenderer.invoke('ytdlp:cancel', taskId),
  getCacheStats: () => ipcRenderer.invoke('cache:stats'),
  clearAudioCache: () => ipcRenderer.invoke('cache:clear'),

  // REAPER Bridge
  getReaperTelemetry: () => ipcRenderer.invoke('reaper:telemetry'),
  testReaperConnection: () => ipcRenderer.invoke('reaper:test'),
  launchReaper: () => ipcRenderer.invoke('reaper:launch'),
  installLuaBridge: () => ipcRenderer.invoke('reaper:installLua'),
  prepareSession: (projectId: string) => ipcRenderer.invoke('reaper:prepareSession', projectId),
  setTimeSelection: (startSec: number, endSec: number, moveCursor?: boolean) =>
    ipcRenderer.invoke('reaper:setTimeSelection', startSec, endSec, moveCursor),
  startPractice: (startSec: number, endSec: number, loop?: boolean) =>
    ipcRenderer.invoke('reaper:startPractice', startSec, endSec, loop),
  startRecording: (startSec: number, endSec: number, preRollBars?: PreRollBars, barDurationSec?: number) =>
    ipcRenderer.invoke('reaper:startRecording', startSec, endSec, preRollBars, barDurationSec),
  setPlayrate: (rate: number, preservePitch?: boolean) =>
    ipcRenderer.invoke('reaper:setPlayrate', rate, preservePitch),
  applyFxChain: (preset: FxPreset | null) =>
    ipcRenderer.invoke('reaper:applyFxChain', preset),
  scanFxChains: () => ipcRenderer.invoke('fx:scanChains'),
  getAudioWaveform: (projectId: string, bins?: number) =>
    ipcRenderer.invoke('waveform:get', projectId, bins),
  stopTransport: () => ipcRenderer.invoke('reaper:stop'),
  restartTake: (startSec: number) => ipcRenderer.invoke('reaper:restartTake', startSec),
  markTakeDone: (takeName: string) => ipcRenderer.invoke('reaper:markTakeDone', takeName),
  seekPosition: (sec: number) => ipcRenderer.invoke('reaper:seek', sec),
  updateInputTracks: (tracks: InputTrackConfig[]) =>
    ipcRenderer.invoke('reaper:updateInputTracks', tracks),

  // Events
  onReaperTelemetry: (cb: (t: ReaperTelemetry) => void) => subscribe<ReaperTelemetry>('reaper:telemetry-event', cb),
  onDownloadProgress: (cb: (p: DownloadProgress) => void) => subscribe<DownloadProgress>('ytdlp:progress-event', cb),
  onGlobalHotkey: (cb: (evt: HotkeyEvent) => void) => subscribe<HotkeyEvent>('hotkey:global-event', cb),
  onWindowStateChange: (cb: (msg: string) => void) => subscribe<string>('app:notice', cb),
};

contextBridge.exposeInMainWorld('coverflow', api);
