import { chasePosition, steps } from "./footsteps";

const FOOTSTEP_GAIN = 0.64;

/** Recorded snow steps with synthesized fallback and gameplay effects. */
class Sfx {
  private ctx: AudioContext | null = null;
  private steps?: AudioBuffer;
  private fetching = false;
  private lastStep = { walk: -1, run: -1, chase: -1 };
  private noise: AudioBuffer | null = null;

  /** Must be called from a user gesture (the Join button) before anything is audible. */
  resume(): void {
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
      const ctx = this.ctx;
      if (!this.steps && !this.fetching) {
        this.fetching = true;
        void fetch("/audio/steps.mp3?v=2").then(r => r.arrayBuffer())
          .then(data => ctx.decodeAudioData(data))
          .then(buffer => { this.steps = buffer; })
          .catch(() => { /* Offline or unsupported codec. */ })
          .finally(() => { this.fetching = false; });
      }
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

  private playStep(kind: keyof typeof steps, volume: number, point?: ReturnType<typeof chasePosition>) {
    const ctx = this.ctx;
    if (!ctx || !this.steps || ctx.state !== "running") return false;
    const { start, length } = steps[kind];
    const last = this.lastStep[kind];
    const index = last < 0 ? Math.floor(Math.random() * 6) : (last + 1 + Math.floor(Math.random() * 5)) % 6;
    this.lastStep[kind] = index;
    const src = ctx.createBufferSource();
    src.buffer = this.steps;
    src.playbackRate.value = (point ? 0.9 : 0.97) + Math.random() * 0.06;
    const gain = ctx.createGain();
    gain.gain.value = volume * FOOTSTEP_GAIN;
    src.connect(gain);
    if (point) {
      const pan = ctx.createPanner();
      pan.panningModel = "HRTF";
      pan.rolloffFactor = 0; // Distance is already applied in chasePosition.
      pan.positionX.value = point.x;
      pan.positionY.value = point.y;
      pan.positionZ.value = point.z;
      gain.connect(pan).connect(ctx.destination);
    } else gain.connect(ctx.destination);
    src.start(0, start + index * length, length);
    return true;
  }

  chaseStep(dx: number, dy: number, dz: number, yaw: number) {
    const p = chasePosition(dx, dy, dz, yaw);
    if (p.gain > 0.004) this.playStep("chase", p.gain, p);
  }

  footstep(running: boolean): void {
    if (this.playStep(running ? "run" : "walk", running ? 0.42 : 0.32)) return;
    this.burst("lowpass", 520, 0.13, (running ? 0.36 : 0.22) * FOOTSTEP_GAIN);
    this.burst("bandpass", 1600 + Math.random() * 600, 0.14, 0.08 * FOOTSTEP_GAIN, 0.015);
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
