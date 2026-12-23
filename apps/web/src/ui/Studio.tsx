import { Adult } from "../scene/Adult";
import { visitors } from "../game/visitors";
import { Suspense, useRef, useState } from "react";
import { Plane, Vector3 } from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { Anim, CHARACTER_SIZE, SNOW, SnowState } from "@lansdale/shared";
import type { AvatarState } from "../scene/Avatar";
import { cast96, classicCast } from "../scene/gltf";
import { CharacterModel, patrickMeshy, seanVersion } from "../scene/CharacterModel";

const left = new Plane(new Vector3(-1, 0, 0));
const right = new Plane(new Vector3(1, 0, 0));
const study = seanVersion === "study";
const mode = new URLSearchParams(location.search).get("studio") ?? "";
const grown = mode === "adults" || mode === "adults2";
const lineup = mode === "crew" || grown;
const guest = visitors.find(v => v.character === mode);
const compare = cast96.includes(mode) ? mode : "";
const meshy = seanVersion === "meshy" || seanVersion === "fila";
const brothers = patrickMeshy && meshy;
const prototype = seanVersion !== "default";
const baseline = meshy ? "study" : study ? "96" : "default";
const portrait = new URLSearchParams(location.search).get("studio") === "face";
const motions = ["Idle", "Walk", "Run", "Throw", "Running throw", "Hit"] as const;
const expressions = ["Auto", "Smile", "Focus", "Blink"] as const;
type Expression = typeof expressions[number];
type Motion = typeof motions[number];

function Pair({ motion, angle, close, expression }: { expression: Expression; motion: Motion; angle: number; close: number }) {
  const state = useRef<AvatarState>({ anim: Anim.Idle, aiming: false, snow: SnowState.None, sinceHit: Infinity, sinceThrow: Infinity });
  const elapsed = useRef(0);
  useFrame(({ camera, size }, dt) => {
    const distance = guest ? Math.max(3.35, 2 * size.height / size.width) : lineup ? Math.max(3.8, (grown ? 6 : cast96.length) * 1.76 * size.height / size.width) : 4.6;
    const proportion = compare ? CHARACTER_SIZE[compare] ?? 1 : patrickMeshy ? brothers ? 0.96 : 0.92 : 1;
    const target = close ? (close === 2 ? 1.34 : 1.31) * proportion : 0.93;
    camera.position.set(0, target + 0.12, close === 2 ? 1.14 : close ? 2.18 : distance);
    camera.lookAt(0, target, 0);
    const s = state.current;
    const t = (elapsed.current += dt) % 4;
    const throwing = motion === "Throw" || motion === "Running throw";
    const packed = SNOW.collectTicks / 30;
    s.anim = motion === "Walk" ? Anim.Walk : motion === "Run" || (motion === "Running throw" && t >= packed) ? Anim.Run : Anim.Idle;
    s.snow = !throwing || t >= 2.8 ? SnowState.None : t < packed ? SnowState.Collecting : SnowState.Holding;
    s.sinceHit = motion === "Hit" ? t % 2 : Infinity;
    s.aiming = throwing && t >= 1.6 && t < 2.8;
    s.power = s.aiming ? Math.min(1, (t - 1.6) / SNOW.chargeSeconds) : 0;
    s.sinceThrow = throwing && t >= 2.8 ? t - 2.8 : Infinity;
  }, -1);
  if (grown) return Array.from({length:6},(_,i) => <group key={i} position-x={(i-2.5)*0.93} rotation-y={Math.PI+angle}>
    <Adult id={i+(mode==="adults2"?6:0)} state={state}/>
  </group>);
  if (guest) return <group rotation-y={Math.PI + angle}>
    <CharacterModel character={guest.character} url={guest.url} state={state} faded={false} />
  </group>;
  if (lineup) return cast96.map((id, i) => (
    <group key={id} position-x={(i - (cast96.length - 1) / 2) * 0.96} rotation-y={Math.PI + angle}>
      <CharacterModel character={id} castPreview={!classicCast} seanPreview={classicCast ? "default" : "meshy"} state={state} faded={false} />
    </group>
  ));
  return [-1, 1].map(side => (
    <group key={side} position-x={side * (close === 2 ? 0.35 : close ? 0.55 : 1.05)} rotation-y={Math.PI + angle}>
      <CharacterModel
        character={compare || (patrickMeshy && (!brothers || side > 0) ? "patrick" : "sean")}
        castPreview={side > 0 && (!!compare || patrickMeshy)}
        seanPreview={compare ? (side < 0 ? "default" : "meshy") : side < 0 && !brothers ? baseline : seanVersion}
        previewClip={side < 0 ? left : right}
        expressionPreview={expression}
        classic={side < 0 && !prototype}
        state={state} faded={false}
      />
    </group>
  ));
}

export function Studio() {
  const [expression, setExpression] = useState<Expression>("Auto");
  const [motion, setMotion] = useState<Motion>(() => {
    const requested = new URLSearchParams(location.search).get("motion");
    return motions.find(m => m === requested) ?? "Idle";
  });
  const [close, setClose] = useState(portrait ? 2 : 0);
  const [angle, setAngle] = useState(portrait || lineup || compare || guest ? 0 : 25);
  return <main className="studio">
    <header>
      {grown ? <strong>Neighborhood adults</strong> : guest ? <strong>{guest.name} · Neighborhood guest</strong> : lineup ? <nav aria-label="Compare characters">
        {cast96.map(id => <a key={id} href={`?studio=${id}`}>{id}</a>)}
      </nav> : compare ? <>
        <strong>{compare[0]!.toUpperCase() + compare.slice(1)} · Original on left / Updated on right</strong>
        <a href="?studio=crew">Full lineup</a>
      </> : <strong>{brothers ? "Sean, 12   /   Patrick, 10"
        : patrickMeshy ? "Patrick   ·   Original on left   /   Meshy on right"
        : meshy ? "Sean   ·   Portrait study on left   /   Meshy on right"
        : study ? "Sean   ·   FILA original on left   /   Portrait study on right"
        : prototype ? "Sean   ·   Giants on left   /   FILA on right"
        : "Sean   ·   Original on left   /   Updated on right"}</strong>}
      {grown && <a href={mode==="adults"?"?studio=adults2":"?studio=adults"}>Next six</a>}
      {lineup && !grown && <a href={classicCast ? "?studio=crew" : "?studio=crew&cast=classic"}>
        {classicCast ? "Updated lineup" : "Original lineup"}
      </a>}
      <a href={classicCast ? "/?cast=classic" : "/"}>Back to game</a>
    </header>
    <section>
      <Canvas shadows flat camera={{ position: [0, 1.05, 4.6], fov: 32 }} onCreated={({ gl }) => { gl.localClippingEnabled = true; }}>
        <hemisphereLight args={["#eaf2ff", "#9aa7b8", 1.5]} />
        <directionalLight position={[2.5, 4, 3]} intensity={2} castShadow shadow-mapSize={[1024,1024]} />
        <mesh receiveShadow rotation-x={-Math.PI/2}><planeGeometry args={[50,50]} /><shadowMaterial opacity={0.22} /></mesh>
        <Suspense fallback={null}><Pair expression={expression} close={close} key={motion} motion={motion} angle={angle*Math.PI/180} /></Suspense>
      </Canvas>
    </section>
    <footer>
      {motions.map(m => <button key={m} aria-pressed={motion === m} onClick={() => setMotion(m)}>{m}</button>)}
      {!lineup && <>
      <button aria-pressed={close === 1} onClick={() => setClose(close === 1 ? 0 : 1)}>Close-up</button>
      <button aria-pressed={close === 2} onClick={() => setClose(close === 2 ? 0 : 2)}>Face</button>
      </>}
      {!lineup && !compare && !patrickMeshy && prototype && !study && !meshy && <label>Expression <select value={expression} onChange={e => setExpression(e.target.value as Expression)}>
        {expressions.map(name => <option key={name}>{name}</option>)}
      </select></label>}
      <label>Rotate <input type="range" min="-180" max="180" value={angle} onChange={e => setAngle(Number(e.target.value))} /></label>
    </footer>
  </main>;
}
