import { Room, ServerError, matchMaker, type Client } from "@colyseus/core";
import {
  JoinError,
  MAX_PLAYERS,
  Msg,
  PATCH_RATE_MS,
  PROTOCOL_VERSION,
  TICK_RATE,
  driverOut,
  isValidRoomCode,
  parseInput,
  parseShoot,
  parseHeave,
  parseStartHockey,
  parseStartFight,
  parseThrow,
  randomRoomCode,
  sanitizeCharacter,
  sanitizeName,
  type ActionRejected,
  type JoinOptions,
} from "@lansdale/shared";
import { DEFAULT_WORLD_ID, getWorld, hasWorld } from "@lansdale/world";
import { GameSim, type SimPlayer } from "../sim/GameSim";
import { BallState, CarState, DriverState, GameState, PigState, PlayerState, PlowState, SnowballState, WallHitState } from "./schema";

/**
 * One shared street. The room owns the authoritative GameSim, feeds it
 * validated client input, and mirrors the result into the replicated state.
 */
export class LansdaleRoom extends Room<{ state: GameState }> {
  /** Seconds a dropped player's seat and avatar are held for them. */
  static reconnectSeconds = 20;

  override maxClients = MAX_PLAYERS;
  override patchRate = PATCH_RATE_MS;
  /** ~30 inputs/s per client plus actions; anything far beyond that is abuse. */
  override maxMessagesPerSecond = 240;
  override state = new GameState();

  private sim!: GameSim;
  /** How many of the simulation's wall hits have been copied into the state. */
  private syncedWallHits = 0;
  /** Counters for tests and diagnostics. */
  readonly stats = { malformed: 0, rejected: 0, unknown: 0, errors: 0 };

  override onCreate(options: Partial<JoinOptions> = {}): void {
    if (options.code !== undefined) {
      if (!isValidRoomCode(options.code)) throw new ServerError(JoinError.BadOptions, "invalid room code");
      if (matchMaker.getLocalRoomById(options.code)) {
        throw new ServerError(JoinError.CodeTaken, "room code already in use");
      }
      this.roomId = options.code;
    } else {
      let code = randomRoomCode();
      while (matchMaker.getLocalRoomById(code)) code = randomRoomCode();
      this.roomId = code;
    }

    if (options.world !== undefined && !hasWorld(options.world)) {
      throw new ServerError(JoinError.BadOptions, "unknown world");
    }
    this.sim = new GameSim(getWorld(options.world ?? DEFAULT_WORLD_ID));
    this.state.worldId = this.sim.world.id;
    this.state.protocolVersion = PROTOCOL_VERSION;
    this.state.car = new CarState();
    this.state.ball = new BallState();
    this.state.pig = new PigState();
    for (const _ of this.sim.plows) this.state.plows.push(new PlowState());
    for (const _ of this.sim.vehicles) this.state.traffic.push(new CarState());
    for (const _ of this.sim.drivers) this.state.drivers.push(new DriverState());
    this.syncState();

    this.onMessage(Msg.Input, (client, raw: unknown) => {
      const input = parseInput(raw);
      if (!input) {
        this.stats.malformed++;
        return;
      }
      this.sim.queueInput(client.sessionId, input);
    });

    this.onMessage(Msg.CollectSnow, (client) => {
      this.reject(client, "collectSnow", this.sim.requestCollect(client.sessionId));
    });

    this.onMessage(Msg.ThrowSnowball, (client, raw: unknown) => {
      const msg = parseThrow(raw);
      if (!msg) {
        this.stats.malformed++;
        this.reject(client, "throwSnowball", "malformed message");
        return;
      }
      this.reject(client, "throwSnowball", this.sim.requestThrow(client.sessionId, msg.yaw, msg.pitch, msg.power, msg.left));
    });

    this.onMessage(Msg.StartFight, (client, raw: unknown) => {
      this.reject(client, "startFight", this.sim.requestStartFight(client.sessionId, parseStartFight(raw).teams));
    });

    this.onMessage(Msg.SwitchTeam, (client) => {
      this.reject(client, "switchTeam", this.sim.requestSwitchTeam(client.sessionId));
    });

    this.onMessage(Msg.StartHunt, (client) => {
      this.reject(client, "startHunt", this.sim.requestStartHunt(client.sessionId));
    });

    this.onMessage(Msg.Use, (client) => {
      this.reject(client, "use", this.sim.requestUse(client.sessionId));
    });

    this.onMessage(Msg.StartHockey, (client, raw: unknown) => {
      this.reject(client, "startHockey", this.sim.requestStartHockey(client.sessionId, parseStartHockey(raw).rink));
    });

    this.onMessage(Msg.Shoot, (client, raw: unknown) => {
      const msg = parseShoot(raw);
      if (!msg) {
        this.stats.malformed++;
        return;
      }
      this.reject(client, "shoot", this.sim.requestShoot(client.sessionId, msg.yaw, msg.power));
    });

    this.onMessage(Msg.Heave, (client, raw: unknown) => {
      const msg = parseHeave(raw);
      if (!msg) {
        this.stats.malformed++;
        return;
      }
      this.reject(client, "heave", this.sim.requestHeave(client.sessionId, msg.yaw));
    });

    // Unknown message types are counted and ignored rather than crashing or kicking.
    this.onMessage("*", () => {
      this.stats.unknown++;
    });

    this.setFixedTimestep(() => this.update(), TICK_RATE);
  }

  override onAuth(_client: Client, options: Partial<JoinOptions> | undefined): boolean {
    if (!options || options.protocolVersion !== PROTOCOL_VERSION) {
      throw new ServerError(
        JoinError.VersionMismatch,
        `This room runs protocol v${PROTOCOL_VERSION}. Reload the page to get the matching client.`,
      );
    }
    return true;
  }

  override onJoin(client: Client, options: Partial<JoinOptions> = {}): void {
    const p = this.sim.addPlayer(client.sessionId, sanitizeName(options.name), sanitizeCharacter(options.character));
    const ps = new PlayerState();
    this.copyPlayer(p, ps);
    this.state.players.set(p.id, ps);
  }

  /** Connection lost without the player choosing to leave: hold their seat for a while. */
  override onDrop(client: Client): void {
    const p = this.sim.players.get(client.sessionId);
    if (p) {
      p.connected = false;
      p.queue.length = 0;
    }
    const pending = this.allowReconnection(client, LansdaleRoom.reconnectSeconds);
    // While the room is shutting down Colyseus hands back an already-rejected promise.
    // Nothing needs doing then, but it must not surface as an unhandled rejection.
    if (pending instanceof Promise) pending.catch(() => {});
  }

  override onReconnect(client: Client): void {
    const p = this.sim.players.get(client.sessionId);
    if (p) p.connected = true;
  }

  /** The player left for good (on purpose, or the reconnection window ran out). */
  override onLeave(client: Client): void {
    this.sim.removePlayer(client.sessionId);
    this.state.players.delete(client.sessionId);
  }

  /**
   * Without this hook an exception in the simulation tick would take the whole
   * server down. Log it and keep the room (and every other room) running.
   */
  onUncaughtException(error: Error, methodName: string): void {
    this.stats.errors++;
    if (this.stats.errors <= 20) console.error(`[lansdale] room ${this.roomId}: error in ${methodName}:`, error);
  }

  private reject(client: Client, action: ActionRejected["action"], reason: string | null): void {
    if (reason === null) return;
    this.stats.rejected++;
    client.send(Msg.ActionRejected, { action, reason } satisfies ActionRejected);
  }

  private update(): void {
    this.sim.step();
    this.syncState();
    for (const ev of this.sim.events) {
      // Sent right after the next patch, so the snowball disappears and bursts in the same frame.
      this.broadcast(Msg.SnowballImpact, ev, { afterNextPatch: true });
    }
    for (const n of this.sim.takeNews()) this.broadcast(Msg.HuntNews, n, { afterNextPatch: true });
    for (const n of this.sim.takeHockeyNews()) this.broadcast(Msg.HockeyNews, n, { afterNextPatch: true });
    for (const n of this.sim.takeDriverNews()) this.broadcast(Msg.DriverNews, n, { afterNextPatch: true });
    for (const n of this.sim.takePigNews()) this.broadcast(Msg.PigNews, n, { afterNextPatch: true });
  }

  private copyPlayer(p: SimPlayer, ps: PlayerState): void {
    ps.name = p.name;
    ps.character = p.character;
    ps.slot = p.slot;
    ps.x = p.state.x;
    ps.y = p.state.y;
    ps.z = p.state.z;
    ps.yaw = p.yaw;
    ps.vy = p.state.vy;
    ps.grounded = p.state.grounded;
    ps.anim = p.anim;
    ps.snow = p.snow;
    ps.seq = p.lastSeq;
    ps.connected = p.connected;
    ps.team = p.team;
    ps.score = p.score;
    ps.dazedUntil = p.dazedUntil;
    ps.hide = p.hide;
    ps.jailed = p.jailed;
    ps.caughtUntil = p.caughtUntil;
  }

  private syncState(): void {
    const { sim, state } = this;
    state.tick = sim.tick;
    state.phase = sim.phase;
    state.phaseEndTick = sim.phaseEndTick;
    state.teams = sim.teams;
    [state.redScore, state.blueScore] = sim.teamScores as [number, number];
    state.hunt = sim.hunt;
    state.seekers = sim.seekers;
    [state.redTicks, state.blueTicks] = sim.huntTicks as [number, number];
    [state.redPoints, state.bluePoints] = sim.huntPoints as [number, number];
    state.hockey = sim.hockey;
    state.rink = sim.rink;
    state.ball.x = sim.ball.x;
    state.ball.z = sim.ball.z;
    state.ball.carrier = sim.ball.carrier;
    state.pig.x = sim.pig.x;
    state.pig.y = sim.pig.y;
    state.pig.z = sim.pig.z;
    state.pig.mode = sim.pig.mode;
    state.pig.holders = sim.pig.holders.join(",");
    state.pig.holeX = sim.pig.holeX;
    state.pig.holeZ = sim.pig.holeZ;

    for (const p of sim.players.values()) {
      const ps = state.players.get(p.id);
      if (ps) this.copyPlayer(p, ps);
    }

    state.car.x = sim.car.x;
    state.car.z = sim.car.z;
    state.car.yaw = sim.car.yaw;
    state.car.speed = sim.car.speed;
    state.car.mode = sim.car.mode;
    for (const [i, plow] of sim.plows.entries()) {
      const ps = state.plows[i]!;
      ps.x = plow.x;
      ps.z = plow.z;
      ps.yaw = plow.yaw;
      ps.speed = plow.speed;
      ps.mode = plow.mode;
      ps.odo = plow.odo;
      ps.dryUntil = plow.dryUntil ?? 0;
      ps.coveredUntil = plow.coveredUntil ?? 0;
    }
    for (const [i, v] of sim.vehicles.entries()) {
      const vs = state.traffic[i]!;
      vs.x = v.state.x;
      vs.z = v.state.z;
      vs.yaw = v.state.yaw;
      vs.speed = v.state.speed;
      vs.mode = v.state.mode;
    }

    for (const [i, d] of sim.drivers.entries()) {
      const ds = state.drivers[i]!;
      ds.mode = d.mode;
      ds.target = d.target;
      // In his seat he is nowhere: nothing to send.
      if (!driverOut(d)) continue;
      ds.x = d.state.x;
      ds.y = d.state.y;
      ds.z = d.state.z;
      ds.yaw = d.yaw;
    }

    while (this.syncedWallHits < sim.wallHitCount) {
      const hit = sim.wallHits[sim.wallHits.length - (sim.wallHitCount - this.syncedWallHits)];
      this.syncedWallHits++;
      if (!hit) continue;
      const hs = new WallHitState();
      hs.x = hit.x;
      hs.y = hit.y;
      hs.z = hit.z;
      hs.tick = hit.tick;
      state.wallHits.push(hs);
    }
    while (state.wallHits.length > sim.wallHits.length) state.wallHits.shift();

    for (const key of [...state.snowballs.keys()]) {
      if (!sim.snowballs.has(Number(key))) state.snowballs.delete(key);
    }
    for (const sb of sim.snowballs.values()) {
      const key = String(sb.id);
      if (state.snowballs.has(key)) continue;
      const s = new SnowballState();
      s.owner = sb.owner;
      s.ox = sb.ox;
      s.oy = sb.oy;
      s.oz = sb.oz;
      s.vx = sb.vx;
      s.vy = sb.vy;
      s.vz = sb.vz;
      s.spawnTick = sb.spawnTick;
      state.snowballs.set(key, s);
    }
  }
}
