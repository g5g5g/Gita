import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { buildSyntheticWaveform, type MeasureTiming } from '@shared/sync';
import type { SectionSpan } from '@shared/music';
import type { TrimRange } from '@shared/types';
import { cn, formatTimeShort } from '@/lib/utils';

interface TrimTimelineProps {
  totalBars: number;
  timings: MeasureTiming[];
  trim: TrimRange;
  sections: SectionSpan[];
  waveform?: number[];
  isRealWaveform?: boolean;
  playPositionSec: number;
  totalDurationSec: number;
  isRecording: boolean;
  onChangeTrim: (next: TrimRange) => void;
  onResetTrim: () => void;
  onSeekSec: (sec: number) => void;
}

export function TrimTimeline({
  totalBars,
  timings,
  trim,
  sections,
  waveform,
  isRealWaveform = false,
  playPositionSec,
  totalDurationSec,
  isRecording,
  onChangeTrim,
  onResetTrim,
  onSeekSec,
}: TrimTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<'start' | 'end' | 'scrub' | null>(null);

  const peaks = useMemo(() => {
    const src = waveform && waveform.length >= 24 ? waveform : buildSyntheticWaveform('coverflow-default', 220);
    // Target ~180 crisp dual-mirrored bars across width
    const target = 180;
    if (src.length === target) return src;
    const res: number[] = [];
    for (let i = 0; i < target; i++) {
      const idx = Math.min(src.length - 1, Math.floor((i / target) * src.length));
      res.push(src[idx]);
    }
    return res;
  }, [waveform]);

  const effectiveStartBar = trim.enabled ? trim.startBar : 1;
  const effectiveEndBar = trim.enabled ? trim.endBar : totalBars;
  const startPct = ((effectiveStartBar - 1) / Math.max(1, totalBars)) * 100;
  const endPct = (effectiveEndBar / Math.max(1, totalBars)) * 100;
  const playPct = Math.max(0, Math.min(100, (playPositionSec / Math.max(0.1, totalDurationSec)) * 100));

  const startSec = timings[effectiveStartBar - 1]?.startSec ?? 0;
  const endSec = timings[effectiveEndBar - 1]?.endSec ?? totalDurationSec;

  const clientXToBar = useCallback(
    (clientX: number): { bar: number; sec: number } => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return { bar: 1, sec: 0 };
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const bar = Math.max(1, Math.min(totalBars, Math.floor(frac * totalBars) + 1));
      const sec = frac * totalDurationSec;
      return { bar, sec };
    },
    [totalBars, totalDurationSec]
  );

  const handlePointerDown = (mode: 'start' | 'end' | 'scrub', e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(mode);
    const { bar, sec } = clientXToBar(e.clientX);
    if (mode === 'scrub') {
      onSeekSec(sec);
    } else if (mode === 'start') {
      const nextStart = Math.min(bar, effectiveEndBar);
      onChangeTrim({
        enabled: !(nextStart === 1 && effectiveEndBar === totalBars),
        startBar: nextStart,
        endBar: effectiveEndBar,
      });
    } else if (mode === 'end') {
      const nextEnd = Math.max(bar, effectiveStartBar);
      onChangeTrim({
        enabled: !(effectiveStartBar === 1 && nextEnd === totalBars),
        startBar: effectiveStartBar,
        endBar: nextEnd,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const { bar, sec } = clientXToBar(e.clientX);
    if (dragging === 'scrub') {
      onSeekSec(sec);
    } else if (dragging === 'start') {
      const nextStart = Math.max(1, Math.min(bar, effectiveEndBar));
      onChangeTrim({
        enabled: !(nextStart === 1 && effectiveEndBar === totalBars),
        startBar: nextStart,
        endBar: effectiveEndBar,
      });
    } else if (dragging === 'end') {
      const nextEnd = Math.min(totalBars, Math.max(bar, effectiveStartBar));
      onChangeTrim({
        enabled: !(effectiveStartBar === 1 && nextEnd === totalBars),
        startBar: effectiveStartBar,
        endBar: nextEnd,
      });
    }
  };

  const handlePointerUp = () => setDragging(null);

  const updateStartInput = (raw: string) => {
    const val = Math.max(1, Math.min(totalBars, Math.floor(Number(raw) || 1)));
    const nextEnd = Math.max(val, effectiveEndBar);
    onChangeTrim({ enabled: !(val === 1 && nextEnd === totalBars), startBar: val, endBar: nextEnd });
  };

  const updateEndInput = (raw: string) => {
    const val = Math.max(1, Math.min(totalBars, Math.floor(Number(raw) || totalBars)));
    const nextStart = Math.min(effectiveStartBar, val);
    onChangeTrim({ enabled: !(nextStart === 1 && val === totalBars), startBar: nextStart, endBar: val });
  };

  const tickStep = totalBars <= 16 ? 2 : totalBars <= 32 ? 4 : totalBars <= 64 ? 8 : 12;

  return (
    <div className="shrink-0 border-t border-white/[0.08] bg-gradient-to-b from-[#111620] to-[#0D1118] px-4 pb-2 pt-2">
      {/* Section Labels Row directly above waveform (click any section to trim to it!) */}
      <div className="relative mb-1 flex h-5 items-center justify-between gap-2">
        <div className="relative h-full min-w-0 flex-1 overflow-hidden">
          {sections.length > 0 ? (
            sections.map((sec) => {
              const leftPct = ((sec.startBar - 1) / Math.max(1, totalBars)) * 100;
              const isActive = trim.enabled && trim.startBar === sec.startBar && trim.endBar === sec.endBar;
              return (
                <button
                  key={`${sec.label}-${sec.startBar}`}
                  type="button"
                  onClick={() =>
                    onChangeTrim({
                      enabled: !(sec.startBar === 1 && sec.endBar === totalBars),
                      startBar: sec.startBar,
                      endBar: sec.endBar,
                    })
                  }
                  title={`Обрезать под секцию «${sec.label}» (такты ${sec.startBar}–${sec.endBar})`}
                  style={{ left: `${Math.min(92, leftPct)}%` }}
                  className={cn(
                    'absolute top-0 inline-flex h-5 cursor-pointer items-center gap-1 whitespace-nowrap rounded px-1.5 text-[10.5px] font-medium transition-colors',
                    isActive
                      ? 'bg-accent/25 text-[#8BD7FF]'
                      : 'text-text-secondary hover:bg-white/[0.07] hover:text-white'
                  )}
                >
                  <span>{sec.label}</span>
                  <span className="font-mono text-[9px] text-text-muted tabular-nums">{sec.startBar}</span>
                </button>
              );
            })
          ) : (
            <span className="text-[10.5px] text-text-muted">
              Клик по шкале — перемотка · потяните синие ручки для обрезки тактов
            </span>
          )}
        </div>

        {/* Slim inline numeric trim inputs & reset */}
        <div className="flex shrink-0 items-center gap-2 text-[10.5px] text-text-secondary">
          {isRealWaveform && (
            <span className="hidden rounded border border-ready/30 bg-ready/10 px-1.5 py-0.5 font-mono text-[9.5px] text-[#5CE8A1] lg:inline">
              WAV
            </span>
          )}
          <div className="flex items-center gap-1 font-mono tabular-nums">
            <input
              type="number"
              min={1}
              max={totalBars}
              value={effectiveStartBar}
              onChange={(e) => updateStartInput(e.target.value)}
              aria-label="Начальный такт"
              className="cf-no-spin h-5 w-10 rounded border border-white/[0.1] bg-[#0B0E14] px-1 text-center text-[10.5px] text-text-primary focus:border-accent focus:outline-none"
            />
            <span className="text-text-muted">—</span>
            <input
              type="number"
              min={1}
              max={totalBars}
              value={effectiveEndBar}
              onChange={(e) => updateEndInput(e.target.value)}
              aria-label="Конечный такт"
              className="cf-no-spin h-5 w-10 rounded border border-white/[0.1] bg-[#0B0E14] px-1 text-center text-[10.5px] text-text-primary focus:border-accent focus:outline-none"
            />
            <span className="ml-1 hidden text-text-muted sm:inline">
              {formatTimeShort(startSec)}–{formatTimeShort(endSec)}
            </span>
          </div>
          {trim.enabled && (
            <button
              type="button"
              onClick={onResetTrim}
              className="inline-flex h-5 cursor-pointer items-center gap-1 rounded px-1.5 text-[10.5px] text-text-secondary hover:bg-white/[0.08] hover:text-white"
              title="Показать весь трек"
            >
              <ArrowCounterClockwise size={11} />
              Весь трек
            </button>
          )}
        </div>
      </div>

      {/* Dual-mirrored Real Waveform + Dedicated Bar Ruler + Glowing Trim Handles */}
      <div
        ref={trackRef}
        onPointerDown={(e) => handlePointerDown('scrub', e)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative flex h-[62px] w-full cursor-pointer select-none flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-[#080B11]"
        role="group"
        aria-label="Таймлайн волны и обрезки тактов"
      >
        {/* Full-height subtle vertical bar grid lines (behind numbers and waveform) */}
        <div className="pointer-events-none absolute inset-0">
          {Array.from({ length: totalBars }).map((_, i) => {
            const bar = i + 1;
            const left = (i / Math.max(1, totalBars)) * 100;
            return (
              <div
                key={`grid-${bar}`}
                className="absolute inset-y-0 border-l border-white/[0.045]"
                style={{ left: `${left}%` }}
              />
            );
          })}
        </div>

        {/* Dedicated top bar-number ruler strip (waveform NEVER overlaps digits) */}
        <div className="pointer-events-none relative z-[2] h-[16px] w-full shrink-0 border-b border-white/[0.05] bg-[#0B0F17]/90">
          {Array.from({ length: totalBars }).map((_, i) => {
            const bar = i + 1;
            const left = (i / Math.max(1, totalBars)) * 100;
            const isLast = bar === totalBars;
            const tooCloseToLast = !isLast && totalBars - bar < Math.max(2, tickStep * 0.65);
            const showLabel = bar === 1 || isLast || ((bar - 1) % tickStep === 0 && !tooCloseToLast);
            if (!showLabel) return null;
            return (
              <span
                key={`lbl-${bar}`}
                className={cn(
                  'absolute top-[2px] font-mono text-[9px] leading-none text-[#8495AE] tabular-nums',
                  isLast ? '-translate-x-full pr-1' : 'pl-1'
                )}
                style={{ left: `${left}%` }}
              >
                {bar}
              </span>
            );
          })}
        </div>

        {/* Dedicated waveform lane cleanly below the ruler */}
        <div className="pointer-events-none relative min-h-0 w-full flex-1 py-[4px]">
          {/* Subtle horizontal centerline */}
          <div className="absolute inset-x-0 top-1/2 h-[1px] bg-white/[0.04]" />

          {/* Dual-mirrored waveform bars (calm deeper studio cyan-blue) */}
          <div className="relative flex h-full w-full items-center gap-[1.5px] px-0.5">
            {peaks.map((amp, i) => {
              const posPct = (i / Math.max(1, peaks.length - 1)) * 100;
              const inside = posPct >= startPct && posPct <= endPct;
              const barH = Math.max(12, Math.round(amp * 88));
              return (
                <div
                  key={i}
                  className="flex-1 rounded-full transition-colors"
                  style={{
                    height: `${barH}%`,
                    background: inside
                      ? 'linear-gradient(180deg, #2C82B5 0%, #1D5F8F 50%, #154569 100%)'
                      : 'rgba(72, 88, 112, 0.28)',
                    opacity: inside ? 0.88 : 0.62,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Dimmed outside regions */}
        {startPct > 0 && (
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-[3] bg-[#04060A]/65"
            style={{ width: `${startPct}%` }}
          />
        )}
        {endPct < 100 && (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-[3] bg-[#04060A]/65"
            style={{ width: `${100 - endPct}%` }}
          />
        )}

        {/* Active Time Selection subtle border frame */}
        <div
          className={cn(
            'pointer-events-none absolute inset-y-0 z-[4] border-y',
            trim.enabled
              ? 'border-[#2C88C4]/75 bg-[#1D6FA5]/[0.06] shadow-[inset_0_0_20px_rgba(29,111,165,0.12)]'
              : 'border-transparent'
          )}
          style={{ left: `${startPct}%`, width: `${Math.max(0.5, endPct - startPct)}%` }}
        />

        {/* Left Trim Handle */}
        <div
          onPointerDown={(e) => handlePointerDown('start', e)}
          title={`Начало: такт ${effectiveStartBar}`}
          aria-label="Граница начала обрезки"
          className={cn(
            'absolute inset-y-0 z-10 flex w-3 -translate-x-1/2 cursor-ew-resize items-center justify-center rounded-sm transition-all',
            trim.enabled
              ? 'bg-gradient-to-b from-[#3A9AD5] to-[#1A6EA8] shadow-[0_0_12px_rgba(44,136,196,0.6)]'
              : 'bg-white/20 hover:bg-accent'
          )}
          style={{ left: `${startPct}%` }}
        >
          <div className="flex gap-[2px]">
            <span className="h-4 w-[1.5px] rounded-full bg-white/85" />
            <span className="h-4 w-[1.5px] rounded-full bg-white/85" />
          </div>
        </div>

        {/* Right Trim Handle */}
        <div
          onPointerDown={(e) => handlePointerDown('end', e)}
          title={`Конец: такт ${effectiveEndBar}`}
          aria-label="Граница конца обрезки"
          className={cn(
            'absolute inset-y-0 z-10 flex w-3 -translate-x-1/2 cursor-ew-resize items-center justify-center rounded-sm transition-all',
            trim.enabled
              ? 'bg-gradient-to-b from-[#3A9AD5] to-[#1A6EA8] shadow-[0_0_12px_rgba(44,136,196,0.6)]'
              : 'bg-white/20 hover:bg-accent'
          )}
          style={{ left: `${endPct}%` }}
        >
          <div className="flex gap-[2px]">
            <span className="h-4 w-[1.5px] rounded-full bg-white/85" />
            <span className="h-4 w-[1.5px] rounded-full bg-white/85" />
          </div>
        </div>

        {/* Live Playhead */}
        <div
          className={cn(
            'pointer-events-none absolute inset-y-0 z-20 w-[2px] -translate-x-1/2',
            isRecording
              ? 'bg-[#FF5A67] shadow-[0_0_8px_rgba(255,90,103,0.85)]'
              : 'bg-[#6BCBF5] shadow-[0_0_8px_rgba(107,203,245,0.85)]'
          )}
          style={{ left: `${playPct}%` }}
        />
      </div>
    </div>
  );
}
