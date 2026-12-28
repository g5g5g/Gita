import React from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'accent' | 'ready' | 'warning' | 'record';

const toneMap: Record<BadgeTone, string> = {
  neutral: 'bg-white/[0.05] text-text-secondary border-white/[0.1]',
  accent: 'bg-accent/15 text-[#7FD0FF] border-accent/35',
  ready: 'bg-ready/15 text-[#5CE8A1] border-ready/35',
  warning: 'bg-warning/15 text-[#FBC56B] border-warning/35',
  record: 'bg-record/15 text-[#FF929E] border-record/35',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none',
        toneMap[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
