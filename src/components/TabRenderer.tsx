import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import type { MeasureTiming } from '@shared/sync';
import type { BarNote, BarNoteColor, TabBeat, TabMeasure, TabTheme, TabTrack, TrimRange } from '@shared/types';
import { cn } from '@/lib/utils';

interface TabRendererProps {
  track: TabTrack;
  timings: MeasureTiming[];
  trim: TrimRange;
  showFullSong?: boolean;
  theme: TabTheme;
  playPositionSec: number;
  isPlayingOrRecording: boolean;
  isRecording: boolean;
  zoom: number;
  barNotes: BarNote[];
  onSeekToBar: (bar: number, beatOffset?: number) => void;
  onSetTrimStart?: (bar: number) => void;
  onSetTrimEnd?: (bar: number) => void;
  onSaveBarNote?: (note: BarNote | null, bar: number) => void;
}

const STRING_SPACING = 18;
const TOP_PADDING = 58; // Airy space for Section pills + Bar Note tags + Chords + double-digit frets on high e
const BOTTOM_PADDING = 28; // Rhythm stems & beams
const LEFT_HEADER_WIDTH = 46;
const ROW_GAP = 16;

const NOTE_COLORS: Record<BarNoteColor, { bg: string; border: string; text: string; swatch: string; label: string }> = {
  cyan: {
    bg: 'rgba(37, 166, 245, 0.2)',
    border: 'rgba(56, 189, 248, 0.55)',
    text: '#8ED8FF',
    swatch: '#25A6F5',
    label: 'Циан',
  },
  amber: {
    bg: 'rgba(245, 166, 35, 0.2)',
    border: 'rgba(251, 191, 36, 0.55)',
    text: '#FCD276',
    swatch: '#F5A623',
    label: 'Янтарь',
  },
  coral: {
    bg: 'rgba(239, 77, 94, 0.22)',
    border: 'rgba(255, 114, 128, 0.55)',
    text: '#FFA3AC',
    swatch: '#EF4D5E',
    label: 'Коралл',
  },
  emerald: {
    bg: 'rgba(36, 201, 122, 0.2)',
    border: 'rgba(74, 222, 128, 0.55)',
    text: '#7EF2B5',
    swatch: '#24C97A',
    label: 'Зелёный',
  },
  violet: {
    bg: 'rgba(167, 139, 250, 0.22)',
    border: 'rgba(196, 181, 253, 0.55)',
    text: '#D4C7FF',
    swatch: '#A78BFA',
    label: 'Фиолетовый',
  },
};

const NOTE_COLOR_KEYS: BarNoteColor[] = ['cyan', 'amber', 'coral', 'emerald', 'violet'];

function getBeatRatioInMeasure(beat: TabBeat, beatsPerBar: number): number {
  const denom = Math.max(1, beatsPerBar);
  return Math.max(0.085, Math.min(0.93, (beat.offset + beat.durationBeats * 0.14) / denom));
}

function formatTechniqueSuffix(techs?: string[]): string {
  if (!techs || techs.length === 0) return '';
  if (techs.includes('b')) return 'b';
  if (techs.includes('s')) return '/';
  if (techs.includes('h')) return 'h';
  if (techs.includes('p')) return 'p';
  if (techs.includes('v')) return '~';
  return '';
}

interface MeasureRowProps {
  measures: TabMeasure[];
  timingsByBar: Map<number, MeasureTiming>;
  notesByBar: Map<number, BarNote>;
  track: TabTrack;
  containerWidth: number;
  theme: TabTheme;
  activeBar: number;
  activeProgress: number;
  isPlayingOrRecording: boolean;
  isRecording: boolean;
  trim: TrimRange;
  zoom: number;
  onSeekToBar: (bar: number, beatOffset?: number) => void;
  onSetTrimStart?: (bar: number) => void;
  onSetTrimEnd?: (bar: number) => void;
  onOpenNoteEditor: (bar: number, clientX: number, clientY: number) => void;
}

const MeasureRow = React.memo(function MeasureRow({
  measures,
  timingsByBar,
  notesByBar,
  track,
  containerWidth,
  theme,
  activeBar,
  activeProgress,
  isPlayingOrRecording,
  isRecording,
  trim,
  zoom,
  onSeekToBar,
  onSetTrimStart,
  onSetTrimEnd,
  onOpenNoteEditor,
}: MeasureRowProps) {
  const cursorGlowId = useId();
  const isDark = theme === 'dark';
  const stringCount = track.stringCount;
  const staffHeight = (stringCount - 1) * STRING_SPACING;
  const svgHeight = TOP_PADDING + staffHeight + BOTTOM_PADDING;
  const usableWidth = Math.max(320, containerWidth - LEFT_HEADER_WIDTH - 10);
  const measureWidth = usableWidth / Math.max(1, measures.length);

  const palette = isDark
    ? {
        bg: '#0F131B',
        string: '#344156',
        barline: '#4A5972',
        noteText: '#F8FAFD',
        noteHalo: '#0F131B',
        chord: '#E6EDF7',
        sectionBg: 'rgba(255, 255, 255, 0.08)',
        sectionBorder: 'rgba(255, 255, 255, 0.14)',
        sectionText: '#DDE6F3',
        barNum: '#6E7F98',
        tuning: '#8DA0BC',
        stem: '#6D7F99',
        tech: '#8FB5E0',
        pm: '#7D92AE',
        activeWash: isRecording ? 'rgba(239, 77, 94, 0.09)' : 'rgba(37, 166, 245, 0.09)',
        cursor: isRecording ? '#FF5A67' : '#35B8FF',
        outOfTrimOpacity: 0.34,
      }
    : {
        bg: '#EAE7E0',
        string: '#BDB8AC',
        barline: '#797367',
        noteText: '#18181B',
        noteHalo: '#EAE7E0',
        chord: '#1C539E',
        sectionBg: '#DDD9CE',
        sectionBorder: '#C7C1B2',
        sectionText: '#27272A',
        barNum: '#6B665D',
        tuning: '#524E46',
        stem: '#6A655B',
        tech: '#4A463E',
        pm: '#5A554B',
        activeWash: isRecording ? 'rgba(239, 77, 94, 0.08)' : 'rgba(37, 166, 245, 0.1)',
        cursor: isRecording ? '#C62839' : '#1E7FD6',
        outOfTrimOpacity: 0.38,
      };

  const highToLowTuning = useMemo(() => {
    const rev = [...track.tuning].reverse();
    if (!track.isPercussion && rev.length >= 6 && rev[0] === 'E') {
      rev[0] = 'e';
    }
    return rev;
  }, [track.tuning, track.isPercussion]);

  return (
    <svg
      viewBox={`0 0 ${containerWidth} ${svgHeight}`}
      width="100%"
      height={svgHeight}
      className="block w-full select-none"
      style={{ backgroundColor: palette.bg, fontSize: `${Math.round(12 * zoom)}px` }}
      role="img"
      aria-label={`Такты ${measures[0]?.number}–${measures[measures.length - 1]?.number}`}
    >
      <defs>
        <filter id={cursorGlowId} x="-400%" y="-10%" width="900%" height="120%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Left tuning rail */}
      <line
        x1={LEFT_HEADER_WIDTH}
        y1={TOP_PADDING}
        x2={LEFT_HEADER_WIDTH}
        y2={TOP_PADDING + staffHeight}
        stroke={palette.barline}
        strokeWidth={1.6}
      />

      {/* Progressive string thicknesses: thin high string -> thick wound bass string */}
      {Array.from({ length: stringCount }).map((_, si) => {
        const y = TOP_PADDING + si * STRING_SPACING;
        const gauge = track.isPercussion ? 1 : Number((0.75 + (si / Math.max(1, stringCount - 1)) * 1.45).toFixed(2));
        return (
          <g key={`str-lbl-${si}`}>
            <text
              x={LEFT_HEADER_WIDTH - 10}
              y={y + 4}
              textAnchor="end"
              fill={palette.tuning}
              className="font-mono text-[10.5px] font-medium"
            >
              {highToLowTuning[si] ?? ''}
            </text>
            <line
              x1={LEFT_HEADER_WIDTH}
              y1={y}
              x2={LEFT_HEADER_WIDTH + usableWidth}
              y2={y}
              stroke={palette.string}
              strokeWidth={gauge}
            />
          </g>
        );
      })}

      {/* Measures */}
      {measures.map((m, idx) => {
        const x0 = LEFT_HEADER_WIDTH + idx * measureWidth;
        const x1 = x0 + measureWidth;
        const timing = timingsByBar.get(m.number);
        const beatsPerBar = timing?.beatsPerBar ?? 4;
        const isCurrent = m.number === activeBar;
        const isTrimmedOut = trim.enabled && (m.number < trim.startBar || m.number > trim.endBar);
        const barNote = notesByBar.get(m.number);

        const stemBaseY = TOP_PADDING + staffHeight + 19;
        const noteStemPositions: { x: number; duration: TabBeat['duration'] }[] = [];

        const sectionPillW = m.section ? Math.min(measureWidth - 36, Math.max(48, m.section.length * 6.5 + 16)) : 0;
        const noteOffsetX = m.section ? x0 + 30 + sectionPillW + 6 : x0 + 26;
        const notePillW = barNote
          ? Math.min(Math.max(42, x1 - noteOffsetX - 6), Math.max(44, barNote.text.length * 6.2 + 14))
          : 0;
        const noteStyle = barNote ? NOTE_COLORS[barNote.color] ?? NOTE_COLORS.cyan : null;

        return (
          <g
            key={m.number}
            opacity={isTrimmedOut ? palette.outOfTrimOpacity : 1}
            className="cursor-pointer"
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenNoteEditor(m.number, e.clientX, e.clientY);
            }}
            onClick={(e) => {
              if (e.altKey && onSetTrimStart) {
                onSetTrimStart(m.number);
                return;
              }
              if (e.shiftKey && onSetTrimEnd) {
                onSetTrimEnd(m.number);
                return;
              }
              const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
              if (rect) {
                const relX = e.clientX - rect.left - x0;
                const frac = Math.max(0, Math.min(0.99, relX / Math.max(1, measureWidth)));
                onSeekToBar(m.number, frac * beatsPerBar);
              } else {
                onSeekToBar(m.number, 0);
              }
            }}
          >
            {/* Active measure translucent wash + click hit area */}
            <rect
              x={x0}
              y={TOP_PADDING - 5}
              width={measureWidth}
              height={staffHeight + 10}
              fill={isCurrent ? palette.activeWash : 'transparent'}
            />
            {/* Top header area hit rect so right-click above measure also works */}
            <rect x={x0} y={0} width={measureWidth} height={TOP_PADDING - 5} fill="transparent" />

            {/* Measure number */}
            <text
              x={x0 + 5}
              y={TOP_PADDING - 15}
              fill={isCurrent ? palette.cursor : palette.barNum}
              className="font-mono text-[10px] font-semibold tabular-nums"
            >
              {m.number}
            </text>

            {/* Section badge pill */}
            {m.section && (
              <g>
                <rect
                  x={x0 + 28}
                  y={6}
                  width={sectionPillW}
                  height={18}
                  rx={5}
                  fill={palette.sectionBg}
                  stroke={palette.sectionBorder}
                  strokeWidth={0.9}
                />
                <text
                  x={x0 + 36}
                  y={18.5}
                  fill={palette.sectionText}
                  className="text-[10.5px] font-semibold tracking-wide"
                >
                  {m.section}
                </text>
              </g>
            )}

            {/* Custom Bar Note mini-tag */}
            {barNote && noteStyle && notePillW > 20 && (
              <g>
                <rect
                  x={noteOffsetX}
                  y={6}
                  width={notePillW}
                  height={18}
                  rx={5}
                  fill={noteStyle.bg}
                  stroke={noteStyle.border}
                  strokeWidth={0.9}
                />
                <text
                  x={noteOffsetX + 7}
                  y={18.5}
                  fill={isDark ? noteStyle.text : '#1F2937'}
                  className="text-[10px] font-semibold"
                >
                  {barNote.text.length > Math.floor((notePillW - 10) / 5.9)
                    ? `${barNote.text.slice(0, Math.max(2, Math.floor((notePillW - 14) / 5.9)))}…`
                    : barNote.text}
                </text>
              </g>
            )}

            {/* Chord symbol */}
            {m.chord && (
              <text
                x={x0 + 28}
                y={TOP_PADDING - 15}
                fill={palette.chord}
                className="font-sans text-[12px] font-bold"
              >
                {m.chord}
              </text>
            )}

            {/* Tempo marker */}
            {m.bpm && (
              <text
                x={x1 - 6}
                y={19}
                textAnchor="end"
                fill={palette.barNum}
                className="font-mono text-[10px]"
              >
                ♩={m.bpm}
              </text>
            )}

            {/* Repeat start dots */}
            {m.repeatStart && (
              <g>
                <line x1={x0 + 2} y1={TOP_PADDING} x2={x0 + 2} y2={TOP_PADDING + staffHeight} stroke={palette.barline} strokeWidth={2.5} />
                <circle cx={x0 + 9} cy={TOP_PADDING + staffHeight * 0.35} r={2} fill={palette.barline} />
                <circle cx={x0 + 9} cy={TOP_PADDING + staffHeight * 0.65} r={2} fill={palette.barline} />
              </g>
            )}

            {/* Repeat end dots */}
            {m.repeatEnd && (
              <g>
                <circle cx={x1 - 9} cy={TOP_PADDING + staffHeight * 0.35} r={2} fill={palette.barline} />
                <circle cx={x1 - 9} cy={TOP_PADDING + staffHeight * 0.65} r={2} fill={palette.barline} />
                <line x1={x1 - 2} y1={TOP_PADDING} x2={x1 - 2} y2={TOP_PADDING + staffHeight} stroke={palette.barline} strokeWidth={2.5} />
              </g>
            )}

            {/* Right barline */}
            <line
              x1={x1}
              y1={TOP_PADDING}
              x2={x1}
              y2={TOP_PADDING + staffHeight}
              stroke={palette.barline}
              strokeWidth={1.15}
            />

            {/* Time signature */}
            {m.timeSignature && (
              <g>
                <text
                  x={x0 + 14}
                  y={TOP_PADDING + staffHeight * 0.38}
                  textAnchor="middle"
                  fill={palette.noteText}
                  className="font-mono text-[13px] font-bold"
                >
                  {m.timeSignature.numerator}
                </text>
                <text
                  x={x0 + 14}
                  y={TOP_PADDING + staffHeight * 0.78}
                  textAnchor="middle"
                  fill={palette.noteText}
                  className="font-mono text-[13px] font-bold"
                >
                  {m.timeSignature.denominator}
                </text>
              </g>
            )}

            {/* Beat guide ticks */}
            {Array.from({ length: Math.max(0, Math.floor(beatsPerBar) - 1) }).map((_, bi) => {
              const bx = x0 + ((bi + 1) / Math.max(1, beatsPerBar)) * measureWidth;
              return (
                <line
                  key={`bt-${bi}`}
                  x1={bx}
                  y1={TOP_PADDING + staffHeight + 2}
                  x2={bx}
                  y2={TOP_PADDING + staffHeight + 5}
                  stroke={palette.string}
                  strokeWidth={1}
                />
              );
            })}

            {/* Beats & Notes */}
            {m.beats.map((b, bi) => {
              const ratio = getBeatRatioInMeasure(b, beatsPerBar);
              const bx = x0 + ratio * measureWidth;

              if (!b.rest && b.notes.length > 0 && b.duration !== 'w') {
                noteStemPositions.push({ x: bx, duration: b.duration });
              }

              return (
                <g key={`b-${m.number}-${bi}`}>
                  {b.chord && b.offset > 0 && (
                    <text
                      x={bx}
                      y={TOP_PADDING - 11}
                      textAnchor="middle"
                      fill={palette.chord}
                      className="text-[11px] font-bold"
                    >
                      {b.chord}
                    </text>
                  )}

                  {b.palmMute && (
                    <text
                      x={bx}
                      y={TOP_PADDING - 2}
                      textAnchor="middle"
                      fill={palette.pm}
                      className="font-mono text-[8.5px] font-medium"
                    >
                      PM
                    </text>
                  )}

                  {b.rest && b.notes.length === 0 && (
                    <rect
                      x={bx - 4}
                      y={TOP_PADDING + staffHeight * 0.45}
                      width={8}
                      height={3}
                      rx={1}
                      fill={palette.barNum}
                      opacity={0.55}
                    />
                  )}

                  {b.notes.map((note, ni) => {
                    const ny = TOP_PADDING + Math.max(0, Math.min(stringCount - 1, note.string)) * STRING_SPACING;
                    const label = note.dead ? 'x' : String(note.fret);
                    const suffix = formatTechniqueSuffix(note.techniques);
                    const isHarm = note.techniques?.includes('harm');
                    const textW = Math.max(13, label.length * 7.8 + (isHarm ? 8 : 4));
                    return (
                      <g key={`n-${ni}`}>
                        {/* Solid background halo so strings NEVER cross through fret digits */}
                        <rect
                          x={bx - textW / 2}
                          y={ny - 7.5}
                          width={textW}
                          height={15}
                          rx={3}
                          fill={palette.noteHalo}
                        />
                        {isHarm ? (
                          <text
                            x={bx}
                            y={ny + 4}
                            textAnchor="middle"
                            fill="#6ED2FF"
                            className="font-mono text-[11px] font-bold"
                          >
                            {`<${label}>`}
                          </text>
                        ) : (
                          <text
                            x={bx}
                            y={ny + 4.2}
                            textAnchor="middle"
                            fill={note.dead ? palette.barNum : palette.noteText}
                            className="font-mono text-[12px] font-bold tabular-nums"
                          >
                            {label}
                          </text>
                        )}
                        {suffix && (
                          <text
                            x={bx + textW / 2 + 1}
                            y={ny + 2}
                            fill={palette.tech}
                            className="font-mono text-[9.5px] font-semibold"
                          >
                            {suffix}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {!b.rest && b.notes.length > 0 && b.duration !== 'w' && (
                    <line
                      x1={bx}
                      y1={TOP_PADDING + staffHeight + (b.duration === 'h' ? 9 : 4)}
                      x2={bx}
                      y2={stemBaseY}
                      stroke={palette.stem}
                      strokeWidth={1.15}
                    />
                  )}
                  {!b.rest && b.dotted && (
                    <circle cx={bx + 4.5} cy={stemBaseY - 3} r={1.5} fill={palette.stem} />
                  )}
                </g>
              );
            })}

            {/* Rhythm beams */}
            {noteStemPositions.map((pos, pi) => {
              const next = noteStemPositions[pi + 1];
              if (!next) return null;
              const isBeamable =
                (pos.duration === '8' || pos.duration === '16') &&
                (next.duration === '8' || next.duration === '16') &&
                next.x - pos.x <= measureWidth * 0.3;
              if (!isBeamable) return null;
              return (
                <g key={`beam-${pi}`}>
                  <line x1={pos.x} y1={stemBaseY} x2={next.x} y2={stemBaseY} stroke={palette.stem} strokeWidth={2.2} />
                  {pos.duration === '16' && next.duration === '16' && (
                    <line x1={pos.x} y1={stemBaseY - 4} x2={next.x} y2={stemBaseY - 4} stroke={palette.stem} strokeWidth={1.8} />
                  )}
                </g>
              );
            })}

            {/* Luminous Glowing Playhead Cursor */}
            {isCurrent && (
              <g pointerEvents="none" filter={isDark ? `url(#${cursorGlowId})` : undefined}>
                <line
                  x1={x0 + activeProgress * measureWidth}
                  y1={TOP_PADDING - 8}
                  x2={x0 + activeProgress * measureWidth}
                  y2={TOP_PADDING + staffHeight + 22}
                  stroke={palette.cursor}
                  strokeWidth={isPlayingOrRecording ? 2.6 : 2.1}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${x0 + activeProgress * measureWidth - 4.5},${TOP_PADDING - 12} ${x0 + activeProgress * measureWidth + 4.5},${TOP_PADDING - 12} ${x0 + activeProgress * measureWidth},${TOP_PADDING - 5}`}
                  fill={palette.cursor}
                />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});

export function TabRenderer({
  track,
  timings,
  trim,
  showFullSong = false,
  theme,
  playPositionSec,
  isPlayingOrRecording,
  isRecording,
  zoom,
  barNotes,
  onSeekToBar,
  onSetTrimStart,
  onSetTrimEnd,
  onSaveBarNote,
}: TabRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const editorRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(1280);

  // Floating bar-note popover state (right-click on any measure)
  const [noteEditor, setNoteEditor] = useState<{
    bar: number;
    x: number;
    y: number;
    text: string;
    color: BarNoteColor;
  } | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - 36;
      if (w > 240) setContainerWidth(Math.floor(w));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!noteEditor) return;
    const onDown = (e: MouseEvent) => {
      if (editorRef.current && !editorRef.current.contains(e.target as Node)) {
        setNoteEditor(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNoteEditor(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [noteEditor]);

  const timingsByBar = useMemo(() => {
    const map = new Map<number, MeasureTiming>();
    for (const t of timings) map.set(t.bar, t);
    return map;
  }, [timings]);

  const notesByBar = useMemo(() => {
    const map = new Map<number, BarNote>();
    for (const n of barNotes) map.set(n.bar, n);
    return map;
  }, [barNotes]);

  const visibleMeasures = useMemo(() => {
    if (!trim.enabled || showFullSong) return track.measures;
    const filtered = track.measures.filter((m) => m.number >= trim.startBar && m.number <= trim.endBar);
    return filtered.length > 0 ? filtered : track.measures;
  }, [track.measures, trim.enabled, trim.startBar, trim.endBar, showFullSong]);

  const barsPerRow = useMemo(() => {
    const idealMeasureWidth = 245 * zoom;
    const count = Math.floor((containerWidth - LEFT_HEADER_WIDTH) / Math.max(160, idealMeasureWidth));
    return Math.max(2, Math.min(5, count || 4));
  }, [containerWidth, zoom]);

  const rows = useMemo(() => {
    const out: TabMeasure[][] = [];
    for (let i = 0; i < visibleMeasures.length; i += barsPerRow) {
      out.push(visibleMeasures.slice(i, i + barsPerRow));
    }
    return out;
  }, [visibleMeasures, barsPerRow]);

  const active = useMemo(() => {
    if (timings.length === 0) return { bar: 1, progress: 0 };
    const clamped = Math.max(0, playPositionSec);
    for (let i = 0; i < timings.length; i++) {
      const t = timings[i];
      if (clamped < t.endSec || i === timings.length - 1) {
        return {
          bar: t.bar,
          progress: Math.max(0, Math.min(1, (clamped - t.startSec) / Math.max(0.05, t.durationSec))),
        };
      }
    }
    return { bar: timings[0].bar, progress: 0 };
  }, [timings, playPositionSec]);

  const activeRowIndex = useMemo(
    () => rows.findIndex((r) => r.some((m) => m.number === active.bar)),
    [rows, active.bar]
  );

  useEffect(() => {
    if (!isPlayingOrRecording || activeRowIndex < 0) return;
    const node = rowRefs.current.get(activeRowIndex);
    const scroller = scrollRef.current;
    if (!node || !scroller) return;

    const top = node.offsetTop;
    const bottom = top + node.offsetHeight;
    const viewTop = scroller.scrollTop;
    const viewBottom = viewTop + scroller.clientHeight;
    if (top < viewTop + 16 || bottom > viewBottom - 24) {
      scroller.scrollTo({
        top: Math.max(0, top - 36),
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }
  }, [activeRowIndex, isPlayingOrRecording]);

  const handleOpenNoteEditor = (bar: number, clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const existing = notesByBar.get(bar);
    const relX = rect ? Math.max(12, Math.min(rect.width - 252, clientX - rect.left)) : 120;
    const relY = rect ? Math.max(12, Math.min(rect.height - 150, clientY - rect.top)) : 80;
    setNoteEditor({
      bar,
      x: relX,
      y: relY,
      text: existing?.text ?? '',
      color: existing?.color ?? 'cyan',
    });
  };

  const handleCommitNote = () => {
    if (!noteEditor || !onSaveBarNote) return;
    const clean = noteEditor.text.trim();
    if (!clean) {
      onSaveBarNote(null, noteEditor.bar);
    } else {
      onSaveBarNote({ bar: noteEditor.bar, text: clean, color: noteEditor.color }, noteEditor.bar);
    }
    setNoteEditor(null);
  };

  const isDark = theme === 'dark';

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <div
        ref={scrollRef}
        className={cn(
          'h-full w-full overflow-y-auto overflow-x-hidden px-4 py-3 transition-colors duration-150',
          isDark ? 'bg-[#0F131B]' : 'bg-[#EAE7E0]'
        )}
      >
        <div className="mx-auto flex flex-col" style={{ gap: ROW_GAP, maxWidth: 1680 }}>
          {rows.map((rowMeasures, rowIdx) => (
            <div
              key={`row-${rowMeasures[0]?.number}-${rowIdx}`}
              ref={(el) => {
                if (el) rowRefs.current.set(rowIdx, el);
                else rowRefs.current.delete(rowIdx);
              }}
              className={cn(
                'overflow-hidden rounded-lg border',
                isDark ? 'border-white/[0.06]' : 'border-[#D5D0C4]'
              )}
            >
              <MeasureRow
                measures={rowMeasures}
                timingsByBar={timingsByBar}
                notesByBar={notesByBar}
                track={track}
                containerWidth={containerWidth}
                theme={theme}
                activeBar={active.bar}
                activeProgress={active.progress}
                isPlayingOrRecording={isPlayingOrRecording}
                isRecording={isRecording}
                trim={trim}
                zoom={zoom}
                onSeekToBar={onSeekToBar}
                onSetTrimStart={onSetTrimStart}
                onSetTrimEnd={onSetTrimEnd}
                onOpenNoteEditor={handleOpenNoteEditor}
              />
            </div>
          ))}
          <div className="h-10 shrink-0" />
        </div>
      </div>

      {/* Right-click Bar Note floating popover */}
      {noteEditor && (
        <div
          ref={editorRef}
          className="cf-popover absolute z-40 w-[240px] rounded-xl p-3"
          style={{ left: noteEditor.x, top: noteEditor.y }}
          role="dialog"
          aria-label={`Заметка к такту ${noteEditor.bar}`}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-text-primary">
              Заметка · такт {noteEditor.bar}
            </span>
            {notesByBar.has(noteEditor.bar) && (
              <button
                type="button"
                onClick={() => {
                  onSaveBarNote?.(null, noteEditor.bar);
                  setNoteEditor(null);
                }}
                title="Удалить заметку"
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-text-muted hover:bg-record/15 hover:text-[#FF929E]"
              >
                <Trash size={12} />
              </button>
            )}
          </div>
          <input
            type="text"
            autoFocus
            maxLength={28}
            value={noteEditor.text}
            onChange={(e) => setNoteEditor((prev) => (prev ? { ...prev, text: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCommitNote();
            }}
            placeholder="перегруз, флажолет, нек..."
            className="h-8 w-full rounded-lg border border-white/[0.12] bg-[#0B0E14] px-2.5 text-[12px] text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none"
          />
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {NOTE_COLOR_KEYS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={NOTE_COLORS[c].label}
                  onClick={() => setNoteEditor((prev) => (prev ? { ...prev, color: c } : null))}
                  className={cn(
                    'h-4 w-4 cursor-pointer rounded-full transition-transform',
                    noteEditor.color === c && 'scale-125 ring-2 ring-white/80'
                  )}
                  style={{ backgroundColor: NOTE_COLORS[c].swatch }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={handleCommitNote}
              className="h-6 cursor-pointer rounded-md bg-accent px-2.5 text-[11px] font-semibold text-white hover:brightness-110"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
