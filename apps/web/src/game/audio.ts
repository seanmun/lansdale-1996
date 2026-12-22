/** Tiny synthesized sound effects: no audio files to ship or license. */
class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Must be called from a user gesture (the Join button) before anything is audible. */
  resume(): void {
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
    } catch {
      this.ctx = null; // No audio available: the game stays silent.
    }
  }

  private gainFor(distance: number, volume: number): number {
    return volume / (1 + (distance / 12) ** 2);
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  private burst(type: BiquadFilterType, freq: number, seconds: number, gain: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || gain < 0.004) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.3, seconds);
  }

  /** Soft "pff" of a snowball bursting. */
  impact(distance: number): void {
    this.burst("lowpass", 1100, 0.22, this.gainFor(distance, 0.9));
    this.burst("highpass", 3000, 0.08, this.gainFor(distance, 0.25));
  }

  /** Short whoosh as a snowball leaves the hand. */
  whoosh(distance: number): void {
    this.burst("bandpass", 1800, 0.14, this.gainFor(distance, 0.3));
  }

  footstep(running: boolean): void {
    this.burst("lowpass", 520, 0.13, running ? 0.36 : 0.22);
    this.burst("bandpass", 1600 + Math.random() * 600, 0.14, 0.08, 0.015);
  }

  /** Crunch of snow being packed. */
  pack(): void {
    for (let i = 0; i < 3; i++) this.burst("bandpass", 2600, 0.07, 0.18, i * 0.22);
  }

  /** A window going: a sharp crack, then the pieces ringing as they land. */
  shatter(distance: number): void {
    const ctx = this.ctx;
    const gain = this.gainFor(distance, 0.5);
    if (!ctx || ctx.state !== "running" || gain < 0.004) return;
    this.burst("highpass", 4200, 0.09, gain);
    this.burst("bandpass", 6500, 0.3, gain * 0.6, 0.03);
    for (let i = 0; i < 7; i++) {
      const t = ctx.currentTime + 0.05 + Math.random() * 0.4;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 2600 + Math.random() * 4200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * 0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09 + Math.random() * 0.12);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  /** Two-tone car horn. */
  honk(distance: number): void {
    const ctx = this.ctx;
    const gain = this.gainFor(distance, 0.22);
    if (!ctx || ctx.state !== "running" || gain < 0.004) return;
    const t = ctx.currentTime + 0.12;
    for (const freq of [349, 440]) {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.02);
      g.gain.setValueAtTime(gain, t + 0.4);
      g.gain.linearRampToValueAtTime(0, t + 0.46);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  }
}

export const sfx = new Sfx();
