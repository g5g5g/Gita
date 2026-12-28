import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ClockCounterClockwise,
  Eye,
  EyeSlash,
  FileAudio,
  GearSix,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Moon,
  Sliders,
  Sun,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  barToSeconds,
  buildMeasureTimings,
  clampTrimRange,
  getTotalDurationFromTimings,
  secondsToBarPosition,
  trimRangeToSeconds,
} from '@shared/sync';
import { detectTuningLabel, extractSections, getSectionAtBar } from '@shared/music';
import {
  createInitialTransportState,
  transitionTransport,
  type TransportState,
} from '@shared/transportMachine';
import type {
  AppSettings,
  BarNote,
  FxPreset,
  PreRollBars,
  ProjectWithTab,
  ReaperTelemetry,
  TabTheme,
  TransportMode,
  TrimRange,
} from '@shared/types';
import { TabRenderer } from '@/components/TabRenderer';
import { TrimTimeline } from '@/components/TrimTimeline';
import { TransportDeck } from '@/components/TransportDeck';
import { CountdownOverlay } from '@/components/CountdownOverlay';
import { TunerPopover } from '@/components/TunerPopover';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useAudioInput } from '@/lib/audioInput';
import { cn, formatDateRu, formatTimeShort, isTypingTarget, matchesCombo } from '@/lib/utils';
import { mockAudio } from '@/lib/mockAudio';

interface StudioPageProps {
  project: ProjectWithTab;
  settings: AppSettings;
  telemetry: ReaperTelemetry;
  onBack: () => void;
  onOpenSettings: () => void;
  onProjectUpdated: (patch: Partial<ProjectWithTab>) => void;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<string[]>;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
  onTakeSaved: () => Promise<void>;
}

const SPEED_PRESETS = [0.5, 0.65, 0.75, 0.85, 0.9, 1];

export function StudioPage({
  project,
  settings,
  telemetry,
  onBack,
  onOpenSettings,
  onProjectUpdated,
  onSaveSettings,
  onNotify,
  onTakeSaved,
}: StudioPageProps) {
  const [selectedTrackIdx, setSelectedTrackIdx] = useState(
    Math.max(0, Math.min(project.tab.tracks.length - 1, project.selectedTrackIndex))
  );
  const [trim, setTrim] = useState<TrimRange>(() => clampTrimRange(project.trim, project.tab.totalBars));
  const [showFullSong, setShowFullSong] = useState(false);
  const [countInBeats, setCountInBeats] = useState(project.countInBeats || settings.defaultCountInBeats || 3);
  const [transportMode, setTransportMode] = useState<TransportMode>('record');
  const [syncOffsetMs, setSyncOffsetMs] = useState<number>(project.syncOffsetMs ?? 0);
  const [playbackRate, setPlaybackRate] = useState<number>(project.playbackRate ?? 1);
  const [preRollBars, setPreRollBars] = useState<PreRollBars>(project.preRollBars ?? 0);
  const [barNotes, setBarNotes] = useState<BarNote[]>(project.barNotes ?? []);
  const [selectedFxId, setSelectedFxId] = useState<string | null>(project.selectedFxPresetId ?? null);

  const [zoom, setZoom] = useState(1);
  const [tabTheme, setTabTheme] = useState<TabTheme>(settings.tabTheme);
  const [takesOpen, setTakesOpen] = useState(false);
  const [tunerOpen, setTunerOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const [sessionBanner, setSessionBanner] = useState<{ text: string; tone: 'info' | 'warning' | 'ready' } | null>(null);

  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(project.tab.waveform ?? []);
  const [isRealWaveform, setIsRealWaveform] = useState(false);

  const speedRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);

  // Web Audio input for Tuner & live VU meter
  const audioInput = useAudioInput(settings.tunerDeviceId ?? '');

  const [transport, setTransport] = useState<TransportState>(() =>
    createInitialTransportState(project.countInBeats || settings.defaultCountInBeats || 3, project.takes.length + 1)
  );
  const transportRef = useRef<TransportState>(transport);
  transportRef.current = transport;

  const countdownTimerRef = useRef<number | null>(null);
  const recStartedAtRef = useRef<number>(0);
  const hasActiveTakeRef = useRef<boolean>(false);
  const trimSyncTimerRef = useRef<number | null>(null);

  const [displayPosSec, setDisplayPosSec] = useState(0);
  const lastTelemetryAnchorRef = useRef<{ pos: number; ts: number; playing: boolean; rate: number }>({
    pos: 0,
    ts: performance.now(),
    playing: false,
    rate: playbackRate,
  });

  const timings = useMemo(() => buildMeasureTimings(project.tab), [project.tab]);
  const totalDurationSec = useMemo(
    () => Math.max(getTotalDurationFromTimings(timings), project.audioDurationSec || 0),
    [timings, project.audioDurationSec]
  );
  const trimBounds = useMemo(() => trimRangeToSeconds(timings, trim), [timings, trim]);
  const activeTrack = project.tab.tracks[selectedTrackIdx] ?? project.tab.tracks[0];
  const sections = useMemo(() => extractSections(activeTrack, project.tab.totalBars), [activeTrack, project.tab.totalBars]);
  const tuningName = useMemo(
    () => detectTuningLabel(activeTrack?.tuning, activeTrack?.isPercussion),
    [activeTrack?.tuning, activeTrack?.isPercussion]
  );
  const startSectionLabel = useMemo(
    () => getSectionAtBar(activeTrack, project.tab.totalBars, trimBounds.startBar),
    [activeTrack, project.tab.totalBars, trimBounds.startBar]
  );
  const barDurationSec = useMemo(() => {
    const t = timings[Math.max(0, trimBounds.startBar - 1)];
    return t ? t.durationSec : (4 * 60) / Math.max(40, project.bpm);
  }, [timings, trimBounds.startBar, project.bpm]);

  // Tab cursor position shifted by per-project Sync Offset (ms)
  const effectiveTabPosSec = Math.max(0, Math.min(totalDurationSec, displayPosSec + syncOffsetMs / 1000));
  const barPos = useMemo(() => secondsToBarPosition(timings, effectiveTabPosSec), [timings, effectiveTabPosSec]);

  const fxPresets = settings.fxPresets ?? [];
  const activeFxPreset = fxPresets.find((p) => p.id === selectedFxId) ?? null;

  // Close dropdown popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (speedOpen && speedRef.current && !speedRef.current.contains(e.target as Node)) setSpeedOpen(false);
      if (fxOpen && fxRef.current && !fxRef.current.contains(e.target as Node)) setFxOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpeedOpen(false);
        setFxOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [speedOpen, fxOpen]);

  const dispatchTransport = useCallback((evt: Parameters<typeof transitionTransport>[1]): TransportState => {
    const next = transitionTransport(transportRef.current, evt);
    transportRef.current = next;
    setTransport(next);
    return next;
  }, []);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  // Load real waveform peaks via ffmpeg (cached on disk)
  useEffect(() => {
    let alive = true;
    void window.coverflow.getAudioWaveform(project.id, 280).then((res) => {
      if (!alive || !res.peaks || res.peaks.length < 16) return;
      setWaveformPeaks(res.peaks);
      setIsRealWaveform(res.isReal);
    });
    return () => {
      alive = false;
    };
  }, [project.id, project.audioPath]);

  // Prepare REAPER / Mock session on open
  useEffect(() => {
    let alive = true;
    dispatchTransport({ type: 'PREPARE' });
    setDisplayPosSec(trimBounds.startSec);
    lastTelemetryAnchorRef.current = {
      pos: trimBounds.startSec,
      ts: performance.now(),
      playing: false,
      rate: playbackRate,
    };

    void window.coverflow.prepareSession(project.id).then((res) => {
      if (!alive) return;
      if (res.ok) {
        dispatchTransport({ type: 'PREPARE_OK' });
        if ((project.playbackRate ?? 1) !== 1) {
          void window.coverflow.setPlayrate(project.playbackRate ?? 1, true);
        }
        if (project.selectedFxPresetId) {
          const found = (settings.fxPresets ?? []).find((f) => f.id === project.selectedFxPresetId);
          if (found) void window.coverflow.applyFxChain(found);
        }
        setSessionBanner({
          text: res.message,
          tone: res.mode === 'reaper' ? 'ready' : 'warning',
        });
        window.setTimeout(() => {
          if (alive) setSessionBanner((prev) => (prev?.text === res.message ? null : prev));
        }, 4200);
      } else {
        dispatchTransport({ type: 'PREPARE_FAIL', error: res.message });
        setSessionBanner({ text: res.message, tone: 'warning' });
      }
    });

    return () => {
      alive = false;
      clearCountdownTimer();
      audioInput.stop();
      if (trimSyncTimerRef.current !== null) window.clearTimeout(trimSyncTimerRef.current);
      // Reset playrate back to 1.0 when leaving studio cleanly if desired
      void window.coverflow.setPlayrate(1, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Sync telemetry anchor from REAPER / Mock
  useEffect(() => {
    const playing = telemetry.playState === 1 || telemetry.playState === 5;
    lastTelemetryAnchorRef.current = {
      pos: telemetry.playPositionSec,
      ts: performance.now(),
      playing,
      rate: telemetry.playrate ?? playbackRate,
    };
    if (!playing) {
      setDisplayPosSec(telemetry.playPositionSec);
      mockAudio.resetBeatTracker();
      if (transportRef.current.phase === 'RECORDING' && Date.now() - recStartedAtRef.current > 700) {
        dispatchTransport({ type: 'STOP' });
      }
    } else if (telemetry.playState === 5 && transportRef.current.phase !== 'RECORDING') {
      // Pre-roll auto-punch crossed trimBounds.startSec and entered real recording!
      dispatchTransport({ type: 'RECORD_STARTED', cycleId: transportRef.current.cycleId });
    }
  }, [telemetry.playPositionSec, telemetry.playState, telemetry.playrate, telemetry.updatedAt, playbackRate, dispatchTransport]);

  // 60fps cursor interpolation loop scaled by playrate
  useEffect(() => {
    let rafId = 0;
    const step = () => {
      const anchor = lastTelemetryAnchorRef.current;
      if (anchor.playing) {
        const dt = Math.max(0, (performance.now() - anchor.ts) / 1000) * Math.max(0.5, anchor.rate || 1);
        const est = Math.min(totalDurationSec, anchor.pos + dt);
        setDisplayPosSec(est);
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [totalDurationSec]);

  // Optional subtle synthesized backing groove in Mock Mode ONLY
  useEffect(() => {
    if (!telemetry.isMock || !settings.mockSynthBacking) return;
    if (telemetry.playState !== 5 && telemetry.playState !== 1) return;
    const m = activeTrack?.measures.find((item) => item.number === barPos.bar);
    mockAudio.triggerMockGroove(barPos.bar, barPos.beat, barPos.bpm * playbackRate, m?.chord);
  }, [telemetry.isMock, telemetry.playState, settings.mockSynthBacking, barPos.bar, barPos.beat, barPos.bpm, playbackRate, activeTrack]);

  // Countdown driver (classic click count-in)
  const runCountdown = useCallback(
    (cycleId: number, beats: number, targetMode: TransportMode) => {
      clearCountdownTimer();
      const effectiveBpm = Math.max(30, project.bpm * Math.max(0.5, playbackRate));
      const beatMs = Math.max(240, Math.min(1300, Math.round(60000 / effectiveBpm)));
      let remaining = beats;

      const tick = () => {
        if (transportRef.current.cycleId !== cycleId || transportRef.current.phase !== 'COUNTDOWN') return;
        if (settings.metronomeEnabled) {
          mockAudio.playCountInClick(remaining === beats || remaining === 1);
        }
        if (remaining <= 1) {
          countdownTimerRef.current = window.setTimeout(() => {
            if (transportRef.current.cycleId !== cycleId || transportRef.current.phase !== 'COUNTDOWN') return;
            if (targetMode === 'practice') {
              void window.coverflow.startPractice(trimBounds.startSec, trimBounds.endSec, true);
              dispatchTransport({ type: 'STOP' });
              return;
            }
            recStartedAtRef.current = Date.now();
            hasActiveTakeRef.current = true;
            mockAudio.resetBeatTracker();
            void window.coverflow.startRecording(trimBounds.startSec, trimBounds.endSec, 0, barDurationSec).then((r) => {
              if (transportRef.current.cycleId !== cycleId) return;
              if (r.ok) {
                dispatchTransport({ type: 'RECORD_STARTED', cycleId });
              } else {
                hasActiveTakeRef.current = false;
                dispatchTransport({ type: 'STOP' });
                onNotify('Не удалось запустить запись в REAPER.', 'warning');
              }
            });
          }, beatMs);
          return;
        }
        remaining -= 1;
        dispatchTransport({ type: 'COUNTDOWN_TICK', cycleId });
        countdownTimerRef.current = window.setTimeout(tick, beatMs);
      };

      tick();
    },
    [clearCountdownTimer, project.bpm, playbackRate, settings.metronomeEnabled, trimBounds.startSec, trimBounds.endSec, barDurationSec, dispatchTransport, onNotify]
  );

  // Launch musical pre-roll auto-punch recording immediately
  const startPreRollRecord = useCallback(
    (cycleId: number) => {
      recStartedAtRef.current = Date.now();
      hasActiveTakeRef.current = true;
      mockAudio.resetBeatTracker();
      const preStart = Math.max(0, trimBounds.startSec - preRollBars * barDurationSec);
      setDisplayPosSec(preStart);
      void window.coverflow
        .startRecording(trimBounds.startSec, trimBounds.endSec, preRollBars, barDurationSec)
        .then((r) => {
          if (transportRef.current.cycleId !== cycleId) return;
          if (r.ok) {
            setSessionBanner({
              text: `Предзаезд ${preRollBars} такт(а) — автозапись включится ровно с такта ${trimBounds.startBar}`,
              tone: 'info',
            });
            window.setTimeout(() => {
              setSessionBanner((prev) => (prev?.text.includes('Предзаезд') ? null : prev));
            }, 3000);
          } else {
            hasActiveTakeRef.current = false;
            dispatchTransport({ type: 'STOP' });
            onNotify('Не удалось запустить Auto-punch запись в REAPER.', 'warning');
          }
        });
    },
    [trimBounds.startSec, trimBounds.endSec, trimBounds.startBar, preRollBars, barDurationSec, dispatchTransport, onNotify]
  );

  // Trim range sync
  const applyTrim = useCallback(
    (nextTrim: TrimRange, persistNow = false) => {
      const clamped = clampTrimRange(nextTrim, project.tab.totalBars);
      setTrim(clamped);
      const b = trimRangeToSeconds(timings, clamped);

      if (trimSyncTimerRef.current !== null) window.clearTimeout(trimSyncTimerRef.current);
      const commit = () => {
        void window.coverflow.updateProject(project.id, { trim: clamped });
        onProjectUpdated({ trim: clamped });
        void window.coverflow.setTimeSelection(b.startSec, b.endSec, transportRef.current.phase !== 'RECORDING');
        if (transportRef.current.phase !== 'RECORDING') {
          setDisplayPosSec(b.startSec);
        }
      };
      if (persistNow) commit();
      else trimSyncTimerRef.current = window.setTimeout(commit, 90);
    },
    [project.id, project.tab.totalBars, timings, onProjectUpdated]
  );

  const handleResetTrim = useCallback(() => {
    const full: TrimRange = { enabled: false, startBar: 1, endBar: project.tab.totalBars };
    setShowFullSong(false);
    applyTrim(full, true);
    onNotify('Обрезка сброшена — показан весь трек.', 'info');
  }, [project.tab.totalBars, applyTrim, onNotify]);

  const handleSeekSec = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(totalDurationSec, sec));
      setDisplayPosSec(clamped);
      lastTelemetryAnchorRef.current = {
        pos: clamped,
        ts: performance.now(),
        playing: telemetry.playState === 1 || telemetry.playState === 5,
        rate: playbackRate,
      };
      void window.coverflow.seekPosition(clamped);
    },
    [totalDurationSec, telemetry.playState, playbackRate]
  );

  const handleSeekToBar = useCallback(
    (bar: number, beatOffset = 0) => {
      handleSeekSec(barToSeconds(timings, bar, beatOffset));
    },
    [timings, handleSeekSec]
  );

  const handleStop = useCallback(() => {
    clearCountdownTimer();
    dispatchTransport({ type: 'STOP' });
    void window.coverflow.stopTransport();
    mockAudio.resetBeatTracker();
  }, [clearCountdownTimer, dispatchTransport]);

  const handlePrimaryAction = useCallback(() => {
    clearCountdownTimer();

    // Practice (Loop) mode: looped playback without recording/takes
    if (transportMode === 'practice') {
      hasActiveTakeRef.current = false;
      dispatchTransport({ type: 'RESET_IDLE' });
      setDisplayPosSec(trimBounds.startSec);
      void window.coverflow.startPractice(trimBounds.startSec, trimBounds.endSec, true);
      return;
    }

    const curPhase = transportRef.current.phase;
    const shouldDiscard =
      hasActiveTakeRef.current &&
      (curPhase === 'RECORDING' || curPhase === 'RESTARTING' || curPhase === 'STOPPED' || Boolean(telemetry.isPreRoll));

    if (!shouldDiscard) {
      if (preRollBars > 0 && trimBounds.startSec > 0.25) {
        const next = dispatchTransport({ type: 'RESET_IDLE' });
        startPreRollRecord(next.cycleId);
        return;
      }
      const next = dispatchTransport({ type: 'START_COUNTDOWN', beats: countInBeats });
      void window.coverflow.setTimeSelection(trimBounds.startSec, trimBounds.endSec, true);
      setDisplayPosSec(trimBounds.startSec);
      runCountdown(next.cycleId, next.countInTotal, 'record');
      return;
    }

    // Atomic discard & restart cycle
    hasActiveTakeRef.current = false;
    const next = dispatchTransport({ type: 'RESTART', beats: countInBeats });
    const myCycle = next.cycleId;
    setDisplayPosSec(trimBounds.startSec);
    mockAudio.resetBeatTracker();

    void window.coverflow.restartTake(trimBounds.startSec).then((res) => {
      if (transportRef.current.cycleId !== myCycle) return;
      if (res.ok) {
        if (res.deletedItems > 0) {
          setSessionBanner({
            text: `Неудачный дубль удалён (${res.deletedItems}) — повтор с такта ${trimBounds.startBar}`,
            tone: 'info',
          });
          window.setTimeout(() => {
            setSessionBanner((prev) => (prev?.text.includes('Неудачный дубль') ? null : prev));
          }, 2600);
        }
        if (preRollBars > 0 && trimBounds.startSec > 0.25) {
          dispatchTransport({ type: 'RESET_IDLE' });
          startPreRollRecord(transportRef.current.cycleId);
          return;
        }
        const countdownState = dispatchTransport({
          type: 'RESTART_BRIDGE_DONE',
          cycleId: myCycle,
          beats: countInBeats,
        });
        if (countdownState.phase === 'COUNTDOWN') {
          runCountdown(myCycle, countdownState.countInTotal, 'record');
        }
      } else {
        dispatchTransport({ type: 'RESTART_BRIDGE_FAIL', cycleId: myCycle, error: 'Ошибка перезапуска в REAPER.' });
        onNotify('Не удалось перезапустить дубль в REAPER.', 'warning');
      }
    });
  }, [
    clearCountdownTimer,
    transportMode,
    telemetry.isPreRoll,
    preRollBars,
    countInBeats,
    trimBounds.startSec,
    trimBounds.endSec,
    trimBounds.startBar,
    dispatchTransport,
    runCountdown,
    startPreRollRecord,
    onNotify,
  ]);

  const handleDone = useCallback(async () => {
    if (transportMode === 'practice') {
      handleStop();
      return;
    }
    clearCountdownTimer();
    const next = dispatchTransport({ type: 'FINISH_TAKE' });
    const myCycle = next.cycleId;
    const takeName = `${project.title} — Take ${next.takeNumber}`;

    try {
      await window.coverflow.markTakeDone(takeName);
      hasActiveTakeRef.current = false;
      if (transportRef.current.cycleId !== myCycle) return;
      const recordedDur = Math.max(
        1,
        Math.min(trimBounds.durationSec, Math.max(0, displayPosSec - trimBounds.startSec))
      );
      await window.coverflow.addTake(project.id, {
        createdAt: new Date().toISOString(),
        startBar: trimBounds.startBar,
        endBar: trimBounds.endBar,
        durationSec: recordedDur,
        status: 'kept',
        mode: telemetry.isMock ? 'mock' : 'reaper',
        note: trim.enabled ? `Фрагмент: такты ${trimBounds.startBar}–${trimBounds.endBar}` : 'Полная партия',
      });
      dispatchTransport({ type: 'FINISH_OK', cycleId: myCycle });
      onNotify(`Дубль «${takeName}» сохранён в историю.`, 'success');
      await onTakeSaved();
      onBack();
    } catch {
      dispatchTransport({ type: 'FINISH_FAIL', cycleId: myCycle, error: 'Не удалось сохранить дубль.' });
      onNotify('Ошибка сохранения дубля.', 'warning');
    }
  }, [transportMode, handleStop, clearCountdownTimer, dispatchTransport, project.id, project.title, trimBounds, trim.enabled, displayPosSec, telemetry.isMock, onTakeSaved, onNotify, onBack]);

  // Handlers ref for hotkeys
  const handlersRef = useRef({ handleStop, handlePrimaryAction, handleDone, handleResetTrim });
  handlersRef.current = { handleStop, handlePrimaryAction, handleDone, handleResetTrim };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (matchesCombo(e, settings.hotkeys.localStop)) {
        e.preventDefault();
        handlersRef.current.handleStop();
      } else if (matchesCombo(e, settings.hotkeys.localRestart)) {
        e.preventDefault();
        handlersRef.current.handlePrimaryAction();
      } else if (matchesCombo(e, settings.hotkeys.localDone)) {
        e.preventDefault();
        void handlersRef.current.handleDone();
      } else if (e.shiftKey && e.code === 'KeyT') {
        e.preventDefault();
        handlersRef.current.handleResetTrim();
      } else if (!e.ctrlKey && !e.altKey && e.code === 'KeyM') {
        e.preventDefault();
        void onSaveSettings({ metronomeEnabled: !settings.metronomeEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.hotkeys, settings.metronomeEnabled, onSaveSettings]);

  useEffect(() => {
    const unsub = window.coverflow.onGlobalHotkey((evt) => {
      if (evt.action === 'stop') handlersRef.current.handleStop();
      else if (evt.action === 'restart') handlersRef.current.handlePrimaryAction();
      else if (evt.action === 'done') void handlersRef.current.handleDone();
    });
    return unsub;
  }, []);

  // Project setting updaters
  const handleTrackSwitch = (idx: number) => {
    setSelectedTrackIdx(idx);
    const label = detectTuningLabel(project.tab.tracks[idx]?.tuning, project.tab.tracks[idx]?.isPercussion);
    void window.coverflow.updateProject(project.id, { selectedTrackIndex: idx, tuningLabel: label });
    onProjectUpdated({ selectedTrackIndex: idx, tuningLabel: label });
  };

  const handleSyncOffsetChange = (nextMs: number) => {
    const clamped = Math.max(-2000, Math.min(2000, Math.round(nextMs)));
    setSyncOffsetMs(clamped);
    void window.coverflow.updateProject(project.id, { syncOffsetMs: clamped });
    onProjectUpdated({ syncOffsetMs: clamped });
  };

  const handleSpeedChange = async (rate: number) => {
    const clamped = Math.max(0.5, Math.min(1, Number(rate.toFixed(2))));
    setPlaybackRate(clamped);
    void window.coverflow.updateProject(project.id, { playbackRate: clamped });
    onProjectUpdated({ playbackRate: clamped });
    const res = await window.coverflow.setPlayrate(clamped, true);
    if (!res.ok && !telemetry.isMock) {
      onNotify('Для смены скорости с сохранением строя запустите coverflow_bridge.lua v2.0.', 'warning');
    }
  };

  const handlePreRollChange = (bars: PreRollBars) => {
    setPreRollBars(bars);
    void window.coverflow.updateProject(project.id, { preRollBars: bars });
    onProjectUpdated({ preRollBars: bars });
  };

  const handleCountInChange = (beats: number) => {
    const clamped = Math.max(1, Math.min(16, Math.round(beats)));
    setCountInBeats(clamped);
    void window.coverflow.updateProject(project.id, { countInBeats: clamped });
    onProjectUpdated({ countInBeats: clamped });
  };

  const handleSaveBarNote = (note: BarNote | null, bar: number) => {
    const next = note
      ? [...barNotes.filter((n) => n.bar !== bar), note].sort((a, b) => a.bar - b.bar)
      : barNotes.filter((n) => n.bar !== bar);
    setBarNotes(next);
    void window.coverflow.updateProject(project.id, { barNotes: next });
    onProjectUpdated({ barNotes: next });
  };

  const handleSelectFx = async (preset: FxPreset | null) => {
    setFxOpen(false);
    setSelectedFxId(preset?.id ?? null);
    void window.coverflow.updateProject(project.id, { selectedFxPresetId: preset?.id ?? null });
    onProjectUpdated({ selectedFxPresetId: preset?.id ?? null });
    const res = await window.coverflow.applyFxChain(preset);
    if (res.message) {
      onNotify(res.message, res.ok ? 'success' : 'warning');
    }
  };

  const handleToggleTuner = () => {
    setTunerOpen((prev) => {
      const next = !prev;
      if (next && !audioInput.active) {
        void audioInput.start();
      }
      return next;
    });
  };

  const handleToggleTabTheme = () => {
    const next: TabTheme = tabTheme === 'dark' ? 'paper' : 'dark';
    setTabTheme(next);
    void onSaveSettings({ tabTheme: next });
  };

  const primaryInput = settings.inputTracks.find((t) => t.arm) ?? settings.inputTracks[0];
  const inputShort = primaryInput ? `Input ${primaryInput.inputChannel}: ${primaryInput.name}` : 'No Input';

  const statusPill = (() => {
    if (telemetry.connectionState === 'connected_lua') {
      return {
        label: 'REAPER LIVE',
        dot: 'bg-ready shadow-[0_0_8px_rgba(36,201,122,0.85)]',
        wrap: 'border-ready/35 bg-ready/10 text-[#5CE8A1]',
      };
    }
    if (telemetry.connectionState === 'http_only') {
      return {
        label: 'REAPER HTTP',
        dot: 'bg-warning',
        wrap: 'border-warning/35 bg-warning/10 text-[#FBC56B]',
      };
    }
    if (telemetry.isMock) {
      return {
        label: 'MOCK LIVE',
        dot: 'bg-accent shadow-[0_0_8px_rgba(37,166,245,0.8)]',
        wrap: 'border-accent/35 bg-accent/10 text-[#8BD7FF]',
      };
    }
    return {
      label: 'OFFLINE',
      dot: 'bg-record',
      wrap: 'border-record/35 bg-record/10 text-[#FF929E]',
    };
  })();

  const isPreRollActive = Boolean(
    telemetry.isPreRoll ||
      (preRollBars > 0 && telemetry.playState === 1 && transportMode === 'record' && displayPosSec < trimBounds.startSec - 0.05)
  );

  // Pick strongest live meter source
  const livePeakDb = audioInput.active ? Math.max(audioInput.peakDb, telemetry.guitarPeakDb) : telemetry.guitarPeakDb;
  const liveMeterSource = audioInput.active ? 'web' : telemetry.isMock ? 'mock' : 'reaper';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-canvas">
      {/* Compact Hardware Studio Header */}
      <header className="relative z-30 flex h-[58px] shrink-0 items-center justify-between gap-2.5 border-b border-white/[0.08] bg-gradient-to-b from-[#131822] to-[#0E1219] px-3">
        {/* Left: Back + Song + BPM & clickable Tuning badge (opens Tuner Popover!) */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Button variant="glass" size="sm" onClick={onBack} className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5">
            <ArrowLeft size={14} />
            <span className="hidden md:inline">Проекты</span>
          </Button>

          <div className="relative min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14px] font-bold leading-tight text-text-primary max-w-[290px]">
                {project.artist && !project.title.includes(project.artist)
                  ? project.title
                  : project.title}
              </h1>
              {transport.phase === 'RECORDING' && (
                <Badge tone="record" className="shrink-0">
                  <span className="rec-dot-active h-1.5 w-1.5 rounded-full bg-record" />
                  REC
                </Badge>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-secondary tabular-nums">
                {Math.round(project.bpm)} BPM
              </span>
              <button
                type="button"
                onClick={handleToggleTuner}
                title="Открыть хроматический тюнер"
                className={cn(
                  'cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-all',
                  tunerOpen
                    ? 'border-ready/60 bg-ready/20 text-[#5CE8A1] shadow-[0_0_10px_rgba(36,201,122,0.3)]'
                    : 'border-white/[0.12] bg-white/[0.05] text-text-primary hover:border-ready/45 hover:text-[#5CE8A1]'
                )}
              >
                {tuningName}
              </button>
            </div>

            {/* Anchored Chromatic Tuner Popover */}
            <TunerPopover
              open={tunerOpen}
              onClose={() => setTunerOpen(false)}
              tuning={activeTrack?.tuning ?? ['E', 'A', 'D', 'G', 'B', 'E']}
              stringCount={activeTrack?.stringCount ?? 6}
              isPercussion={activeTrack?.isPercussion}
              active={audioInput.active}
              error={audioInput.error}
              pitch={audioInput.pitch}
              clarity={audioInput.clarity}
              peakDb={audioInput.peakDb}
              devices={audioInput.devices}
              deviceId={audioInput.deviceId}
              onToggleCapture={() => (audioInput.active ? audioInput.stop() : void audioInput.start())}
              onSelectDevice={(id) => {
                void onSaveSettings({ tunerDeviceId: id });
                void audioInput.start(id);
              }}
            />
          </div>
        </div>

        {/* Center: Track Picker + Sync Offset (±ms) + Speed (50-100%) + FX Chain Preset */}
        <div className="flex items-center gap-2">
          <select
            id="track-switcher"
            value={selectedTrackIdx}
            onChange={(e) => handleTrackSwitch(Number(e.target.value))}
            aria-label="Выбор дорожки табулатуры"
            className="h-8 max-w-[225px] cursor-pointer rounded-lg border border-white/[0.12] bg-[#161C28] px-2.5 text-[12px] font-medium text-text-primary focus:border-accent focus:outline-none"
          >
            {project.tab.tracks.map((tr, i) => (
              <option key={tr.id} value={i}>
                {tr.name} ({tr.stringCount} стр.)
              </option>
            ))}
          </select>

          {/* Sync Offset ± ms */}
          <div
            className="hidden items-center gap-1 rounded-lg border border-white/[0.1] bg-[#121722] px-1.5 h-8 lg:flex"
            title="Микросдвиг курсора табов относительно аудио (Shift+клик = шаг 25ms, клик по значению = сброс в 0ms)"
          >
            <button
              type="button"
              onClick={() => handleSyncOffsetChange(0)}
              className="cursor-pointer px-1 font-mono text-[11px] text-text-secondary hover:text-white tabular-nums"
            >
              Sync:{' '}
              <span className={syncOffsetMs === 0 ? 'text-text-primary' : 'text-[#7FD0FF]'}>
                {syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => handleSyncOffsetChange(syncOffsetMs - (e.shiftKey ? 25 : 10))}
              aria-label="Уменьшить сдвиг синхронизации"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.08] bg-white/[0.04] font-mono text-[13px] text-text-primary hover:bg-white/[0.1]"
            >
              −
            </button>
            <button
              type="button"
              onClick={(e) => handleSyncOffsetChange(syncOffsetMs + (e.shiftKey ? 25 : 10))}
              aria-label="Увеличить сдвиг синхронизации"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.08] bg-white/[0.04] font-mono text-[13px] text-text-primary hover:bg-white/[0.1]"
            >
              +
            </button>
          </div>

          {/* Speed / Playrate (50% - 100% + Preserve Pitch) */}
          <div ref={speedRef} className="relative">
            <button
              type="button"
              onClick={() => setSpeedOpen((v) => !v)}
              className={cn(
                'flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-medium transition-colors tabular-nums',
                playbackRate < 0.99
                  ? 'border-accent/45 bg-accent/15 text-[#8BD7FF]'
                  : 'border-white/[0.1] bg-[#121722] text-text-primary hover:bg-white/[0.08]'
              )}
              title="Скорость воспроизведения (с сохранением строя в REAPER)"
            >
              Скорость: {Math.round(playbackRate * 100)}%
            </button>
            {speedOpen && (
              <div className="cf-popover absolute right-0 top-[calc(100%+8px)] z-40 w-[210px] rounded-xl p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-text-secondary">
                  <span>Темп (Preserve pitch)</span>
                  <span className="font-mono text-white tabular-nums">{Math.round(playbackRate * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={Math.round(playbackRate * 100)}
                  onChange={(e) => void handleSpeedChange(Number(e.target.value) / 100)}
                  className="spectrum-range w-full"
                />
                <div className="mt-2.5 grid grid-cols-3 gap-1">
                  {SPEED_PRESETS.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        void handleSpeedChange(rate);
                        setSpeedOpen(false);
                      }}
                      className={cn(
                        'h-6 cursor-pointer rounded-md font-mono text-[11px] font-medium transition-colors',
                        Math.abs(playbackRate - rate) < 0.01
                          ? 'bg-accent text-white'
                          : 'bg-white/[0.05] text-text-secondary hover:bg-white/[0.1] hover:text-white'
                      )}
                    >
                      {Math.round(rate * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* FX Chain Preset Picker */}
          <div ref={fxRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setFxOpen((v) => !v)}
              className={cn(
                'flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-medium transition-colors',
                activeFxPreset
                  ? 'border-accent/45 bg-accent/15 text-[#8BD7FF]'
                  : 'border-white/[0.1] bg-[#121722] text-text-secondary hover:text-text-primary'
              )}
              title="Быстрая FX-цепочка мониторинга (.RfxChain) — запись остаётся в чистый DI"
            >
              <Sliders size={13} />
              <span className="max-w-[82px] truncate">{activeFxPreset ? activeFxPreset.name : 'FX'}</span>
            </button>
            {fxOpen && (
              <div className="cf-popover absolute right-0 top-[calc(100%+8px)] z-40 w-[210px] rounded-xl p-2">
                <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                  FX-цепочка (DI-мониторинг)
                </div>
                <button
                  type="button"
                  onClick={() => void handleSelectFx(null)}
                  className={cn(
                    'flex h-7 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12px]',
                    !selectedFxId ? 'bg-accent/20 text-[#8BD7FF] font-semibold' : 'text-text-secondary hover:bg-white/[0.06] hover:text-white'
                  )}
                >
                  <span className="h-2 w-2 rounded-full bg-white/30" />
                  Без FX (чистый DI)
                </button>
                {fxPresets.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFxOpen(false);
                      onOpenSettings();
                    }}
                    className="mt-1 flex w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-white/[0.14] px-2 py-2 text-[11px] text-text-muted hover:text-white"
                  >
                    + Добавить .RfxChain в Настройках
                  </button>
                ) : (
                  <div className="mt-1 flex flex-col gap-0.5">
                    {fxPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => void handleSelectFx(p)}
                        className={cn(
                          'flex h-7 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12px]',
                          selectedFxId === p.id
                            ? 'bg-accent/20 text-[#8BD7FF] font-semibold'
                            : 'text-text-secondary hover:bg-white/[0.06] hover:text-white'
                        )}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color ?? '#22D3EE' }} />
                        <span className="truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Zoom / Theme / Takes / REAPER Status Hardware Pill + Settings */}
        <div className="flex shrink-0 items-center gap-1.5">
          {trim.enabled && (
            <Button
              variant={showFullSong ? 'default' : 'glass'}
              size="icon"
              onClick={() => setShowFullSong((v) => !v)}
              title={showFullSong ? 'Показать только обрезанные такты' : 'Показать весь трек с затемнением'}
              aria-label="Переключить показ полного трека"
              className="hidden xl:flex"
            >
              {showFullSong ? <Eye size={14} /> : <EyeSlash size={14} />}
            </Button>
          )}

          <div className="hidden items-center rounded-lg border border-white/[0.08] bg-[#121722] 2xl:flex">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
              aria-label="Уменьшить масштаб табов"
              className="flex h-7 w-6 cursor-pointer items-center justify-center text-text-secondary hover:text-white"
            >
              <MagnifyingGlassMinus size={12} />
            </button>
            <span className="min-w-[32px] text-center font-mono text-[9.5px] text-text-muted tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
              aria-label="Увеличить масштаб табов"
              className="flex h-7 w-6 cursor-pointer items-center justify-center text-text-secondary hover:text-white"
            >
              <MagnifyingGlassPlus size={12} />
            </button>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleToggleTabTheme}
            title={tabTheme === 'dark' ? 'Тёплая бумага (#EAE7E0)' : 'Тёмный холст'}
            aria-label="Переключить тему табулатуры"
          >
            {tabTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </Button>

          <Button
            variant={takesOpen ? 'default' : 'ghost'}
            size="icon"
            onClick={() => setTakesOpen((v) => !v)}
            title={`История дублей (${project.takes.length})`}
            aria-label="История дублей"
          >
            <ClockCounterClockwise size={15} />
          </Button>

          {/* Glowing Hardware Status Pill + inline Settings Gear */}
          <div className={cn('flex h-9 items-center gap-2 rounded-xl border px-2.5', statusPill.wrap)}>
            <span className={cn('h-2 w-2 shrink-0 rounded-full', statusPill.dot)} />
            <div className="hidden flex-col leading-tight sm:flex">
              <span className="text-[10px] font-bold tracking-wider">{statusPill.label}</span>
              <span className="max-w-[104px] truncate text-[9.5px] opacity-80">{inputShort}</span>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Настройки REAPER"
              aria-label="Открыть настройки"
              className="ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-current opacity-80 transition-opacity hover:bg-white/[0.1] hover:opacity-100"
            >
              <GearSix size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Missing audio banner */}
      {project.hasMissingAudio && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-warning/35 bg-warning/10 px-4 py-1.5 text-[12px] text-[#FBC56B]">
          <span className="flex items-center gap-2">
            <WarningCircle size={14} className="text-warning" />
            Аудиофайл минуса отсутствует (кэш мог быть очищен). Табулатура работает в обычном режиме.
          </span>
          <div className="flex items-center gap-2">
            {project.youtubeUrl && (
              <Button
                variant="glass"
                size="xs"
                onClick={async () => {
                  const res = await window.coverflow.downloadProjectAudio(project.id, project.youtubeUrl!);
                  if (res.ok && res.audioPath) {
                    onProjectUpdated({ audioPath: res.audioPath, hasMissingAudio: false });
                    onNotify('Минус успешно скачан заново.', 'success');
                  } else {
                    onNotify(res.error ?? 'Не удалось скачать минус.', 'warning');
                  }
                }}
              >
                Скачать снова
              </Button>
            )}
            <Button
              variant="glass"
              size="xs"
              onClick={async () => {
                const p = await window.coverflow.pickAudioFile();
                if (p) {
                  await window.coverflow.updateProject(project.id, { audioPath: p, hasMissingAudio: false });
                  onProjectUpdated({ audioPath: p, hasMissingAudio: false });
                  onNotify('Локальный аудиофайл привязан к проекту.', 'success');
                }
              }}
            >
              Выбрать файл
            </Button>
          </div>
        </div>
      )}

      {/* Main Tab Canvas + Collapsible Takes Drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-w-0 flex-1">
          {activeTrack ? (
            <TabRenderer
              track={activeTrack}
              timings={timings}
              trim={trim}
              showFullSong={showFullSong}
              theme={tabTheme}
              playPositionSec={effectiveTabPosSec}
              isPlayingOrRecording={telemetry.playState === 1 || telemetry.playState === 5}
              isRecording={transport.phase === 'RECORDING'}
              zoom={zoom}
              barNotes={barNotes}
              onSeekToBar={handleSeekToBar}
              onSetTrimStart={(bar) =>
                applyTrim(
                  { enabled: true, startBar: Math.min(bar, trim.enabled ? trim.endBar : project.tab.totalBars), endBar: trim.enabled ? trim.endBar : project.tab.totalBars },
                  true
                )
              }
              onSetTrimEnd={(bar) =>
                applyTrim(
                  { enabled: true, startBar: trim.enabled ? trim.startBar : 1, endBar: Math.max(bar, trim.enabled ? trim.startBar : 1) },
                  true
                )
              }
              onSaveBarNote={handleSaveBarNote}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-text-muted">
              В проекте нет дорожек табулатуры.
            </div>
          )}

          {/* Pre-roll subtle pill HUD */}
          {isPreRollActive && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2">
              <div className="cf-popover flex items-center gap-2 rounded-full border-accent/45 px-4 py-1.5 text-[12px] font-semibold text-[#8BD7FF]">
                <span className="rec-dot-active h-2 w-2 rounded-full bg-accent" />
                <span>
                  Предзаезд · такт {barPos.bar} → автозапись с такта {trimBounds.startBar}
                </span>
              </div>
            </div>
          )}

          {/* Bottom-center transient status banner (hidden during countdown HUD) */}
          {sessionBanner && transport.phase !== 'COUNTDOWN' && (
            <div
              className={cn(
                'cf-popover pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-[11.5px] font-medium',
                sessionBanner.tone === 'ready'
                  ? 'border-ready/45 text-[#5CE8A1]'
                  : sessionBanner.tone === 'warning'
                    ? 'border-warning/45 text-[#FBC56B]'
                    : 'border-accent/45 text-[#8BD7FF]'
              )}
            >
              {sessionBanner.text}
            </div>
          )}

          {/* Large Glass Count-in HUD */}
          {transport.phase === 'COUNTDOWN' && (
            <CountdownOverlay
              remaining={transport.countInRemaining}
              total={transport.countInTotal}
              startBar={trimBounds.startBar}
              sectionLabel={startSectionLabel}
              mode={transportMode}
            />
          )}
        </div>

        {/* Collapsible Takes History Drawer */}
        {takesOpen && (
          <aside className="flex w-[264px] shrink-0 flex-col border-l border-white/[0.08] bg-[#0D1119]">
            <div className="flex h-11 items-center justify-between border-b border-white/[0.07] px-3.5">
              <span className="text-[12.5px] font-semibold text-text-primary">История дублей</span>
              <span className="font-mono text-[11px] text-text-muted tabular-nums">{project.takes.length}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {project.takes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.12] p-4 text-center text-[11.5px] text-text-muted">
                  После нажатия «ГОТОВО» удачный дубль появится здесь.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {project.takes.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary">
                          <FileAudio size={13} className="text-ready" />
                          Дубль #{t.number}
                        </span>
                        <Badge tone={t.mode === 'reaper' ? 'ready' : 'accent'}>
                          {t.mode === 'reaper' ? 'REAPER' : 'Mock'}
                        </Badge>
                      </div>
                      <div className="mt-1 font-mono text-text-secondary tabular-nums">
                        Такты {t.startBar}–{t.endBar} · {formatTimeShort(t.durationSec)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-text-muted">{formatDateRu(t.createdAt)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Real Waveform Trim Timeline */}
      <TrimTimeline
        totalBars={project.tab.totalBars}
        timings={timings}
        trim={trim}
        sections={sections}
        waveform={waveformPeaks}
        isRealWaveform={isRealWaveform}
        playPositionSec={effectiveTabPosSec}
        totalDurationSec={totalDurationSec}
        isRecording={transport.phase === 'RECORDING'}
        onChangeTrim={(next) => applyTrim(next, false)}
        onResetTrim={handleResetTrim}
        onSeekSec={handleSeekSec}
      />

      {/* Bottom Hardware Transport Deck */}
      <TransportDeck
        transport={transport}
        transportMode={transportMode}
        telemetry={telemetry}
        hotkeys={settings.hotkeys}
        playPositionSec={displayPosSec}
        totalDurationSec={totalDurationSec}
        currentBar={barPos.bar}
        currentBeat={barPos.beat}
        beatsPerBar={barPos.beatsPerBar}
        timeSigLabel={`${project.timeSignature.numerator}/${project.timeSignature.denominator}`}
        bpm={barPos.bpm}
        playbackRate={playbackRate}
        countInBeats={countInBeats}
        preRollBars={preRollBars}
        metronomeEnabled={settings.metronomeEnabled}
        mockSynthBacking={settings.mockSynthBacking}
        inputTracks={settings.inputTracks}
        livePeakDb={livePeakDb}
        liveMeterSource={liveMeterSource}
        isPreRollActive={isPreRollActive}
        onModeChange={(m) => {
          setTransportMode(m);
          handleStop();
        }}
        onCountInChange={handleCountInChange}
        onPreRollChange={handlePreRollChange}
        onToggleMetronome={() => void onSaveSettings({ metronomeEnabled: !settings.metronomeEnabled })}
        onToggleMockSynth={() => void onSaveSettings({ mockSynthBacking: !settings.mockSynthBacking })}
        onStop={handleStop}
        onPrimaryAction={handlePrimaryAction}
        onDone={() => void handleDone()}
      />
    </div>
  );
}
