import { truckBody } from "./vehicleBody";
import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarMode, INTERP_DELAY_MS, VEHICLES, trafficPlan, type VehicleKind } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";

const TYRE = "#17181c";
const GLASS = "#27323f";

const CHROME = "#c9ced4";
const PAINT: Record<VehicleKind, string[]> = {
  pickup: ["#2f5d8a", "#7a1f24", "#e9e6df", "#34513c"],
  jeep: ["#3f5a3a", "#b3261e", "#1f2a44", "#c9a227"],
  snowmobile: ["#d8b012", "#c2261d", "#1c5fa8"],
};
const JACKET = ["#b3261e", "#1f6b45", "#3a3f8f"];

type Brake = RefObject<THREE.MeshStandardMaterial | null>;

function Lights({
  round,
  width,
  y,
  front,
  back,
  brake,
}: {
  round?: boolean;
  width: number;
  y: number;
  front: number;
  back: number;
  brake: Brake;
}) {
  return (
    <>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (width / 2 - 0.28), y, front - 0.01]} rotation-x={round ? Math.PI / 2 : 0}>
          {round ? <cylinderGeometry args={[0.122, 0.122, 0.055, 18]} /> : <boxGeometry args={[0.3, 0.18, 0.04]} />}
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

function RoadTruck({ kind, color, brake }: { kind: "pickup" | "jeep"; color: string; brake: Brake }) {
  const { halfWidth, halfLength } = VEHICLES[kind];
  const geometry = useMemo(() => truckBody(kind, halfWidth, halfLength, color), [kind, halfWidth, halfLength, color]);
  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.55} metalness={0.12} />
      </mesh>
      <Lights
        round={kind === "jeep"}
        width={halfWidth * 2}
        y={0.91}
        front={-halfLength - 0.025}
        back={halfLength}
        brake={brake}
      />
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
      {kind !== "snowmobile" ? (
        <RoadTruck kind={kind} color={color} brake={brake} />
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
