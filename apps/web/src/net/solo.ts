import { DT, GameSim, Msg, parseInput, parseThrow, type ActionRejected, type SimPlayer } from "@lansdale/shared";
import { DEFAULT_WORLD_ID, getWorld, hasWorld } from "@lansdale/world";
import type { PlayerView, SnowballView, StateView } from "../game/Game";

type Handler = (payload: any) => void;

const SELF = "solo";

function view(p: SimPlayer): PlayerView {
  return {
    name: p.name,
    slot: p.slot,
    x: p.state.x,
    y: p.state.y,
    z: p.state.z,
    yaw: p.yaw,
    vy: p.state.vy,
    grounded: p.state.grounded,
    anim: p.anim,
    snow: p.snow,
    seq: p.lastSeq,
    connected: true,
  };
}

/**
 * Single-player session: the same simulation the server runs, stepped in the
 * browser, behind the small part of the room interface that Game uses.
 * No network and no server are involved.
 */
export class SoloRoom {
  readonly roomId = "SOLO";
  readonly sessionId = SELF;
  readonly solo = true;

  private sim: GameSim;
  private onState: ((state: StateView) => void) | null = null;
  private handlers = new Map<string, Handler>();
  private timer: ReturnType<typeof setInterval>;
  private last = performance.now();
  private acc = 0;

  constructor(name: string, world: string | null) {
    this.sim = new GameSim(getWorld(world && hasWorld(world) ? world : DEFAULT_WORLD_ID));
    this.sim.addPlayer(SELF, name);
    this.timer = setInterval(() => this.pump(), 1000 / 60);
  }

  onStateChange(cb: (state: StateView) => void): void {
    // The first state arrives on the next tick, as it would from a server.
    this.onState = cb;
  }
  onMessage(type: string, cb: Handler): void {
    this.handlers.set(type, cb);
  }
  onDrop(): void {}
  onReconnect(): void {}
  onLeave(): void {}
  removeAllListeners(): void {
    this.onState = null;
    this.handlers.clear();
  }
  async leave(): Promise<void> {
    clearInterval(this.timer);
  }

  send(type: string, payload?: unknown): void {
    if (type === Msg.Input) {
      const input = parseInput(payload);
      if (input) this.sim.queueInput(SELF, input);
    } else if (type === Msg.CollectSnow) {
      this.reject("collectSnow", this.sim.requestCollect(SELF));
    } else if (type === Msg.ThrowSnowball) {
      const msg = parseThrow(payload);
      if (msg) this.reject("throwSnowball", this.sim.requestThrow(SELF, msg.yaw, msg.pitch));
    }
  }

  private reject(action: ActionRejected["action"], reason: string | null): void {
    if (reason !== null) this.handlers.get(Msg.ActionRejected)?.({ action, reason } satisfies ActionRejected);
  }

  private pump(): void {
    const now = performance.now();
    this.acc = Math.min(this.acc + (now - this.last) / 1000, DT * 5);
    this.last = now;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.sim.step();
      this.emit();
      for (const ev of this.sim.events) this.handlers.get(Msg.SnowballImpact)?.({ ...ev });
    }
  }

  private emit(): void {
    if (!this.onState) return;
    const { sim } = this;
    const players = new Map<string, PlayerView>();
    for (const p of sim.players.values()) players.set(p.id, view(p));
    const snowballs = new Map<string, SnowballView>();
    for (const sb of sim.snowballs.values()) snowballs.set(String(sb.id), { ...sb });
    this.onState({
      tick: sim.tick,
      worldId: sim.world.id,
      players,
      car: { x: sim.car.x, z: sim.car.z, yaw: sim.car.yaw, speed: sim.car.speed, mode: sim.car.mode },
      snowballs,
    });
  }
}
