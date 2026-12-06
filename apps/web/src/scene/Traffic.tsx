import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarMode, INTERP_DELAY_MS, VEHICLES, trafficPlan, type VehicleKind } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";

const TYRE = "#17181c";
const GLASS = "#27323f";
const SNOW = "#f4f8fc";
const CHROME = "#c9ced4";
const PAINT: Record<VehicleKind, string[]> = {
  pickup: ["#2f5d8a", "#7a1f24", "#e9e6df", "#34513c"],
  jeep: ["#3f5a3a", "#b3261e", "#1f2a44", "#c9a227"],
  snowmobile: ["#d8b012", "#c2261d", "#1c5fa8"],
};
const JACKET = ["#b3261e", "#1f6b45", "#3a3f8f"];

type Brake = RefObject<THREE.MeshStandardMaterial | null>;

function Wheels({ halfWidth, at, radius }: { halfWidth: number; at: number[]; radius: number }) {
  return (
    <>
      {[-1, 1].flatMap((sx) =>
        at.map((z) => (
          <mesh key={`${sx}${z}`} position={[sx * (halfWidth - 0.08), radius, z]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[radius, radius, 0.28, 14]} />
            <meshStandardMaterial color={TYRE} roughness={0.9} />
          </mesh>
        )),
      )}
    </>
  );
}

function Lights({ width, y, front, back, brake }: { width: number; y: number; front: number; back: number; brake: Brake }) {
  return (
    <>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (width / 2 - 0.28), y, front - 0.01]}>
          <boxGeometry args={[0.3, 0.18, 0.04]} />
          <meshStandardMaterial color="#fff6cf" emissive="#ffe9a0" emissiveIntensity={1.6} />
        </mesh>
      ))}
      <mesh position={[0, y, back + 0.01]}>
        <boxGeometry args={[width - 0.3, 0.13, 0.04]} />
        <meshStandardMaterial ref={brake} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.2} />
      </mesh>
    </>
  );
}

/** A full-size pickup with snow in the bed. Fronts point down local -Z, like the players. */
function Pickup({ color, brake }: { color: string; brake: Brake }) {
  const { halfWidth: hw, halfLength: hl } = VEHICLES.pickup;
  const w = hw * 2;
  return (
    <>
      {/* Hood and cab floor, then the bed behind. */}
      <mesh position={[0, 0.82, -hl + 1.35]} castShadow>
        <boxGeometry args={[w, 0.62, 2.7]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.62, hl - 1.35]} castShadow>
        <boxGeometry args={[w, 0.22, 2.7]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (hw - 0.05), 0.93, hl - 1.35]} castShadow>
          <boxGeometry args={[0.1, 0.42, 2.7]} />
          <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 0.93, hl - 0.05]}>
        <boxGeometry args={[w, 0.42, 0.1]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.95, hl - 1.4]}>
        <boxGeometry args={[w - 0.24, 0.3, 2.5]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>
      {/* The cab: glass all round under a painted roof. */}
      <mesh position={[0, 1.42, -0.55]} castShadow>
        <boxGeometry args={[w - 0.12, 0.6, 1.6]} />
        <meshStandardMaterial color={GLASS} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.76, -0.55]}>
        <boxGeometry args={[w - 0.06, 0.1, 1.68]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.85, -0.55]}>
        <boxGeometry args={[w - 0.2, 0.09, 1.5]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>
      <mesh position={[0, 1.16, -hl + 0.7]}>
        <boxGeometry args={[w - 0.3, 0.07, 1.1]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>
      {/* Chrome bumpers and grille. */}
      <mesh position={[0, 0.9, -hl - 0.02]}>
        <boxGeometry args={[w - 0.75, 0.3, 0.06]} />
        <meshStandardMaterial color="#3a3d42" roughness={0.6} />
      </mesh>
      {[-hl - 0.08, hl + 0.08].map((z) => (
        <mesh key={z} position={[0, 0.5, z]}>
          <boxGeometry args={[w + 0.06, 0.2, 0.16]} />
          <meshStandardMaterial color={CHROME} roughness={0.3} metalness={0.7} />
        </mesh>
      ))}
      <Wheels halfWidth={hw} at={[-hl + 0.95, hl - 1.0]} radius={0.42} />
      <Lights width={w} y={0.95} front={-hl} back={hl + 0.05} brake={brake} />
    </>
  );
}

/** A short, upright Jeep with a hard top and the spare on the back. */
function Jeep({ color, brake }: { color: string; brake: Brake }) {
  const { halfWidth: hw, halfLength: hl } = VEHICLES.jeep;
  const w = hw * 2;
  return (
    <>
      <mesh position={[0, 0.85, 0]} castShadow>
        <boxGeometry args={[w - 0.2, 0.6, hl * 2]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.15} />
      </mesh>
      {/* Flat fenders over big tyres. */}
      {[-1, 1].flatMap((sx) =>
        [-hl + 0.7, hl - 0.75].map((z) => (
          <mesh key={`${sx}${z}`} position={[sx * (hw - 0.12), 0.95, z]}>
            <boxGeometry args={[0.36, 0.07, 1.15]} />
            <meshStandardMaterial color="#1b1c1f" roughness={0.8} />
          </mesh>
        )),
      )}
      {/* Upright windshield and the top. */}
      <mesh position={[0, 1.48, -0.42]} rotation-x={0.12}>
        <boxGeometry args={[w - 0.26, 0.62, 0.07]} />
        <meshStandardMaterial color={GLASS} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.5, 0.82]} castShadow>
        <boxGeometry args={[w - 0.24, 0.66, 2.3]} />
        <meshStandardMaterial color="#1f2023" roughness={0.8} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (hw - 0.115), 1.52, 0.45]}>
          <boxGeometry args={[0.03, 0.4, 1.3]} />
          <meshStandardMaterial color={GLASS} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 1.87, 0.82]}>
        <boxGeometry args={[w - 0.36, 0.09, 2.15]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>
      <mesh position={[0, 1.18, -hl + 0.6]}>
        <boxGeometry args={[w - 0.5, 0.06, 0.9]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>
      {/* The slotted grille between round headlights. */}
      <mesh position={[0, 0.93, -hl - 0.02]}>
        <boxGeometry args={[w - 0.3, 0.42, 0.05]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      {[-3, -2, -1, 0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[i * 0.1, 0.93, -hl - 0.05]}>
          <boxGeometry args={[0.045, 0.32, 0.03]} />
          <meshStandardMaterial color="#141518" roughness={0.9} />
        </mesh>
      ))}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * 0.56, 0.97, -hl - 0.05]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.13, 0.13, 0.06, 12]} />
          <meshStandardMaterial color="#fff6cf" emissive="#ffe9a0" emissiveIntensity={1.6} />
        </mesh>
      ))}
      {[-hl - 0.1, hl + 0.06].map((z) => (
        <mesh key={z} position={[0, 0.52, z]}>
          <boxGeometry args={[w - 0.1, 0.16, 0.14]} />
          <meshStandardMaterial color="#1b1c1f" roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0.15, 1.15, hl + 0.16]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.4, 0.4, 0.24, 14]} />
        <meshStandardMaterial color={TYRE} roughness={0.9} />
      </mesh>
      <Wheels halfWidth={hw} at={[-hl + 0.7, hl - 0.75]} radius={0.44} />
      <mesh position={[0, 0.82, hl + 0.02]}>
        <boxGeometry args={[w - 0.4, 0.12, 0.04]} />
        <meshStandardMaterial ref={brake} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.2} />
      </mesh>
    </>
  );
}

/** A snowmobile and its rider: skis out front, the track under the seat. */
function Snowmobile({ color, jacket, brake }: { color: string; jacket: string; brake: Brake }) {
  const { halfLength: hl } = VEHICLES.snowmobile;
  return (
    <>
      {/* Track and tunnel. */}
      <mesh position={[0, 0.2, 0.45]}>
        <boxGeometry args={[0.42, 0.3, 1.9]} />
        <meshStandardMaterial color={TYRE} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.45, 0.5]} castShadow>
        <boxGeometry args={[0.56, 0.22, 1.9]} />
        <meshStandardMaterial color="#202226" roughness={0.7} />
      </mesh>
      {/* The hood, sloping down to the nose. */}
      <mesh position={[0, 0.5, -0.75]} rotation-x={-0.22} castShadow>
        <boxGeometry args={[0.86, 0.42, 1.15]} />
        <meshStandardMaterial color={color} roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.86, -0.4]} rotation-x={0.6}>
        <boxGeometry args={[0.6, 0.4, 0.04]} />
        <meshStandardMaterial color={GLASS} roughness={0.2} transparent opacity={0.75} />
      </mesh>
      <mesh position={[0, 0.62, 0.55]}>
        <boxGeometry args={[0.4, 0.16, 1.2]} />
        <meshStandardMaterial color="#111214" roughness={0.9} />
      </mesh>
      {/* Skis on struts. */}
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <mesh position={[sx * 0.48, 0.05, -0.95]}>
            <boxGeometry args={[0.16, 0.05, 1.15]} />
            <meshStandardMaterial color="#1b1c1f" roughness={0.6} />
          </mesh>
          <mesh position={[sx * 0.48, 0.12, -1.5]} rotation-x={-0.6}>
            <boxGeometry args={[0.16, 0.05, 0.3]} />
            <meshStandardMaterial color="#1b1c1f" roughness={0.6} />
          </mesh>
          <mesh position={[sx * 0.4, 0.25, -0.9]} rotation-z={sx * 0.5}>
            <boxGeometry args={[0.06, 0.45, 0.06]} />
            <meshStandardMaterial color={CHROME} roughness={0.4} metalness={0.6} />
          </mesh>
        </group>
      ))}
      {/* Handlebars, and the rider leaning into them. */}
      <mesh position={[0, 0.95, -0.2]}>
        <boxGeometry args={[0.7, 0.05, 0.05]} />
        <meshStandardMaterial color="#111214" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.08, 0.4]} rotation-x={-0.25} castShadow>
        <boxGeometry args={[0.46, 0.68, 0.3]} />
        <meshStandardMaterial color={jacket} roughness={0.85} />
      </mesh>
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <mesh position={[sx * 0.3, 1.1, 0.05]} rotation-x={-1.15}>
            <boxGeometry args={[0.13, 0.62, 0.13]} />
            <meshStandardMaterial color={jacket} roughness={0.85} />
          </mesh>
          <mesh position={[sx * 0.26, 0.6, 0.25]} rotation-x={-0.9}>
            <boxGeometry args={[0.17, 0.6, 0.17]} />
            <meshStandardMaterial color="#2a2f3a" roughness={0.9} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 1.6, 0.26]} castShadow>
        <sphereGeometry args={[0.2, 12, 10]} />
        <meshStandardMaterial color="#15161a" roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.6, 0.1]}>
        <boxGeometry args={[0.26, 0.11, 0.1]} />
        <meshStandardMaterial color="#8fb3c9" roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.72, -1.22]} rotation-x={-0.22}>
        <boxGeometry args={[0.3, 0.12, 0.05]} />
        <meshStandardMaterial color="#fff6cf" emissive="#ffe9a0" emissiveIntensity={1.8} />
      </mesh>
      <mesh position={[0, 0.5, hl - 0.04]}>
        <boxGeometry args={[0.3, 0.1, 0.04]} />
        <meshStandardMaterial ref={brake} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.2} />
      </mesh>
    </>
  );
}

function Vehicle({ game, index, kind }: { game: Game; index: number; kind: VehicleKind }) {
  const root = useRef<THREE.Group>(null!);
  const brake = useRef<THREE.MeshStandardMaterial>(null);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const color = PAINT[kind][index % PAINT[kind].length]!;

  useFrame(() => {
    const v = game.traffic[index];
    const ok = !!v && v.buffer.sample(performance.now() - INTERP_DELAY_MS, pose.current);
    root.current.visible = ok;
    if (!v || !ok) return;
    root.current.position.set(pose.current.x, 0, pose.current.z);
    root.current.rotation.y = pose.current.yaw;
    if (brake.current) brake.current.emissiveIntensity = v.mode === CarMode.Driving ? 0.2 : 2.5;
  });

  return (
    <group ref={root} visible={false}>
      {kind === "pickup" ? (
        <Pickup color={color} brake={brake} />
      ) : kind === "jeep" ? (
        <Jeep color={color} brake={brake} />
      ) : (
        <Snowmobile color={color} jacket={JACKET[index % JACKET.length]!} brake={brake} />
      )}
    </group>
  );
}

/** The neighbours' pickups, Jeeps and snowmobiles. Worlds without traffic loops have none. */
export function Traffic({ game }: { game: Game }) {
  const plan = useMemo(() => trafficPlan(game.world), [game.world]);
  return (
    <>
      {plan.map((p, i) => (
        <Vehicle key={i} game={game} index={i} kind={p.kind} />
      ))}
    </>
  );
}
