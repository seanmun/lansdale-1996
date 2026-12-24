import { fairviewField } from "@lansdale/shared";
import { WinterTrail } from "./WinterTrail";
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { roadSnowDepth, CHARACTER_SIZE, Anim, FightPhase, SnowState, TEAMS, hideSpots, hockeyOn, huntOn } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import { useHud, type RosterEntry } from "../game/store";
import { CharacterModel } from "./CharacterModel";

/** What an avatar body needs to know each frame, whichever body is drawn. */
export interface AvatarState {
  anim: number;
  snow: number;
  /** Seconds since this player last threw / was hit (large when never). */
  sinceThrow: number;
  sinceHit: number;
  aiming: boolean;
  power?: number;
  down?: number;
  dive?: number;
  kick?: number;
  chat?: { gesture: number; nod: number };
  duck?: number;
  carrySled?: boolean;
  sledding?: boolean;
  riding?: boolean;
  dribble?: THREE.Vector3;
  shovel?: { grip: THREE.Vector3; shaft: THREE.Vector3; bend: number; turn: number };
  /** Waving hello (the lobby), if the character has a wave. */
  greeting?: boolean;
}

const JACKETS = ["#d64545", "#3b7dd8", "#3fa35c", "#e39a2d"];
const HATS = ["#26304f", "#f2c14e", "#8e44ad", "#16a085"];
const SKIN = ["#f1c9a5", "#e0ac84", "#c68e63", "#8d5a3b"];
const JEANS = "#2f4368";

function makeLabel(text: string, background = "rgba(20, 28, 44, 0.72)"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 60px system-ui, sans-serif";
  const w = Math.min(500, ctx.measureText(text).width + 56);
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.roundRect((512 - w) / 2, 18, w, 92, 30);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 67, 470);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A hockey stick: the shaft runs from the hands, at the right hip, down to the blade on the ground in front. */
const SHAFT_FROM = new THREE.Vector3(0.22, 0.95, -0.15);
const SHAFT_TO = new THREE.Vector3(0.46, 0.05, -0.7);
const SHAFT = SHAFT_FROM.distanceTo(SHAFT_TO);
const SHAFT_MID = SHAFT_FROM.clone().add(SHAFT_TO).multiplyScalar(0.5);
const SHAFT_TILT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), SHAFT_FROM.clone().sub(SHAFT_TO).normalize());

/** Falls back to the placeholder body if the character model cannot be loaded. */
class ModelBoundary extends Component<{ fallback: ReactNode; onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.warn("[lansdale] character model failed to load; using the placeholder avatar.", error);
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** One player: places them in the world and hands the per-frame state to a body. */
export function Avatar({ game, entry }: { game: Game; entry: RosterEntry }) {
  const root = useRef<THREE.Group>(null!);
  const tag = useRef<THREE.Sprite>(null);
  const stick = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null!);
  const down = useRef(0);
  const sink = useRef(0);
  const patch = useRef<THREE.Group>(null!);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 1e9, sinceHit: 1e9, aiming: false });

  const labelText = entry.connected ? entry.name : `${entry.name} (reconnecting)`;
  // In a team fight the name tag is in the team's colour, so you know who to throw at.
  const teamFight = useHud((s) => s.fightTeams && s.fightPhase !== FightPhase.Idle);
  const tagColor = teamFight ? TEAMS[entry.team]!.color : undefined;
  const label = useMemo(() => makeLabel(labelText, tagColor), [labelText, tagColor]);
  useEffect(() => () => label.dispose(), [label]);

  useFrame(({ gl }, dt) => {
    const now = performance.now();
    const s = state.current;
    const view = entry.self ? game.self : game.remotes.get(entry.id)?.view;
    const spot = view?.hide ? hideSpots(game.world)[view.hide - 1]?.kind : undefined;
    if (stick.current) stick.current.visible = hockeyOn(game.huntState);
    // Tackled by a driver: face down in the snow until he lets them up.
    const tackled = (view?.caughtUntil ?? 0) > 0;
    down.current += ((tackled ? 1 : 0) - down.current) * Math.min(1, dt * (tackled ? 14 : 5));
    if (entry.self && root.current) root.current.visible = !gl.xr.isPresenting || (tackled && down.current > 0.9);
    s.down = down.current;
    const duck = (s.duck ?? 0) + ((view?.ducking ? 1 : 0)-(s.duck ?? 0))*Math.min(1,dt*18);
    s.duck = duck < 0.01 ? 0 : duck;
    const hit = game.jacketHits.get(entry.id);
    patch.current.visible = !!hit && now-hit.time < 8500 && !tackled && !s.duck;
    if (hit && patch.current.visible) {
      const size = CHARACTER_SIZE[entry.character] ?? 1;
      patch.current.position.set(0,0.98*size,(hit.back ? 0.15 : -0.16)*size);
      patch.current.scale.setScalar(size*Math.min(1,(8500-now+hit.time)/3000));
    }
    body.current.rotation.x = -down.current * 1.52;
    body.current.rotation.z = down.current * 0.13 * Math.sin(now * 0.008);
    body.current.position.z = down.current * 0.57;
    body.current.position.y = down.current * 0.19 + 0.16 * Math.sin(Math.PI * down.current);
    if (entry.self) {
      if (!game.self) return;
      s.sledding = game.sledding;
      if (s.sledding) body.current.position.y = (game.activeRun?.id===fairviewField.id ? 0.285 : 0.22) - 0.68 * (CHARACTER_SIZE[entry.character] ?? 1);
      pose.current.x = game.selfPos.x;
      pose.current.y = game.selfPos.y;
      pose.current.z = game.selfPos.z;
      pose.current.yaw = game.facingShown;
      s.anim = game.selfAnim;
      s.snow = game.self.snow;
      s.aiming = game.aiming;
      s.power = game.throwPower;
    } else {
      const remote = game.remotes.get(entry.id);
      const known = remote !== undefined && game.remotePose(entry.id, now, pose.current);
      // Out of sight in a can, a bush or an evergreen; up a bare tree you can be spotted.
      root.current.visible = known && (spot === undefined || spot === "tree");
      // The other side's name tags would give them away in the dark.
      if (tag.current) tag.current.visible = !huntOn(game.huntState) || view?.team === game.self?.team;
      if (!remote || !known) return;
      s.anim = remote.view.anim;
      s.snow = remote.view.snow;
      s.aiming = !!remote.view.aiming;
    }
    s.sinceThrow = (now - (game.throwAt.get(entry.id) ?? -1e12)) / 1000;
    s.sinceHit = (now - (game.hitAt.get(entry.id) ?? -1e12)) / 1000;
    const p = pose.current;
    // Crouched in the can, so that you can see where you are: only you are ever drawn like this.
    // Compress powder underfoot without moving the camera or the collision capsule.
    const depth = view?.grounded && p.y < 0.05 && !spot && !tackled
      ? roadSnowDepth(game.world,game.plows,p.x,p.z) : 0;
    sink.current = THREE.MathUtils.damp(sink.current, depth*0.55, 16, dt);
    body.current.position.y -= sink.current;
    root.current.position.set(p.x, spot === "trashcan" ? p.y - 0.5 : p.y, p.z);
    root.current.rotation.y = p.yaw;
  });

  const placeholder = <PlaceholderBody state={state} slot={entry.slot} faded={!entry.connected} />;
  return (
    <>
    <group ref={root}>
      <group ref={body}>
        <group ref={patch} visible={false}>
          {[[0,0,0.115],[0.09,0.09,0.048],[-0.1,0.04,0.056],[0.06,-0.12,0.038]].map(([x,y,r],i) =>
            <mesh key={i} position={[x!,y!,0]} scale={[r!,r!*0.8,0.064]}>
              <icosahedronGeometry args={[1,1]}/><meshStandardMaterial color="#f5fbff"/>
            </mesh>)}
        </group>
        <ModelBoundary fallback={placeholder} onFail={() => entry.self && (game.modelFailed = true)}>
          <Suspense fallback={placeholder}>
            <CharacterModel hasTrail character={entry.character} state={state} faded={!entry.connected} onReady={() => entry.self && (game.modelReady = true)} />
          </Suspense>
        </ModelBoundary>
      </group>
      <group ref={stick} visible={false}>
        <mesh position={SHAFT_MID} quaternion={SHAFT_TILT} castShadow>
          <boxGeometry args={[0.035, SHAFT, 0.035]} />
          <meshStandardMaterial color="#c9a36a" roughness={0.7} />
        </mesh>
        <mesh position={[0.33, 0.05, -0.72]} rotation-y={0.15}>
          <boxGeometry args={[0.3, 0.09, 0.03]} />
          <meshStandardMaterial color="#1d1d22" roughness={0.6} />
        </mesh>
      </group>
      {!entry.self && (
        <sprite ref={tag} position={[0, 2.3, 0]} scale={[1.9, 0.475, 1]}>
          <spriteMaterial map={label} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
    <WinterTrail game={game} entry={entry} root={root} state={state} />
    </>
  );
}

/** Procedural stand-in, shown while the character model loads or if it is missing. */
function PlaceholderBody({ state, slot: rawSlot, faded }: { state: RefObject<AvatarState>; slot: number; faded: boolean }) {
  const upper = useRef<THREE.Group>(null!);
  const legL = useRef<THREE.Group>(null!);
  const legR = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const ball = useRef<THREE.Mesh>(null!);
  const phase = useRef(0);
  const slot = rawSlot % JACKETS.length;

  useFrame((_, dt) => {
    const { anim, snow, sinceThrow, aiming } = state.current;
    const moving = anim === Anim.Walk || anim === Anim.Run;
    phase.current += dt * (anim === Anim.Run ? 13 : 8);
    const swing = moving ? Math.sin(phase.current) * (anim === Anim.Run ? 0.95 : 0.55) : 0;
    let legLT = swing;
    let legRT = -swing;
    let armLT = -swing * 0.8;
    let armRT = swing * 0.8;
    let lean = anim === Anim.Run ? -0.16 : 0;
    let crouch = 0;
    if (anim === Anim.Air) {
      legLT = 0.5;
      legRT = -0.3;
      armLT = armRT = 2.6;
    }
    if (snow === SnowState.Collecting) {
      crouch = 0.3;
      lean = -0.55;
      armLT = armRT = 0.9 + Math.sin(performance.now() / 55) * 0.2;
      legLT = 0.5;
      legRT = 0.5;
    } else if (snow === SnowState.Holding) {
      armRT = aiming ? 3.0 : 1.2;
    }
    const throwing = sinceThrow < 0.32;
    if (throwing) armRT = 3.2 - Math.min(1, sinceThrow / 0.16) * 2.3;

    const k = 1 - Math.exp(-dt * (throwing ? 40 : 14));
    legL.current.rotation.x += (legLT - legL.current.rotation.x) * k;
    legR.current.rotation.x += (legRT - legR.current.rotation.x) * k;
    armL.current.rotation.x += (armLT - armL.current.rotation.x) * k;
    armR.current.rotation.x += (armRT - armR.current.rotation.x) * k;
    upper.current.rotation.x += (lean - upper.current.rotation.x) * k;
    upper.current.position.y += (-crouch - upper.current.position.y) * k;
    ball.current.visible = snow === SnowState.Holding && !throwing;
  });

  const jacket = <meshStandardMaterial color={JACKETS[slot]} roughness={0.85} transparent={faded} opacity={faded ? 0.45 : 1} />;
  return (
    <group>
      {[legL, legR].map((ref, i) => (
        <group key={i} ref={ref} position={[i === 0 ? -0.13 : 0.13, 0.52, 0]}>
          <mesh position={[0, -0.26, 0]} castShadow>
            <boxGeometry args={[0.18, 0.52, 0.22]} />
            <meshStandardMaterial color={JEANS} roughness={0.9} />
          </mesh>
        </group>
      ))}
      <group ref={upper}>
        <mesh position={[0, 0.84, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.29, 0.66, 14]} />
          {jacket}
        </mesh>
        {[armL, armR].map((ref, i) => (
          <group key={i} ref={ref} position={[i === 0 ? -0.34 : 0.34, 1.08, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <boxGeometry args={[0.13, 0.46, 0.13]} />
              {jacket}
            </mesh>
            <mesh position={[0, -0.49, 0]}>
              <sphereGeometry args={[0.085, 10, 8]} />
              <meshStandardMaterial color="#2b2b33" />
            </mesh>
            {i === 1 && (
              <mesh ref={ball} position={[0, -0.6, -0.04]} visible={false}>
                <sphereGeometry args={[0.12, 12, 10]} />
                <meshStandardMaterial color="#ffffff" />
              </mesh>
            )}
          </group>
        ))}
        <mesh position={[0, 1.43, 0]} castShadow>
          <sphereGeometry args={[0.31, 20, 16]} />
          <meshStandardMaterial color={SKIN[slot]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.47, 0]} castShadow>
          <sphereGeometry args={[0.33, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={HATS[slot]} roughness={1} />
        </mesh>
        <mesh position={[0, 1.83, 0]}>
          <sphereGeometry args={[0.08, 10, 8]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        {[-0.11, 0.11].map((x) => (
          <mesh key={x} position={[x, 1.42, -0.285]}>
            <sphereGeometry args={[0.042, 8, 8]} />
            <meshStandardMaterial color="#1b1b22" />
          </mesh>
        ))}
      </group>
    </group>
  );
}
