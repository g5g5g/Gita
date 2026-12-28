import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import type {
  AppSettings,
  FxPreset,
  InputTrackConfig,
  LuaInstallResult,
  PreRollBars,
  ReaperTelemetry,
} from '../../shared/types';

interface LuaAck {
  ok: boolean;
  id?: string;
  error?: string;
  deletedItems?: number;
  keptItems?: number;
  reaperVersion?: string;
  bridgeVersion?: string;
  trackCount?: number;
}

interface MockTakeItem {
  id: string;
  startSec: number;
  endSec: number;
  name?: string;
}

/**
 * Pure in-memory REAPER simulator so CoverFlow's full recording workflow
 * (playhead cursor sync, trim bounds, count-in, atomic failed-take deletion,
 * input meter, history) works out-of-the-box with zero DAW setup.
 */
export class MockReaperSimulator {
  public playState: 0 | 1 | 2 | 5 = 0;
  public playPositionSec = 0;
  public cursorPositionSec = 0;
  public activeTrimStartSec = 0;
  public activeTrimEndSec = 48;
  public trackCount = 2;
  public armedCount = 1;
  public deletedTakesCount = 0;
  public keptItems: MockTakeItem[] = [];
  public playrate = 1;
  public repeatEnabled = false;
  public activeFxPresetId: string | null = null;
  private autoPunchStartSec: number | null = null;
  private isPreRollActive = false;
  private activeRecordingItem: MockTakeItem | null = null;
  private lastTickMs = Date.now();
  private backingDurationSec = 48;

  public tick(nowMs = Date.now()): ReaperTelemetry {
    const dt = Math.max(0, Math.min(0.25, (nowMs - this.lastTickMs) / 1000)) * this.playrate;
    this.lastTickMs = nowMs;

    if (this.playState === 1 || this.playState === 5) {
      this.playPositionSec += dt;

      // Simulate musical pre-roll auto-punch seamlessly in Mock mode
      if (this.playState === 1 && this.autoPunchStartSec !== null && this.playPositionSec >= this.autoPunchStartSec) {
        this.isPreRollActive = false;
        this.autoPunchStartSec = null;
        this.playState = 5;
        this.activeRecordingItem = {
          id: `mock-take-${crypto.randomBytes(3).toString('hex')}`,
          startSec: this.playPositionSec,
          endSec: this.playPositionSec,
        };
      }

      if (this.activeRecordingItem) {
        this.activeRecordingItem.endSec = this.playPositionSec;
      }

      const limit = Math.max(this.activeTrimEndSec, this.activeTrimStartSec + 1);
      if (this.playPositionSec >= limit) {
        if (this.playState === 1 && this.repeatEnabled) {
          // Practice loop: wrap straight back to trim start without creating takes
          this.playPositionSec = this.activeTrimStartSec;
          this.cursorPositionSec = this.activeTrimStartSec;
        } else {
          this.playPositionSec = limit;
          this.playState = 0;
          this.isPreRollActive = false;
          this.autoPunchStartSec = null;
          this.cursorPositionSec = this.activeTrimStartSec;
          if (this.activeRecordingItem) {
            this.keptItems.push(this.activeRecordingItem);
            this.activeRecordingItem = null;
          }
        }
      }
    }

    // Realistic gentle DI guitar level meter in Mock Mode
    let peakDb = -54;
    if (this.playState === 5) {
      const wave = Math.abs(Math.sin(nowMs / 170) * 0.6 + Math.sin(nowMs / 63) * 0.4);
      peakDb = -26 + wave * 19; // roughly -26 dB to -7 dB
    } else if (this.playState === 1) {
      peakDb = -38 + Math.abs(Math.sin(nowMs / 240)) * 12;
    } else if (this.armedCount > 0) {
      peakDb = -50 + Math.abs(Math.sin(nowMs / 500)) * 4;
    }

    return {
      connectionState: 'mock',
      isMock: true,
      playState: this.playState,
      playPositionSec: Number(this.playPositionSec.toFixed(3)),
      cursorPositionSec: Number(this.cursorPositionSec.toFixed(3)),
      guitarPeakDb: Number(peakDb.toFixed(1)),
      trackCount: this.trackCount,
      armedCount: this.armedCount,
      bridgeVersion: 'mock-2.0',
      reaperVersion: 'Mock REAPER Studio',
      sessionReady: true,
      activeTrimStartSec: this.activeTrimStartSec,
      activeTrimEndSec: this.activeTrimEndSec,
      mockDeletedTakesCount: this.deletedTakesCount,
      mockRecordedItemsCount: this.keptItems.length + (this.activeRecordingItem ? 1 : 0),
      playrate: this.playrate,
      repeatEnabled: this.repeatEnabled,
      isPreRoll: this.isPreRollActive,
      activeFxPresetId: this.activeFxPresetId,
      updatedAt: nowMs,
    };
  }

  public setupSession(params: {
    startSec: number;
    endSec: number;
    durationSec: number;
    inputTracks: InputTrackConfig[];
  }): void {
    this.backingDurationSec = Math.max(4, params.durationSec || 48);
    this.activeTrimStartSec = Math.max(0, params.startSec);
    this.activeTrimEndSec = params.endSec > params.startSec ? params.endSec : this.backingDurationSec;
    this.cursorPositionSec = this.activeTrimStartSec;
    this.playPositionSec = this.activeTrimStartSec;
    this.playState = 0;
    this.trackCount = 1 + Math.max(1, params.inputTracks.length);
    this.armedCount = params.inputTracks.filter((t) => t.arm).length;
    this.activeRecordingItem = null;
    this.lastTickMs = Date.now();
  }

  public setTimeSelection(startSec: number, endSec: number, moveCursor = true): void {
    this.activeTrimStartSec = Math.max(0, startSec);
    this.activeTrimEndSec = endSec > startSec ? endSec : this.backingDurationSec;
    if (moveCursor) {
      this.cursorPositionSec = this.activeTrimStartSec;
      if (this.playState === 0) {
        this.playPositionSec = this.activeTrimStartSec;
      }
    }
  }

  public startPractice(startSec: number, endSec: number, loop = true): void {
    this.tick();
    this.activeTrimStartSec = Math.max(0, startSec);
    if (endSec > startSec) this.activeTrimEndSec = endSec;
    this.repeatEnabled = loop;
    this.autoPunchStartSec = null;
    this.isPreRollActive = false;
    this.activeRecordingItem = null;
    this.cursorPositionSec = this.activeTrimStartSec;
    this.playPositionSec = this.activeTrimStartSec;
    this.playState = 1;
    this.lastTickMs = Date.now();
  }

  public startRecord(startSec: number, endSec: number, preRollBars: PreRollBars = 0, barDurationSec = 2): void {
    this.tick();
    this.activeTrimStartSec = Math.max(0, startSec);
    if (endSec > startSec) this.activeTrimEndSec = endSec;
    this.repeatEnabled = false;

    const preRollOffset = preRollBars > 0 ? Math.min(this.activeTrimStartSec, preRollBars * Math.max(0.5, barDurationSec)) : 0;
    if (preRollBars > 0 && preRollOffset > 0.05) {
      this.autoPunchStartSec = this.activeTrimStartSec;
      this.isPreRollActive = true;
      this.cursorPositionSec = this.activeTrimStartSec - preRollOffset;
      this.playPositionSec = this.cursorPositionSec;
      this.playState = 1;
      this.activeRecordingItem = null;
    } else {
      this.autoPunchStartSec = null;
      this.isPreRollActive = false;
      this.cursorPositionSec = this.activeTrimStartSec;
      this.playPositionSec = this.activeTrimStartSec;
      this.playState = 5;
      this.activeRecordingItem = {
        id: `mock-take-${crypto.randomBytes(3).toString('hex')}`,
        startSec: this.activeTrimStartSec,
        endSec: this.activeTrimStartSec,
      };
    }
    this.lastTickMs = Date.now();
  }

  public setPlayrate(rate: number): number {
    this.tick();
    this.playrate = Math.max(0.5, Math.min(1.5, Number(rate) || 1));
    return this.playrate;
  }

  public setFxPreset(presetId: string | null): void {
    this.activeFxPresetId = presetId;
  }

  public stop(): void {
    this.tick();
    this.playState = 0;
    this.autoPunchStartSec = null;
    this.isPreRollActive = false;
    this.cursorPositionSec = this.playPositionSec;
  }

  public restartTake(startSec: number): { deletedItems: number } {
    this.playState = 0;
    this.autoPunchStartSec = null;
    this.isPreRollActive = false;
    let deleted = 0;
    if (this.activeRecordingItem) {
      this.activeRecordingItem = null;
      deleted = 1;
      this.deletedTakesCount += 1;
    } else if (this.keptItems.length > 0 && Math.abs(this.playPositionSec - this.activeTrimStartSec) > 0.25) {
      // Simulate deleting the most recent unfinished take at the current restart
      this.keptItems.pop();
      deleted = 1;
      this.deletedTakesCount += 1;
    }
    this.cursorPositionSec = Math.max(0, startSec);
    this.playPositionSec = this.cursorPositionSec;
    this.lastTickMs = Date.now();
    return { deletedItems: deleted };
  }

  public markTakeDone(takeName: string): { keptItems: number } {
    this.playState = 0;
    if (this.activeRecordingItem) {
      this.activeRecordingItem.name = takeName;
      this.keptItems.push(this.activeRecordingItem);
      this.activeRecordingItem = null;
      return { keptItems: 1 };
    }
    if (this.keptItems.length > 0) {
      this.keptItems[this.keptItems.length - 1].name = takeName;
      return { keptItems: 1 };
    }
    // Even if user hits Done quickly after preview, count the session cleanly
    return { keptItems: 0 };
  }

  public seek(sec: number): void {
    const clamped = Math.max(0, Math.min(this.backingDurationSec, sec));
    this.cursorPositionSec = clamped;
    this.playPositionSec = clamped;
    this.lastTickMs = Date.now();
  }

  public updateInputTracks(tracks: InputTrackConfig[]): void {
    this.trackCount = 1 + Math.max(1, tracks.length);
    this.armedCount = tracks.filter((t) => t.arm).length;
  }
}

const STARTUP_BEGIN = '-- BEGIN CoverFlow Bridge Autostart';
const STARTUP_END = '-- END CoverFlow Bridge Autostart';

export const COVERFLOW_STARTUP_BLOCK = [
  STARTUP_BEGIN,
  'local cf_bridge = reaper.GetResourcePath() .. "/Scripts/CoverFlow/coverflow_bridge.lua"',
  'if reaper.file_exists(cf_bridge) then',
  '  _G.COVERFLOW_SILENT = true',
  '  dofile(cf_bridge)',
  'end',
  STARTUP_END,
].join('\n');

/**
 * Safely create or update REAPER's native Scripts/__startup.lua with CoverFlow autostart,
 * preserving any unrelated user startup code.
 */
export function ensureCoverFlowStartupLua(scriptsDir: string): {
  startupPath: string;
  action: 'created' | 'updated' | 'already_present';
} {
  fs.mkdirSync(scriptsDir, { recursive: true });
  const startupPath = path.join(scriptsDir, '__startup.lua');

  if (!fs.existsSync(startupPath)) {
    fs.writeFileSync(startupPath, `${COVERFLOW_STARTUP_BLOCK}\n`, 'utf-8');
    return { startupPath, action: 'created' };
  }

  const existing = fs.readFileSync(startupPath, 'utf-8');
  const startIdx = existing.indexOf(STARTUP_BEGIN);
  const endIdx = existing.indexOf(STARTUP_END);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + STARTUP_END.length);
    const updated = `${before}${COVERFLOW_STARTUP_BLOCK}${after}`;
    if (updated === existing) {
      return { startupPath, action: 'already_present' };
    }
    fs.writeFileSync(startupPath, updated, 'utf-8');
    return { startupPath, action: 'updated' };
  }

  const separator = existing.length === 0 ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
  fs.writeFileSync(startupPath, `${existing}${separator}${COVERFLOW_STARTUP_BLOCK}\n`, 'utf-8');
  return { startupPath, action: 'updated' };
}

export class ReaperBridge {
  private getSettings: () => AppSettings;
  private readonly luaSourcePath: string;
  private readonly mock = new MockReaperSimulator();
  private useMock = true;
  private pollTimer: NodeJS.Timeout | null = null;
  private telemetryListener?: (t: ReaperTelemetry) => void;
  private lastTelemetry: ReaperTelemetry;
  private lastLuaHeartbeatSeen = '';
  private lastLuaHeartbeatMs = 0;
  private activeTrimStartSec = 0;
  private activeTrimEndSec = 48;
  private commandQueue: Promise<unknown> = Promise.resolve();

  constructor(getSettings: () => AppSettings, luaSourcePath: string) {
    this.getSettings = getSettings;
    this.luaSourcePath = luaSourcePath;
    this.lastTelemetry = this.mock.tick();
  }

  public start(onTelemetry: (t: ReaperTelemetry) => void): void {
    this.telemetryListener = onTelemetry;
    this.useMock = this.getSettings().reaperMode === 'mock';
    this.stop();
    this.pollTimer = setInterval(() => {
      void this.pollOnce();
    }, 60);
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public getTelemetry(): ReaperTelemetry {
    return this.lastTelemetry;
  }

  public getMockSimulator(): MockReaperSimulator {
    return this.mock;
  }

  private getBaseUrl(): string {
    const s = this.getSettings();
    const host = (s.reaperHost || '127.0.0.1').trim();
    const port = Math.max(1, Math.min(65535, Number(s.reaperPort) || 8080));
    return `http://${host}:${port}`;
  }

  private async httpGet(apiPath: string, timeoutMs = 1500): Promise<{ ok: boolean; text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.getBaseUrl()}${apiPath}`, { signal: controller.signal });
      if (!res.ok) return { ok: false, text: '' };
      return { ok: true, text: await res.text() };
    } catch {
      return { ok: false, text: '' };
    } finally {
      clearTimeout(timer);
    }
  }

  private parseTransportResponse(text: string): { playState: 0 | 1 | 2 | 5; playPositionSec: number } | null {
    // REAPER /_/TRANSPORT returns: TRANSPORT\tplaystate\tposition_seconds\tisRepeat\tposition_string\tposition_string_beats
    const line = text.split(/\r?\n/).find((l) => l.startsWith('TRANSPORT\t'));
    if (!line) return null;
    const parts = line.split('\t');
    const rawState = Number(parts[1] ?? 0);
    const playState: 0 | 1 | 2 | 5 =
      rawState === 5 ? 5 : rawState === 1 ? 1 : rawState === 2 ? 2 : 0;
    const pos = Number(parts[2] ?? 0);
    return {
      playState,
      playPositionSec: Number.isFinite(pos) ? pos : 0,
    };
  }

  private parseExtStateValue(text: string): string {
    // REAPER /_/GET/EXTSTATE/section/key returns: EXTSTATE\tsection\tkey\tvalue
    const line = text.split(/\r?\n/).find((l) => l.startsWith('EXTSTATE\t'));
    if (!line) return '';
    const parts = line.split('\t');
    return parts.slice(3).join('\t').trim();
  }

  private async sendLuaCommand(payload: Record<string, unknown>, timeoutMs = 2500): Promise<LuaAck | null> {
    const run = async (): Promise<LuaAck | null> => {
      const id = `cmd-${crypto.randomBytes(4).toString('hex')}`;
      const body = JSON.stringify({ ...payload, id });
      const encoded = encodeURIComponent(body);
      const setRes = await this.httpGet(`/_/SET/EXTSTATE/CoverFlow/cmd/${encoded}`, 1500);
      if (!setRes.ok) return null;

      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 40));
        const ackRes = await this.httpGet('/_/GET/EXTSTATE/CoverFlow/ack', 900);
        if (!ackRes.ok) continue;
        const val = this.parseExtStateValue(ackRes.text);
        if (!val) continue;
        try {
          const parsed = JSON.parse(val) as LuaAck;
          if (parsed.id === id) return parsed;
        } catch {
          // wait for complete response
        }
      }
      return null;
    };

    const next = this.commandQueue.then(run, run);
    this.commandQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  private async pollOnce(): Promise<void> {
    const mode = this.getSettings().reaperMode;
    if (mode === 'mock' || (mode === 'auto' && this.useMock)) {
      this.lastTelemetry = this.mock.tick();
      this.telemetryListener?.(this.lastTelemetry);
      return;
    }

    const trRes = await this.httpGet('/_/TRANSPORT', 750);
    if (!trRes.ok) {
      if (mode === 'auto') {
        this.useMock = true;
        this.lastTelemetry = {
          ...this.mock.tick(),
          lastError: 'REAPER HTTP API недоступен — активен Mock REAPER Mode',
        };
      } else {
        this.lastTelemetry = {
          ...this.lastTelemetry,
          connectionState: 'disconnected',
          isMock: false,
          lastError: `Нет связи с REAPER на ${this.getBaseUrl()}`,
          updatedAt: Date.now(),
        };
      }
      this.telemetryListener?.(this.lastTelemetry);
      return;
    }

    const parsedTr = this.parseTransportResponse(trRes.text);
    const telRes = await this.httpGet('/_/GET/EXTSTATE/CoverFlow/telemetry', 500);
    let luaConnected = false;
    let guitarPeakDb = -60;
    let trackCount = 0;
    let armedCount = 0;
    let bridgeVersion: string | undefined;
    let playrate: number | undefined;
    let repeatEnabled: boolean | undefined;
    let activeFxPresetId: string | null | undefined;

    if (telRes.ok) {
      const raw = this.parseExtStateValue(telRes.text);
      if (raw) {
        try {
          const tel = JSON.parse(raw) as {
            heartbeat?: number;
            guitarPeakDb?: number;
            trackCount?: number;
            armedCount?: number;
            bridgeVersion?: string;
            playrate?: number;
            repeatEnabled?: boolean;
            activeFxPresetId?: string | null;
          };
          const hb = String(tel.heartbeat ?? '');
          if (hb && hb !== this.lastLuaHeartbeatSeen) {
            this.lastLuaHeartbeatSeen = hb;
            this.lastLuaHeartbeatMs = Date.now();
          }
          luaConnected = Date.now() - this.lastLuaHeartbeatMs < 2500;
          if (typeof tel.guitarPeakDb === 'number') guitarPeakDb = tel.guitarPeakDb;
          if (typeof tel.trackCount === 'number') trackCount = tel.trackCount;
          if (typeof tel.armedCount === 'number') armedCount = tel.armedCount;
          if (typeof tel.bridgeVersion === 'string') bridgeVersion = tel.bridgeVersion;
          if (typeof tel.playrate === 'number') playrate = tel.playrate;
          if (typeof tel.repeatEnabled === 'boolean') repeatEnabled = tel.repeatEnabled;
          if (tel.activeFxPresetId === null || typeof tel.activeFxPresetId === 'string') {
            activeFxPresetId = tel.activeFxPresetId;
          }
        } catch {
          // ignore malformed telemetry
        }
      }
    }

    this.useMock = false;
    this.lastTelemetry = {
      connectionState: luaConnected ? 'connected_lua' : 'http_only',
      isMock: false,
      playState: parsedTr?.playState ?? 0,
      playPositionSec: parsedTr?.playPositionSec ?? 0,
      cursorPositionSec: parsedTr?.playPositionSec ?? 0,
      guitarPeakDb,
      trackCount,
      armedCount,
      bridgeVersion,
      sessionReady: luaConnected,
      activeTrimStartSec: this.activeTrimStartSec,
      activeTrimEndSec: this.activeTrimEndSec,
      playrate,
      repeatEnabled,
      activeFxPresetId,
      updatedAt: Date.now(),
    };
    this.telemetryListener?.(this.lastTelemetry);
  }

  public async testConnection(): Promise<ReaperTelemetry> {
    const mode = this.getSettings().reaperMode;
    if (mode === 'mock') {
      this.useMock = true;
      this.lastTelemetry = this.mock.tick();
      return this.lastTelemetry;
    }

    const trRes = await this.httpGet('/_/TRANSPORT', 1200);
    if (!trRes.ok) {
      if (mode === 'auto') {
        this.useMock = true;
        this.lastTelemetry = {
          ...this.mock.tick(),
          lastError: `REAPER не ответил на ${this.getBaseUrl()} — включён Mock REAPER Mode.`,
        };
      } else {
        this.lastTelemetry = {
          ...this.lastTelemetry,
          connectionState: 'disconnected',
          isMock: false,
          lastError: `Не удалось подключиться к REAPER (${this.getBaseUrl()}). Проверьте Web browser interface.`,
          updatedAt: Date.now(),
        };
      }
      return this.lastTelemetry;
    }

    // Attempt Lua ping
    const ping = await this.sendLuaCommand({ action: 'ping' }, 1000);
    this.useMock = false;
    const tr = this.parseTransportResponse(trRes.text);
    this.lastTelemetry = {
      connectionState: ping?.ok ? 'connected_lua' : 'http_only',
      isMock: false,
      playState: tr?.playState ?? 0,
      playPositionSec: tr?.playPositionSec ?? 0,
      cursorPositionSec: tr?.playPositionSec ?? 0,
      guitarPeakDb: -60,
      trackCount: ping?.trackCount ?? 0,
      armedCount: 0,
      bridgeVersion: ping?.bridgeVersion,
      reaperVersion: ping?.reaperVersion,
      sessionReady: Boolean(ping?.ok),
      activeTrimStartSec: this.activeTrimStartSec,
      activeTrimEndSec: this.activeTrimEndSec,
      lastError: ping?.ok
        ? undefined
        : 'HTTP API подключён, но Lua-скрипт coverflow_bridge.lua ещё не запущен в REAPER.',
      updatedAt: Date.now(),
    };
    if (ping?.ok) {
      this.lastLuaHeartbeatMs = Date.now();
    }
    return this.lastTelemetry;
  }

  public async launchReaper(): Promise<{ ok: boolean; message: string }> {
    const exePath = this.getSettings().reaperPath;
    if (!exePath || !fs.existsSync(exePath)) {
      return {
        ok: false,
        message: `Исполняемый файл REAPER не найден по пути: ${exePath || '(не указан)'}. Укажите путь к reaper.exe в Настройках.`,
      };
    }
    try {
      const child = spawn(exePath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      // Poll briefly for HTTP API startup
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 700));
        const res = await this.httpGet('/_/TRANSPORT', 600);
        if (res.ok) {
          this.useMock = false;
          await this.testConnection();
          return { ok: true, message: 'REAPER запущен и подключён по HTTP API.' };
        }
      }
      return {
        ok: true,
        message: 'REAPER запускается. Если Web API не включён на порту 8080, активируйте его в Preferences → Control/OSC/web.',
      };
    } catch (err) {
      return {
        ok: false,
        message: `Ошибка запуска REAPER: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  public installLuaBridge(): LuaInstallResult {
    if (!fs.existsSync(this.luaSourcePath)) {
      return {
        ok: false,
        message: `Исходный скрипт не найден: ${this.luaSourcePath}`,
      };
    }
    const scriptsDir =
      process.platform === 'win32' && process.env.APPDATA
        ? path.join(process.env.APPDATA, 'REAPER', 'Scripts')
        : process.platform === 'darwin'
          ? path.join(process.env.HOME ?? '', 'Library', 'Application Support', 'REAPER', 'Scripts')
          : path.join(process.env.HOME ?? '', '.config', 'REAPER', 'Scripts');
    const targetDir = path.join(scriptsDir, 'CoverFlow');

    try {
      fs.mkdirSync(targetDir, { recursive: true });
      const dest = path.join(targetDir, 'coverflow_bridge.lua');
      fs.copyFileSync(this.luaSourcePath, dest);
      const startup = ensureCoverFlowStartupLua(scriptsDir);
      return {
        ok: true,
        installedPath: dest,
        sourcePath: this.luaSourcePath,
        message: `Скрипт установлен (${dest}) и автозапуск прописан в ${startup.startupPath}. Перезапустите REAPER — мост стартует сам и без окна консоли.`,
      };
    } catch (err) {
      return {
        ok: false,
        sourcePath: this.luaSourcePath,
        message: `Не удалось скопировать Lua-скрипт (${err instanceof Error ? err.message : String(err)}). Путь к файлу: ${this.luaSourcePath}`,
      };
    }
  }

  public async prepareSession(params: {
    bpm: number;
    audioPath?: string | null;
    startSec: number;
    endSec: number;
    durationSec: number;
  }): Promise<{ ok: boolean; mode: 'reaper' | 'mock'; message: string; telemetry: ReaperTelemetry }> {
    const settings = this.getSettings();
    this.activeTrimStartSec = params.startSec;
    this.activeTrimEndSec = params.endSec;

    if (settings.reaperMode === 'mock') {
      this.useMock = true;
      this.mock.setupSession({
        startSec: params.startSec,
        endSec: params.endSec,
        durationSec: params.durationSec,
        inputTracks: settings.inputTracks,
      });
      this.lastTelemetry = this.mock.tick();
      return {
        ok: true,
        mode: 'mock',
        message: 'Сессия готова в Mock REAPER Mode (безопасная симуляция транспорта и дублей).',
        telemetry: this.lastTelemetry,
      };
    }

    let tel = await this.testConnection();
    if (tel.connectionState === 'disconnected' || tel.isMock) {
      if (settings.autoLaunchReaper && fs.existsSync(settings.reaperPath)) {
        await this.launchReaper();
        tel = await this.testConnection();
      }
    }

    if (tel.isMock || tel.connectionState === 'disconnected') {
      if (settings.reaperMode === 'auto') {
        this.useMock = true;
        this.mock.setupSession({
          startSec: params.startSec,
          endSec: params.endSec,
          durationSec: params.durationSec,
          inputTracks: settings.inputTracks,
        });
        this.lastTelemetry = {
          ...this.mock.tick(),
          lastError: 'REAPER не запущен или Web API выключен — включён Mock REAPER Mode.',
        };
        return {
          ok: true,
          mode: 'mock',
          message: 'REAPER не подключён — автоматически включён Mock REAPER Mode.',
          telemetry: this.lastTelemetry,
        };
      }
      return {
        ok: false,
        mode: 'reaper',
        message: 'Не удалось подключиться к REAPER. Включите Web browser interface или переключите режим в Auto / Mock.',
        telemetry: tel,
      };
    }

    // Connected to real REAPER
    if (tel.connectionState === 'connected_lua') {
      const ack = await this.sendLuaCommand(
        {
          action: 'setup_session',
          bpm: params.bpm,
          audioPath: params.audioPath || '',
          startSec: params.startSec,
          endSec: params.endSec,
          inputTracks: settings.inputTracks,
        },
        6000
      );
      if (ack?.ok) {
        return {
          ok: true,
          mode: 'reaper',
          message: params.audioPath
            ? 'REAPER настроен: Дорожка 1 (Backing Track) и гитарные входы готовы к записи.'
            : 'REAPER настроен: гитарные дорожки готовы (аудиофайл минуса не задан).',
          telemetry: this.lastTelemetry,
        };
      }
    }

    // Fallback HTTP-only cursor positioning
    await this.httpGet(`/_/SET/POS/${params.startSec.toFixed(3)}`, 900);
    return {
      ok: true,
      mode: 'reaper',
      message: 'REAPER подключён (HTTP API). Для автосоздания дорожек и удаления дублей запустите coverflow_bridge.lua.',
      telemetry: this.lastTelemetry,
    };
  }

  public async setTimeSelection(startSec: number, endSec: number, moveCursor = true): Promise<{ ok: boolean }> {
    this.activeTrimStartSec = Math.max(0, startSec);
    this.activeTrimEndSec = Math.max(this.activeTrimStartSec, endSec);

    if (this.useMock) {
      this.mock.setTimeSelection(this.activeTrimStartSec, this.activeTrimEndSec, moveCursor);
      return { ok: true };
    }

    const ack = await this.sendLuaCommand(
      { action: 'set_time_selection', startSec: this.activeTrimStartSec, endSec: this.activeTrimEndSec, moveCursor },
      1800
    );
    if (ack?.ok) return { ok: true };

    if (moveCursor) {
      await this.httpGet(`/_/SET/POS/${this.activeTrimStartSec.toFixed(3)}`, 800);
    }
    return { ok: true };
  }

  public async startPractice(startSec: number, endSec: number, loop = true): Promise<{ ok: boolean }> {
    this.activeTrimStartSec = Math.max(0, startSec);
    if (endSec > startSec) this.activeTrimEndSec = endSec;

    if (this.useMock) {
      this.mock.startPractice(this.activeTrimStartSec, this.activeTrimEndSec, loop);
      return { ok: true };
    }

    const ack = await this.sendLuaCommand(
      { action: 'start_practice', startSec: this.activeTrimStartSec, endSec: this.activeTrimEndSec, loop },
      2000
    );
    if (ack?.ok) return { ok: true };

    // HTTP-only fallback: move cursor, toggle repeat if requested, trigger Play (1007)
    await this.httpGet(`/_/SET/POS/${this.activeTrimStartSec.toFixed(3)}`, 700);
    const play = await this.httpGet('/_/1007', 900);
    return { ok: play.ok };
  }

  public async startRecording(
    startSec: number,
    endSec: number,
    preRollBars: PreRollBars = 0,
    barDurationSec = 2
  ): Promise<{ ok: boolean }> {
    this.activeTrimStartSec = Math.max(0, startSec);
    if (endSec > startSec) this.activeTrimEndSec = endSec;

    if (this.useMock) {
      this.mock.startRecord(this.activeTrimStartSec, this.activeTrimEndSec, preRollBars, barDurationSec);
      return { ok: true };
    }

    const preRollStartSec =
      preRollBars > 0 ? Math.max(0, this.activeTrimStartSec - preRollBars * Math.max(0.5, barDurationSec)) : this.activeTrimStartSec;

    const ack = await this.sendLuaCommand(
      {
        action: 'start_record',
        startSec: this.activeTrimStartSec,
        endSec: this.activeTrimEndSec,
        preRollBars,
        preRollStartSec,
      },
      2000
    );
    if (ack?.ok) return { ok: true };

    // Fallback HTTP API: move cursor & trigger Record (cmd 1013)
    await this.httpGet(`/_/SET/POS/${(preRollBars > 0 ? preRollStartSec : this.activeTrimStartSec).toFixed(3)}`, 700);
    const rec = await this.httpGet('/_/1013', 900);
    return { ok: rec.ok };
  }

  public async setPlayrate(rate: number, preservePitch = true): Promise<{ ok: boolean; playrate: number }> {
    const safeRate = Math.max(0.5, Math.min(1.5, Number(rate) || 1));
    if (this.useMock) {
      const actual = this.mock.setPlayrate(safeRate);
      return { ok: true, playrate: actual };
    }
    const ack = await this.sendLuaCommand({ action: 'set_playrate', rate: safeRate, preservePitch }, 1800);
    if (ack?.ok) return { ok: true, playrate: safeRate };
    // HTTP fallback: set playrate via OSC/web action not universally supported without Lua, return false cleanly
    return { ok: false, playrate: 1 };
  }

  public async applyFxChain(preset: FxPreset | null): Promise<{ ok: boolean; message?: string }> {
    if (this.useMock) {
      this.mock.setFxPreset(preset?.id ?? null);
      return {
        ok: true,
        message: preset ? `Mock FX: «${preset.name}» выбран (запись в чистый DI)` : 'FX отключён (чистый DI)',
      };
    }
    const ack = await this.sendLuaCommand(
      { action: 'apply_fx_chain', filePath: preset?.filePath ?? '', presetId: preset?.id ?? '' },
      3000
    );
    if (ack?.ok) {
      return {
        ok: true,
        message: preset ? `FX «${preset.name}» загружен на гитарную дорожку (DI)` : 'FX-цепочка очищена',
      };
    }
    return {
      ok: false,
      message: ack?.error ?? 'Для переключения .RfxChain нужен запущенный coverflow_bridge.lua v2.0.',
    };
  }

  public async stopTransport(): Promise<{ ok: boolean }> {
    if (this.useMock) {
      this.mock.stop();
      return { ok: true };
    }
    const ack = await this.sendLuaCommand({ action: 'stop' }, 1500);
    if (ack?.ok) return { ok: true };
    // 40667 = Stop (save all recorded media) bypasses the save/delete modal dialog
    const stopRes = await this.httpGet('/_/40667', 900);
    return { ok: stopRes.ok };
  }

  public async restartTake(startSec: number): Promise<{ ok: boolean; deletedItems: number }> {
    this.activeTrimStartSec = Math.max(0, startSec);
    if (this.useMock) {
      const res = this.mock.restartTake(this.activeTrimStartSec);
      return { ok: true, deletedItems: res.deletedItems };
    }

    const ack = await this.sendLuaCommand({ action: 'restart_take', startSec: this.activeTrimStartSec }, 2500);
    if (ack?.ok) {
      return { ok: true, deletedItems: Number(ack.deletedItems ?? 0) };
    }

    // HTTP-only fallback: 40668 = Stop (DELETE all recorded media) — NO modal prompt, NO blind Undo!
    await this.httpGet('/_/40668', 900);
    await this.httpGet(`/_/SET/POS/${this.activeTrimStartSec.toFixed(3)}`, 800);
    return { ok: true, deletedItems: 1 };
  }

  public async markTakeDone(takeName: string): Promise<{ ok: boolean; keptItems: number }> {
    if (this.useMock) {
      const res = this.mock.markTakeDone(takeName);
      return { ok: true, keptItems: res.keptItems };
    }
    const ack = await this.sendLuaCommand({ action: 'mark_take_done', takeName }, 2500);
    if (ack?.ok) return { ok: true, keptItems: Number(ack.keptItems ?? 0) };
    // 40667 = Stop (save all recorded media) — NO modal prompt
    await this.httpGet('/_/40667', 900);
    return { ok: true, keptItems: 0 };
  }

  public async seekPosition(sec: number): Promise<{ ok: boolean }> {
    if (this.useMock) {
      this.mock.seek(sec);
      return { ok: true };
    }
    const res = await this.httpGet(`/_/SET/POS/${Math.max(0, sec).toFixed(3)}`, 800);
    return { ok: res.ok };
  }

  public async updateInputTracks(tracks: InputTrackConfig[]): Promise<{ ok: boolean }> {
    if (this.useMock) {
      this.mock.updateInputTracks(tracks);
      return { ok: true };
    }
    const ack = await this.sendLuaCommand({ action: 'arm_tracks', inputTracks: tracks }, 2000);
    return { ok: Boolean(ack?.ok) };
  }
}
