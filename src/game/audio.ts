const MUTE_STORAGE_KEY = 'kestrel_audio_muted';

class AudioSynth {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, mute ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, freqEnd),
        now + duration,
      );
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public jump(isDouble = false): void {
    if (isDouble) {
      this.tone(360, 720, 0.14, 'sine', 0.14);
    } else {
      this.tone(220, 480, 0.13, 'triangle', 0.13);
    }
  }

  public wallJump(): void {
    this.tone(280, 560, 0.12, 'triangle', 0.13);
  }

  public dash(): void {
    this.tone(520, 140, 0.15, 'sawtooth', 0.09);
    this.tone(340, 680, 0.11, 'sine', 0.08);
  }

  public coin(combo = 0): void {
    const semitoneBoost = Math.min(combo, 8) * 32;
    this.tone(880 + semitoneBoost, 1175 + semitoneBoost, 0.09, 'sine', 0.11);
    this.tone(
      1318 + semitoneBoost,
      1568 + semitoneBoost,
      0.13,
      'sine',
      0.09,
      0.055,
    );
  }

  public powerup(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.03, 0.16, 'triangle', 0.11, idx * 0.055);
    });
  }

  public stomp(): void {
    this.tone(180, 65, 0.14, 'square', 0.13);
    this.tone(340, 520, 0.1, 'triangle', 0.09, 0.03);
  }

  public brickBreak(): void {
    this.tone(150, 52, 0.12, 'sawtooth', 0.12);
    this.tone(240, 90, 0.08, 'square', 0.08);
  }

  public bounce(): void {
    this.tone(200, 680, 0.22, 'sine', 0.15);
  }

  public checkpoint(): void {
    this.tone(523.25, 523.25, 0.14, 'triangle', 0.11);
    this.tone(659.25, 659.25, 0.18, 'triangle', 0.11, 0.08);
    this.tone(783.99, 783.99, 0.24, 'sine', 0.12, 0.16);
  }

  public hurt(shielded = false): void {
    if (shielded) {
      this.tone(660, 220, 0.18, 'triangle', 0.14);
      this.tone(440, 180, 0.18, 'sine', 0.11, 0.04);
    } else {
      this.tone(190, 68, 0.25, 'sawtooth', 0.15);
    }
  }

  public win(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this.tone(n, n, 0.28, 'triangle', 0.13, idx * 0.075);
    });
  }
}

export const audio = new AudioSynth();
