import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

/**
 * Decode real audio waveform envelope peaks via ffmpeg (8kHz mono s16le stdout pipe)
 * and cache them on disk by file path + mtime + size so subsequent opens are instant.
 */
export class WaveformService {
  private readonly cacheDir: string;

  constructor(userDataDir: string) {
    this.cacheDir = path.join(userDataDir, 'waveform-cache');
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  private cacheFileFor(audioPath: string, bins: number): string {
    const stat = fs.statSync(audioPath);
    const sig = `${path.resolve(audioPath)}|${stat.size}|${stat.mtimeMs}|${bins}`;
    const hash = crypto.createHash('sha1').update(sig).digest('hex').slice(0, 16);
    return path.join(this.cacheDir, `${hash}.json`);
  }

  public async getWaveformPeaks(
    audioPath: string,
    bins = 280,
    ffmpegPath?: string | null
  ): Promise<{ peaks: number[]; isReal: boolean }> {
    const safeBins = Math.max(48, Math.min(600, Math.round(bins)));
    if (!audioPath || !fs.existsSync(audioPath)) {
      return { peaks: [], isReal: false };
    }

    let cacheFile = '';
    try {
      cacheFile = this.cacheFileFor(audioPath, safeBins);
      if (fs.existsSync(cacheFile)) {
        const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as number[];
        if (Array.isArray(parsed) && parsed.length >= 24) {
          return { peaks: parsed, isReal: true };
        }
      }
    } catch {
      // Proceed to regenerate
    }

    const bin = ffmpegPath && fs.existsSync(ffmpegPath) ? ffmpegPath : process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const rawPeaks = await this.decodeWithFfmpeg(bin, audioPath, safeBins);
    if (!rawPeaks || rawPeaks.length === 0) {
      return { peaks: [], isReal: false };
    }

    if (cacheFile) {
      try {
        fs.writeFileSync(cacheFile, JSON.stringify(rawPeaks), 'utf-8');
      } catch {
        // ignore cache write failure
      }
    }
    return { peaks: rawPeaks, isReal: true };
  }

  private decodeWithFfmpeg(bin: string, audioPath: string, bins: number): Promise<number[] | null> {
    return new Promise((resolve) => {
      let proc;
      try {
        proc = spawn(
          bin,
          [
            '-v',
            'error',
            '-i',
            audioPath,
            '-ac',
            '1',
            '-ar',
            '4000',
            '-f',
            's16le',
            'pipe:1',
          ],
          { windowsHide: true }
        );
      } catch {
        resolve(null);
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const MAX_BYTES = 24 * 1024 * 1024; // ~50 minutes at 4kHz mono 16-bit
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { proc.kill(); } catch { /* ignore */ }
          resolve(null);
        }
      }, 15000);

      proc.stdout?.on('data', (chunk: Buffer) => {
        if (totalBytes < MAX_BYTES) {
          chunks.push(chunk);
          totalBytes += chunk.length;
        }
      });

      proc.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });

      proc.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (code !== 0 || totalBytes < 64) {
          resolve(null);
          return;
        }

        const pcm = Buffer.concat(chunks, totalBytes);
        const sampleCount = Math.floor(pcm.length / 2);
        if (sampleCount < bins) {
          resolve(null);
          return;
        }

        const blockSize = sampleCount / bins;
        const raw: number[] = new Array(bins).fill(0);
        let maxVal = 0.001;

        for (let i = 0; i < bins; i++) {
          const start = Math.floor(i * blockSize);
          const end = Math.min(sampleCount, Math.floor((i + 1) * blockSize));
          let peak = 0;
          let sumSq = 0;
          let count = 0;
          // Subsample stride keeps large songs instant (<5ms)
          const stride = Math.max(1, Math.floor((end - start) / 400));
          for (let s = start; s < end; s += stride) {
            const sample = pcm.readInt16LE(s * 2) / 32768;
            const abs = Math.abs(sample);
            if (abs > peak) peak = abs;
            sumSq += sample * sample;
            count += 1;
          }
          const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
          // Blend RMS & peak for musical, visually informative DAW waveform
          const val = peak * 0.55 + rms * 0.9;
          raw[i] = val;
          if (val > maxVal) maxVal = val;
        }

        const normalized = raw.map((v) =>
          Math.max(0.05, Math.min(0.98, Number((v / maxVal).toFixed(3))))
        );
        resolve(normalized);
      });
    });
  }
}
