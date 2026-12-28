import { cn } from '@/lib/utils';

export function CountdownOverlay({
  remaining,
  total,
  startBar,
  sectionLabel,
  mode = 'record',
}: {
  remaining: number;
  total: number;
  startBar: number;
  sectionLabel?: string | null;
  mode?: 'practice' | 'record';
}) {
  if (remaining <= 0) return null;
  const elapsed = total - remaining;
  const isPractice = mode === 'practice';

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/25 backdrop-blur-[1.5px]"
      aria-live="assertive"
      aria-label={`Отсчёт: ${remaining}`}
    >
      <div className="cf-popover flex min-w-[244px] flex-col items-center gap-3.5 rounded-2xl px-10 py-7">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
          {isPractice ? 'ОТСЧЁТ · РЕПЕТИЦИЯ' : 'ОТСЧЁТ ДО ЗАПИСИ'}
        </span>

        <span
          className="font-sans text-[76px] font-bold leading-none text-white tabular-nums"
          style={{
            textShadow: isPractice
              ? '0 0 28px rgba(37, 166, 245, 0.55)'
              : '0 0 28px rgba(56, 189, 248, 0.5)',
          }}
        >
          {remaining}
        </span>

        <div className="flex items-center gap-2.5">
          {Array.from({ length: total }).map((_, i) => {
            const isCurrent = i === elapsed;
            const isPast = i < elapsed;
            return (
              <span
                key={i}
                className={cn(
                  'h-3.5 w-3.5 rounded-full transition-all duration-150',
                  isCurrent
                    ? 'scale-110 bg-[#4DC3FF] shadow-[0_0_16px_rgba(77,195,255,0.9)]'
                    : isPast
                      ? 'bg-[#25A6F5]/65'
                      : 'bg-white/[0.16]'
                )}
              />
            );
          })}
        </div>

        <span className="text-[12px] font-medium text-text-secondary tabular-nums">
          Старт с такта {startBar}
          {sectionLabel ? ` · ${sectionLabel}` : ''}
        </span>
      </div>
    </div>
  );
}
