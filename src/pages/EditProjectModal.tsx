import { useEffect, useState } from 'react';
import { ArrowCounterClockwise, Trash, UploadSimple } from '@phosphor-icons/react';
import type { Project, ProjectStatus } from '@shared/types';
import {
  COVER_COLOR_PRESETS,
  COVER_ICON_PRESETS,
  TUNING_PRESET_LABELS,
} from '@shared/covers';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CoverArt, CoverIconGlyph } from '@/components/CoverArt';
import { cn } from '@/lib/utils';

interface EditProjectModalProps {
  project: Project | null;
  onClose: () => void;
  onSaved: (updated: Project) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

export function EditProjectModal({ project, onClose, onSaved, onNotify }: EditProjectModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [bpm, setBpm] = useState('120');
  const [tuningLabel, setTuningLabel] = useState('E Standard');
  const [status, setStatus] = useState<ProjectStatus>('draft');
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [coverIcon, setCoverIcon] = useState<string | null>(null);
  const [coverColor, setCoverColor] = useState<string | null>('cyan');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!project) return;
    setTitle(project.title);
    setArtist(project.artist);
    setBpm(String(Math.round(project.bpm || 120)));
    setTuningLabel(project.tuningLabel ?? 'E Standard');
    setStatus(project.status);
    setCoverImage(project.coverImage ?? null);
    setCoverIcon(project.coverIcon ?? null);
    setCoverColor(project.coverColor ?? 'cyan');
  }, [project]);

  if (!project) return null;

  const handleUploadImage = async () => {
    setBusy(true);
    try {
      const res = await window.coverflow.uploadProjectCover(project.id);
      if (res.cancelled) return;
      if (res.ok && res.project) {
        setCoverImage(res.project.coverImage ?? null);
        setCoverIcon(null);
        onSaved(res.project);
        onNotify('Аватарка проекта загружена.', 'success');
      } else {
        onNotify(res.error ?? 'Не удалось загрузить изображение.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClearImage = async () => {
    setBusy(true);
    try {
      const res = await window.coverflow.clearProjectCover(project.id);
      if (res.ok && res.project) {
        setCoverImage(null);
        onSaved(res.project);
        onNotify('Собственная аватарка удалена.', 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectIcon = async (iconId: string) => {
    // Picking an icon replaces uploaded avatar preview cleanly (and removes custom file on Save)
    setCoverIcon(iconId);
    if (coverImage) {
      await window.coverflow.clearProjectCover(project.id);
      setCoverImage(null);
    }
  };

  const handleResetAuto = async () => {
    setCoverIcon(null);
    if (coverImage) {
      await window.coverflow.clearProjectCover(project.id);
      setCoverImage(null);
    }
  };

  const handleSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      onNotify('Введите название проекта.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const updated = await window.coverflow.updateProject(project.id, {
        title: cleanTitle,
        artist: artist.trim() || 'Неизвестный исполнитель',
        bpm: Math.max(30, Math.min(300, Math.round(Number(bpm) || project.bpm || 120))),
        tuningLabel: tuningLabel.trim() || 'E Standard',
        status,
        coverIcon,
        coverColor,
      });
      if (updated) {
        onSaved(updated);
        onNotify('Карточка проекта обновлена.', 'success');
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Редактировать карточку проекта"
      description="Загрузите свою аватарку, выберите одну из 20 встроенных иконок или измените данные трека."
      className="max-w-[640px]"
    >
      <div className="flex flex-col gap-5">
        {/* Preview + Upload custom image */}
        <div className="flex items-center gap-4 rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 p-4">
          <CoverArt
            title={title || project.title}
            artist={artist || project.artist}
            youtubeVideoId={project.youtubeVideoId}
            coverImage={coverImage}
            coverIcon={coverIcon}
            coverColor={coverColor}
            size="preview"
          />

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div>
              <div className="truncate text-[15px] font-bold text-text-primary">{title || project.title}</div>
              <div className="truncate text-[12px] text-text-secondary">
                {artist || project.artist} · {tuningLabel || 'E Standard'} · {Math.round(Number(bpm) || project.bpm)} BPM
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleUploadImage()}>
                <UploadSimple size={14} weight="bold" />
                Загрузить фото
              </Button>
              {coverImage && (
                <Button variant="glass" size="sm" disabled={busy} onClick={() => void handleClearImage()}>
                  <Trash size={13} />
                  Убрать фото
                </Button>
              )}
              {(coverIcon || coverImage) && (
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleResetAuto()}>
                  <ArrowCounterClockwise size={13} />
                  {project.youtubeVideoId ? 'YouTube превью' : 'Инициалы'}
                </Button>
              )}
            </div>
            <p className="text-[10.5px] text-text-muted">
              PNG, JPG, WebP или GIF (автоматически сжимается до 360px и хранится локально)
            </p>
          </div>
        </div>

        {/* 20 Built-in Icons Picker */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-text-primary">Встроенные иконки (20)</span>
            <span className="text-[11px] text-text-muted">
              {coverIcon
                ? COVER_ICON_PRESETS.find((i) => i.id === coverIcon)?.label
                : coverImage
                  ? 'Загружено своё фото'
                  : 'Авто'}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {COVER_ICON_PRESETS.map((item) => {
              const selected = !coverImage && coverIcon === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  onClick={() => void handleSelectIcon(item.id)}
                  className={cn(
                    'flex h-11 cursor-pointer items-center justify-center rounded-xl border transition-all',
                    selected
                      ? 'border-[#52C8FF] bg-[#25A6F5]/25 text-white shadow-[0_0_16px_rgba(37,166,245,0.45)] ring-1 ring-[#52C8FF]/50'
                      : 'border-white/[0.08] bg-[#0B0E14]/75 text-text-secondary hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-white'
                  )}
                >
                  <CoverIconGlyph iconId={item.id} size={20} weight={selected ? 'fill' : 'duotone'} />
                </button>
              );
            })}
          </div>

          {/* 8 Curated Gradient Color Swatches */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[11px] font-medium text-text-muted">Цвет фона:</span>
            {COVER_COLOR_PRESETS.map((c) => {
              const active = coverColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  aria-label={`Цвет ${c.label}`}
                  onClick={() => setCoverColor(c.id)}
                  className={cn(
                    'h-6 w-6 cursor-pointer rounded-full border transition-transform',
                    active ? 'scale-110 border-white ring-2 ring-accent/70' : 'border-white/20 hover:scale-105'
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${c.via}, ${c.accent})`,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Editable Card Details */}
        <div className="grid grid-cols-1 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Название</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название композиции" />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Исполнитель</label>
            <Input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Имя группы / автора" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">BPM</label>
              <Input
                type="number"
                min={30}
                max={300}
                value={bpm}
                onChange={(e) => setBpm(e.target.value)}
                className="cf-no-spin font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Строй</label>
              <input
                list="cf-tuning-options"
                value={tuningLabel}
                onChange={(e) => setTuningLabel(e.target.value)}
                placeholder="E Standard"
                className="h-8 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14]/85 px-2.5 text-[12.5px] text-text-primary placeholder:text-text-muted focus:border-accent/80 focus:outline-none"
              />
              <datalist id="cf-tuning-options">
                {TUNING_PRESET_LABELS.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-text-secondary">Статус</label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.1] bg-[#0B0E14] p-0.5 text-[11px] font-medium">
              {([
                { id: 'draft', label: 'Черновик' },
                { id: 'in_progress', label: 'В работе' },
                { id: 'done', label: 'Готово' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={cn(
                    'h-7 cursor-pointer rounded-md transition-colors',
                    status === opt.id
                      ? opt.id === 'done'
                        ? 'bg-ready/25 text-[#5CE8A1]'
                        : opt.id === 'in_progress'
                          ? 'bg-accent/25 text-[#8BD7FF]'
                          : 'bg-white/[0.12] text-white'
                      : 'text-text-muted hover:text-text-primary'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] pt-4">
          <Button variant="glass" size="md" disabled={busy} onClick={onClose}>
            Отмена
          </Button>
          <Button variant="primary" size="md" disabled={busy} onClick={() => void handleSave()}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
