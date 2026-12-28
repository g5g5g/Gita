import { useMemo, useState } from 'react';
import {
  ArrowRight,
  FolderOpen,
  List,
  MagnifyingGlass,
  PencilSimple,
  Play,
  Plus,
  SquaresFour,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import type { Project, ProjectStatus } from '@shared/types';
import { formatRuCount } from '@shared/music';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CoverArt } from '@/components/CoverArt';
import { ProgressRing } from '@/components/ProgressRing';
import { MiniWaveform } from '@/components/MiniWaveform';
import { cn, formatDateRu } from '@/lib/utils';

interface ProjectsPageProps {
  projects: Project[];
  loading: boolean;
  onOpenProject: (id: string) => void;
  onNewProject: () => void;
  onOpenDemo: () => void;
  onEditProject: (project: Project) => void;
  onDeleteProject: (id: string) => void;
}

function getProjectProgress(p: Project): number {
  if (p.status === 'done') return 100;
  const kept = p.takes.filter((t) => t.status === 'kept').length;
  if (p.status === 'in_progress') {
    return Math.min(88, Math.max(42, 35 + kept * 20));
  }
  return 10;
}

function getWaveformWindow(p: Project): { start: number; end: number } {
  const total = Math.max(1, p.totalBars || 1);
  if (p.trim.enabled) {
    return {
      start: Math.max(0, (p.trim.startBar - 1) / total),
      end: Math.min(1, p.trim.endBar / total),
    };
  }
  if (p.takes.length > 0) {
    const t = p.takes[0];
    return {
      start: Math.max(0, (t.startBar - 1) / total),
      end: Math.min(1, t.endBar / total),
    };
  }
  return { start: 0.2, end: 0.52 };
}

export function ProjectsPage({
  projects,
  loading,
  onOpenProject,
  onNewProject,
  onOpenDemo,
  onEditProject,
  onDeleteProject,
}: ProjectsPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ProjectStatus>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: projects.length,
      inProgress: projects.filter((p) => p.status === 'in_progress').length,
      done: projects.filter((p) => p.status === 'done').length,
      takes: projects.reduce((sum, p) => sum + p.takes.filter((t) => t.status === 'kept').length, 0),
    }),
    [projects]
  );

  // Pick hero project: prefer most recent in_progress project, otherwise latest updated
  const heroProject = useMemo(() => {
    if (projects.length === 0) return null;
    return projects.find((p) => p.status === 'in_progress') ?? projects[0];
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.artist.toLowerCase().includes(q) ||
        (p.tuningLabel ?? '').toLowerCase().includes(q) ||
        (p.key ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, query, filter]);

  // In grid view without search/filter, show hero separately and list remaining (or all if <= 3)
  const gridProjects = useMemo(() => {
    if (viewMode === 'grid' && !query.trim() && filter === 'all' && heroProject && projects.length > 3) {
      return filtered.filter((p) => p.id !== heroProject.id);
    }
    return filtered;
  }, [filtered, heroProject, projects.length, query, filter, viewMode]);

  const heroStats = useMemo(() => {
    if (!heroProject) return null;
    const kept = heroProject.takes.filter((t) => t.status === 'kept').length;
    const win = getWaveformWindow(heroProject);
    const rangeStart = heroProject.trim.enabled
      ? heroProject.trim.startBar
      : heroProject.takes[0]?.startBar ?? 1;
    const rangeEnd = heroProject.trim.enabled
      ? heroProject.trim.endBar
      : heroProject.takes[0]?.endBar ?? heroProject.totalBars;
    return { kept, win, rangeStart, rangeEnd, pct: getProjectProgress(heroProject) };
  }, [heroProject]);

  const summaryLine = [
    formatRuCount(counts.all, 'проект', 'проекта', 'проектов'),
    counts.inProgress > 0 ? `${counts.inProgress} в процессе` : null,
    counts.takes > 0 ? formatRuCount(counts.takes, 'дубль', 'дубля', 'дублей') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="cf-hub-backdrop flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      {/* Sleek Hub Header */}
      <header className="flex h-[74px] shrink-0 items-center justify-between gap-4 px-7 pt-1">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-text-primary">
            Каверы и сессии
          </h1>
          <p className="mt-0.5 text-[12px] text-text-secondary tabular-nums">{summaryLine}</p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Pill Search */}
          <div className="relative w-[250px] lg:w-[290px]">
            <MagnifyingGlass
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск композиции или автора..."
              className="h-9 w-full rounded-full border border-white/[0.1] bg-[#131923]/85 pl-9 pr-3.5 text-[12.5px] text-text-primary placeholder:text-text-muted transition-colors focus:border-accent/70 focus:outline-none"
            />
          </div>

          <Button variant="primary" size="md" onClick={onNewProject} className="h-9 rounded-full px-4">
            <Plus size={15} weight="bold" />
            Новый кавер
          </Button>

          {/* Grid / Table toggle */}
          <div
            className="flex h-9 items-center rounded-full border border-white/[0.1] bg-[#131923]/85 p-0.5"
            role="group"
            aria-label="Режим отображения"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Карточки"
              aria-label="Отображение карточками"
              className={cn(
                'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors',
                viewMode === 'grid' ? 'bg-white/[0.12] text-text-primary' : 'text-text-muted hover:text-text-primary'
              )}
            >
              <SquaresFour size={16} weight={viewMode === 'grid' ? 'fill' : 'regular'} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="Таблица"
              aria-label="Отображение таблицей"
              className={cn(
                'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors',
                viewMode === 'table' ? 'bg-white/[0.12] text-text-primary' : 'text-text-muted hover:text-text-primary'
              )}
            >
              <List size={16} weight={viewMode === 'table' ? 'bold' : 'regular'} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7 pt-2">
        {loading ? (
          <div className="flex h-60 items-center justify-center text-[13px] text-text-muted">
            Загрузка проектов...
          </div>
        ) : projects.length === 0 ? (
          <div className="cf-glass-card mx-auto mt-10 flex max-w-[480px] flex-col items-center rounded-2xl px-8 py-12 text-center">
            <FolderOpen size={36} className="text-accent" />
            <h2 className="mt-3 text-[16px] font-semibold text-text-primary">Пока нет ни одного кавера</h2>
            <p className="mt-1.5 text-[12.5px] text-text-secondary">
              Вставьте ссылку Songsterr, импортируйте локальный таб (.gp5 / .txt / .json) или откройте готовый демо-рифф.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <Button variant="primary" size="md" onClick={onNewProject}>
                <Plus size={15} weight="bold" />
                Новый кавер
              </Button>
              <Button variant="glass" size="md" onClick={onOpenDemo}>
                <Play size={14} weight="fill" />
                Демо-рифф
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Hero Section: «Продолжить сессию» */}
            {heroProject && heroStats && !query.trim() && filter === 'all' && (
              <section>
                <h2 className="mb-2.5 text-[14px] font-semibold tracking-[-0.01em] text-text-primary">
                  Продолжить сессию
                </h2>
                <div
                  onClick={() => onOpenProject(heroProject.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenProject(heroProject.id);
                    }
                  }}
                  className="cf-hero-card group flex cursor-pointer flex-col gap-4 rounded-2xl p-5 transition-all hover:border-accent/40 lg:flex-row lg:items-center lg:gap-6"
                >
                  <CoverArt
                    title={heroProject.title}
                    artist={heroProject.artist}
                    youtubeVideoId={heroProject.youtubeVideoId}
                    coverImage={heroProject.coverImage}
                    coverIcon={heroProject.coverIcon}
                    coverColor={heroProject.coverColor}
                    size="hero"
                  />

                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-[22px] font-bold leading-tight tracking-[-0.02em] text-white group-hover:text-[#7FD0FF] transition-colors">
                          {heroProject.title}
                        </h3>
                        <p className="mt-1 text-[13px] text-text-secondary">
                          {heroProject.artist} · {heroProject.tuningLabel ?? 'E Standard'} · {Math.round(heroProject.bpm)} BPM ·{' '}
                          {formatRuCount(heroProject.totalBars, 'такт', 'такта', 'тактов')}
                          {heroProject.hasMissingAudio ? ' · нет аудио' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <ProgressRing
                          percent={heroStats.pct}
                          tone={heroProject.status === 'done' ? 'green' : 'cyan'}
                          size={72}
                          strokeWidth={5}
                        >
                          <span className="text-[10px] font-semibold text-white">
                            {formatRuCount(heroStats.kept, 'дубль', 'дубля', 'дублей')}
                          </span>
                          <span className="font-mono text-[9px] text-text-secondary tabular-nums">
                            {heroStats.rangeStart}–{heroStats.rangeEnd}
                          </span>
                        </ProgressRing>

                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <MiniWaveform
                            seed={`${heroProject.id}-${heroProject.title}`}
                            peaks={heroProject.waveformPeaks}
                            startRatio={heroStats.win.start}
                            endRatio={heroStats.win.end}
                            tone="cyan"
                            bars={56}
                            className="h-12 max-w-[320px]"
                          />
                          <div className="flex items-center gap-2">
                            <Badge
                              tone={
                                heroProject.status === 'done'
                                  ? 'ready'
                                  : heroProject.status === 'in_progress'
                                    ? 'accent'
                                    : 'neutral'
                              }
                            >
                              <span
                                className={cn(
                                  'h-1.5 w-1.5 rounded-full',
                                  heroProject.status === 'done'
                                    ? 'bg-ready'
                                    : heroProject.status === 'in_progress'
                                      ? 'bg-accent'
                                      : 'bg-text-muted'
                                )}
                              />
                              {heroProject.status === 'done'
                                ? 'ГОТОВО'
                                : heroProject.status === 'in_progress'
                                  ? 'В ПРОЦЕССЕ'
                                  : 'ЧЕРНОВИК'}
                            </Badge>
                            {heroProject.hasMissingAudio && (
                              <Badge tone="warning">
                                <Warning size={11} />
                                Нет аудио
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          variant="glass"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditProject(heroProject);
                          }}
                          title="Редактировать карточку и аватарку"
                          aria-label="Редактировать карточку проекта"
                          className="h-9 w-9 rounded-xl text-text-secondary hover:text-white"
                        >
                          <PencilSimple size={15} />
                        </Button>
                        <Button
                          variant="glass"
                          size="md"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProject(heroProject.id);
                          }}
                          className="h-9 shrink-0 rounded-xl px-4 text-[13px] font-semibold group-hover:border-accent/55 group-hover:bg-accent/15"
                        >
                          Открыть студию
                          <ArrowRight size={15} weight="bold" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Section: «Мои каверы» */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-text-primary">
                  Мои каверы
                </h2>
                <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#131923]/75 p-0.5 text-[11px]">
                  {([
                    { id: 'all', label: `Все (${counts.all})` },
                    { id: 'in_progress', label: `В процессе (${counts.inProgress})` },
                    { id: 'done', label: `Готово (${counts.done})` },
                    { id: 'draft', label: 'Черновики' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={cn(
                        'h-6 cursor-pointer rounded-full px-2.5 font-medium transition-colors',
                        filter === tab.id
                          ? 'bg-accent/20 text-[#7FD0FF]'
                          : 'text-text-muted hover:text-text-primary'
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {gridProjects.length === 0 ? (
                <div className="cf-glass-card rounded-2xl p-8 text-center text-[13px] text-text-muted">
                  По текущему фильтру проектов не найдено.
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {gridProjects.map((p) => {
                    const kept = p.takes.filter((t) => t.status === 'kept').length;
                    const pct = getProjectProgress(p);
                    const win = getWaveformWindow(p);
                    const isConfirming = confirmDeleteId === p.id;
                    const statusLabel =
                      p.status === 'done'
                        ? 'Готово'
                        : p.status === 'in_progress'
                          ? 'в работе'
                          : 'Черновик';
                    const ringTone =
                      p.status === 'done' ? 'green' : p.status === 'in_progress' ? 'cyan' : 'muted';

                    return (
                      <article
                        key={p.id}
                        className="cf-glass-card group flex flex-col gap-3.5 rounded-2xl p-4 transition-all hover:border-white/[0.18]"
                      >
                        {/* Top row: cover + title + artist + badges */}
                        <div className="flex items-start gap-3">
                          <CoverArt
                            title={p.title}
                            artist={p.artist}
                            youtubeVideoId={p.youtubeVideoId}
                            coverImage={p.coverImage}
                            coverIcon={p.coverIcon}
                            coverColor={p.coverColor}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-1">
                              <h3 className="truncate text-[14.5px] font-semibold leading-snug text-text-primary group-hover:text-[#7FD0FF] transition-colors">
                                {p.title}
                              </h3>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => onEditProject(p)}
                                  title="Редактировать карточку и аватарку"
                                  aria-label={`Редактировать ${p.title}`}
                                  className="cursor-pointer rounded-md p-1 text-text-muted opacity-65 transition-all hover:bg-white/[0.08] hover:text-white group-hover:opacity-100 focus:opacity-100"
                                >
                                  <PencilSimple size={13} />
                                </button>
                                {isConfirming ? (
                                  <Button
                                    variant="danger"
                                    size="xs"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      onDeleteProject(p.id);
                                    }}
                                  >
                                    Удалить?
                                  </Button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(p.id)}
                                    title="Удалить проект"
                                    aria-label={`Удалить проект ${p.title}`}
                                    className="cursor-pointer rounded-md p-1 text-text-muted opacity-0 transition-all hover:bg-record/15 hover:text-[#FF929E] group-hover:opacity-100 focus:opacity-100"
                                  >
                                    <Trash size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="truncate text-[12px] text-text-secondary">{p.artist}</div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-secondary">
                                {p.tuningLabel ?? 'E Standard'}
                              </span>
                              <span className="rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-secondary tabular-nums">
                                {Math.round(p.bpm)} BPM
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Middle row: circular ring + status + mini-waveform */}
                        <div className="flex items-center gap-3">
                          <ProgressRing percent={pct} tone={ringTone} size={50} strokeWidth={4}>
                            <span className="font-mono text-[11px] font-bold text-text-primary tabular-nums">
                              {pct}%
                            </span>
                          </ProgressRing>
                          <div className="min-w-0 shrink-0">
                            <div className="text-[12.5px] font-semibold text-text-primary">{statusLabel}</div>
                            <div className="text-[11px] text-text-muted tabular-nums">
                              {formatRuCount(kept, 'дубль', 'дубля', 'дублей')}
                            </div>
                          </div>
                          <MiniWaveform
                            seed={`${p.id}-${p.title}`}
                            peaks={p.waveformPeaks}
                            startRatio={win.start}
                            endRatio={win.end}
                            tone={p.status === 'done' ? 'muted' : 'cyan'}
                            bars={26}
                            className="h-9 min-w-[72px] flex-1 px-1.5"
                          />
                        </div>

                        {/* Bottom button */}
                        <Button
                          variant="glass"
                          size="md"
                          onClick={() => onOpenProject(p.id)}
                          className="h-8 w-full rounded-lg text-[12.5px] font-semibold"
                        >
                          Открыть
                        </Button>
                      </article>
                    );
                  })}
                </div>
              ) : (
                /* Dense Table View */
                <div className="cf-glass-card overflow-hidden rounded-2xl">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-white/[0.02] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                        <th className="px-4 py-3">Композиция</th>
                        <th className="px-3 py-3">Строй / BPM</th>
                        <th className="px-3 py-3">Статус</th>
                        <th className="px-3 py-3">Диапазон</th>
                        <th className="px-3 py-3">Дубли</th>
                        <th className="px-3 py-3">Обновлено</th>
                        <th className="px-4 py-3 text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((p) => {
                        const kept = p.takes.filter((t) => t.status === 'kept').length;
                        const isConfirming = confirmDeleteId === p.id;
                        return (
                          <tr
                            key={p.id}
                            onDoubleClick={() => onOpenProject(p.id)}
                            className="group border-b border-white/[0.05] last:border-b-0 transition-colors hover:bg-white/[0.04]"
                          >
                            <td className="px-4 py-2.5">
                              <button
                                type="button"
                                onClick={() => onOpenProject(p.id)}
                                className="flex cursor-pointer items-center gap-3 text-left"
                              >
                                <CoverArt
                                  title={p.title}
                                  artist={p.artist}
                                  youtubeVideoId={p.youtubeVideoId}
                                  coverImage={p.coverImage}
                                  coverIcon={p.coverIcon}
                                  coverColor={p.coverColor}
                                  size="sm"
                                />
                                <div>
                                  <div className="text-[13px] font-semibold text-text-primary group-hover:text-[#7FD0FF]">
                                    {p.title}
                                  </div>
                                  <div className="text-[11.5px] text-text-secondary">{p.artist}</div>
                                </div>
                              </button>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-text-secondary tabular-nums">
                              {p.tuningLabel ?? 'E Standard'} · {Math.round(p.bpm)} BPM
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge
                                tone={
                                  p.status === 'done'
                                    ? 'ready'
                                    : p.status === 'in_progress'
                                      ? 'accent'
                                      : 'neutral'
                                }
                              >
                                {p.status === 'done'
                                  ? 'Готово'
                                  : p.status === 'in_progress'
                                    ? 'В работе'
                                    : 'Черновик'}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-text-secondary tabular-nums">
                              {p.trim.enabled ? `Такты ${p.trim.startBar}–${p.trim.endBar}` : 'Весь трек'}
                            </td>
                            <td className="px-3 py-2.5 text-[12px] text-text-secondary tabular-nums">
                              {formatRuCount(kept, 'дубль', 'дубля', 'дублей')}
                            </td>
                            <td className="px-3 py-2.5 text-[11.5px] text-text-muted">
                              {formatDateRu(p.updatedAt)}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button variant="glass" size="sm" onClick={() => onOpenProject(p.id)}>
                                  Открыть
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => onEditProject(p)}
                                  title="Редактировать карточку и аватарку"
                                  aria-label={`Редактировать ${p.title}`}
                                  className="text-text-muted hover:text-white"
                                >
                                  <PencilSimple size={14} />
                                </Button>
                                {isConfirming ? (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      onDeleteProject(p.id);
                                    }}
                                  >
                                    Удалить?
                                  </Button>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setConfirmDeleteId(p.id)}
                                    aria-label={`Удалить проект ${p.title}`}
                                    className="text-text-muted hover:text-[#FF929E]"
                                  >
                                    <Trash size={14} />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
