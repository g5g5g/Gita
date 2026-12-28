import { useEffect, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  CheckCircle,
  DownloadSimple,
  FileCode,
  FolderOpen,
  HardDrive,
  MagnifyingGlass,
  Play,
  PlugsConnected,
  Plus,
  Sliders,
  SpinnerGap,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import type {
  AppSettings,
  CacheStats,
  FxPreset,
  InputTrackConfig,
  ReaperMode,
  ReaperTelemetry,
  YtDlpStatus,
} from '@shared/types';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Switch } from '@/components/ui/Switch';
import { HotkeyRecorder } from '@/components/HotkeyRecorder';
import { cn, formatBytes } from '@/lib/utils';

interface SettingsPageProps {
  settings: AppSettings;
  telemetry: ReaperTelemetry;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<string[]>;
  onTestReaper: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

const TRACK_COLORS = ['#EF4D5E', '#25A6F5', '#24C97A', '#F5A623', '#A78BFA'];
const FX_COLORS = ['#22D3EE', '#38BDF8', '#F59E0B', '#EF4D5E', '#24C97A', '#A78BFA'];

export function SettingsPage({
  settings,
  telemetry,
  onSaveSettings,
  onTestReaper,
  onNotify,
}: SettingsPageProps) {
  const isConnected = telemetry.connectionState === 'connected_lua';
  const [ytDlp, setYtDlp] = useState<YtDlpStatus | null>(null);
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [busyYtDlp, setBusyYtDlp] = useState(false);
  const [busyLua, setBusyLua] = useState(false);
  const [busyLaunch, setBusyLaunch] = useState(false);
  const [busyScanFx, setBusyScanFx] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [hotkeyWarnings, setHotkeyWarnings] = useState<string[]>([]);
  // Automatically collapse the 3-step REAPER instruction when REAPER is already connected
  const [guideOpen, setGuideOpen] = useState(!isConnected);

  useEffect(() => {
    setGuideOpen(!isConnected);
  }, [isConnected]);

  useEffect(() => {
    void window.coverflow.checkYtDlp().then(setYtDlp);
    void window.coverflow.getCacheStats().then(setCache);
  }, []);

  const updateField = async (patch: Partial<AppSettings>) => {
    const warnings = await onSaveSettings(patch);
    setHotkeyWarnings(warnings);
  };

  const conflicts = useMemo(() => {
    const h = settings.hotkeys;
    const dup = (vals: string[]) => {
      const seen = new Map<string, number>();
      for (const v of vals) {
        const k = v.trim().toLowerCase();
        if (!k) continue;
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
      return (v: string) => (seen.get(v.trim().toLowerCase()) ?? 0) > 1;
    };
    const isLocalDup = dup([h.localStop, h.localRestart, h.localDone]);
    const isGlobalDup = dup([h.globalStop, h.globalRestart, h.globalDone]);
    return {
      localStop: isLocalDup(h.localStop),
      localRestart: isLocalDup(h.localRestart),
      localDone: isLocalDup(h.localDone),
      globalStop: isGlobalDup(h.globalStop),
      globalRestart: isGlobalDup(h.globalRestart),
      globalDone: isGlobalDup(h.globalDone),
    };
  }, [settings.hotkeys]);

  const updateInputTrack = (id: string, patch: Partial<InputTrackConfig>) => {
    const next = settings.inputTracks.map((t) => (t.id === id ? { ...t, ...patch } : t));
    void updateField({ inputTracks: next });
    void window.coverflow.updateInputTracks(next);
  };

  const addInputTrack = () => {
    const idx = settings.inputTracks.length + 1;
    const next: InputTrackConfig[] = [
      ...settings.inputTracks,
      {
        id: `trk-input-${Date.now()}`,
        name: `Guitar Channel ${idx}`,
        inputChannel: Math.min(32, idx + 1),
        isStereo: false,
        arm: true,
        monitor: false,
        color: TRACK_COLORS[(idx - 1) % TRACK_COLORS.length],
      },
    ];
    void updateField({ inputTracks: next });
    void window.coverflow.updateInputTracks(next);
  };

  const removeInputTrack = (id: string) => {
    if (settings.inputTracks.length <= 1) return;
    const next = settings.inputTracks.filter((t) => t.id !== id);
    void updateField({ inputTracks: next });
    void window.coverflow.updateInputTracks(next);
  };

  // FX Preset management (.RfxChain)
  const fxPresets = settings.fxPresets ?? [];

  const handleScanFxChains = async () => {
    setBusyScanFx(true);
    try {
      const scanned = await window.coverflow.scanFxChains();
      if (scanned.length === 0) {
        onNotify('Файлы .RfxChain в папке REAPER/FXChains не найдены. Добавьте цепочку вручную.', 'info');
        return;
      }
      const existingPaths = new Set(fxPresets.map((p) => p.filePath.toLowerCase()));
      const additions = scanned.filter((p) => !existingPaths.has(p.filePath.toLowerCase()));
      if (additions.length === 0) {
        onNotify('Все найденные .RfxChain уже добавлены в список.', 'info');
        return;
      }
      await updateField({ fxPresets: [...fxPresets, ...additions] });
      onNotify(`Добавлено FX-цепочек: ${additions.length}.`, 'success');
    } finally {
      setBusyScanFx(false);
    }
  };

  const handleAddFxPreset = async () => {
    const filePath = await window.coverflow.pickRfxChainFile();
    if (!filePath) return;
    const base = filePath.split(/[\\/]/).pop()?.replace(/\.rfxchain$/i, '') || 'FX Chain';
    const nextPreset: FxPreset = {
      id: `fx-${Date.now()}`,
      name: base,
      filePath,
      color: FX_COLORS[fxPresets.length % FX_COLORS.length],
    };
    await updateField({ fxPresets: [...fxPresets, nextPreset] });
    onNotify(`Пресет «${base}» добавлен.`, 'success');
  };

  const handleUpdateFxPreset = (id: string, patch: Partial<FxPreset>) => {
    const next = fxPresets.map((p) => (p.id === id ? { ...p, ...patch } : p));
    void updateField({ fxPresets: next });
  };

  const handleRemoveFxPreset = (id: string) => {
    const next = fxPresets.filter((p) => p.id !== id);
    void updateField({ fxPresets: next });
  };

  const handleInstallLua = async () => {
    setBusyLua(true);
    try {
      const res = await window.coverflow.installLuaBridge();
      onNotify(res.message, res.ok ? 'success' : 'warning');
    } finally {
      setBusyLua(false);
    }
  };

  const handleLaunchReaper = async () => {
    setBusyLaunch(true);
    try {
      const res = await window.coverflow.launchReaper();
      onNotify(res.message, res.ok ? 'success' : 'warning');
      await onTestReaper();
    } finally {
      setBusyLaunch(false);
    }
  };

  const handleDownloadYtDlp = async () => {
    setBusyYtDlp(true);
    try {
      const res = await window.coverflow.downloadYtDlp();
      setYtDlp(res.status);
      onNotify(
        res.ok ? `yt-dlp ${res.status.version ?? ''} готов к работе.` : res.error ?? 'Ошибка загрузки yt-dlp.',
        res.ok ? 'success' : 'warning'
      );
    } finally {
      setBusyYtDlp(false);
    }
  };

  const handleClearCache = async () => {
    const res = await window.coverflow.clearAudioCache();
    setConfirmClearCache(false);
    const updated = await window.coverflow.getCacheStats();
    setCache(updated);
    onNotify(
      res.ok
        ? `Очищено файлов: ${res.deletedFiles} (освобождено ${formatBytes(res.freedBytes)}). История проектов сохранена.`
        : 'Не удалось очистить кэш аудиофайлов.',
      res.ok ? 'success' : 'warning'
    );
  };

  return (
    <div className="cf-hub-backdrop flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex h-[74px] shrink-0 items-center justify-between gap-4 px-7">
        <div>
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-text-primary">
            Настройки студии и REAPER
          </h1>
          <p className="mt-0.5 text-[12px] text-text-secondary">
            Движок записи, аудиовходы, FX-цепочки, горячие клавиши и кэш аудиофайлов
          </p>
        </div>
        <Badge
          tone={
            isConnected
              ? 'ready'
              : telemetry.isMock || telemetry.connectionState === 'http_only'
                ? 'accent'
                : 'record'
          }
          className="px-3 py-1 text-[11.5px]"
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              isConnected ? 'bg-ready' : telemetry.isMock ? 'bg-accent' : 'bg-record'
            )}
          />
          {isConnected
            ? 'REAPER + Lua подключён'
            : telemetry.connectionState === 'http_only'
              ? 'REAPER HTTP (без Lua)'
              : telemetry.isMock
                ? 'Mock REAPER Mode'
                : 'Отключён'}
        </Badge>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-1">
        <div className="mx-auto flex max-w-[920px] flex-col gap-5">
          {/* 1. REAPER & Lua Bridge */}
          <section className="cf-glass-card rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-text-primary">Подключение REAPER</h2>
                <p className="mt-0.5 text-[12px] text-text-secondary">
                  Аудио минуса и запись гитары живут внутри REAPER — Gita работает как пульт, рендерер табов и синхронизатор.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/[0.1] bg-[#0B0E14] p-0.5">
                {(['auto', 'mock', 'real'] as ReaperMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void updateField({ reaperMode: m })}
                    className={cn(
                      'h-7 cursor-pointer whitespace-nowrap rounded-lg px-3.5 text-[11.5px] font-semibold transition-all',
                      settings.reaperMode === m
                        ? 'bg-accent text-white shadow-[0_0_12px_rgba(37,166,245,0.4)]'
                        : 'text-text-secondary hover:text-text-primary'
                    )}
                  >
                    {m === 'auto' ? 'Auto' : m === 'mock' ? 'Mock' : 'Live'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-text-secondary">Путь к reaper.exe</label>
                <div className="flex gap-2">
                  <Input
                    value={settings.reaperPath}
                    onChange={(e) => void updateField({ reaperPath: e.target.value })}
                    placeholder="C:\Program Files\REAPER (x64)\reaper.exe"
                    className="font-mono text-[12px]"
                  />
                  <Button
                    variant="glass"
                    size="md"
                    onClick={async () => {
                      const p = await window.coverflow.pickReaperExe();
                      if (p) void updateField({ reaperPath: p });
                    }}
                  >
                    Обзор
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-text-secondary">Host</label>
                  <Input
                    value={settings.reaperHost}
                    onChange={(e) => void updateField({ reaperHost: e.target.value })}
                    className="font-mono text-[12px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-text-secondary">Порт API</label>
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    value={settings.reaperPort}
                    onChange={(e) => void updateField({ reaperPort: Number(e.target.value) || 8080 })}
                    className="font-mono text-[12px]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[12px] text-text-secondary">
                <Switch
                  checked={settings.autoLaunchReaper}
                  onCheckedChange={(v) => void updateField({ autoLaunchReaper: v })}
                  label="Автозапуск REAPER при открытии проекта"
                />
                <span>Автоматически запускать REAPER при открытии проекта</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="glass" size="sm" onClick={() => void onTestReaper()}>
                  <PlugsConnected size={14} />
                  Проверить связь
                </Button>
                <Button variant="glass" size="sm" disabled={busyLaunch} onClick={handleLaunchReaper}>
                  {busyLaunch ? <SpinnerGap size={14} className="animate-spin" /> : <Play size={14} />}
                  Запустить REAPER
                </Button>
                <Button variant="primary" size="sm" disabled={busyLua} onClick={handleInstallLua}>
                  {busyLua ? <SpinnerGap size={14} className="animate-spin" /> : <FileCode size={14} />}
                  Установить Lua-мост v2.0
                </Button>
              </div>
            </div>

            {/* Collapsible 3-step guide (auto-collapsed when REAPER is connected!) */}
            <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0E14]/75">
              <button
                type="button"
                onClick={() => setGuideOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[12px] font-medium text-text-primary hover:bg-white/[0.03]"
              >
                <span className="flex items-center gap-2">
                  {guideOpen ? <CaretDown size={14} /> : <CaretRight size={14} />}
                  <span>Подключение реального REAPER за 2 минуты</span>
                  {isConnected && <Badge tone="ready">Выполнено</Badge>}
                </span>
                <span className="text-[11px] text-text-muted">
                  {guideOpen ? 'Свернуть' : 'Показать инструкцию'}
                </span>
              </button>
              {guideOpen && (
                <ol className="list-decimal space-y-1.5 border-t border-white/[0.06] px-8 py-3 text-[11.5px] leading-relaxed text-text-secondary">
                  <li>
                    В REAPER откройте{' '}
                    <span className="font-mono text-text-primary">
                      Options → Preferences → Control/OSC/web → Add → Web browser interface
                    </span>{' '}
                    (порт <span className="font-mono text-text-primary">{settings.reaperPort}</span>).
                  </li>
                  <li>
                    Нажмите <strong className="text-text-primary">«Установить Lua-мост v2.0»</strong> выше — скрипт{' '}
                    <span className="font-mono text-text-primary">coverflow_bridge.lua</span> скопируется в REAPER, а автозапуск пропишется в{' '}
                    <span className="font-mono text-text-primary">__startup.lua</span>.
                  </li>
                  <li>Перезапустите REAPER один раз — мост стартует автоматически без окна консоли.</li>
                </ol>
              )}
            </div>
          </section>

          {/* 2. Audio Input Tracks */}
          <section className="cf-glass-card rounded-2xl p-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-text-primary">Дорожки записи (аудиовходы)</h2>
                <p className="mt-0.5 text-[12px] text-text-secondary">
                  Дорожка 1 — Backing Track (Arm выключен). Ниже задаются гитарные каналы (по умолчанию Input 2 моно — чистый DI).
                </p>
              </div>
              <Button variant="glass" size="sm" onClick={addInputTrack}>
                <Plus size={14} />
                Добавить канал
              </Button>
            </div>

            <div className="mt-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14]/60 px-3.5 py-2 text-[12px] text-text-muted">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  <strong className="font-mono text-text-secondary">Дорожка 1:</strong> Backing Track (минус, Arm выключен)
                </span>
                <Badge tone="neutral">Только воспроизведение</Badge>
              </div>

              {settings.inputTracks.map((trk, idx) => (
                <div
                  key={trk.id}
                  className="grid grid-cols-1 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3.5 py-2.5 sm:grid-cols-[auto_1fr_92px_92px_auto_auto_auto]"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: trk.color }} />
                    <span className="font-mono text-[11px] text-text-muted">Дор. {idx + 2}</span>
                  </div>

                  <Input
                    value={trk.name}
                    onChange={(e) => updateInputTrack(trk.id, { name: e.target.value })}
                    className="h-7 text-[12px]"
                    aria-label="Название дорожки"
                  />

                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-text-muted">In</span>
                    <Input
                      type="number"
                      min={1}
                      max={64}
                      value={trk.inputChannel}
                      onChange={(e) => updateInputTrack(trk.id, { inputChannel: Number(e.target.value) || 1 })}
                      className="h-7 px-2 font-mono text-[12px]"
                      aria-label="Номер входа"
                    />
                  </div>

                  <select
                    value={trk.isStereo ? 'stereo' : 'mono'}
                    onChange={(e) => updateInputTrack(trk.id, { isStereo: e.target.value === 'stereo' })}
                    className="h-7 rounded-lg border border-white/[0.1] bg-[#121722] px-2 text-[12px] text-text-primary focus:border-accent focus:outline-none"
                    aria-label="Тип канала"
                  >
                    <option value="mono">Mono</option>
                    <option value="stereo">Stereo</option>
                  </select>

                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-text-secondary">
                    <Switch
                      checked={trk.arm}
                      onCheckedChange={(v) => updateInputTrack(trk.id, { arm: v })}
                      label="Record Arm"
                    />
                    Arm
                  </label>

                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-text-secondary">
                    <Switch
                      checked={trk.monitor}
                      onCheckedChange={(v) => updateInputTrack(trk.id, { monitor: v })}
                      label="Мониторинг"
                    />
                    Mon
                  </label>

                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={settings.inputTracks.length <= 1}
                    onClick={() => removeInputTrack(trk.id)}
                    aria-label="Удалить дорожку"
                    className="text-text-muted hover:text-[#FF929E]"
                  >
                    <Trash size={14} />
                  </Button>
                </div>
              ))}
            </div>
          </section>

          {/* 3. NEW v2.0: FX Chains (.RfxChain) */}
          <section className="cf-glass-card rounded-2xl p-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-text-primary">
                  <Sliders size={16} className="text-accent" />
                  FX-цепочки (.RfxChain) для мониторинга
                </h2>
                <p className="mt-0.5 text-[12px] text-text-secondary">
                  Быстрое переключение пресетов (Clean, Crunch, Lead) в шапке студии. Запись всегда остаётся в чистый DI (Input recording).
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="glass" size="sm" disabled={busyScanFx} onClick={handleScanFxChains}>
                  {busyScanFx ? <SpinnerGap size={14} className="animate-spin" /> : <MagnifyingGlass size={14} />}
                  Сканировать
                </Button>
                <Button variant="primary" size="sm" onClick={handleAddFxPreset}>
                  <Plus size={14} />
                  Добавить .RfxChain
                </Button>
              </div>
            </div>

            {fxPresets.length === 0 ? (
              <div className="mt-3.5 rounded-xl border border-dashed border-white/[0.12] bg-[#0B0E14]/55 px-4 py-5 text-center text-[12px] text-text-muted">
                Пресеты не добавлены. Нажмите «Сканировать папку REAPER» или выберите локальный файл <span className="font-mono text-text-secondary">.RfxChain</span> вручную.
              </div>
            ) : (
              <div className="mt-3.5 flex flex-col gap-2">
                {fxPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="grid grid-cols-1 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3.5 py-2 sm:grid-cols-[auto_180px_1fr_auto]"
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: preset.color ?? '#22D3EE', boxShadow: `0 0 8px ${preset.color ?? '#22D3EE'}66` }}
                    />
                    <Input
                      value={preset.name}
                      onChange={(e) => handleUpdateFxPreset(preset.id, { name: e.target.value })}
                      className="h-7 text-[12px]"
                      aria-label="Название FX-пресета"
                    />
                    <span className="truncate font-mono text-[11px] text-text-muted" title={preset.filePath}>
                      {preset.filePath}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveFxPreset(preset.id)}
                      aria-label={`Удалить пресет ${preset.name}`}
                      className="text-text-muted hover:text-[#FF929E]"
                    >
                      <Trash size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Hotkeys */}
          <section className="cf-glass-card rounded-2xl p-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-text-primary">Горячие клавиши</h2>
                <p className="mt-0.5 text-[12px] text-text-secondary">
                  Локальные работают внутри Gita. Глобальные срабатывают даже когда фокус в REAPER.
                </p>
              </div>
              <Button
                variant="glass"
                size="sm"
                onClick={async () => {
                  const reset = await window.coverflow.resetHotkeys();
                  void updateField({ hotkeys: reset });
                  onNotify('Горячие клавиши сброшены к значениям по умолчанию.', 'info');
                }}
              >
                <ArrowCounterClockwise size={13} />
                Сбросить
              </Button>
            </div>

            {hotkeyWarnings.length > 0 && (
              <div className="mt-3 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2 text-[12px] text-[#FBC56B]">
                {hotkeyWarnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <WarningCircle size={14} />
                    {w}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3.5 flex items-center gap-2.5 text-[12px] text-text-secondary">
              <Switch
                checked={settings.hotkeys.enableGlobal}
                onCheckedChange={(v) =>
                  void updateField({ hotkeys: { ...settings.hotkeys, enableGlobal: v } })
                }
                label="Включить глобальные горячие клавиши"
              />
              <span>Включить глобальные горячие клавиши ОС (работают поверх REAPER)</span>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                  Локальные (в окне Gita)
                </div>
                <HotkeyRecorder
                  label="STOP — остановить транспорт"
                  value={settings.hotkeys.localStop}
                  hasConflict={conflicts.localStop}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, localStop: v } })}
                />
                <HotkeyRecorder
                  label="RESTART — стереть дубль и заново"
                  value={settings.hotkeys.localRestart}
                  hasConflict={conflicts.localRestart}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, localRestart: v } })}
                />
                <HotkeyRecorder
                  label="ГОТОВО — сохранить дубль"
                  value={settings.hotkeys.localDone}
                  hasConflict={conflicts.localDone}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, localDone: v } })}
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                  Глобальные (системные)
                </div>
                <HotkeyRecorder
                  label="STOP (глобально)"
                  value={settings.hotkeys.globalStop}
                  hasConflict={conflicts.globalStop}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, globalStop: v } })}
                />
                <HotkeyRecorder
                  label="RESTART (глобально)"
                  value={settings.hotkeys.globalRestart}
                  hasConflict={conflicts.globalRestart}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, globalRestart: v } })}
                />
                <HotkeyRecorder
                  label="ГОТОВО (глобально)"
                  value={settings.hotkeys.globalDone}
                  hasConflict={conflicts.globalDone}
                  onChange={(v) => void updateField({ hotkeys: { ...settings.hotkeys, globalDone: v } })}
                />
              </div>
            </div>
          </section>

          {/* 5. yt-dlp & Cache */}
          <section className="cf-glass-card rounded-2xl p-5">
            <h2 className="text-[15px] font-semibold text-text-primary">Загрузчик аудио (yt-dlp) и кэш</h2>
            <p className="mt-0.5 text-[12px] text-text-secondary">
              Скачанные минусовки хранятся локально для REAPER и расчёта реальной волны трека.
            </p>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                {ytDlp?.installed ? (
                  <CheckCircle size={18} weight="fill" className="text-ready" />
                ) : (
                  <WarningCircle size={18} className="text-warning" />
                )}
                <div className="text-[12px]">
                  <div className="font-semibold text-text-primary">
                    {ytDlp?.installed ? `yt-dlp ${ytDlp.version ?? ''} (${ytDlp.source})` : 'yt-dlp не установлен'}
                  </div>
                  <div className="text-[11px] text-text-muted">
                    {ytDlp?.path ?? 'Нажмите «Скачать yt-dlp» для автоматической установки бинарника'}
                    {ytDlp?.ffmpegInstalled ? ' · ffmpeg доступен (реальная волна + MP3)' : ' · ffmpeg не найден (.m4a)'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="glass" size="sm" onClick={() => void window.coverflow.checkYtDlp().then(setYtDlp)}>
                  Проверить
                </Button>
                <Button variant="primary" size="sm" disabled={busyYtDlp} onClick={handleDownloadYtDlp}>
                  {busyYtDlp ? <SpinnerGap size={14} className="animate-spin" /> : <DownloadSimple size={14} />}
                  {ytDlp?.installed ? 'Обновить yt-dlp' : 'Скачать yt-dlp'}
                </Button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <HardDrive size={18} className="text-text-secondary" />
                <div className="text-[12px]">
                  <div className="font-semibold text-text-primary">
                    Кэш аудиофайлов: <span className="font-mono tabular-nums">{formatBytes(cache?.totalBytes ?? 0)}</span>
                    {' · '}
                    <span className="text-text-secondary">{cache?.fileCount ?? 0} файлов</span>
                  </div>
                  <div className="max-w-[460px] truncate font-mono text-[11px] text-text-muted">
                    {cache?.cacheDir ?? '—'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {cache?.cacheDir && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void window.coverflow.revealPath(cache.cacheDir)}
                  >
                    <FolderOpen size={14} />
                    Папка
                  </Button>
                )}
                {confirmClearCache ? (
                  <div className="flex items-center gap-1.5">
                    <Button variant="glass" size="sm" onClick={() => setConfirmClearCache(false)}>
                      Отмена
                    </Button>
                    <Button variant="danger" size="sm" onClick={handleClearCache}>
                      Точно удалить
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="glass"
                    size="sm"
                    disabled={!cache || cache.fileCount === 0}
                    onClick={() => setConfirmClearCache(true)}
                  >
                    <Trash size={14} />
                    Очистить кэш
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* 6. Studio Defaults */}
          <section className="cf-glass-card rounded-2xl p-5">
            <h2 className="text-[15px] font-semibold text-text-primary">Параметры студии по умолчанию</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-text-secondary">Отсчёт перед записью (ударов)</span>
                <div className="flex items-center gap-1">
                  {[3, 5].map((n) => (
                    <Button
                      key={n}
                      variant={settings.defaultCountInBeats === n ? 'primary' : 'glass'}
                      size="xs"
                      onClick={() => void updateField({ defaultCountInBeats: n })}
                    >
                      {n}
                    </Button>
                  ))}
                  <Input
                    type="number"
                    min={1}
                    max={16}
                    value={settings.defaultCountInBeats}
                    onChange={(e) =>
                      void updateField({ defaultCountInBeats: Math.max(1, Math.min(16, Number(e.target.value) || 3)) })
                    }
                    className="cf-no-spin h-6 w-12 px-1 text-center font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-text-secondary">Тема холста табулатур</span>
                <div className="flex items-center gap-1">
                  <Button
                    variant={settings.tabTheme === 'dark' ? 'primary' : 'glass'}
                    size="xs"
                    onClick={() => void updateField({ tabTheme: 'dark' })}
                  >
                    Тёмная
                  </Button>
                  <Button
                    variant={settings.tabTheme === 'paper' ? 'primary' : 'glass'}
                    size="xs"
                    onClick={() => void updateField({ tabTheme: 'paper' })}
                  >
                    Тёплая бумага
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-text-secondary">Звуковой клик отсчёта (3/5)</span>
                <Switch
                  checked={settings.metronomeEnabled}
                  onCheckedChange={(v) => void updateField({ metronomeEnabled: v })}
                  label="Метроном отсчёта"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-text-secondary">Синтез демо-минуса (только Mock Mode)</span>
                <Switch
                  checked={settings.mockSynthBacking}
                  onCheckedChange={(v) => void updateField({ mockSynthBacking: v })}
                  label="Синтез демо-минуса"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
