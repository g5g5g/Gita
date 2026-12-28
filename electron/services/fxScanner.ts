import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FxPreset } from '../../shared/types';

const PRESET_COLORS = ['#22D3EE', '#38BDF8', '#F59E0B', '#FF5A67', '#22C55E', '#A78BFA'];

export function getReaperFxChainsDir(): string {
  if (process.platform === 'win32' && process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'REAPER', 'FXChains');
  }
  if (process.platform === 'darwin') {
    return path.join(process.env.HOME ?? '', 'Library', 'Application Support', 'REAPER', 'FXChains');
  }
  return path.join(process.env.HOME ?? '', '.config', 'REAPER', 'FXChains');
}

/**
 * Recursively scan REAPER's FXChains folder for .RfxChain presets.
 */
export function scanReaperFxChains(customDir?: string): FxPreset[] {
  const root = customDir ?? getReaperFxChainsDir();
  if (!root || !fs.existsSync(root)) return [];

  const found: FxPreset[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 3 || found.length >= 64) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && /\.rfxchain$/i.test(entry.name)) {
        const baseName = entry.name.replace(/\.rfxchain$/i, '').trim();
        const id = `fx-${crypto.createHash('sha1').update(full).digest('hex').slice(0, 8)}`;
        found.push({
          id,
          name: baseName || 'FX Chain',
          filePath: full,
          color: PRESET_COLORS[found.length % PRESET_COLORS.length],
        });
      }
    }
  };

  walk(root, 0);
  return found.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
