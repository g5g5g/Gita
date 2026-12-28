import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import type { CacheStats, DownloadProgress, YtDlpStatus } from '../../shared/types';

function execCapture(bin: string, args: string[], timeoutMs = 8000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let proc: ChildProcess;
    try {
      proc = spawn(bin, args, { windowsHide: true });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
      return;
    }

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { proc.kill(); } catch { /* ignore */ }
        resolve({ code: -2, stdout, stderr: 'timeout' });
      }
    }, timeoutMs);

    proc.stdout?.on('data', (d) => { stdout += d.toString(); });
    proc.stderr?.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: err.message });
      }
    });
    proc.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      }
    });
  });
}

async function locateOnPath(exeName: string): Promise<string | null> {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const res = await execCapture(cmd, [exeName], 4000);
  if (res.code === 0 && res.stdout.trim()) {
    const first = res.stdout.trim().split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) return first;
  }
  return null;
}

export class AudioDownloaderService {
  private readonly binDir: string;
  private readonly cacheDir: string;
  private activeProcesses = new Map<string, ChildProcess>();

  constructor(userDataDir: string) {
    this.binDir = path.join(userDataDir, 'bin');
    this.cacheDir = path.join(userDataDir, 'audio-cache');
    fs.mkdirSync(this.binDir, { recursive: true });
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  public getCacheDir(): string {
    return this.cacheDir;
  }

  private getBundledYtDlpPath(): string {
    return path.join(this.binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  }

  public async checkYtDlp(customPath = ''): Promise<YtDlpStatus> {
    let foundPath: string | null = null;
    let source: YtDlpStatus['source'] = 'missing';

    if (customPath && fs.existsSync(customPath)) {
      foundPath = customPath;
      source = 'custom';
    } else if (fs.existsSync(this.getBundledYtDlpPath())) {
      foundPath = this.getBundledYtDlpPath();
      source = 'bundled';
    } else {
      const sys = await locateOnPath(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
      if (sys) {
        foundPath = sys;
        source = 'system';
      }
    }

    let version: string | null = null;
    if (foundPath) {
      const vRes = await execCapture(foundPath, ['--version'], 6000);
      if (vRes.code === 0) {
        version = vRes.stdout.trim().split(/\r?\n/)[0] || null;
      }
    }

    const ffmpegPath = await locateOnPath(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');

    return {
      installed: Boolean(foundPath && version),
      path: foundPath,
      version,
      source: foundPath ? source : 'missing',
      ffmpegInstalled: Boolean(ffmpegPath),
      ffmpegPath,
    };
  }

  /**
   * Download official yt-dlp binary into <userData>/bin/ so user never has to install Python/pip manually.
   */
  public async downloadYtDlp(
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<{ ok: boolean; status: YtDlpStatus; error?: string }> {
    const taskId = `ytdlp-install-${Date.now()}`;
    const targetPath = this.getBundledYtDlpPath();
    const assetName =
      process.platform === 'win32'
        ? 'yt-dlp.exe'
        : process.platform === 'darwin'
          ? 'yt-dlp_macos'
          : 'yt-dlp';
    const downloadUrl = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${assetName}`;

    onProgress?.({
      taskId,
      phase: 'downloading',
      percent: 5,
      message: 'Подключение к GitHub Releases для загрузки yt-dlp...',
    });

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
      const res = await fetch(downloadUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} при скачивании ${assetName}`);
      }

      const total = Number(res.headers.get('content-length') || 0);
      const reader = res.body.getReader();
      const tmpPath = `${targetPath}.tmp`;
      const out = fs.createWriteStream(tmpPath);
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          out.write(Buffer.from(value));
          received += value.length;
          if (total > 0) {
            const pct = Math.min(98, Math.round((received / total) * 100));
            onProgress?.({
              taskId,
              phase: 'downloading',
              percent: pct,
              message: `Загрузка yt-dlp: ${pct}%`,
            });
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        out.end(() => resolve());
        out.on('error', reject);
      });

      if (process.platform !== 'win32') {
        fs.chmodSync(tmpPath, 0o755);
      }
      fs.renameSync(tmpPath, targetPath);

      const status = await this.checkYtDlp();
      onProgress?.({
        taskId,
        phase: 'done',
        percent: 100,
        message: `yt-dlp ${status.version ?? ''} установлен`,
        outputPath: targetPath,
      });
      return { ok: true, status };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const friendly = msg.toLowerCase().includes('fetch failed') || msg.toLowerCase().includes('enotfound')
        ? 'Нет подключения к интернету. Скачать yt-dlp можно позже в Настройках.'
        : `Не удалось скачать yt-dlp: ${msg}`;
      onProgress?.({
        taskId,
        phase: 'error',
        percent: 0,
        message: friendly,
        error: friendly,
      });
      const status = await this.checkYtDlp();
      return { ok: false, status, error: friendly };
    }
  }

  public async downloadAudio(params: {
    projectId: string;
    youtubeUrl: string;
    customYtDlpPath?: string;
    onProgress?: (progress: DownloadProgress) => void;
  }): Promise<{ ok: boolean; audioPath?: string; error?: string }> {
    const { projectId, youtubeUrl, customYtDlpPath, onProgress } = params;
    const status = await this.checkYtDlp(customYtDlpPath);
    if (!status.installed || !status.path) {
      return {
        ok: false,
        error: 'yt-dlp не установлен. Откройте Настройки -> «Скачать yt-dlp» или добавьте локальный аудиофайл.',
      };
    }

    const trimmedUrl = youtubeUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      return { ok: false, error: 'Некорректный URL аудиоисточника (ожидается https://youtube.com/... или https://youtu.be/...).' };
    }

    const taskId = `dl-${crypto.randomBytes(4).toString('hex')}`;
    const safeProjectId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    const targetDir = path.join(this.cacheDir, safeProjectId);
    fs.mkdirSync(targetDir, { recursive: true });

    const outTemplate = path.join(targetDir, 'backing.%(ext)s');
    const args: string[] = [
      '--newline',
      '--no-playlist',
      '-o',
      outTemplate,
    ];

    if (status.ffmpegInstalled) {
      args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else {
      // Without ffmpeg, download best native audio container directly (m4a/webm)
      args.push('-f', 'bestaudio[ext=m4a]/bestaudio');
    }
    args.push(trimmedUrl);

    onProgress?.({
      taskId,
      projectId,
      phase: 'downloading',
      percent: 2,
      message: 'Запуск yt-dlp...',
    });

    return new Promise((resolve) => {
      let stderr = '';
      let proc: ChildProcess;
      try {
        proc = spawn(status.path!, args, { windowsHide: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        resolve({ ok: false, error: `Не удалось запустить yt-dlp: ${msg}` });
        return;
      }

      this.activeProcesses.set(taskId, proc);

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString();
        for (const line of text.split(/\r?\n/)) {
          const pctMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%(?:\s+of\s+\S+)?(?:\s+at\s+(\S+))?/);
          if (pctMatch) {
            const pct = Math.min(99, Math.round(Number(pctMatch[1])));
            onProgress?.({
              taskId,
              projectId,
              phase: 'downloading',
              percent: pct,
              speed: pctMatch[2],
              message: `Загрузка минуса: ${pct}%${pctMatch[2] ? ` (${pctMatch[2]})` : ''}`,
            });
          } else if (line.includes('[ExtractAudio]') || line.includes('[Merger]')) {
            onProgress?.({
              taskId,
              projectId,
              phase: 'converting',
              percent: 96,
              message: 'Конвертация аудио для REAPER...',
            });
          }
        }
      };

      proc.stdout?.on('data', handleChunk);
      proc.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
        handleChunk(chunk);
      });

      proc.on('close', (code) => {
        this.activeProcesses.delete(taskId);
        if (code === 0) {
          const files = fs
            .readdirSync(targetDir)
            .filter((f) => f.startsWith('backing.') && !f.endsWith('.part'))
            .map((f) => path.join(targetDir, f));
          const finalFile = files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
          if (finalFile && fs.existsSync(finalFile)) {
            onProgress?.({
              taskId,
              projectId,
              phase: 'done',
              percent: 100,
              message: 'Аудиофайл готов и закэширован для REAPER',
              outputPath: finalFile,
            });
            resolve({ ok: true, audioPath: finalFile });
            return;
          }
        }

        const friendly = this.humanizeYtDlpError(stderr, code);
        onProgress?.({
          taskId,
          projectId,
          phase: code === null ? 'cancelled' : 'error',
          percent: 0,
          message: friendly,
          error: friendly,
        });
        resolve({ ok: false, error: friendly });
      });

      proc.on('error', (err) => {
        this.activeProcesses.delete(taskId);
        const msg = `Ошибка yt-dlp: ${err.message}`;
        onProgress?.({ taskId, projectId, phase: 'error', percent: 0, message: msg, error: msg });
        resolve({ ok: false, error: msg });
      });
    });
  }

  private humanizeYtDlpError(stderr: string, code: number | null): string {
    if (code === null) return 'Загрузка отменена.';
    const low = stderr.toLowerCase();
    if (low.includes('unable to download webpage') || low.includes('name resolution') || low.includes('getaddrinfo')) {
      return 'Нет подключения к интернету или YouTube недоступен.';
    }
    if (low.includes('video unavailable') || low.includes('private video')) {
      return 'Видео YouTube недоступно или является приватным. Выберите другой аудиофайл.';
    }
    if (low.includes('sign in to confirm your age')) {
      return 'Видео имеет возрастное ограничение. Загрузите локальный аудиофайл.';
    }
    if (low.includes('unsupported url')) {
      return 'Неподдерживаемая ссылка YouTube.';
    }
    return `yt-dlp завершился с ошибкой (код ${code}). Проверьте ссылку или подключение к сети.`;
  }

  public cancelDownload(taskId: string): void {
    const proc = this.activeProcesses.get(taskId);
    if (proc) {
      try { proc.kill(); } catch { /* ignore */ }
      this.activeProcesses.delete(taskId);
    }
  }

  public getCacheStats(): CacheStats {
    let totalBytes = 0;
    let fileCount = 0;
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          try {
            totalBytes += fs.statSync(full).size;
            fileCount += 1;
          } catch {
            // ignore
          }
        }
      }
    };
    walk(this.cacheDir);
    return { totalBytes, fileCount, cacheDir: this.cacheDir };
  }

  public clearAudioCache(): { ok: boolean; deletedFiles: number; freedBytes: number } {
    const stats = this.getCacheStats();
    let deletedFiles = 0;
    try {
      if (fs.existsSync(this.cacheDir)) {
        for (const entry of fs.readdirSync(this.cacheDir)) {
          const target = path.join(this.cacheDir, entry);
          fs.rmSync(target, { recursive: true, force: true });
          deletedFiles += 1;
        }
      }
      fs.mkdirSync(this.cacheDir, { recursive: true });
      return { ok: true, deletedFiles: stats.fileCount || deletedFiles, freedBytes: stats.totalBytes };
    } catch {
      return { ok: false, deletedFiles: 0, freedBytes: 0 };
    }
  }
}
