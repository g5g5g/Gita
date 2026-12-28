import { useEffect, useState } from 'react';
import { Keyboard } from '@phosphor-icons/react';
import { cn, displayKeycap, keyboardEventToCombo } from '@/lib/utils';

export function HotkeyRecorder({
  label,
  value,
  onChange,
  hasConflict,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  hasConflict?: boolean;
}) {
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturing(false);
        return;
      }
      const combo = keyboardEventToCombo(e);
      if (combo) {
        onChange(combo);
        setCapturing(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, onChange]);

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-text-primary">{label}</div>
        {hasConflict && (
          <div className="text-[11px] text-warning">Конфликт: эта клавиша уже назначена</div>
        )}
      </div>
      <button
        type="button"
        onClick={() => setCapturing((v) => !v)}
        className={cn(
          'inline-flex h-7 min-w-[116px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] font-medium transition-colors',
          capturing
            ? 'border-accent bg-accent/20 text-[#7FD0FF] shadow-[0_0_12px_rgba(37,166,245,0.3)]'
            : hasConflict
              ? 'border-warning bg-warning/15 text-[#FBC56B]'
              : 'border-white/[0.12] bg-white/[0.04] text-text-primary hover:bg-white/[0.08]'
        )}
      >
        <Keyboard size={13} />
        {capturing ? 'Нажмите...' : value ? displayKeycap(value) : 'Не задана'}
      </button>
    </div>
  );
}
