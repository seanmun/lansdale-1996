import {
  CHARACTERS, DriverMode, DT, FightPhase, SNOW, SnowState, snowballAt, throwSpeed,
  type GameSim, type SimPlayer,
} from "@lansdale/shared";

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const center = { x: -100, z: 647 };
export const poolFightView = { x: -98.55, z: 664.3, yaw: 0.07 };

// Pack behind a bank, round its end, then pick a spot in the open lot.
// Retrace the same route to avoid cutting through the bank on the way back.
const lanes = [
  [{x:-115, z:650}, {x:-115, z:654.7}, {x:-110, z:654.7}, {x:-107, z:652}],
  [{x:-92, z:635}, {x:-87, z:635}, {x:-87, z:641}, {x:-91, z:644}],
  [{x:-106, z:635}, {x:-111.3, z:635}, {x:-111.3, z:638.7}, {x:-105, z:642}],
] as const;

class Kid {
  aiming = false;
  private waypoint = 0;
  private ready = 0;
  private throws = 0;
  private recoverUntil = 0;
  private duckUntil = 0;
  private dodgeUntil = 0;
  private dodge = 0;
  private lastThreat = -1;
  private engagedUntil = 0;
  private retreatUntil = 0;

  constructor(readonly player: SimPlayer, readonly index: number, tick: number) {
    const home = lanes[index]![0];
    Object.assign(player.state, home);
    this.ready = tick + 10 + index * 14;
  }

  private move(sim: GameSim, goal: Point, sprint = true) {
    const p = this.player;
    const dx = goal.x - p.state.x, dz = goal.z - p.state.z;
    const moving = Math.hypot(dx, dz) > 0.19;
    sim.queueInput(p.id, {
      seq: p.lastQueuedSeq + 1, mz: moving ? 1 : 0, mx: 0,
      yaw: moving ? Math.atan2(-dx, -dz) : p.yaw, jump: false, sprint,
    });
    return !moving;
  }

  step(sim: GameSim, kids: Kid[], me: SimPlayer) {
    const p = this.player, lane = lanes[this.index]!, tick = sim.tick;
    this.aiming = false;
    p.ducking = false;
    if (sim.events.some(e => e.by === me.id && e.target === p.id)) this.engagedUntil = tick + 360;
    if (p.caughtUntil) {
      this.waypoint = 2;
      this.ready = tick + 20;
      return;
    }
    const danger = sim.drivers.some(d => d.mode === DriverMode.Chasing &&
      (d.target === p.id || distance(d.state, p.state) < 9));
    if (danger) this.retreatUntil = tick + 40;
    const retreat = tick < this.retreatUntil;
    const packed = p.snow === SnowState.Holding;

    // React to an actual incoming trajectory, including near misses from the player.
    for (const sb of sim.snowballs.values()) {
      if (sb.owner === p.id || sb.id === this.lastThreat) continue;
      const age = (tick - sb.spawnTick) * DT;
      const t = ((p.state.x - sb.ox) * sb.vx + (p.state.z - sb.oz) * sb.vz) / (sb.vx ** 2 + sb.vz ** 2);
      if (t < age || t > age + 0.48) continue;
      const near = snowballAt(sb, t, {x:0,y:0,z:0});
      if (distance(near, p.state) > 2 || near.y < 0 || near.y > 2.6) continue;
      this.lastThreat = sb.id;
      if (sb.owner === me.id) this.engagedUntil = tick + 360;
      if (near.y > 1.16 && distance(near,p.state) < 0.85 && t-age > 0.14 &&
          (sb.id + this.index) % 2 === 0 && tick >= this.recoverUntil && packed && !retreat) {
        this.duckUntil = tick + Math.ceil((t-age)/DT) + 5;
      } else if (packed && this.waypoint === 3 && (sb.id + this.index) % 3 === 0) {
        this.dodgeUntil = tick + 6;
        this.dodge = sb.id % 2 ? 1 : -1;
      }
    }
    if (!retreat && tick < this.duckUntil) {
      p.ducking = true;
      this.move(sim,p.state);
      return;
    }
    // Between volleys the kids take a breather, unless the player joins in.
    if (!retreat && tick >= this.engagedUntil && tick % 1500 > 1230) {
      this.move(sim,p.state);
      return;
    }
    // Hold the release direction until the arm finishes its follow-through.
    if (!retreat && tick < this.recoverUntil) {
      this.move(sim, p.state);
      return;
    }
    if (retreat || !packed) {
      if (this.move(sim, lane[this.waypoint]!)) {
        if (this.waypoint > 0) this.waypoint--;
        else if (!retreat && tick >= this.ready && p.snow === SnowState.None) sim.requestCollect(p.id);
      }
      return;
    }
    if (this.waypoint < 3) {
      if (this.move(sim, lane[this.waypoint+1]!)) {
        this.waypoint++;
        this.ready = tick + 11 + (this.index * 5 + this.throws * 7) % 18;
      }
      return;
    }
    const peer = kids[(this.index + 1 + this.throws % (kids.length - 1)) % kids.length]!;
    const target = tick < this.engagedUntil && !me.hide && !me.caughtUntil &&
      distance(me.state,p.state) < 24 ? me : peer.player;
    const dx = target.state.x - p.state.x, dz = target.state.z - p.state.z;
    const d = Math.max(1, Math.hypot(dx,dz));
    const yaw = Math.atan2(-dx,-dz);
    if (tick < this.dodgeUntil) {
      this.move(sim, {x:p.state.x + dz/d*this.dodge, z:p.state.z - dx/d*this.dodge});
      return;
    }
    // Keep the feet moving while waiting for a clear shot.
    const side = Math.sin((tick + this.index * 30) * 0.045);
    this.aiming = true;
    sim.queueInput(p.id, {seq:p.lastQueuedSeq+1, yaw, mx: side*0.6, mz:0, jump:false, sprint:false});
    if (tick < this.ready || (target !== me && peer.waypoint < 3 && tick < this.ready + 42)) return;
    // Low ballistic arc with hand offset and small, repeatable aiming errors.
    const power = Math.min(1, 0.56 + d * 0.022);
    const v2 = throwSpeed(power)**2, range = d - 0.5, dy = target.state.y - p.state.y - 0.32;
    const disc = v2*v2 - SNOW.gravity*(SNOW.gravity*range*range + 2*dy*v2);
    const pitch = Math.atan((v2 - Math.sqrt(Math.max(0, disc))) / (SNOW.gravity*range));
    const error = Math.sin(2.4*this.throws + this.index) * 0.045;
    if (sim.requestThrow(p.id, yaw + 0.3/d + error, pitch, power) === null) {
      this.recoverUntil = tick + 11;
      this.throws++;
      this.waypoint = 2;
    }
  }
}

export class PoolFight {
  private kids: Kid[] = [];

  aiming(id: string) {
    return this.kids.some(k => k.player.id === id && k.aiming);
  }

  step(sim: GameSim, me: SimPlayer, open = true, turnout = 3) {
    if (sim.world.id !== "lansdale") return;
    const range = distance(center, me.state);
    const playing = open && sim.phase === FightPhase.Idle && range < (this.kids.length ? 55 : 40);
    const count = playing ? Math.min(3, Math.max(2, turnout)) : 0;
    while (this.kids.length > count) {
      const id = this.kids.pop()!.player.id;
      sim.removePlayer(id);
      for (const [key, ball] of sim.snowballs) if (ball.owner === id) sim.snowballs.delete(key);
    }
    if (this.kids.length < count) {
      const cast = ["patrick", "anthony", "kevin", "sam"].filter(id => id !== me.character);
      while (this.kids.length < count) {
        const i = this.kids.length, kid = CHARACTERS.find(c => c.id === cast[i])!;
        this.kids.push(new Kid(sim.addPlayer("pool-kid-" + i, kid.name, kid.id), i, sim.tick));
      }
    }
    for (const kid of this.kids) kid.step(sim, this.kids, me);
  }
}
