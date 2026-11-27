import { Client, type Room } from "@colyseus/sdk";
import {
  DT,
  Msg,
  PROTOCOL_VERSION,
  Predictor,
  ROOM_NAME,
  type ActionRejected,
  type ImpactEvent,
  type PlayerInput,
} from "@lansdale/shared";
import { testStreet } from "@lansdale/world";

/** The parts of the replicated state the bot reads (see src/rooms/schema.ts). */
export interface PlayerView {
  name: string;
  slot: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  grounded: boolean;
  anim: number;
  snow: number;
  seq: number;
  connected: boolean;
}
export interface StateView {
  tick: number;
  worldId: string;
  players: Map<string, PlayerView>;
  car: { x: number; z: number; yaw: number; speed: number; mode: number };
  snowballs: Map<string, { owner: string; ox: number; oy: number; oz: number; spawnTick: number }>;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function waitFor(cond: () => unknown, what: string, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

/** A headless player: the same SDK and prediction code the browser uses, minus rendering. */
export class Bot {
  readonly impacts: ImpactEvent[] = [];
  readonly rejections: ActionRejected[] = [];
  predictor: Predictor | null = null;
  input: Omit<PlayerInput, "seq"> = { mx: 0, mz: 0, yaw: 0, jump: false, sprint: false };
  /** Called once per client tick before the input is sampled. */
  onTick: ((tick: number) => void) | null = null;
  errors: string[] = [];
  patches = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;

  private constructor(readonly room: Room<any, StateView>) {
    room.onMessage(Msg.SnowballImpact, (ev: ImpactEvent) => this.impacts.push(ev));
    room.onMessage(Msg.ActionRejected, (r: ActionRejected) => this.rejections.push(r));
    room.onError((code, message) => this.errors.push(`${code}: ${message}`));
    room.onStateChange(() => {
      this.patches++;
      const me = this.me;
      if (!me) return;
      if (!this.predictor) this.predictor = new Predictor(testStreet, me);
      else this.predictor.reconcile(me, me.seq);
    });
  }

  static async create(url: string, name: string, code?: string, version = PROTOCOL_VERSION): Promise<Bot> {
    // Tests are written against the test street, whatever the server's default world is.
    const room = await new Client(url).create(ROOM_NAME, { name, protocolVersion: version, code, world: testStreet.id });
    return new Bot(room as Room<any, StateView>);
  }

  static async join(url: string, code: string, name: string, version = PROTOCOL_VERSION): Promise<Bot> {
    const room = await new Client(url).joinById(code, { name, protocolVersion: version });
    return new Bot(room as Room<any, StateView>);
  }

  get id(): string {
    return this.room.sessionId;
  }
  get state(): StateView {
    return this.room.state;
  }
  get me(): PlayerView | undefined {
    return this.room.state?.players?.get(this.room.sessionId);
  }

  /** Run one client tick: predict locally and send the input. */
  tick(): void {
    if (!this.predictor) return;
    this.onTick?.(this.ticks);
    this.ticks++;
    this.room.send(Msg.Input, this.predictor.step(this.input));
  }

  /** Tick in real time at the simulation rate, like a browser would. */
  start(): void {
    if (this.timer) return;
    let last = performance.now();
    let acc = 0;
    this.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last) / 1000, DT * 5);
      last = now;
      while (acc >= DT) {
        acc -= DT;
        this.tick();
      }
    }, 4);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Tick in real time for a fixed number of client ticks. */
  async run(ticks: number, input: Partial<Omit<PlayerInput, "seq">> = {}): Promise<void> {
    await waitFor(() => this.predictor, "first state");
    this.input = { mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, ...input };
    const target = this.ticks + ticks;
    this.start();
    await waitFor(() => this.ticks >= target, `${ticks} ticks`, ticks * 40 + 2000);
    this.stop();
    this.input = { mx: 0, mz: 0, yaw: this.input.yaw, jump: false, sprint: false };
  }

  /** Wait until the server has applied everything this bot has sent. */
  async settled(): Promise<void> {
    await waitFor(() => this.me && this.predictor && this.me.seq >= this.predictor.seq, "server to catch up");
  }

  async leave(): Promise<void> {
    this.stop();
    await this.room.leave();
  }
}
