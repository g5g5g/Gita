# CoverFlow — Design System (MASTER)

Generated using `ui-ux-pro-max` guidance (Minimalism & Swiss Style + Dark Mode Studio Craft, Density 8/10, Motion 2/10, Variance 2/10), refined for **Adobe Spectrum Dark** desktop DAW aesthetics.

## 1. Visual Direction
- **Tone**: Calm, matte, precision studio tool inspired by Adobe Spectrum Dark / Audition / Premiere.
- **Anti-patterns**: Zero neon glows, zero purple/pink AI gradients, zero drop-shadow clutter, zero empty decorative marketing space, zero emojis as UI icons.
- **Iconography**: `@phosphor-icons/react` (consistent `regular` / `fill` weights per hierarchy level, `1.5–2px` optical weight).
- **Layout principle**: Zero-waste studio viewport. Inside the recording session, ~75% of vertical space belongs exclusively to the local tablature canvas; controls live in a slim 48px top header and a compact ~128px bottom timeline/transport deck.

## 2. Color Tokens (WCAG AA >= 4.5:1 Verified)

| Token | Value | Purpose |
|-------|-------|---------|
| `--bg-canvas` | `#111113` | Deep backdrop behind workspace |
| `--bg-app` | `#17171A` | Primary shell, sidebar, page ground |
| `--bg-surface` | `#1E1E22` | Cards, toolbar, transport deck, dialogs |
| `--bg-surface-elevated` | `#25252B` | Popovers, inputs, active panels |
| `--bg-surface-hover` | `#2B2B32` | Interactive hover states |
| `--bg-surface-active` | `#32323A` | Pressed / selected surfaces |
| `--border-subtle` | `#2A2A31` | 1px hairlines, tab row dividers |
| `--border-default` | `#36363F` | Inputs, cards, panels |
| `--border-strong` | `#4C4C58` | Active borders, trim handles |
| `--text-primary` | `#F3F3F5` | Primary UI labels, active timecodes (~15.5:1) |
| `--text-secondary` | `#B8B8C2` | Secondary metadata, descriptions (~8.7:1) |
| `--text-muted` | `#8F8F9B` | Hints, bar ticks, inactive labels (~5.3:1) |
| `--accent` | `#2B7DE9` | Calm Spectrum Blue (primary actions, playhead, selection) |
| `--accent-hover` | `#3B8BF5` | Hover state for primary controls |
| `--accent-soft` | `rgba(43, 125, 233, 0.16)` | Active tab/nav tint, trim region highlight |
| `--record` | `#D73A49` | Matte studio crimson (Record Arm, active REC) |
| `--record-hover` | `#E34C5B` | Record hover |
| `--record-soft` | `rgba(215, 58, 73, 0.16)` | Armed track badge, recording tint |
| `--ready` | `#2D9D78` | Connected REAPER, Done/Saved take status |
| `--ready-soft` | `rgba(45, 157, 120, 0.16)` | Ready badge fill |
| `--warning` | `#D9822B` | Mock Mode, Countdown, missing `yt-dlp` notice |
| `--warning-soft` | `rgba(217, 130, 43, 0.16)` | Warning pill fill |

### Tablature Canvas Themes
- **Dark Studio (default)**: surface `#19191D`, strings `#3E3E48`, fret numbers `#F3F3F5` (halo `#19191D`), chords `#79B4FF`, section labels `#B8B8C2`, playhead `#2B7DE9`, beat cursor `#2B7DE9` subtle wash.
- **Light Paper (optional toggle)**: surface `#F7F6F2`, strings `#C7C5BD`, fret numbers `#18181B` (halo `#F7F6F2`), chords `#1D5BB0`, section labels `#52525B`, playhead `#2B7DE9`.

## 3. Typography
- **UI Sans**: `'Inter', 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif` (100% offline-safe).
- **Mono / Tab / Timecode**: `'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace` with `font-variant-numeric: tabular-nums`.
- **Scale**: `11px` micro-badges/ticks, `12px` dense metadata/shortcuts, `13px` controls/body, `14px` section headings, `18px–22px` page titles & timecodes.

## 4. Spacing, Borders & Radii
- Dense 4/8px rhythm: `4px`, `8px`, `12px`, `16px`, `20px`, `24px`.
- Crisp `1px solid` borders everywhere; avoid nested box-shadow soup.
- Radii: `4px` badges/keycaps/bars, `6px` buttons/inputs, `8px` cards/panels, `10px` dialogs.

## 5. Interaction & Accessibility
- Visible focus rings (`focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-app)]`).
- `prefers-reduced-motion: reduce` disables non-essential transitions and smooth scrolling.
- Fast micro-transitions (`120–160ms ease-out`) without layout shifts.
- Keyboard-first recording: local shortcuts (`Space`, `R`, `Ctrl+Enter`) suppressed in inputs; global shortcuts (`F8`, `F9`, `F10`) active even when REAPER has focus.
- Color is never the sole indicator — every status pairs color with text label + vector icon.
