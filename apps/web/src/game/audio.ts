import { chasePosition, steps } from "./footsteps";

const FOOTSTEP_GAIN = 0.64;
// Keep local snow crunches 20 dB below the previous mix on speakers and in VR.
const PLAYER_STEP_LEVEL = 0.1;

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
  impact(distance: number, surface: "snow"|"coat"|"metal"|"face" = "snow"): void {
    const volume = this.gainFor(distance,1);
    if (surface === "coat") {
      this.burst("lowpass",520,0.16,volume*1.25);
      this.burst("bandpass",1650,0.12,volume*0.4,0.025);
      return;
    }
    if (surface === "face") {
      this.burst("bandpass",1250,0.08,volume*1.2);
      this.burst("highpass",3600,0.12,volume*0.21,0.02);
      return;
    }
    if (surface === "metal" && this.ctx && volume > 0.01) {
      const ctx = this.ctx;
      for (const hz of [172,453]) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(volume*0.12,ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.21);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime+0.22);
      }
    }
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

  stroll(dx: number, dz: number, yaw: number) {
    const p = chasePosition(dx,0,dz,yaw);
    if (p.gain>0.02) this.playStep("walk", p.gain*0.17, p);
  }

  private nextTV = 0;
  television(dx:number,dz:number,yaw:number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || ctx.currentTime<this.nextTV) return;
    this.nextTV = ctx.currentTime+6+Math.random()*6;
    const range = Math.max(1,Math.hypot(dx,dz));
    const pan = ctx.createStereoPanner();
    pan.pan.value = chasePosition(dx,0,dz,yaw).x/range;
    pan.connect(ctx.destination);
    // Band-limited chatter in two phrases, muffled through the glass.
    for (let i=0;i<9;i++) {
      const at = ctx.currentTime+i*0.18+(i>=5?0.34:0);
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = this.noiseBuffer(ctx);
      filter.type = "bandpass";
      filter.frequency.value = (i<5?340:520)+Math.random()*170;
      filter.Q.value = 7;
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(0.22*(1-range/10),at+0.05);
      gain.gain.linearRampToValueAtTime(0,at+0.24);
      src.connect(filter).connect(gain).connect(pan);
      src.start(at,Math.random()*0.2,0.25);
    }
  }

  bark(dx: number, dz: number, yaw: number) {
    const ctx = this.ctx;
    const p = chasePosition(dx,0,dz,yaw);
    if (!ctx || ctx.state !== "running" || p.gain < 0.01) return;
    const pan = ctx.createStereoPanner();
    pan.pan.value = p.x/Math.max(1,Math.hypot(dx,dz));
    pan.connect(ctx.destination);
    for (const delay of [0,0.31]) {
      const at = ctx.currentTime+delay;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer(ctx);
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      filter.type = "bandpass";
      filter.Q.value = 5;
      filter.frequency.setValueAtTime(470,at);
      filter.frequency.exponentialRampToValueAtTime(820,at+0.036);
      filter.frequency.exponentialRampToValueAtTime(250,at+0.19);
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(p.gain*0.7,at+0.022);
      gain.gain.exponentialRampToValueAtTime(0.001,at+0.22);
      source.connect(filter).connect(gain).connect(pan);
      source.start(at,delay,0.23);
    }
  }

  chaseStep(dx: number, dy: number, dz: number, yaw: number) {
    const p = chasePosition(dx, dy, dz, yaw);
    if (p.gain > 0.004) this.playStep("chase", p.gain, p);
  }

  footstep(running: boolean): void {
    if (this.playStep(running ? "run" : "walk", (running ? 0.42 : 0.32) * PLAYER_STEP_LEVEL)) return;
    const gain = FOOTSTEP_GAIN * PLAYER_STEP_LEVEL;
    this.burst("lowpass", 520, 0.13, (running ? 0.36 : 0.22) * gain);
    this.burst("bandpass", 1600 + Math.random() * 600, 0.14, 0.08 * gain, 0.015);
  }

  /** Crunch of snow being packed. */
  pack(): void {
    for (let i = 0; i < 3; i++) this.burst("bandpass", 2600, 0.07, 0.18, i * 0.22);
  }

  knock(): void {
    for (const delay of [0, 0.14, 0.34]) this.burst("bandpass", 370, 0.075, 0.42, delay);
  }

  door(distance: number, closing: boolean): void {
    const gain = this.gainFor(distance, 0.35);
    this.burst("bandpass", 1700, 0.055, gain * 0.5);
    this.burst("lowpass", closing ? 260 : 480, 0.24, gain, 0.055);
  }

  callOut(message: string, distance: number): void {
    if (this.ctx?.state !== "running" || !window.speechSynthesis) return;
    const speech = window.speechSynthesis;
    if (speech.speaking || speech.pending) return;
    const voice = speech.getVoices().find(v => v.localService && v.lang.startsWith("en"));
    if (!voice) return;
    const line = new SpeechSynthesisUtterance(message);
    line.voice = voice;
    line.pitch = 0.85;
    line.rate = 1.1;
    line.volume = this.gainFor(distance, 0.75);
    speech.speak(line);
  }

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
