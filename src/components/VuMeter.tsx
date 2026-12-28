import { cn } from '@/lib/utils';

interface VuMeterProps {
  /** Level in dBFS (-60..+6) */
  peakDb: number;
  label?: string;
  sublabel?: string;
  compact?: boolean;
  className?: string;
}

export function VuMeter({ peakDb, label, sublabel, compact = false, className }: VuMeterProps) {
  // Normalize -54..0 dB -> 0..100%
  const clamped = Math.max(-60, Math.min(3, Number.isFinite(peakDb) ? peakDb : -60));
  const pct = Math.max(2, Math.min(100, ((clamped + 54) / 54) * 100));
  const dbLabel = clamped <= -56 ? '-∞' : `${clamped > 0 ? '+' : ''}${clamped.toFixed(0)} dB`;

  if (compact) {
    return (
      <div className={cn('flex flex-col gap-1', className)}>
        <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${pct}%`,
              background:
                'linear-gradient(90deg, #1EA7FB 0%, #24C97A 58%, #F5C242 82%, #EF4D5E 100%)',
              boxShadow: pct > 12 ? '0 0 8px rgba(36, 201, 122, 0.4)' : undefined,
            }}
          />
        </div>
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full transition-[width] duration-100"
            style={{
              width: `${Math.max(2, pct * 0.88)}%`,
              background:
                'linear-gradient(90deg, #1EA7FB 0%, #24C97A 62%, #F5C242 88%, #EF4D5E 100%)',
              opacity: 0.72,
            }}
          />
        </div>
      </div>
    );
  }

  const segments = 24;
  const activeCount = Math.round((pct / 100) * segments);

  return (
    <div className={cn('flex min-w-[168px] flex-col gap-1', className)}>
      {(label || dbLabel) && (
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="truncate font-medium text-text-secondary">{label ?? 'Input'}</span>
          <span className="font-mono text-text-muted tabular-nums">{dbLabel}</span>
        </div>
      )}
      <div className="flex items-center gap-[2px]">
        {Array.from({ length: segments }).map((_, i) => {
          const lit = i < activeCount;
          const color =
            i < 13
              ? '#24C97A'
              : i < 19
                ? '#EAB308'
                : '#EF4D5E';
          return (
            <span
              key={i}
              className="h-[7px] flex-1 rounded-[1.5px] transition-colors duration-75"
              style={{
                backgroundColor: lit ? color : 'rgba(255,255,255,0.08)',
                boxShadow: lit && i >= 12 ? `0 0 5px ${color}66` : undefined,
              }}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between font-mono text-[8.5px] text-text-muted/80 tabular-nums">
        <span>-48</span>
        <span>-24</span>
        <span>-12</span>
        <span>-6</span>
        <span>0</span>
      </div>
      {sublabel && (
        <div className="flex items-center justify-between text-[9.5px] text-text-muted">
          <span className="truncate">{sublabel}</span>
        </div>
      )}
    </div>
  );
}
