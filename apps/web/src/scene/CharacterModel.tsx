import { bodyMotion } from "./bodyMotion";
import { faceController } from "./seanFace";
import { winterGear } from "./winterGear";
import { enhancedSean, finishSean, seanMotion } from "./sean";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Anim, CHARACTER_SIZE, PLAYER, SNOW, SnowState } from "@lansdale/shared";
import type { AvatarState } from "./Avatar";
import { ANIMATIONS_URL, characterUrl, useModel, usesCast96 } from "./gltf";

/** Oversized-head look from the brief, applied to the head bone at runtime. */
const HEAD_SCALE = 1.35;
/**
 * Per-character corrections to the shared head enlargement: `head` is a factor on the head's size
 * and `arms` lengthens the arms. The cartoon cast was drawn with heads already large, so each
 * factor more than undoes the enlargement: it is set from the model's measured face width so every
 * kid's head ends up the same natural share of the body (about 0.175 of the height across the
 * face). Hanna is left as built. Looks only.
 */
const CHARACTER_FIT: Record<string, { head?: number; arms?: number }> = {
  sean: { head: 0.59 }, tom: { head: 0.64 }, matt: { head: 0.58 }, anthony: { head: 0.62 },
  kevin: { head: 0.62 }, tommy: { head: 0.64 }, jason: { head: 0.74 }, lisa: { head: 0.61 },
  patrick: { head: 0.61 }, gerry: { head: 0.67 }, sam: { head: 0.58 },
};
/** Matte cloth and skin, the same for every character. */
const SURFACE_ROUGHNESS = 0.9;
/** How much of its own colour a kid gives off regardless of the light on it. */
const SELF_LIGHT = 0.38;
const FPS = 30;

type ActionName = "idle" | "walk" | "run" | "air" | "climb" | "collect" | "throw" | "hit" | "wave";

/**
 * Which part of which source clip plays for each game action. Frame ranges are
 * at 30 fps. The combined "crouch, pick up, throw" clip supplies three actions.
 */
const CLIPS: Record<ActionName, { source: string[]; from?: number; to?: number; seconds?: number; loop: boolean }> = {
  idle: { source: ["Female_Crouch_Pick_Throw_Forward"], from: 0, to: 2, loop: false },
  walk: { source: ["Walking"], loop: true },
  run: { source: ["Running"], loop: true },
  air: { source: ["run_fast_2_inplace"], loop: true },
  // Hand over hand up a fence.
  climb: { source: ["climbing_up_wall"], loop: true },
  // The crouch-and-gather part, retimed to the time it takes to pack a snowball.
  collect: { source: ["Female_Crouch_Pick_Throw_Forward"], from: 10, to: 50, seconds: SNOW.collectTicks / 30, loop: false },
  throw: { source: ["Female_Crouch_Pick_Throw_Forward"], from: 62, to: 90, seconds: 0.55, loop: false },
  hit: { source: ["Hit_Reaction"], from: 0, to: 30, seconds: 0.7, loop: false },
  // Saying hello in the lobby.
  wave: { source: ["Big_Wave_Hello"], loop: true },
};

type Clips = Partial<Record<ActionName, { clip: THREE.AnimationClip; timeScale: number }>>;

/**
 * The shared clips, fitted to one character. The clips were made on a skeleton whose hips stand
 * `madeAt` above the ground; this character's (`root`) stand at `hips`, so the hips' travel is scaled to
 * match, and pinned in place: the game moves players, so clips must not.
 */
function buildClips(source: THREE.AnimationClip[], madeAt: number, root: THREE.Object3D, lisa: boolean): Clips {
  const out: Clips = {};
  const hips = hipsHeight(root);
  const fit = madeAt > 0 && hips > 0 ? hips / madeAt : 1;
  for (const name of Object.keys(CLIPS) as ActionName[]) {
    if (!lisa && (name === "collect" || name === "throw")) continue;
    const def = !lisa && name === "idle" ? { ...CLIPS.idle, source: ["Big_Wave_Hello"] } : CLIPS[name];
    const sources = lisa && name === "walk" ? ["Walking_Woman", ...def.source] : def.source;
    const src = sources.map((wanted) => source.find((c) => c.name === wanted)).find(Boolean);
    if (!src) continue;
    const clip =
      def.from !== undefined && def.to !== undefined
        ? THREE.AnimationUtils.subclip(src, name, def.from, def.to, FPS)
        : src.clone();
    clip.name = name;
    // Some characters have no finger or toe tips, and the mixer complains about each one it cannot find.
    clip.tracks = clip.tracks.filter((t) => root.getObjectByName(THREE.PropertyBinding.parseTrackName(t.name).nodeName));
    for (const track of clip.tracks) {
      if (!/Hips\.position$/.test(track.name)) continue;
      const v = track.values;
      for (let i = 0; i < v.length; i += 3) {
        v[i] = v[0]!;
        v[i + 1] = v[i + 1]! * fit;
        v[i + 2] = v[2]!;
      }
    }
    out[name] = { clip, timeScale: def.seconds ? clip.duration / def.seconds : 1 };
  }
  return out;
}

/** How high a skeleton's hips stand in its rest pose. */
function hipsHeight(root: THREE.Object3D): number {
  let y = 0;
  root.traverse((o) => {
    if (/Hips$/.test(o.name)) y = o.position.y;
  });
  return y;
}

function wantedAction(s: AvatarState, layered: boolean): ActionName {
  if (s.greeting) return "wave";
  if (!layered && s.sinceThrow < 0.55) return "throw";
  if (s.sinceHit < 0.7) return "hit";
  if (s.snow === SnowState.Collecting) return "collect";
  if (s.anim === Anim.Climb) return "climb";
  if (s.anim === Anim.Air) return "air";
  if (s.anim === Anim.Run) return "run";
  if (s.anim === Anim.Walk) return "walk";
  return "idle";
}

interface Props {
  classic?: boolean;
  seanPreview?: SeanVariant;
  castPreview?: boolean;
  expressionPreview?: "Auto" | "Smile" | "Focus" | "Blink";
  previewClip?: THREE.Plane;
  /** An id from CHARACTERS. */
  character: string;
  state: RefObject<AvatarState>;
  faded: boolean;
  onReady?: () => void;
  /** A grown-up, who is not one of CHARACTERS: the model file, how tall he stands, and the colour of his coat. */
  url?: string;
  height?: number;
  coat?: string;
}

/** The grown-up model wears a pure red coat so that it can be told from everything else he has on. */
const repainted = new Map<string, THREE.Texture>();

/** The same texture with everything coat-red turned to another colour, keeping its light and shade. */
function recoat(map: THREE.Texture, coat: string): THREE.Texture {
  const key = `${map.uuid}:${coat}`;
  const done = repainted.get(key);
  if (done) return done;
  const image = map.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const want = { h: 0, s: 0, l: 0 };
  new THREE.Color(coat).getHSL(want, THREE.SRGBColorSpace);
  const c = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const rgb = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < px.length; i += 4) {
    c.setRGB(px[i]! / 255, px[i + 1]! / 255, px[i + 2]! / 255, THREE.SRGBColorSpace).getHSL(hsl, THREE.SRGBColorSpace);
    // Red, and strongly so: his face is ruddy, but nowhere near this.
    if ((hsl.h > 0.035 && hsl.h < 0.95) || hsl.s < 0.5) continue;
    // The coat's mid red is about 0.42 light: keep each pixel's shading around the new colour's own lightness.
    c.setHSL(want.h, want.s * Math.min(1, hsl.s / 0.7), Math.min(0.95, hsl.l * (want.l / 0.42)), THREE.SRGBColorSpace);
    // Back out of the renderer's linear working space into the texture's own.
    c.getRGB(rgb, THREE.SRGBColorSpace);
    px[i] = Math.round(rgb.r * 255);
    px[i + 1] = Math.round(rgb.g * 255);
    px[i + 2] = Math.round(rgb.b * 255);
  }
  ctx.putImageData(data, 0, 0);
  const out = map.clone();
  out.image = canvas;
  out.needsUpdate = true;
  repainted.set(key, out);
  return out;
}

const seanModels = {
  "96": "/models/sean96.glb",
  "96-lite": "/models/sean96-lite.glb",
  study: "/models/sean-study.glb",
  fila: "/models/sean-meshy.glb",
  meshy: characterUrl("sean", true),
};
type SeanVariant = keyof typeof seanModels | "default";
const params = new URLSearchParams(location.search);
export const patrickMeshy = params.get("patrick") === "meshy";
const requested = usesCast96("sean") ? "meshy" : params.get("sean");
export const seanVersion: SeanVariant = requested && Object.hasOwn(seanModels, requested)
  ? requested as keyof typeof seanModels : "default";

export function CharacterModel({ character, state, faded, onReady, url, height: tall, coat, classic, seanPreview = seanVersion, castPreview = usesCast96(character), previewClip, expressionPreview }: Props) {
  const variant = character === "sean" && !url ? seanPreview : "default";
  const updated = character !== "sean" && !url && castPreview;
  const prototype = updated || variant !== "default" || !!url?.endsWith("-meshy.glb");
  const meshy = url?.endsWith("-meshy.glb") || updated || variant === "meshy" || variant === "fila";
  const enhanced = !prototype && !classic && enhancedSean && character === "sean" && !url;
  const face = useMemo(() => enhanced || (prototype && !meshy) ? faceController() : null, [enhanced, prototype, meshy]);
  const gltf = useModel(variant !== "default" ? seanModels[variant] : url ?? characterUrl(character, updated));
  const shared = useModel(ANIMATIONS_URL);
  const lisaWalk = character === "lisa";
  const clips = useMemo(() => buildClips(shared.animations, hipsHeight(shared.scene), gltf.scene, lisaWalk), [shared, gltf, lisaWalk]);

  const { scene, mixer, actions, ball, scale, motion } = useMemo(() => {
    const scene = cloneSkinned(gltf.scene);
    const box = new THREE.Box3().setFromObject(scene);
    // Keep the same body scale when the pom hat is removed.
    const height = prototype && !meshy ? 1.7 : Math.max(0.01, box.max.y - box.min.y);
    // Read the bind pose before any per-character bone adjustments.
    if (enhanced) scene.traverse(o => {
      if (o instanceof THREE.SkinnedMesh) o.geometry = winterGear(o);
    });
    let hand: THREE.Object3D | null = null;
    const fit = CHARACTER_FIT[character] ?? {};
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.frustumCulled = false; // skinned bounds do not follow the animation
        if (prototype) return;
        // One surface for everybody: the older files came shiny, with maps the newer ones never had.
        const mat = o.material as THREE.MeshStandardMaterial;
        if (mat.isMeshStandardMaterial && (mat.metalness !== 0 || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.roughness !== SURFACE_ROUGHNESS)) {
          mat.metalness = 0;
          mat.roughness = SURFACE_ROUGHNESS;
          mat.normalMap = mat.roughnessMap = mat.metalnessMap = null;
          mat.needsUpdate = true;
        }
        // The kids carry some light of their own, so a face turned from the sun is not lost in
        // shadow: the cartoon cast is drawn evenly lit and reads badly when half of it goes dark.
        if (!tall && mat.isMeshStandardMaterial && mat.map && mat.emissiveMap !== mat.map) {
          mat.emissive = new THREE.Color(1, 1, 1);
          mat.emissiveMap = mat.map;
          mat.emissiveIntensity = SELF_LIGHT;
          mat.needsUpdate = true;
        }
      }
      if (meshy && /Head$/.test(o.name)) o.scale.setScalar(1.14);
      if (!prototype && /Head$/.test(o.name)) o.scale.setScalar(enhanced ? 0.89 : (tall ? 1.1 : HEAD_SCALE) * (fit.head ?? 1));
      // A longer bone, not a scaled one: the elbow and wrist move out and the sleeve stretches between.
      if (fit.arms && /(Left|Right)(ForeArm|Hand)$/.test(o.name)) o.position.multiplyScalar(fit.arms);
      if (/RightHand$/.test(o.name)) hand = o;
    });
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(SNOW.radius, 12, 10),
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 }),
    );
    if (previewClip) ball.material.clippingPlanes = [previewClip];
    ball.visible = false;
    if (enhanced || prototype) {
      ball.scale.setScalar(0.72);
      ball.position.set(-0.068, 0.11, 0.052);
    } else ball.position.set(0, 0.1, 0.04);
    (hand ?? scene).add(ball);

    const mixer = new THREE.AnimationMixer(scene);
    const actions: Partial<Record<ActionName, THREE.AnimationAction>> = {};
    for (const name of Object.keys(clips) as ActionName[]) {
      const entry = clips[name]!;
      const action = mixer.clipAction(entry.clip);
      action.timeScale = entry.timeScale;
      if (!CLIPS[name].loop) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      actions[name] = action;
    }
    const source = shared.animations.find(c => c.name === CLIPS.throw.source[0]);
    const motion = lisaWalk && (enhanced || prototype) && source ? seanMotion(scene, source) : undefined;
    if (enhanced || prototype) {
      if (actions.walk) actions.walk.timeScale = 1.25;
      if (actions.run) actions.run.timeScale = 1.12;
    }
    // Match the portrait height after the shared clips reposition the hips.
    const fitScale = meshy ? 0.89 : 1;
    return { scene, mixer, actions, ball, motion, scale: fitScale * (tall ?? PLAYER.height * (CHARACTER_SIZE[character] ?? 1)) / height };
  }, [gltf, clips, character, tall, enhanced, shared, previewClip, prototype, meshy]);

  // Each player needs their own materials to be faded independently.
  useEffect(() => {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === ball) return;
      const mat = o.material as THREE.MeshStandardMaterial;
      if (!o.userData.ownMaterial) {
        o.material = mat.clone();
        o.userData.ownMaterial = true;
      }
      const own = o.material as THREE.MeshStandardMaterial;
      if (prototype && own.map && (o instanceof THREE.SkinnedMesh || o.name === "Sean_portrait")) {
        own.emissive.setRGB(1, 1, 1);
        own.emissiveMap = own.map;
        own.emissiveIntensity = o.name === "Sean_portrait" ? 0.28 : 0.14;
      }
      if (face && enhanced) finishSean(own, face.value);
      if (previewClip) own.clippingPlanes = [previewClip];
      own.transparent = faded;
      own.opacity = faded ? 0.45 : 1;
      if (coat && own.map) {
        const source = (o.userData.sourceMap ??= own.map) as THREE.Texture;
        own.map = recoat(source, coat);
      }
    });
  }, [scene, ball, faded, coat, face, previewClip, prototype, enhanced]);

  useEffect(() => () => void mixer.stopAllAction(), [mixer]);
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const driveFace = useMemo(() => {
    if (!prototype || !face) return;
    const studyHead = scene.getObjectByName("Sean_portrait") as THREE.Mesh;
    if (studyHead) return () => {
      studyHead.morphTargetInfluences![0] = Math.max(0, face.value.w);
    };
    const body = scene.getObjectByName("char1") as THREE.Mesh;
    const lids = scene.getObjectByName("Eyelids") as THREE.Mesh;
    const smile = body.morphTargetDictionary?.Smile;
    const focus = body.morphTargetDictionary?.Focus;
    const blink = lids?.morphTargetDictionary?.Blink;
    if (smile === undefined || focus === undefined || blink === undefined) return;
    return () => {
      const v = face.value;
      body.morphTargetInfluences![smile] = Math.max(0, v.w);
      body.morphTargetInfluences![focus] = Math.max(v.z, -v.w);
      lids.morphTargetInfluences![blink] = Math.max(v.x, v.z * 0.22);
    };
  }, [scene, face, prototype]);

  const body = useMemo(() => bodyMotion(scene), [scene]);
  const current = useRef<ActionName | null>(null);
  useFrame((_, dt) => {
    const s = state.current;
    let want = wantedAction(s, !lisaWalk || !!motion);
    if (!actions[want]) want = actions.idle ? "idle" : want;
    const next = actions[want];
    if (next && current.current !== want) {
      const prev = current.current ? actions[current.current] : undefined;
      next.reset().play();
      if (prev) next.crossFadeFrom(prev, want === "throw" ? 0.06 : 0.15, false);
      current.current = want;
    }
    face?.update(s, dt);
    if (face && expressionPreview && expressionPreview !== "Auto") {
      face.value.set(expressionPreview === "Blink" ? 1 : 0, 0,
        expressionPreview === "Focus" ? 1 : 0, expressionPreview === "Smile" ? 1 : 0);
    }
    driveFace?.();
    body.reset();
    if (motion) motion(mixer, s, dt);
    else mixer.update(dt);
    body.pose(s, dt, !lisaWalk);
    ball.visible = s.snow === SnowState.Holding && s.sinceThrow > 0.55;
  });

  // Mixamo characters face +Z; players face -Z.
  return <primitive object={scene} scale={scale} rotation-y={Math.PI} />;
}
