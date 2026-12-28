import type { SongsterrImportResult, TabTrack } from '../../shared/types';
import {
  buildSongsterrTabDocument,
  normalizeSongsterrTrack,
  parseSongsterrUrl,
  parseSongsterrVideoPoints,
} from '../../shared/songsterrParser';

const DEFAULT_TIMEOUT_MS = 12000;
const USER_AGENT = 'Gita/2.0 (Desktop Guitar Studio)';

async function fetchJsonWithTimeout(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<{
  ok: boolean;
  status: number;
  data?: unknown;
  networkError?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, networkError: msg };
  } finally {
    clearTimeout(timer);
  }
}

function classifyNetworkFailure(msg?: string): { code: 'OFFLINE' | 'NETWORK_ERROR'; text: string } {
  const low = (msg ?? '').toLowerCase();
  if (
    low.includes('enotfound') ||
    low.includes('eai_again') ||
    low.includes('enetunreach') ||
    low.includes('econnrefused') ||
    low.includes('fetch failed')
  ) {
    return {
      code: 'OFFLINE',
      text: 'Нет подключения к интернету или сервер Songsterr недоступен. Используйте оффлайн-режим с локальными файлами или запустите демо-трек.',
    };
  }
  if (low.includes('abort')) {
    return {
      code: 'NETWORK_ERROR',
      text: 'Превышено время ожидания ответа от Songsterr (12 сек). Проверьте сеть и попробуйте снова.',
    };
  }
  return {
    code: 'NETWORK_ERROR',
    text: `Сетевая ошибка при запросе к Songsterr: ${msg ?? 'неизвестная ошибка'}`,
  };
}

/**
 * Fetch song metadata, tracks (chords + notes), sync points, and linked YouTube video from Songsterr.
 * Never embeds Songsterr in an iframe — all notation is parsed into local CoverFlow TabDocument.
 */
export async function importFromSongsterr(rawUrl: string): Promise<SongsterrImportResult> {
  const parsed = parseSongsterrUrl(rawUrl);
  if (!parsed) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      errorMessage:
        'Некорректная ссылка Songsterr. Вставьте URL вида https://www.songsterr.com/a/wsa/artist-song-tab-s455118 или числовой ID песни.',
    };
  }

  const { songId } = parsed;

  // 1. Metadata endpoint
  const metaResp = await fetchJsonWithTimeout(`https://www.songsterr.com/api/meta/${songId}`);
  if (!metaResp.ok) {
    if (metaResp.status === 404) {
      return {
        ok: false,
        errorCode: 'NOT_FOUND',
        errorMessage: `Песня с ID ${songId} не найдена на Songsterr (возможно, удалена или неверная ссылка).`,
      };
    }
    if (metaResp.status === 0) {
      const cls = classifyNetworkFailure(metaResp.networkError);
      return { ok: false, errorCode: cls.code, errorMessage: cls.text };
    }
    return {
      ok: false,
      errorCode: 'API_CHANGED',
      errorMessage: `Songsterr вернул код HTTP ${metaResp.status}. Попробуйте позже или загрузите локальный файл табулатуры.`,
    };
  }

  const meta = metaResp.data as Record<string, unknown>;
  const title = String(meta.title ?? `Songsterr #${songId}`);
  const artist = String(meta.artist ?? 'Unknown Artist');
  const revisionId = meta.revisionId ?? meta.latestRevisionId;
  const metaTracks = Array.isArray(meta.tracks) ? (meta.tracks as Record<string, unknown>[]) : [];

  if (metaTracks.length === 0) {
    return {
      ok: false,
      errorCode: 'API_CHANGED',
      songId,
      title,
      artist,
      errorMessage:
        'Метаданные получены, но формат дорожек Songsterr изменился. Загрузите локальный файл табов (.gp / .txt / .json).',
    };
  }

  // 2. Fetch YouTube sync points if revisionId is present
  let youtubeVideoId: string | undefined;
  let youtubeUrl: string | undefined;
  let syncPoints: { bar: number; timeSec: number }[] = [];
  if (revisionId) {
    const vpResp = await fetchJsonWithTimeout(
      `https://www.songsterr.com/api/video-points/${songId}/${String(revisionId)}`
    );
    if (vpResp.ok) {
      const vp = parseSongsterrVideoPoints(vpResp.data);
      youtubeVideoId = vp.youtubeVideoId;
      youtubeUrl = vp.youtubeUrl;
      syncPoints = vp.syncPoints;
    }
  }

  // 3. Fetch track notation JSON for up to 6 tracks (prioritizing default/requested guitar tracks)
  const imageHash = typeof meta.image === 'string' ? meta.image : undefined;
  const selectedMeta = metaTracks.slice(0, 6);
  const loadedTracks: TabTrack[] = [];

  for (let i = 0; i < selectedMeta.length; i++) {
    const mt = selectedMeta[i];
    const partId = mt.partId ?? i;
    const hash = typeof mt.hash === 'string' ? mt.hash : undefined;
    const candidates: string[] = [];

    if (revisionId && imageHash) {
      candidates.push(`https://dqsljvtekg760.cloudfront.net/${songId}/${String(revisionId)}/${imageHash}/${i}.json`);
    }
    if (revisionId && hash) {
      candidates.push(`https://dqsljvtekg760.cloudfront.net/${songId}/${String(revisionId)}/${hash}/${i}.json`);
    }
    if (revisionId) {
      candidates.push(`https://dqsljvtekg760.cloudfront.net/${songId}/${String(revisionId)}/${String(partId)}.json`);
    }

    let rawTrack: Record<string, unknown> | null = null;
    for (const url of candidates) {
      const trResp = await fetchJsonWithTimeout(url, 9000);
      if (trResp.ok && trResp.data && typeof trResp.data === 'object') {
        rawTrack = trResp.data as Record<string, unknown>;
        break;
      }
    }

    if (rawTrack) {
      loadedTracks.push(normalizeSongsterrTrack(rawTrack, mt, 120));
    }
  }

  if (loadedTracks.length === 0) {
    return {
      ok: false,
      errorCode: 'API_CHANGED',
      songId,
      title,
      artist,
      youtubeUrl,
      youtubeVideoId,
      errorMessage:
        'Метаданные найдены, но JSON табулатуры не удалось загрузить с CDN Songsterr. Вы можете импортировать локальный файл (.gp5 / .gpx / .txt / .json).',
    };
  }

  // Detect BPM from first track measure if available
  const firstBpm = loadedTracks
    .flatMap((t) => t.measures)
    .find((m) => m.bpm && m.bpm >= 30)?.bpm ?? 120;

  const tab = buildSongsterrTabDocument({
    title,
    artist,
    bpm: firstBpm,
    tracks: loadedTracks,
    syncPoints,
  });

  const warning = !youtubeUrl
    ? 'У этой песни не найдена привязанная ссылка YouTube. Вы можете вставить ссылку YouTube вручную или выбрать локальный аудиофайл.'
    : undefined;

  return {
    ok: true,
    songId,
    title,
    artist,
    youtubeUrl,
    youtubeVideoId,
    tab,
    warning,
  };
}
