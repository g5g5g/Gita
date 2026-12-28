import { useEffect, useState } from 'react';
import {
  CheckCircle,
  DownloadSimple,
  FileAudio,
  FileText,
  Globe,
  HardDrive,
  Play,
  SpinnerGap,
  WarningCircle,
} from '@phosphor-icons/react';
import type {
  DownloadProgress,
  ProjectWithTab,
  SongsterrImportResult,
  YtDlpStatus,
} from '@shared/types';
import { detectTuningLabel, formatRuCount } from '@shared/music';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { CoverArt } from '@/components/CoverArt';
import { cn } from '@/lib/utils';

interface NewProjectModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onProjectCreated: (project: ProjectWithTab) => void;
  onOpenDemo: () => void;
}

export function NewProjectModal({
  open,
  onOpenChange,
  onProjectCreated,
  onOpenDemo,
}: NewProjectModalProps) {
  const [tabMode, setTabMode] = useState<'songsterr' | 'local'>('songsterr');

  // Songsterr state
  const [songsterrUrl, setSongsterrUrl] = useState('');
  const [overrideYtUrl, setOverrideYtUrl] = useState('');
  const [overrideAudioPath, setOverrideAudioPath] = useState('');
  const [selectedTrackIndex, setSelectedTrackIndex] = useState(0);
  const [downloadAudio, setDownloadAudio] = useState(true);
  const [preview, setPreview] = useState<SongsterrImportResult | null>(null);
  const [ytDlp, setYtDlp] = useState<YtDlpStatus | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Local state
  const [localTitle, setLocalTitle] = useState('');
  const [localArtist, setLocalArtist] = useState('');
  const [localBpm, setLocalBpm] = useState('120');
  const [localTabPath, setLocalTabPath] = useState('');
  const [localAudioPath, setLocalAudioPath] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setProgress(null);
    void window.coverflow.checkYtDlp().then(setYtDlp);
    const unsub = window.coverflow.onDownloadProgress((p) => setProgress(p));
    return unsub;
  }, [open]);

  const handlePreviewSongsterr = async () => {
    if (!songsterrUrl.trim()) {
      setErrorMsg('Вставьте ссылку Songsterr или числовой ID песни.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setPreview(null);
    setSelectedTrackIndex(0);
    try {
      const res = await window.coverflow.fetchSongsterrPreview(songsterrUrl.trim());
      setPreview(res);
      if (!res.ok) {
        setErrorMsg(res.errorMessage ?? 'Не удалось загрузить табулатуру с Songsterr.');
      } else if (res.youtubeUrl && !overrideYtUrl) {
        setOverrideYtUrl(res.youtubeUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Сетевая ошибка.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSongsterr = async () => {
    if (!songsterrUrl.trim()) {
      setErrorMsg('Введите ссылку Songsterr.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await window.coverflow.createSongsterrProject({
        songsterrUrl: songsterrUrl.trim(),
        overrideYoutubeUrl: overrideYtUrl.trim() || undefined,
        overrideAudioPath: overrideAudioPath.trim() || undefined,
        downloadAudio: downloadAudio && !overrideAudioPath.trim(),
        selectedTrackIndex,
      });
      if (!res.ok || !res.project) {
        setErrorMsg(res.error ?? 'Не удалось создать проект из Songsterr.');
        return;
      }
      onProjectCreated(res.project);
      onOpenChange(false);
      setSongsterrUrl('');
      setPreview(null);
      setOverrideYtUrl('');
      setOverrideAudioPath('');
      setSelectedTrackIndex(0);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLocal = async () => {
    if (!localTabPath && !localAudioPath) {
      setErrorMsg('Выберите файл табулатуры или аудиодорожку.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await window.coverflow.createLocalProject({
        title: localTitle.trim(),
        artist: localArtist.trim(),
        tabFilePath: localTabPath || undefined,
        audioFilePath: localAudioPath || undefined,
        bpm: Number(localBpm) || 120,
      });
      if (!res.ok || !res.project) {
        setErrorMsg(res.error ?? 'Ошибка импорта локальных файлов.');
        return;
      }
      onProjectCreated(res.project);
      onOpenChange(false);
      setLocalTitle('');
      setLocalArtist('');
      setLocalTabPath('');
      setLocalAudioPath('');
    } finally {
      setBusy(false);
    }
  };

  const handleInstallYtDlp = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await window.coverflow.downloadYtDlp();
      setYtDlp(res.status);
      if (!res.ok) setErrorMsg(res.error ?? 'Не удалось скачать yt-dlp.');
    } finally {
      setBusy(false);
    }
  };

  const previewTrack = preview?.tab?.tracks[selectedTrackIndex] ?? preview?.tab?.tracks[0];
  const previewTuning = previewTrack ? detectTuningLabel(previewTrack.tuning, previewTrack.isPercussion) : 'E Standard';

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
      title="Новый кавер"
      description="Импортируйте табы с Songsterr (локальный рендер, без iframe) или откройте локальные файлы оффлайн."
    >
      {/* Mode switcher */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#0B0E14] p-1">
        <button
          type="button"
          onClick={() => {
            setTabMode('songsterr');
            setErrorMsg(null);
          }}
          className={cn(
            'flex h-8 cursor-pointer items-center justify-center gap-2 rounded-lg text-[12px] font-semibold transition-all',
            tabMode === 'songsterr'
              ? 'bg-accent/20 text-[#7FD0FF] border border-accent/35'
              : 'text-text-secondary border border-transparent hover:text-text-primary'
          )}
        >
          <Globe size={14} />
          Songsterr + YouTube
        </button>
        <button
          type="button"
          onClick={() => {
            setTabMode('local');
            setErrorMsg(null);
          }}
          className={cn(
            'flex h-8 cursor-pointer items-center justify-center gap-2 rounded-lg text-[12px] font-semibold transition-all',
            tabMode === 'local'
              ? 'bg-accent/20 text-[#7FD0FF] border border-accent/35'
              : 'text-text-secondary border border-transparent hover:text-text-primary'
          )}
        >
          <HardDrive size={14} />
          Локальные файлы (оффлайн)
        </button>
      </div>

      {/* Inline error / guidance banner */}
      {errorMsg && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-[12px] text-[#FBC56B]">
          <WarningCircle size={16} className="mt-0.5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <div>{errorMsg}</div>
            {tabMode === 'songsterr' && (
              <div className="mt-1.5 flex items-center gap-2 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => {
                    setTabMode('local');
                    setErrorMsg(null);
                  }}
                  className="cursor-pointer underline hover:text-white"
                >
                  Перейти к локальным файлам
                </button>
                <span className="opacity-45">·</span>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenDemo();
                  }}
                  className="cursor-pointer underline hover:text-white"
                >
                  Открыть демо-рифф
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tabMode === 'songsterr' ? (
        <div className="flex flex-col gap-3.5">
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium text-text-secondary">
              Ссылка на песню Songsterr (или числовой ID)
            </label>
            <div className="flex gap-2">
              <Input
                value={songsterrUrl}
                onChange={(e) => setSongsterrUrl(e.target.value)}
                placeholder="https://www.songsterr.com/a/wsa/foo-fighters-everlong-tab-s123"
                disabled={busy}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handlePreviewSongsterr();
                }}
              />
              <Button variant="glass" size="md" disabled={busy} onClick={handlePreviewSongsterr}>
                {busy ? <SpinnerGap size={14} className="animate-spin" /> : 'Проверить'}
              </Button>
            </div>
          </div>

          {/* Rich Songsterr Track Preview Card */}
          {preview?.ok && preview.tab && (
            <div className="cf-glass-card rounded-xl border-ready/35 bg-ready/[0.06] p-3.5">
              <div className="flex items-start gap-3.5">
                <CoverArt
                  title={preview.title ?? preview.tab.title}
                  artist={preview.artist ?? preview.tab.artist}
                  youtubeVideoId={preview.youtubeVideoId}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-[14px] font-bold text-text-primary">
                        <CheckCircle size={15} weight="fill" className="shrink-0 text-ready" />
                        <span className="truncate">{preview.title}</span>
                      </div>
                      <div className="text-[12px] text-text-secondary">{preview.artist}</div>
                    </div>
                    <Badge tone="ready">Готово</Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">{Math.round(preview.tab.bpm)} BPM</Badge>
                    <Badge tone="accent">{previewTuning}</Badge>
                    <Badge tone="neutral">
                      {formatRuCount(preview.tab.totalBars, 'такт', 'такта', 'тактов')}
                    </Badge>
                  </div>

                  <div className="mt-2.5">
                    <label className="mb-1 block text-[10.5px] font-medium text-text-muted">
                      Выберите дорожку для открытия в студии
                    </label>
                    <select
                      value={selectedTrackIndex}
                      onChange={(e) => setSelectedTrackIndex(Number(e.target.value))}
                      className="h-7 w-full cursor-pointer rounded-lg border border-white/[0.12] bg-[#0B0E14] px-2.5 text-[12px] font-medium text-text-primary focus:border-accent focus:outline-none"
                    >
                      {preview.tab.tracks.map((tr, i) => (
                        <option key={tr.id} value={i}>
                          {tr.name} ({tr.stringCount} стр. · {detectTuningLabel(tr.tuning, tr.isPercussion)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              {preview.warning && (
                <div className="mt-2.5 text-[11px] text-[#FBC56B]">{preview.warning}</div>
              )}
            </div>
          )}

          {/* Optional YouTube override + local fallback audio */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-text-secondary">
                Ссылка YouTube (авто или вручную)
              </label>
              <Input
                value={overrideYtUrl}
                onChange={(e) => setOverrideYtUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                disabled={busy}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-text-secondary">
                Или локальный минус (необязательно)
              </label>
              <div className="flex gap-1.5">
                <Input
                  value={overrideAudioPath ? overrideAudioPath.split(/[\\/]/).pop() ?? overrideAudioPath : ''}
                  placeholder="Файл не выбран"
                  readOnly
                />
                <Button
                  variant="glass"
                  size="md"
                  disabled={busy}
                  onClick={async () => {
                    const p = await window.coverflow.pickAudioFile();
                    if (p) setOverrideAudioPath(p);
                  }}
                >
                  Выбрать
                </Button>
              </div>
            </div>
          </div>

          {/* yt-dlp status pill */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/80 px-3.5 py-2.5 text-[12px]">
            <div className="flex min-w-0 items-center gap-2">
              <DownloadSimple size={15} className={ytDlp?.installed ? 'text-ready' : 'text-warning'} />
              {ytDlp?.installed ? (
                <span className="truncate text-text-secondary">
                  <strong className="text-text-primary">yt-dlp {ytDlp.version}</strong> готов
                  {ytDlp.ffmpegInstalled ? ' · ffmpeg найден' : ' · без ffmpeg (.m4a)'}
                </span>
              ) : (
                <span className="text-[#FBC56B]">
                  yt-dlp не найден — можно скачать одним кликом или выбрать локальный файл
                </span>
              )}
            </div>
            {ytDlp?.installed ? (
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11.5px] text-text-secondary">
                <input
                  type="checkbox"
                  checked={downloadAudio}
                  onChange={(e) => setDownloadAudio(e.target.checked)}
                  className="accent-accent"
                />
                Скачать аудио
              </label>
            ) : (
              <Button variant="glass" size="xs" disabled={busy} onClick={handleInstallYtDlp}>
                Скачать yt-dlp
              </Button>
            )}
          </div>

          {progress && progress.phase !== 'idle' && (
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14]/85 p-3">
              <div className="flex items-center justify-between text-[11px] text-text-secondary">
                <span>{progress.message}</span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-150',
                    progress.phase === 'error' ? 'bg-record' : progress.phase === 'done' ? 'bg-ready' : 'bg-accent'
                  )}
                  style={{ width: `${Math.max(4, progress.percent)}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                onOpenChange(false);
                onOpenDemo();
              }}
            >
              <Play size={13} weight="fill" />
              Запустить демо
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="glass" size="md" disabled={busy} onClick={() => onOpenChange(false)}>
                Отмена
              </Button>
              <Button variant="primary" size="md" disabled={busy || !songsterrUrl.trim()} onClick={handleCreateSongsterr}>
                {busy && <SpinnerGap size={14} className="animate-spin" />}
                Создать и открыть
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Название</label>
              <Input
                value={localTitle}
                onChange={(e) => setLocalTitle(e.target.value)}
                placeholder="Напр., Everlong"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Исполнитель</label>
              <Input
                value={localArtist}
                onChange={(e) => setLocalArtist(e.target.value)}
                placeholder="Foo Fighters"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Темп (BPM)</label>
              <Input
                type="number"
                min={30}
                max={300}
                value={localBpm}
                onChange={(e) => setLocalBpm(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/80 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileText size={20} className="shrink-0 text-accent" />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-text-primary">Файл табулатуры</div>
                  <div className="truncate text-[11px] text-text-muted">
                    {localTabPath || '.gp3/.gp4/.gp5/.gpx/.gp7/.gp8, .musicxml, .txt (ASCII), .json'}
                  </div>
                </div>
              </div>
              <Button
                variant="glass"
                size="sm"
                onClick={async () => {
                  const p = await window.coverflow.pickTabFile();
                  if (p) setLocalTabPath(p);
                }}
              >
                Выбрать файл
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E14]/80 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileAudio size={20} className="shrink-0 text-ready" />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-text-primary">Аудиофайл минуса</div>
                  <div className="truncate text-[11px] text-text-muted">
                    {localAudioPath || '.wav, .mp3, .m4a, .flac, .ogg — загружается напрямую в REAPER'}
                  </div>
                </div>
              </div>
              <Button
                variant="glass"
                size="sm"
                onClick={async () => {
                  const p = await window.coverflow.pickAudioFile();
                  if (p) setLocalAudioPath(p);
                }}
              >
                Выбрать аудио
              </Button>
            </div>
          </div>

          <div className="mt-1 flex items-center justify-end gap-2 border-t border-white/[0.08] pt-4">
            <Button variant="glass" size="md" disabled={busy} onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={busy || (!localTabPath && !localAudioPath)}
              onClick={handleCreateLocal}
            >
              {busy && <SpinnerGap size={14} className="animate-spin" />}
              Импортировать оффлайн
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
