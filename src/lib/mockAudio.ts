/**
 * Lightweight Web Audio synthesizer for:
 * 1) Crisp studio metronome count-in clicks (3 / 5 / custom beats)
 * 2) Optional unobtrusive backing pulse in Mock REAPER Mode ONLY
 *    (Real REAPER mode keeps 100% of audio inside REAPER to avoid ASIO conflicts.)
 */
class StudioMockAudio {
  private ctx: AudioContext | null = null;
  private lastBeatKey = '';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public playCountInClick(accent: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = accent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(accent ? 1180 : 840, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 680 : 520, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(accent ? 0.22 : 0.13, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /**
   * Subtle bass/kick/hat groove trigger on bar+beat change during Mock Mode playback/record.
   */
  public triggerMockGroove(bar: number, beat: number, bpm: number, chord?: string): void {
    const key = `${bar}:${beat}`;
    if (key === this.lastBeatKey) return;
    this.lastBeatKey = key;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const beatDur = Math.max(0.25, Math.min(1.2, 60 / Math.max(40, bpm)));

    // Subtle kick on 1 and 3, light click on 2 and 4
    if (beat === 1 || beat === 3) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(125, now);
      kick.frequency.exponentialRampToValueAtTime(46, now + 0.09);
      kGain.gain.setValueAtTime(0.001, now);
      kGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      kick.connect(kGain);
      kGain.connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.13);
    } else {
      const rim = ctx.createOscillator();
      const rGain = ctx.createGain();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(420, now);
      rim.frequency.exponentialRampToValueAtTime(180, now + 0.03);
      rGain.gain.setValueAtTime(0.001, now);
      rGain.gain.linearRampToValueAtTime(0.04, now + 0.002);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      rim.connect(rGain);
      rGain.connect(ctx.destination);
      rim.start(now);
      rim.stop(now + 0.045);
    }

    // Soft warm bass root note on beat 1 of each bar
    if (beat === 1) {
      const rootHz = chordToBassHz(chord);
      const bass = ctx.createOscillator();
      const bFilter = ctx.createBiquadFilter();
      const bGain = ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(rootHz, now);
      bFilter.type = 'lowpass';
      bFilter.frequency.setValueAtTime(340, now);

      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.055, now + 0.02);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + beatDur * 2.2);

      bass.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(ctx.destination);
      bass.start(now);
      bass.stop(now + beatDur * 2.3);
    }
  }

  public resetBeatTracker(): void {
    this.lastBeatKey = '';
  }
}

function chordToBassHz(chord?: string): number {
  const noteMap: Record<string, number> = {
    E: 82.41,
    F: 87.31,
    'F#': 92.5,
    Gb: 92.5,
    G: 98.0,
    'G#': 103.83,
    Ab: 103.83,
    A: 110.0,
    'A#': 116.54,
    Bb: 116.54,
    B: 123.47,
    C: 65.41,
    'C#': 69.3,
    Db: 69.3,
    D: 73.42,
    'D#': 77.78,
    Eb: 77.78,
  };
  if (!chord) return 82.41;
  const m = chord.trim().match(/^([A-G][#b]?)/);
  if (!m) return 82.41;
  return noteMap[m[1]] ?? 82.41;
}

export const mockAudio = new StudioMockAudio();
