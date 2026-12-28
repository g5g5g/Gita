import {
  ArrowClockwise,
  CheckCircle,
  Metronome,
  Play,
  Record,
  Repeat,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
} from '@phosphor-icons/react';
import type {
  HotkeyConfig,
  InputTrackConfig,
  PreRollBars,
  ReaperTelemetry,
  TransportMode,
} from '@shared/types';
import type { TransportState } from '@shared/transportMachine';
import { Button } from '@/components/ui/Button';
import { VuMeter } from '@/components/VuMeter';
import { cn, displayKeycap, formatTimecode } from '@/lib/utils';

interface TransportDeckProps {
  transport: TransportState;
  transportMode: TransportMode;
  telemetry: ReaperTelemetry;
  hotkeys: HotkeyConfig;
  playPositionSec: number;
  totalDurationSec: number;
  currentBar: number;
  currentBeat: number;
  beatsPerBar: number;
  timeSigLabel: string;
  bpm: number;
  playbackRate: number;
  countInBeats: number;
  preRollBars: PreRollBars;
  metronomeEnabled: boolean;
  mockSynthBacking: boolean;
  inputTracks: InputTrackConfig[];
  livePeakDb: number;
  liveMeterSource: 'web' | 'reaper' | 'mock';
  isPreRollActive: boolean;
  onModeChange: (mode: TransportMode) => void;
  onCountInChange: (beats: number) => void;
  onPreRollChange: (bars: PreRollBars) => void;
  onToggleMetronome: () => void;
  onToggleMockSynth: () => void;
  onStop: () => void;
  onPrimaryAction: () => void;
  onDone: () => void;
}

export function TransportDeck({
  transport,
  transportMode,
  telemetry,
  hotkeys,
  playPositionSec,
  totalDurationSec,
  currentBar,
  currentBeat,
  beatsPerBar,
  timeSigLabel,
  bpm,
  playbackRate,
  countInBeats,
  preRollBars,
  metronomeEnabled,
  mockSynthBacking,
  inputTracks,
  livePeakDb,
  liveMeterSource,
  isPreRollActive,
  onModeChange,
  onCountInChange,
  onPreRollChange,
  onToggleMetronome,
  onToggleMockSynth,
  onStop,
  onPrimaryAction,
  onDone,
}: TransportDeckProps) {
  const isPractice = transportMode === 'practice';
  const isRecording = transport.phase === 'RECORDING';
  const isPlayingPractice = isPractice && telemetry.playState === 1;
  const isCounting = transport.phase === 'COUNTDOWN';
  const isRestarting = transport.phase === 'RESTARTING';
  const isSaving = transport.phase === 'SAVING';
  const isBusy = transport.phase === 'PREPARING' || isSaving;

  const primaryInput = inputTracks.find((t) => t.arm) ?? inputTracks[0];
  const activeChannelLabel = primaryInput
    ? `${primaryInput.isStereo ? `In ${primaryInput.inputChannel}/${primaryInput.inputChannel + 1}` : `In ${primaryInput.inputChannel}`} · ${primaryInput.name}`
    : 'Нет входа';

  const meterSub =
    liveMeterSource === 'web'
      ? 'Web Audio Input'
      : telemetry.isMock
        ? 'Mock DI Monitor'
        : 'REAPER DI Monitor';

  const cyclePreRoll = () => {
    const next: PreRollBars = preRollBars === 0 ? 1 : preRollBars === 1 ? 2 : 0;
    onPreRollChange(next);
  };

  return (
    <div className="flex h-[76px] shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] bg-gradient-to-b from-[#131924] to-[#0D1118] px-4">
      {/* Left: Timecode & Mode Switch */}
      <div className="flex items-center gap-4">
        <div className="flex min-w-[162px] flex-col">
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span
              className={cn(
                'text-[19px] font-bold tracking-tight',
                isRecording ? 'text-[#FF7D8A]' : isPreRollActive ? 'text-[#FBC56B]' : 'text-text-primary'
              )}
            >
              {formatTimecode(playPositionSec)}
            </span>
            <span className="text-[11px] text-text-muted">/ {formatTimecode(totalDurationSec)}</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-text-secondary tabular-nums">
            <span>
              Такт <strong className="text-text-primary">{currentBar}</strong> · {currentBeat}/{Math.round(beatsPerBar)}
            </span>
            <span className="text-white/20">·</span>
            <span>{timeSigLabel}</span>
            <span className="text-white/20">·</span>
            <span>{Math.round(bpm)} BPM</span>
            {playbackRate < 0.99 && (
              <span className="rounded bg-accent/20 px-1 text-[9.5px] text-[#7FD0FF]">
                {Math.round(playbackRate * 100)}%
              </span>
            )}
          </div>
        </div>

        {/* Tactile Practice (Loop) vs Record segmented switch */}
        <div
          className="hidden items-center rounded-xl border border-white/[0.1] bg-[#0B0E14] p-0.5 sm:flex"
          role="radiogroup"
          aria-label="Режим транспорта"
        >
          <button
            type="button"
            role="radio"
            aria-checked={isPractice}
            onClick={() => onModeChange('practice')}
            className={cn(
              'flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold transition-all',
              isPractice
                ? 'bg-accent/25 text-[#8BD7FF] border border-accent/45 shadow-[0_0_12px_rgba(37,166,245,0.28)]'
                : 'text-text-secondary border border-transparent hover:text-text-primary'
            )}
            title="Зацикленная репетиция без создания дублей в REAPER"
          >
            <Repeat size={13} />
            Репетиция
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!isPractice}
            onClick={() => onModeChange('record')}
            className={cn(
              'flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold transition-all',
              !isPractice
                ? 'bg-record/25 text-[#FF9AA4] border border-record/55 shadow-[0_0_12px_rgba(239,77,94,0.28)]'
                : 'text-text-secondary border border-transparent hover:text-text-primary'
            )}
            title="Строгий цикл одного чистого дубля с отсчётом"
          >
            ЗАПИСЬ
          </button>
        </div>
      </div>

      {/* Center: Hardware Tactile Transport Buttons */}
      <div className="flex items-center gap-2.5">
        <div className="flex flex-col items-center gap-0.5">
          <Button
            variant="glass"
            size="lg"
            disabled={isBusy}
            onClick={onStop}
            className="h-10 min-w-[96px] gap-2 rounded-xl"
            title={`Стоп (${displayKeycap(hotkeys.localStop)} / глобально ${displayKeycap(hotkeys.globalStop)})`}
          >
            <Stop size={15} weight="fill" />
            <span>STOP</span>
          </Button>
          <span className="font-mono text-[9.5px] text-text-muted">{displayKeycap(hotkeys.localStop)}</span>
        </div>

        <div className="flex flex-col items-center gap-0.5">
          {isPractice ? (
            <Button
              variant="primary"
              size="lg"
              disabled={isBusy}
              onClick={onPrimaryAction}
              className="h-10 min-w-[144px] gap-2 rounded-xl"
              title="Запустить/перезапустить зацикленную репетицию"
            >
              {isPlayingPractice ? <ArrowClockwise size={15} weight="bold" /> : <Play size={15} weight="fill" />}
              <span>{isPlayingPractice ? 'ПОВТОР' : 'ИГРАТЬ LOOP'}</span>
            </Button>
          ) : (
            <Button
              variant="danger"
              size="lg"
              disabled={isBusy}
              onClick={onPrimaryAction}
              className={cn(
                'h-10 min-w-[144px] gap-2 rounded-xl',
                isRecording && 'ring-2 ring-[#FF99A3]/60'
              )}
              title={
                isRecording || isCounting
                  ? `Стереть дубль и заново (${displayKeycap(hotkeys.localRestart)})`
                  : preRollBars > 0
                    ? `Запись с музыкальным предзаездом ${preRollBars} такт(а)`
                    : `Начать запись с отсчётом ${countInBeats}`
              }
            >
              {isRecording || isCounting || isRestarting || isPreRollActive ? (
                <>
                  <ArrowClockwise size={15} className={isRestarting ? 'animate-spin' : undefined} />
                  <span>{isRestarting ? 'СБРОС...' : 'RESTART'}</span>
                </>
              ) : (
                <>
                  <Record size={15} weight="fill" />
                  <span>ЗАПИСЬ</span>
                </>
              )}
            </Button>
          )}
          <span className="font-mono text-[9.5px] text-text-muted">{displayKeycap(hotkeys.localRestart)}</span>
        </div>

        <div className="flex flex-col items-center gap-0.5">
          <Button
            variant="success"
            size="lg"
            disabled={isBusy || isPractice}
            onClick={onDone}
            className="h-10 min-w-[126px] gap-2 rounded-xl"
            title={
              isPractice
                ? 'Переключитесь в режим ЗАПИСЬ, чтобы сохранить дубль'
                : `Зафиксировать удачный дубль (${displayKeycap(hotkeys.localDone)})`
            }
          >
            <CheckCircle size={16} weight="bold" />
            <span>ГОТОВО</span>
          </Button>
          <span className="font-mono text-[9.5px] text-text-muted">{displayKeycap(hotkeys.localDone)}</span>
        </div>
      </div>

      {/* Right: Count-in + Pre-roll + Metronome + Segmented VU Meter */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#0B0E14] p-0.5">
          {[3, 5].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onPreRollChange(0);
                onCountInChange(p);
              }}
              className={cn(
                'h-7 min-w-[28px] cursor-pointer rounded-lg px-2 font-mono text-[11.5px] font-semibold transition-all',
                preRollBars === 0 && countInBeats === p
                  ? 'bg-white/[0.14] text-white'
                  : 'text-text-muted hover:text-text-primary'
              )}
              title={`Классический отсчёт ${p} ударов`}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            onClick={cyclePreRoll}
            title="Музыкальный предзаезд (Auto-punch time selection): клик переключает Выкл / 1 такт / 2 такта"
            className={cn(
              'h-7 cursor-pointer rounded-lg px-2 text-[10.5px] font-semibold transition-all',
              preRollBars > 0
                ? 'bg-accent/25 text-[#8BD7FF] border border-accent/45'
                : 'text-text-muted border border-transparent hover:text-text-primary'
            )}
          >
            {preRollBars > 0 ? `Pre-${preRollBars}т` : 'Pre-roll'}
          </button>
          <button
            type="button"
            onClick={onToggleMetronome}
            title={metronomeEnabled ? 'Метроном отсчёта включён' : 'Метроном отсчёта выключен'}
            aria-label="Переключить звук отсчёта"
            className={cn(
              'flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors',
              metronomeEnabled ? 'text-accent hover:bg-white/[0.06]' : 'text-text-muted hover:text-text-primary'
            )}
          >
            <Metronome size={14} />
          </button>
          {telemetry.isMock && (
            <button
              type="button"
              onClick={onToggleMockSynth}
              title={mockSynthBacking ? 'Демо-синтез минуса (вкл)' : 'Демо-синтез минуса (выкл)'}
              aria-label="Переключить демо-синтез звука"
              className={cn(
                'flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors',
                mockSynthBacking ? 'text-warning hover:bg-white/[0.06]' : 'text-text-muted hover:text-text-primary'
              )}
            >
              {mockSynthBacking ? <SpeakerHigh size={14} /> : <SpeakerSlash size={14} />}
            </button>
          )}
        </div>

        <div className="hidden border-l border-white/[0.08] pl-3 xl:block">
          <VuMeter
            peakDb={livePeakDb}
            label={activeChannelLabel}
            sublabel={meterSub}
          />
        </div>
      </div>
    </div>
  );
}
