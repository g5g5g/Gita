import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  FadersHorizontal,
  FolderOpen,
  GearSix,
  PlugsConnected,
  WarningCircle,
} from '@phosphor-icons/react';
import type { InputTrackConfig, ReaperMode, ReaperTelemetry } from '@shared/types';
import { VuMeter } from '@/components/VuMeter';
import { cn } from '@/lib/utils';

export type NavSection = 'projects' | 'settings';

interface SidebarProps {
  activeSection: NavSection;
  telemetry: ReaperTelemetry;
  reaperMode: ReaperMode;
  reaperHost: string;
  reaperPort: number;
  inputTracks: InputTrackConfig[];
  onNavigate: (section: NavSection) => void;
  onQuickModeChange: (mode: ReaperMode) => void;
  onTestReaper: () => void;
}

export function CoverFlowLogo() {
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <filter id="cf-logo-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id="cf-logo-grad" x1="0" y1="0" x2="36" y2="36">
          <stop offset="0%" stopColor="#65D6FF" />
          <stop offset="100%" stopColor="#1D88E2" />
        </linearGradient>
      </defs>
      <g filter="url(#cf-logo-glow)">
        <rect x="4" y="15" width="3" height="6" rx="1.5" fill="url(#cf-logo-grad)" opacity="0.7" />
        <rect x="9.5" y="10" width="3" height="16" rx="1.5" fill="url(#cf-logo-grad)" opacity="0.9" />
        <rect x="15" y="6" width="3.2" height="24" rx="1.6" fill="#52C8FF" />
        <rect x="20.7" y="11" width="3" height="14" rx="1.5" fill="url(#cf-logo-grad)" opacity="0.92" />
        <rect x="26.2" y="13.5" width="3" height="9" rx="1.5" fill="url(#cf-logo-grad)" opacity="0.78" />
        <rect x="31.5" y="16" width="2.5" height="4" rx="1.25" fill="url(#cf-logo-grad)" opacity="0.55" />
      </g>
    </svg>
  );
}

export function Sidebar({
  activeSection,
  telemetry,
  reaperMode,
  reaperHost,
  reaperPort,
  inputTracks,
  onNavigate,
  onQuickModeChange,
  onTestReaper,
}: SidebarProps) {
  const [enginePopoverOpen, setEnginePopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enginePopoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setEnginePopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEnginePopoverOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [enginePopoverOpen]);

  const statusInfo = (() => {
    if (telemetry.connectionState === 'connected_lua') {
      return {
        label: 'LIVE / CONNECTED',
        dot: 'bg-ready shadow-[0_0_8px_rgba(36,201,122,0.85)]',
        ring: 'text-ready border-ready/45 bg-ready/10 shadow-[0_0_14px_rgba(36,201,122,0.22)]',
        text: 'text-[#4FE69B]',
        sub: `${reaperHost}:${reaperPort}`,
      };
    }
    if (telemetry.connectionState === 'http_only') {
      return {
        label: 'HTTP ONLY',
        dot: 'bg-warning shadow-[0_0_8px_rgba(245,166,35,0.75)]',
        ring: 'text-warning border-warning/45 bg-warning/10',
        text: 'text-[#FBC56B]',
        sub: 'Запустите Lua-мост',
      };
    }
    if (telemetry.isMock) {
      return {
        label: 'MOCK MODE',
        dot: 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.8)]',
        ring: 'text-[#52C8FF] border-accent/45 bg-accent/10',
        text: 'text-[#7FD0FF]',
        sub: `${reaperHost}:${reaperPort} · Симуляция`,
      };
    }
    return {
      label: 'OFFLINE',
      dot: 'bg-record shadow-[0_0_8px_rgba(239,77,94,0.8)]',
      ring: 'text-record border-record/45 bg-record/10',
      text: 'text-[#FF929E]',
      sub: 'REAPER не отвечает',
    };
  })();

  const primaryInput = inputTracks.find((t) => t.arm) ?? inputTracks[0];
  const inputLabel = primaryInput
    ? `Input ${primaryInput.inputChannel}${primaryInput.isStereo ? `/${primaryInput.inputChannel + 1}` : ''} (${primaryInput.name})`
    : 'No input';

  return (
    <aside className="relative flex h-full w-[228px] shrink-0 flex-col border-r border-white/[0.07] bg-gradient-to-b from-[#0E131B] to-[#0B0E14]">
      {/* Brand header */}
      <div className="flex h-[74px] items-center gap-3 px-5">
        <CoverFlowLogo />
        <div className="min-w-0">
          <div className="text-[19px] font-bold leading-none tracking-[-0.02em] text-text-primary">
            Gita
          </div>
        </div>
      </div>

      {/* Clean Navigation (no duplicate buttons) */}
      <nav className="flex-1 px-3.5 pt-2" aria-label="Основная навигация">
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className={cn(
            'mb-1.5 flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-4 text-[14px] font-semibold transition-all duration-150',
            activeSection === 'projects'
              ? 'cf-nav-active text-white'
              : 'border border-transparent text-text-secondary hover:bg-white/[0.05] hover:text-text-primary'
          )}
        >
          <FolderOpen size={19} weight={activeSection === 'projects' ? 'fill' : 'regular'} />
          <span>Проекты</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className={cn(
            'flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-4 text-[14px] font-medium transition-all duration-150',
            activeSection === 'settings'
              ? 'cf-nav-active text-white font-semibold'
              : 'border border-transparent text-text-secondary hover:bg-white/[0.05] hover:text-text-primary'
          )}
        >
          <GearSix size={19} weight={activeSection === 'settings' ? 'fill' : 'regular'} />
          <span>Настройки</span>
        </button>
      </nav>

      {/* Bottom Hardware Status Widgets */}
      <div className="flex flex-col gap-2.5 p-3.5">
        {/* Widget 1: REAPER ENGINE (clickable -> popover for Auto / Mock / Live) */}
        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setEnginePopoverOpen((v) => !v)}
            className="cf-glass-card w-full cursor-pointer rounded-xl p-3 text-left transition-all hover:border-white/[0.16]"
            aria-expanded={enginePopoverOpen}
            aria-haspopup="menu"
          >
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border',
                  statusInfo.ring
                )}
              >
                {telemetry.connectionState === 'connected_lua' ? (
                  <PlugsConnected size={16} weight="bold" />
                ) : telemetry.isMock ? (
                  <CheckCircle size={16} weight="fill" />
                ) : (
                  <WarningCircle size={16} weight="fill" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-primary">
                  REAPER ENGINE
                </div>
                <div className={cn('mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide', statusInfo.text)}>
                  <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', statusInfo.dot)} />
                  <span className="truncate">{statusInfo.label}</span>
                </div>
              </div>
            </div>
            <div className="mt-2 truncate font-mono text-[10.5px] text-text-muted tabular-nums">
              {statusInfo.sub}
            </div>
          </button>

          {enginePopoverOpen && (
            <div
              className="cf-popover absolute bottom-[calc(100%+8px)] left-0 right-0 z-40 rounded-xl p-3"
              role="menu"
            >
              <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-secondary">
                Режим движка REAPER
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-[#0B0E14] p-0.5 text-[11px] font-semibold">
                {(['auto', 'mock', 'real'] as ReaperMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onQuickModeChange(m);
                      setEnginePopoverOpen(false);
                    }}
                    className={cn(
                      'h-7 cursor-pointer rounded-md transition-all',
                      reaperMode === m
                        ? 'bg-accent text-white shadow-[0_0_12px_rgba(37,166,245,0.45)]'
                        : 'text-text-secondary hover:bg-white/[0.06] hover:text-text-primary'
                    )}
                  >
                    {m === 'auto' ? 'Auto' : m === 'mock' ? 'Mock' : 'Live'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onTestReaper();
                  setEnginePopoverOpen(false);
                }}
                className="mt-2 flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] text-[11.5px] font-medium text-text-primary transition-colors hover:bg-white/[0.09]"
              >
                <PlugsConnected size={13} />
                Проверить связь
              </button>
            </div>
          )}
        </div>

        {/* Widget 2: AUDIO INTERFACE */}
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="cf-glass-card w-full cursor-pointer rounded-xl p-3 text-left transition-all hover:border-white/[0.16]"
          title="Настроить аудиовходы"
        >
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-text-secondary">
              <FadersHorizontal size={15} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-text-primary">
                AUDIO INTERFACE
              </div>
              <div className="truncate text-[11px] text-text-secondary">{inputLabel}</div>
            </div>
          </div>
          <div className="mt-2.5">
            <VuMeter peakDb={telemetry.guitarPeakDb} compact />
          </div>
        </button>
      </div>
    </aside>
  );
}
