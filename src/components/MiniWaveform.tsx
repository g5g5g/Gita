import { useMemo } from 'react';
import { buildSyntheticWaveform } from '@shared/sync';
import { cn } from '@/lib/utils';

interface MiniWaveformProps {
  seed: string;
  peaks?: number[];
  startRatio?: number;
  endRatio?: number;
  tone?: 'cyan' | 'muted';
  bars?: number;
  className?: string;
}

export function MiniWaveform({
  seed,
  peaks,
  startRatio = 0.25,
  endRatio = 0.55,
  tone = 'cyan',
  bars = 48,
  className,
}: MiniWaveformProps) {
  const data = useMemo(() => {
    const src = peaks && peaks.length >= 16 ? peaks : buildSyntheticWaveform(seed, bars);
    if (src.length === bars) return src;
    const res: number[] = [];
    for (let i = 0; i < bars; i++) {
      const idx = Math.min(src.length - 1, Math.floor((i / bars) * src.length));
      res.push(src[idx]);
    }
    return res;
  }, [peaks, seed, bars]);

  const lo = Math.max(0, Math.min(1, startRatio));
  const hi = Math.max(lo, Math.min(1, endRatio));

  return (
    <div
      className={cn(
        'relative flex h-10 items-center gap-[2px] overflow-hidden rounded-lg border border-white/[0.06] bg-[#0B0F16]/75 px-2',
        className
      )}
      aria-hidden="true"
    >
      {/* Active range ambient wash */}
      {tone === 'cyan' && hi > lo && (
        <div
          className="pointer-events-none absolute inset-y-0 border-x border-accent/55 bg-accent/[0.09]"
          style={{ left: `${lo * 100}%`, width: `${Math.max(4, (hi - lo) * 100)}%` }}
        />
      )}
      {data.map((amp, i) => {
        const pos = i / Math.max(1, data.length - 1);
        const inside = pos >= lo && pos <= hi;
        const pctHeight = Math.max(14, Math.min(92, Math.round(amp * 86)));
        return (
          <div
            key={i}
            className="flex-1 rounded-full transition-colors"
            style={{
              height: `${pctHeight}%`,
              backgroundColor:
                tone === 'cyan' && inside
                  ? '#2576A8'
                  : 'rgba(84, 102, 128, 0.3)',
              boxShadow: tone === 'cyan' && inside ? '0 0 4px rgba(37, 118, 168, 0.3)' : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
