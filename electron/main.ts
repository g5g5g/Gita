import { app, BrowserWindow, dialog, globalShortcut, ipcMain, nativeImage, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { CoverFlowStore, DEFAULT_HOTKEYS } from './services/store';
import { importFromSongsterr } from './services/songsterr';
import { AudioDownloaderService } from './services/audioDownloader';
import { ReaperBridge } from './services/reaperBridge';
import { loadLocalTabFile } from './services/tabImporter';
import { WaveformService } from './services/waveform';
import { scanReaperFxChains } from './services/fxScanner';
import { createMidnightDriveDemoTab } from '../shared/demoTabs';
import { createBlankAudioOnlyTab } from '../shared/tabParsers';
import { buildMeasureTimings, buildSyntheticWaveform, trimRangeToSeconds } from '../shared/sync';
import type {
  AppSettings,
  CreateLocalProjectPayload,
  CreateSongsterrProjectPayload,
  FxPreset,
  HotkeyConfig,
  InputTrackConfig,
  PreRollBars,
  Project,
  TakeRecord,
} from '../shared/types';

let mainWindow: BrowserWindow | null = null;
let store: CoverFlowStore;
let downloader: AudioDownloaderService;
let reaper: ReaperBridge;
let waveformService: WaveformService;

function resolveLuaScriptPath(): string {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'scripts', 'coverflow_bridge.lua'),
    path.resolve(process.cwd(), 'scripts', 'coverflow_bridge.lua'),
    path.join(process.resourcesPath ?? '', 'scripts', 'coverflow_bridge.lua'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function registerGlobalShortcuts(hotkeys: HotkeyConfig): string[] {
  globalShortcut.unregisterAll();
  if (!hotkeys.enableGlobal) return [];

  const warnings: string[] = [];
  const bindings: { action: 'stop' | 'restart' | 'done'; combo: string }[] = [
    { action: 'stop', combo: hotkeys.globalStop },
    { action: 'restart', combo: hotkeys.globalRestart },
    { action: 'done', combo: hotkeys.globalDone },
  ];

  const seen = new Set<string>();
  for (const b of bindings) {
    const accel = (b.combo ?? '').trim();
    if (!accel) continue;
    const norm = accel.toLowerCase();
    if (seen.has(norm)) {
      warnings.push(`Дубликат глобальной клавиши ${accel} — второе назначение пропущено.`);
      continue;
    }
    seen.add(norm);
    try {
      const ok = globalShortcut.register(accel, () => {
        sendToRenderer('hotkey:global-event', {
          action: b.action,
          source: 'global',
          combo: accel,
        });
      });
      if (!ok) {
        warnings.push(`Глобальная клавиша ${accel} занята другим приложением.`);
      }
    } catch {
      warnings.push(`Недопустимая комбинация глобальной клавиши: ${accel}.`);
    }
  }
  return warnings;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0D1016',
    title: 'Gita — Studio',
    icon: path.resolve(__dirname, '..', '..', 'assets', 'coverflow.ico'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.resolve(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  // Projects
  ipcMain.handle('projects:list', () => store.listProjects());
  ipcMain.handle('projects:get', (_e, id: string) => store.getProject(id));
  ipcMain.handle('projects:createDemo', () => {
    const tab = createMidnightDriveDemoTab();
    return store.createProject({
      title: `${tab.title}`,
      artist: tab.artist,
      source: 'demo',
      tab,
    });
  });

  ipcMain.handle('songsterr:preview', (_e, url: string) => importFromSongsterr(url));

  ipcMain.handle('projects:createSongsterr', async (_e, payload: CreateSongsterrProjectPayload) => {
    const importResult = await importFromSongsterr(payload.songsterrUrl);
    if (!importResult.ok || !importResult.tab) {
      return {
        ok: false,
        importResult,
        error: importResult.errorMessage ?? 'Не удалось импортировать песню с Songsterr.',
      };
    }

    const ytUrl = payload.overrideYoutubeUrl?.trim() || importResult.youtubeUrl;
    let audioPath: string | null = payload.overrideAudioPath?.trim() || null;

    const project = store.createProject({
      title: importResult.title ?? importResult.tab.title,
      artist: importResult.artist ?? importResult.tab.artist,
      source: 'songsterr',
      tab: importResult.tab,
      songsterrUrl: payload.songsterrUrl.trim(),
      songsterrSongId: importResult.songId,
      youtubeUrl: ytUrl,
      youtubeVideoId: importResult.youtubeVideoId,
      audioPath,
      selectedTrackIndex: payload.selectedTrackIndex,
    });

    if (!audioPath && ytUrl && payload.downloadAudio !== false) {
      const settings = store.getSettings();
      const dl = await downloader.downloadAudio({
        projectId: project.id,
        youtubeUrl: ytUrl,
        customYtDlpPath: settings.ytDlpCustomPath,
        onProgress: (p) => sendToRenderer('ytdlp:progress-event', p),
      });
      if (dl.ok && dl.audioPath) {
        audioPath = dl.audioPath;
        store.updateProject(project.id, { audioPath, hasMissingAudio: false });
        project.audioPath = audioPath;
        project.hasMissingAudio = false;
      } else {
        importResult.warning = dl.error || importResult.warning;
      }
    }

    return { ok: true, project, importResult };
  });

  ipcMain.handle('projects:createLocal', (_e, payload: CreateLocalProjectPayload) => {
    try {
      const hasTab = Boolean(payload.tabFilePath && payload.tabFilePath.trim());
      const hasAudio = Boolean(payload.audioFilePath && payload.audioFilePath.trim());
      if (!hasTab && !hasAudio) {
        return { ok: false, error: 'Выберите хотя бы один файл: табулатуру или аудиодорожку.' };
      }

      if (hasAudio && !fs.existsSync(payload.audioFilePath!)) {
        return { ok: false, error: `Аудиофайл не найден: ${payload.audioFilePath}` };
      }

      const fallbackTitle =
        payload.title.trim() ||
        (hasTab
          ? path.basename(payload.tabFilePath!, path.extname(payload.tabFilePath!))
          : path.basename(payload.audioFilePath!, path.extname(payload.audioFilePath!)));

      const tab = hasTab
        ? loadLocalTabFile(payload.tabFilePath!)
        : createBlankAudioOnlyTab(fallbackTitle, payload.artist.trim() || 'Оффлайн-проект', 180, payload.bpm || 120);

      if (payload.bpm && payload.bpm >= 30 && payload.bpm <= 300 && !hasTab) {
        tab.bpm = payload.bpm;
      }

      const project = store.createProject({
        title: payload.title.trim() || tab.title || fallbackTitle,
        artist: payload.artist.trim() || tab.artist || 'Локальный проект',
        source: 'local',
        tab,
        audioPath: hasAudio ? payload.audioFilePath! : null,
      });

      return { ok: true, project };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Ошибка импорта локальных файлов.',
      };
    }
  });

  ipcMain.handle('projects:update', (_e, id: string, patch: Partial<Project>) => store.updateProject(id, patch));
  ipcMain.handle('projects:delete', (_e, id: string) => store.deleteProject(id));
  ipcMain.handle('projects:uploadCover', async (_e, projectId: string) => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Выбрать аватарку / обложку проекта',
      properties: ['openFile'],
      filters: [
        { name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] },
      ],
    };
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || !res.filePaths[0]) {
      return { ok: false, cancelled: true };
    }
    const filePath = res.filePaths[0];
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 12 * 1024 * 1024) {
        return { ok: false, error: 'Файл слишком большой (максимум 12 МБ).' };
      }
      const extRaw = path.extname(filePath).toLowerCase();
      // Preserve animated GIFs directly if compact
      if (extRaw === '.gif' && stat.size <= 5 * 1024 * 1024) {
        const rawBuf = fs.readFileSync(filePath);
        const updated = store.saveProjectCoverBuffer(projectId, rawBuf, '.gif');
        return updated ? { ok: true, project: updated } : { ok: false, error: 'Проект не найден.' };
      }
      const img = nativeImage.createFromPath(filePath);
      if (!img.isEmpty()) {
        const size = img.getSize();
        const maxSide = 360;
        const resized =
          Math.max(size.width, size.height) > maxSide
            ? size.width >= size.height
              ? img.resize({ width: maxSide, quality: 'good' })
              : img.resize({ height: maxSide, quality: 'good' })
            : img;
        const saveAsPng = extRaw === '.png';
        const outBuf = saveAsPng ? resized.toPNG() : resized.toJPEG(88);
        const updated = store.saveProjectCoverBuffer(projectId, outBuf, saveAsPng ? '.png' : '.jpg');
        return updated ? { ok: true, project: updated } : { ok: false, error: 'Проект не найден.' };
      }
      // Fallback copy for webp if nativeImage couldn't decode directly
      const allowedExt = (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(extRaw) ? extRaw : '.jpg')
        .replace('.jpeg', '.jpg') as '.png' | '.jpg' | '.webp' | '.gif' | '.bmp';
      const rawBuf = fs.readFileSync(filePath);
      const updated = store.saveProjectCoverBuffer(projectId, rawBuf, allowedExt);
      return updated ? { ok: true, project: updated } : { ok: false, error: 'Проект не найден.' };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Не удалось загрузить изображение.',
      };
    }
  });
  ipcMain.handle('projects:clearCover', (_e, projectId: string) => {
    const updated = store.clearProjectCover(projectId);
    return { ok: Boolean(updated), project: updated };
  });
  ipcMain.handle('projects:addTake', (_e, projectId: string, take: Omit<TakeRecord, 'id' | 'number'>) =>
    store.addTake(projectId, take)
  );

  // Settings
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const settings = store.updateSettings(patch);
    const hotkeyWarnings = registerGlobalShortcuts(settings.hotkeys);
    return { settings, hotkeyWarnings };
  });
  ipcMain.handle('settings:resetHotkeys', () => {
    const settings = store.updateSettings({ hotkeys: { ...DEFAULT_HOTKEYS } });
    registerGlobalShortcuts(settings.hotkeys);
    return settings.hotkeys;
  });

  // File dialogs
  ipcMain.handle('dialog:pickTab', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Выбрать файл табулатуры',
      properties: ['openFile'],
      filters: [
        {
          name: 'Табулатуры',
          extensions: ['gp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp7', 'gp8', 'musicxml', 'mxml', 'xml', 'txt', 'tab', 'json', 'atex'],
        },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    };
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pickAudio', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Выбрать аудиофайл минуса',
      properties: ['openFile'],
      filters: [
        { name: 'Аудиофайлы', extensions: ['wav', 'mp3', 'm4a', 'flac', 'ogg', 'aac', 'webm'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    };
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pickReaperExe', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Указать исполняемый файл REAPER',
      properties: ['openFile'],
      filters:
        process.platform === 'win32'
          ? [{ name: 'REAPER Executable', extensions: ['exe'] }]
          : [{ name: 'All Files', extensions: ['*'] }],
    };
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pickRfxChain', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Выбрать FX-цепочку REAPER (.RfxChain)',
      properties: ['openFile'],
      filters: [
        { name: 'REAPER FX Chain', extensions: ['RfxChain', 'rfxchain'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    };
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('fx:scanChains', () => scanReaperFxChains());

  ipcMain.handle('waveform:get', async (_e, projectId: string, bins = 260) => {
    const proj = store.getProject(projectId);
    if (!proj) return { peaks: [], isReal: false };
    if (proj.audioPath && fs.existsSync(proj.audioPath)) {
      const ytStatus = await downloader.checkYtDlp(store.getSettings().ytDlpCustomPath);
      const res = await waveformService.getWaveformPeaks(proj.audioPath, bins, ytStatus.ffmpegPath);
      if (res.isReal && res.peaks.length >= 24) {
        if (!proj.waveformPeaks || proj.waveformPeaks.length < 24) {
          const compact: number[] = [];
          const target = 96;
          for (let i = 0; i < target; i++) {
            const idx = Math.min(res.peaks.length - 1, Math.floor((i / target) * res.peaks.length));
            compact.push(res.peaks[idx]);
          }
          store.updateProject(projectId, { waveformPeaks: compact });
        }
        return res;
      }
    }
    const fallback =
      proj.tab.waveform && proj.tab.waveform.length >= 24
        ? proj.tab.waveform
        : buildSyntheticWaveform(`${proj.artist}-${proj.title}`, bins);
    return { peaks: fallback, isReal: false };
  });

  ipcMain.handle('shell:reveal', (_e, targetPath: string) => {
    if (!targetPath || !fs.existsSync(targetPath)) return false;
    shell.showItemInFolder(targetPath);
    return true;
  });

  // yt-dlp & Audio Cache
  ipcMain.handle('ytdlp:check', () => downloader.checkYtDlp(store.getSettings().ytDlpCustomPath));
  ipcMain.handle('ytdlp:download', () =>
    downloader.downloadYtDlp((p) => sendToRenderer('ytdlp:progress-event', p))
  );
  ipcMain.handle('ytdlp:downloadAudio', async (_e, projectId: string, youtubeUrl: string) => {
    const res = await downloader.downloadAudio({
      projectId,
      youtubeUrl,
      customYtDlpPath: store.getSettings().ytDlpCustomPath,
      onProgress: (p) => sendToRenderer('ytdlp:progress-event', p),
    });
    if (res.ok && res.audioPath) {
      store.updateProject(projectId, { audioPath: res.audioPath, hasMissingAudio: false, youtubeUrl });
    }
    return res;
  });
  ipcMain.handle('ytdlp:cancel', (_e, taskId: string) => downloader.cancelDownload(taskId));
  ipcMain.handle('cache:stats', () => downloader.getCacheStats());
  ipcMain.handle('cache:clear', () => {
    const res = downloader.clearAudioCache();
    if (res.ok) {
      store.markCacheCleared(downloader.getCacheDir());
    }
    return res;
  });

  // REAPER Bridge
  ipcMain.handle('reaper:telemetry', () => reaper.getTelemetry());
  ipcMain.handle('reaper:test', () => reaper.testConnection());
  ipcMain.handle('reaper:launch', () => reaper.launchReaper());
  ipcMain.handle('reaper:installLua', () => reaper.installLuaBridge());
  ipcMain.handle('reaper:prepareSession', async (_e, projectId: string) => {
    const proj = store.getProject(projectId);
    if (!proj) {
      return {
        ok: false,
        mode: 'mock' as const,
        message: 'Проект не найден.',
        telemetry: reaper.getTelemetry(),
      };
    }
    const timings = buildMeasureTimings(proj.tab);
    const bounds = trimRangeToSeconds(timings, proj.trim);
    const res = await reaper.prepareSession({
      bpm: proj.bpm,
      audioPath: proj.audioPath && fs.existsSync(proj.audioPath) ? proj.audioPath : null,
      startSec: bounds.startSec,
      endSec: bounds.endSec,
      durationSec: proj.audioDurationSec,
    });
    sendToRenderer('reaper:telemetry-event', res.telemetry);
    return res;
  });
  ipcMain.handle('reaper:setTimeSelection', (_e, startSec: number, endSec: number, moveCursor = true) =>
    reaper.setTimeSelection(startSec, endSec, moveCursor)
  );
  ipcMain.handle('reaper:startPractice', (_e, startSec: number, endSec: number, loop = true) =>
    reaper.startPractice(startSec, endSec, loop)
  );
  ipcMain.handle(
    'reaper:startRecording',
    (_e, startSec: number, endSec: number, preRollBars: PreRollBars = 0, barDurationSec = 2) =>
      reaper.startRecording(startSec, endSec, preRollBars, barDurationSec)
  );
  ipcMain.handle('reaper:setPlayrate', (_e, rate: number, preservePitch = true) =>
    reaper.setPlayrate(rate, preservePitch)
  );
  ipcMain.handle('reaper:applyFxChain', (_e, preset: FxPreset | null) =>
    reaper.applyFxChain(preset)
  );
  ipcMain.handle('reaper:stop', () => reaper.stopTransport());
  ipcMain.handle('reaper:restartTake', (_e, startSec: number) => reaper.restartTake(startSec));
  ipcMain.handle('reaper:markTakeDone', (_e, takeName: string) => reaper.markTakeDone(takeName));
  ipcMain.handle('reaper:seek', (_e, sec: number) => reaper.seekPosition(sec));
  ipcMain.handle('reaper:updateInputTracks', (_e, tracks: InputTrackConfig[]) =>
    reaper.updateInputTracks(tracks)
  );
}

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData');
  // Preserve existing projects/settings if upgrading from previous "coverflow" userData directory
  const legacyUserDataDir = path.join(path.dirname(userDataDir), 'coverflow');
  const currentStoreFile = path.join(userDataDir, 'coverflow-store.json');
  const legacyStoreFile = path.join(legacyUserDataDir, 'coverflow-store.json');
  if (
    legacyUserDataDir !== userDataDir &&
    !fs.existsSync(currentStoreFile) &&
    fs.existsSync(legacyStoreFile)
  ) {
    try {
      fs.mkdirSync(userDataDir, { recursive: true });
      fs.cpSync(legacyUserDataDir, userDataDir, { recursive: true, force: false });
      console.log('[Gita] Migrated user data from legacy coverflow directory.');
    } catch (err) {
      console.warn('[Gita] Failed to migrate legacy user data:', err);
    }
  }
  store = new CoverFlowStore(userDataDir);
  downloader = new AudioDownloaderService(userDataDir);
  waveformService = new WaveformService(userDataDir);
  reaper = new ReaperBridge(() => store.getSettings(), resolveLuaScriptPath());

  registerIpcHandlers();
  createWindow();

  reaper.start((telemetry) => {
    sendToRenderer('reaper:telemetry-event', telemetry);
  });

  const warnings = registerGlobalShortcuts(store.getSettings().hotkeys);
  if (warnings.length > 0) {
    console.warn('[Gita] Hotkey warnings:', warnings);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  reaper?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
