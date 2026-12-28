import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeDbFromRms,
  detectPitchAutocorrelation,
  freqToNoteInfo,
  type PitchNoteInfo,
} from '@shared/music';

export interface AudioInputState {
  active: boolean;
  error: string | null;
  peakDb: number;
  pitch: PitchNoteInfo | null;
  clarity: number;
  devices: MediaDeviceInfo[];
  deviceId: string;
}

/**
 * Web Audio live input capture hook for Chromatic Tuner & optional Live VU Meter.
 * Automatically releases microphone/interface tracks on stop or unmount so no device stays locked.
 */
export function useAudioInput(initialDeviceId = '') {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [peakDb, setPeakDb] = useState(-60);
  const [pitch, setPitch] = useState<PitchNoteInfo | null>(null);
  const [clarity, setClarity] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(initialDeviceId);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const smoothFreqRef = useRef<number>(0);
  const lastPitchMsRef = useRef<number>(0);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'audioinput'));
    } catch {
      // ignore permission-gated enumeration errors
    }
  }, []);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    analyserRef.current = null;
    smoothFreqRef.current = 0;
    setActive(false);
    setPeakDb(-60);
    setClarity(0);
  }, []);

  const start = useCallback(
    async (overrideDeviceId?: string) => {
      stop();
      setError(null);
      const chosenId = overrideDeviceId ?? deviceId;
      if (overrideDeviceId !== undefined) setDeviceId(overrideDeviceId);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Аудиозахват Web Audio недоступен в этом окружении.');
        return false;
      }

      try {
        const audioConstraints: MediaTrackConstraints = {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          ...(chosenId ? { deviceId: { exact: chosenId } } : {}),
        };
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        ctxRef.current = ctx;

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0;
        source.connect(analyser);
        analyserRef.current = analyser;

        const buf = new Float32Array(analyser.fftSize);
        setActive(true);
        void refreshDevices();

        const loop = () => {
          const an = analyserRef.current;
          const ac = ctxRef.current;
          if (!an || !ac) return;
          an.getFloatTimeDomainData(buf);

          // RMS VU peak
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = buf[i];
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          const db = computeDbFromRms(rms);
          setPeakDb((prev) => (db > prev ? db : prev * 0.85 + db * 0.15));

          // Pitch autocorrelation
          const res = detectPitchAutocorrelation(buf, ac.sampleRate);
          const now = performance.now();
          if (res && res.clarity >= 0.65) {
            const smoothed =
              smoothFreqRef.current > 0 && Math.abs(Math.log2(res.freq / smoothFreqRef.current)) < 0.08
                ? smoothFreqRef.current * 0.72 + res.freq * 0.28
                : res.freq;
            smoothFreqRef.current = smoothed;
            lastPitchMsRef.current = now;
            setPitch(freqToNoteInfo(smoothed));
            setClarity(res.clarity);
          } else if (now - lastPitchMsRef.current > 950) {
            smoothFreqRef.current = 0;
            setClarity(0);
          }

          rafRef.current = window.requestAnimationFrame(loop);
        };
        rafRef.current = window.requestAnimationFrame(loop);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
          setError('Нет доступа к аудиовходу (разрешите микрофон/интерфейс в ОС).');
        } else if (msg.toLowerCase().includes('notfound') || msg.toLowerCase().includes('device')) {
          setError('Аудиовход не найден. Подключите звуковую карту.');
        } else {
          setError(`Ошибка захвата аудио: ${msg}`);
        }
        stop();
        return false;
      }
    },
    [deviceId, refreshDevices, stop]
  );

  useEffect(() => {
    void refreshDevices();
    return stop;
  }, [refreshDevices, stop]);

  return {
    active,
    error,
    peakDb,
    pitch,
    clarity,
    devices,
    deviceId,
    start,
    stop,
    setDeviceId,
    refreshDevices,
  };
}
