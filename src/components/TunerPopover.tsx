import { useEffect, useMemo, useRef } from 'react';
import { Microphone, MicrophoneSlash, WarningCircle, X } from '@phosphor-icons/react';
import {
  detectTuningLabel,
  findClosestTargetString,
  tuningToTargetStrings,
  type PitchNoteInfo,
} from '@shared/music';
import { cn } from '@/lib/utils';

interface TunerPopoverProps {
  open: boolean;
  onClose: () => void;
  tuning: string[];
  stringCount: number;
  isPercussion?: boolean;
  active: boolean;
  error: string | null;
  pitch: PitchNoteInfo | null;
  clarity: number;
  peakDb: number;
  devices: MediaDeviceInfo[];
  deviceId: string;
  onToggleCapture: () => void;
  onSelectDevice: (id: string) => void;
}

export function TunerPopover({
  open,
  onClose,
  tuning,
  stringCount,
  isPercussion,
  active,
  error,
  pitch,
  clarity,
  peakDb,
  devices,
  deviceId,
  onToggleCapture,
  onSelectDevice,
}: TunerPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const targets = useMemo(() => tuningToTargetStrings(tuning, stringCount), [tuning, stringCount]);
  const tuningName = useMemo(() => detectTuningLabel(tuning, isPercussion), [tuning, isPercussion]);

  const activeString = useMemo(() => {
    if (!pitch || clarity < 0.65) return null;
    return findClosestTargetString(pitch.freq, targets);
  }, [pitch, clarity, targets]);

  if (!open) return null;

  const hasReading = Boolean(active && pitch && clarity >= 0.62);
  const cents = hasReading ? pitch!.cents : 0;
  const inTune = hasReading && Math.abs(cents) <= 5;
  const needleAngle = (Math.max(-50, Math.min(50, cents)) / 50) * 42; // degrees

  const statusText = !active
    ? 'ОЖИДАНИЕ'
    : !hasReading
      ? 'СЫГРАЙТЕ СТРУНУ'
      : inTune
        ? 'В ТОНЕ'
        : cents < 0
          ? 'НИЖЕ'
          : 'ВЫШЕ';

  const statusColor = inTune
    ? 'text-[#39E58F]'
    : hasReading
      ? 'text-[#F5B942]'
      : 'text-text-muted';

  return (
    <div
      ref={ref}
      className="cf-popover absolute left-0 top-[calc(100%+10px)] z-40 w-[264px] rounded-2xl p-4"
      role="dialog"
      aria-label="Хроматический тюнер"
    >
      {/* Top little pointer arrow aligned under tuning badge */}
      <div className="absolute -top-[6px] left-[86px] h-3 w-3 rotate-45 border-l border-t border-white/[0.14] bg-[#161C27]" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-secondary">
            Тюнер · {tuningName}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleCapture}
            title={active ? 'Выключить микрофон/вход' : 'Включить захват входа'}
            className={cn(
              'flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2 text-[10px] font-medium transition-colors',
              active
                ? 'border-ready/45 bg-ready/15 text-[#5CE8A1]'
                : 'border-white/[0.12] bg-white/[0.05] text-text-secondary hover:text-text-primary'
            )}
          >
            {active ? <Microphone size={11} weight="fill" /> : <MicrophoneSlash size={11} />}
            {active ? 'ВКЛ' : 'ВЫКЛ'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть тюнер"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-white/[0.08] hover:text-text-primary"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Arc Cents Scale (-50 .. 0 .. +50) */}
      <div className="relative mt-2.5 flex flex-col items-center">
        <svg viewBox="0 0 220 68" className="w-full overflow-visible">
          {/* Scale labels */}
          <text x="16" y="34" fill="#6E7F98" className="font-mono text-[10px]">
            -50
          </text>
          <text x="110" y="10" textAnchor="middle" fill="#9FB0C8" className="font-mono text-[10px] font-semibold">
            0
          </text>
          <text x="204" y="34" textAnchor="end" fill="#6E7F98" className="font-mono text-[10px]">
            +50
          </text>

          {/* Arc tick marks */}
          {Array.from({ length: 21 }).map((_, idx) => {
            const val = -50 + idx * 5;
            const angle = ((val / 50) * 42 - 90) * (Math.PI / 180);
            const isMajor = idx % 5 === 0;
            const rOuter = 74;
            const rInner = isMajor ? 63 : 67;
            const cx = 110;
            const cy = 92;
            const x1 = cx + Math.cos(angle) * rInner;
            const y1 = cy + Math.sin(angle) * rInner;
            const x2 = cx + Math.cos(angle) * rOuter;
            const y2 = cy + Math.sin(angle) * rOuter;
            const isCenter = idx === 10;
            return (
              <line
                key={val}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isCenter ? '#24C97A' : isMajor ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.2)'}
                strokeWidth={isCenter ? 2.4 : isMajor ? 1.5 : 1}
                strokeLinecap="round"
              />
            );
          })}

          {/* Needle indicator */}
          <g transform={`rotate(${needleAngle} 110 92)`} className="transition-transform duration-100 ease-out">
            <line
              x1="110"
              y1="20"
              x2="110"
              y2="46"
              stroke={inTune ? '#24C97A' : hasReading ? '#F5B942' : '#5F7089'}
              strokeWidth="3"
              strokeLinecap="round"
              style={{
                filter: inTune
                  ? 'drop-shadow(0 0 6px rgba(36,201,122,0.85))'
                  : hasReading
                    ? 'drop-shadow(0 0 5px rgba(245,185,66,0.75))'
                    : undefined,
              }}
            />
          </g>
        </svg>

        {/* Big note readout */}
        <div className="-mt-5 flex flex-col items-center">
          <div
            className={cn(
              'font-sans text-[44px] font-bold leading-none tracking-tight tabular-nums',
              inTune ? 'text-[#4DF09F]' : 'text-text-primary'
            )}
            style={inTune ? { textShadow: '0 0 22px rgba(36,201,122,0.45)' } : undefined}
          >
            {hasReading ? (
              <>
                {pitch!.note}
                <span className="ml-0.5 text-[24px] font-semibold text-text-secondary">{pitch!.octave}</span>
              </>
            ) : activeString ? (
              <>
                {activeString.noteName}
                <span className="ml-0.5 text-[24px] font-semibold text-text-secondary">{activeString.octave}</span>
              </>
            ) : (
              targets[0]?.noteName ?? 'D'
            )}
          </div>
          <div className="mt-1 font-mono text-[12px] font-medium text-text-secondary tabular-nums">
            {hasReading ? `${cents > 0 ? '+' : ''}${cents} ct · ${pitch!.freq.toFixed(1)} Hz` : '0 ct'}
          </div>
          <div className={cn('mt-0.5 text-[10.5px] font-semibold tracking-[0.08em]', statusColor)}>
            {statusText}
          </div>
        </div>
      </div>

      {/* Target Strings Row */}
      <div className="mt-3.5 flex items-center justify-center gap-1.5">
        {targets.map((s) => {
          const isMatched = activeString?.stringNumber === s.stringNumber;
          return (
            <div
              key={s.stringNumber}
              title={`Струна ${s.stringNumber}: ${s.noteName}${s.octave} (${s.freq} Hz)`}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[12.5px] font-semibold transition-all',
                isMatched && inTune
                  ? 'border-[#39E58F] bg-[#24C97A] text-[#052014] shadow-[0_0_14px_rgba(36,201,122,0.65)]'
                  : isMatched
                    ? 'border-accent bg-accent/25 text-white shadow-[0_0_12px_rgba(37,166,245,0.45)]'
                    : 'border-white/[0.14] bg-white/[0.04] text-text-secondary'
              )}
            >
              {s.label}
            </div>
          );
        })}
      </div>

      {/* Input level bar + optional device picker */}
      <div className="mt-3 flex flex-col gap-2 border-t border-white/[0.08] pt-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-text-muted">Уровень</span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${Math.max(2, Math.min(100, ((peakDb + 54) / 54) * 100))}%`,
                background: 'linear-gradient(90deg, #1EA7FB, #24C97A)',
              }}
            />
          </div>
        </div>

        {devices.length > 0 && (
          <select
            value={deviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            aria-label="Аудиовход тюнера"
            className="h-6 w-full cursor-pointer rounded-md border border-white/[0.1] bg-[#0B0F16] px-2 text-[10.5px] text-text-secondary focus:border-accent focus:outline-none"
          >
            <option value="">Вход по умолчанию</option>
            {devices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Аудиовход ${i + 1}`}
              </option>
            ))}
          </select>
        )}

        {error && (
          <div className="flex items-start gap-1.5 rounded-lg border border-warning/35 bg-warning/10 px-2.5 py-1.5 text-[10.5px] leading-snug text-[#FBC56B]">
            <WarningCircle size={13} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
