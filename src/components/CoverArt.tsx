import { useMemo, useState } from 'react';
import {
  CassetteTape,
  Disc,
  Equalizer,
  Fire,
  Guitar,
  Headphones,
  Heart,
  Lightning,
  Metronome,
  MicrophoneStage,
  MoonStars,
  MusicNotes,
  Planet,
  Skull,
  SlidersHorizontal,
  SpeakerHifi,
  Star,
  SunHorizon,
  VinylRecord,
  Waveform,
  type Icon,
} from '@phosphor-icons/react';
import { getYouTubeThumbnailUrl } from '@shared/music';
import { COVER_COLOR_PRESETS, getCoverColorPreset, type CoverIconId } from '@shared/covers';
import { cn } from '@/lib/utils';

const ICON_MAP: Record<CoverIconId, Icon> = {
  guitar: Guitar,
  'music-notes': MusicNotes,
  vinyl: VinylRecord,
  headphones: Headphones,
  microphone: MicrophoneStage,
  speaker: SpeakerHifi,
  sliders: SlidersHorizontal,
  waveform: Waveform,
  equalizer: Equalizer,
  disc: Disc,
  fire: Fire,
  lightning: Lightning,
  star: Star,
  heart: Heart,
  moon: MoonStars,
  sun: SunHorizon,
  skull: Skull,
  planet: Planet,
  metronome: Metronome,
  cassette: CassetteTape,
};

export function CoverIconGlyph({
  iconId,
  size = 24,
  weight = 'duotone',
  className,
}: {
  iconId: string;
  size?: number;
  weight?: 'regular' | 'bold' | 'fill' | 'duotone';
  className?: string;
}) {
  const Comp = ICON_MAP[iconId as CoverIconId] ?? MusicNotes;
  return <Comp size={size} weight={weight} className={className} />;
}

interface CoverArtProps {
  title: string;
  artist?: string;
  youtubeVideoId?: string;
  coverImage?: string | null;
  coverIcon?: string | null;
  coverColor?: string | null;
  size?: 'sm' | 'md' | 'hero' | 'preview';
  className?: string;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function CoverArt({
  title,
  artist = '',
  youtubeVideoId,
  coverImage,
  coverIcon,
  coverColor,
  size = 'md',
  className,
}: CoverArtProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const thumbUrl = useMemo(() => getYouTubeThumbnailUrl(youtubeVideoId), [youtubeVideoId]);
  const palette = useMemo(() => {
    const explicit = getCoverColorPreset(coverColor);
    if (explicit) return explicit;
    return COVER_COLOR_PRESETS[hashString(`${artist}-${title}`) % COVER_COLOR_PRESETS.length];
  }, [coverColor, artist, title]);

  const initials = useMemo(() => {
    const clean = title.trim();
    if (!clean) return 'CF';
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }, [title]);

  const sizeClass =
    size === 'hero'
      ? 'h-[118px] w-[156px] rounded-xl'
      : size === 'preview'
        ? 'h-[92px] w-[92px] rounded-2xl'
        : size === 'sm'
          ? 'h-11 w-11 rounded-lg'
          : 'h-[62px] w-[62px] rounded-xl';

  const iconPixelSize = size === 'hero' ? 48 : size === 'preview' ? 42 : size === 'sm' ? 22 : 30;
  const uid = hashString(`${title}-${artist}-${coverColor ?? ''}`);

  const hasCustomImage = Boolean(coverImage);
  const hasBuiltInIcon = !hasCustomImage && Boolean(coverIcon && coverIcon in ICON_MAP);
  const showYouTubeThumb = !hasCustomImage && !hasBuiltInIcon && Boolean(thumbUrl && !imgFailed);

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden border border-white/[0.12] bg-[#0F141D] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
        sizeClass,
        className
      )}
    >
      {hasCustomImage ? (
        <img src={coverImage!} alt={title} className="h-full w-full object-cover" />
      ) : showYouTubeThumb ? (
        <img
          src={thumbUrl!}
          alt={title}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="relative flex h-full w-full items-center justify-center"
          style={{
            background: `radial-gradient(circle at 74% 24%, ${palette.accent}55 0%, transparent 60%), linear-gradient(135deg, ${palette.from} 0%, ${palette.via} 56%, #0D1119 100%)`,
          }}
        >
          {/* Subtle guitar string lines backdrop */}
          <svg viewBox="0 0 120 120" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            {[28, 42, 56, 70, 84].map((y, i) => (
              <line
                key={`${uid}-${y}`}
                x1="0"
                y1={y}
                x2="120"
                y2={y - 10 + i * 2}
                stroke="#FFFFFF"
                strokeOpacity={0.055 + i * 0.012}
                strokeWidth={0.7 + i * 0.25}
              />
            ))}
          </svg>

          {hasBuiltInIcon ? (
            <CoverIconGlyph
              iconId={coverIcon!}
              size={iconPixelSize}
              weight="duotone"
              className="relative z-10 text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
            />
          ) : (
            <span
              className={cn(
                'relative z-10 font-sans font-bold tracking-tight text-white/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]',
                size === 'hero'
                  ? 'text-[34px]'
                  : size === 'preview'
                    ? 'text-[28px]'
                    : size === 'sm'
                      ? 'text-[14px]'
                      : 'text-[20px]'
              )}
            >
              {initials}
            </span>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/10" />
    </div>
  );
}
