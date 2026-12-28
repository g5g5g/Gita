import { useId } from 'react';
import { cn } from '@/lib/utils';

interface ProgressRingProps {
  /** Progress fraction 0..100 */
  percent: number;
  tone?: 'cyan' | 'green' | 'muted';
  size?: number;
  strokeWidth?: number;
  children?: React.ReactNode;
  className?: string;
}

export function ProgressRing({
  percent,
  tone = 'cyan',
  size = 56,
  strokeWidth = 4.5,
  children,
  className,
}: ProgressRingProps) {
  const filterId = useId();
  const safePct = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth * 2) / 2;
  const cx = size / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (safePct / 100) * circumference;

  const strokeColor =
    tone === 'green' ? '#24C97A' : tone === 'cyan' ? '#25A6F5' : '#4C5B73';
  const trackColor = 'rgba(255,255,255,0.09)';

  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        {tone !== 'muted' && (
          <defs>
            <filter id={filterId} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        )}
        <circle
          cx={cx}
          cy={cx}
          r={r}
          fill="rgba(10, 14, 21, 0.55)"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        {safePct > 0 && (
          <circle
            cx={cx}
            cy={cx}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            filter={tone !== 'muted' ? `url(#${filterId})` : undefined}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        {children}
      </div>
    </div>
  );
}
