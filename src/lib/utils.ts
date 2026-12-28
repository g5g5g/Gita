import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSecs = Math.floor(rem);
  const tenths = Math.floor((rem - wholeSecs) * 10);
  return `${String(mins).padStart(2, '0')}:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
}

export function formatTimeShort(sec: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDateRu(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

/**
 * Format a KeyboardEvent into an Electron-friendly accelerator string (e.g. "Ctrl+Enter", "Space", "R", "F9").
 */
export function keyboardEventToCombo(e: KeyboardEvent): string | null {
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let normKey = key;
  if (key === ' ') normKey = 'Space';
  else if (key === 'Escape') normKey = 'Esc';
  else if (key.length === 1) normKey = key.toUpperCase();
  parts.push(normKey);

  return parts.join('+');
}

export function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const target = combo
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (target.length === 0) return false;

  const wantCtrl = target.includes('ctrl') || target.includes('commandorcontrol');
  const wantAlt = target.includes('alt');
  const wantShift = target.includes('shift');
  const mainKey = target.find((t) => !['ctrl', 'commandorcontrol', 'alt', 'shift'].includes(t));
  if (!mainKey) return false;

  if (Boolean(e.ctrlKey || e.metaKey) !== wantCtrl) return false;
  if (Boolean(e.altKey) !== wantAlt) return false;
  if (Boolean(e.shiftKey) !== wantShift) return false;

  const actualKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
  // Also match Russian keyboard layout physical key codes for single Latin letters (e.g. К -> R)
  if (mainKey.length === 1 && /^[a-z]$/.test(mainKey)) {
    const codeKey = e.code.replace(/^Key/, '').toLowerCase();
    return actualKey === mainKey || codeKey === mainKey;
  }
  return actualKey === mainKey || (mainKey === 'esc' && actualKey === 'escape');
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

export function displayKeycap(combo: string): string {
  return combo
    .replace('CommandOrControl', 'Ctrl')
    .replace('Escape', 'Esc')
    .replace('ArrowLeft', '←')
    .replace('ArrowRight', '→');
}
