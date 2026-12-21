import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { daylight } from "./Sky";

/**
 * The look of a remembered snow day: colours a little faded, warm in the highlights and blue in the
 * shadows, a soft glow on bright snow and lit windows, darkened corners and a trace of film grain.
 * Nothing in the scene changes; this is all done to the finished picture.
 *
 * ?look=plain turns it off, and ?look=soft keeps the colour but drops the glow, which is also what a
 * phone gets: the glow is the one costly part. A machine with no graphics card gets the plain picture.
 */
export type LookLevel = "plain" | "soft" | "full";

export function lookLevel(): LookLevel {
  const asked = new URLSearchParams(location.search).get("look");
  if (asked === "plain" || asked === "soft" || asked === "full") return asked;
  // No graphics card at all (the picture is drawn by the processor): the plain picture is all it can manage.
  if (softwareDrawn()) return "plain";
  const phone = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return phone ? "soft" : "full";
}

let software: boolean | null = null;
/** Whether WebGL here is a software renderer (SwiftShader, llvmpipe and the like). */
function softwareDrawn(): boolean {
  if (software !== null) return software;
  software = false;
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    software = /swiftshader|llvmpipe|software|softpipe/i.test(name);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // Cannot tell: assume a real card.
  }
  return software;
}

const Memory = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uNight: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uNight;
    varying vec2 vUv;

    vec3 toScreen(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    }
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }

    void main() {
      vec3 c = toScreen(texture2D(tDiffuse, vUv).rgb);
      float l = dot(c, vec3(0.299, 0.587, 0.114));

      // A little colour drained out, as from a print left in a drawer.
      c = mix(c, vec3(l), 0.16);
      // Warm where it is bright, blue where it is dark.
      float hi = smoothstep(0.55, 1.0, l);
      float lo = 1.0 - smoothstep(0.0, 0.5, l);
      c += vec3(0.075, 0.04, -0.03) * hi * (1.0 - uNight * 0.6);
      c += vec3(-0.02, 0.0, 0.04) * lo;
      // Faded: the darks never quite reach black, and the whites are a touch creamy.
      c = c * 0.97 + vec3(0.045, 0.042, 0.05);

      // Darkened corners.
      vec2 d = vUv - 0.5;
      c *= mix(1.0, 0.74, smoothstep(0.4, 1.0, dot(d, d) * 2.2));

      // Grain, barely there, and less of it in the highlights.
      float g = hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5;
      c += g * 0.035 * (1.0 - l * 0.5);

      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Draws the scene through the look. Mounted once, inside the canvas. */
export function Look({ level }: { level: LookLevel }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const made = useMemo(() => {
    // Antialiased, like the plain canvas was.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(gl, target);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = level === "full" ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.7, 0.8) : null;
    if (bloom) composer.addPass(bloom);
    const memory = new ShaderPass(Memory);
    composer.addPass(memory);
    return { composer, bloom, memory, target };
  }, [gl, scene, camera, level]);

  useEffect(() => {
    made.composer.setPixelRatio(dpr);
    made.composer.setSize(size.width, size.height);
  }, [made, size, dpr]);
  useEffect(
    () => () => {
      made.composer.dispose();
      made.target.dispose();
    },
    [made],
  );

  // Taking a render priority hands the drawing of each frame to this.
  useFrame(({ clock, gl, scene, camera }, dt) => {
    if (gl.xr.isPresenting) { gl.render(scene, camera); return; }
    made.memory.uniforms.uTime!.value = clock.elapsedTime;
    made.memory.uniforms.uNight!.value = daylight.night;
    if (made.bloom) {
      // By day only the brightest snow glows; at night the windows and lamps carry further.
      made.bloom.threshold = 0.84 - daylight.night * 0.39;
      made.bloom.strength = 0.2 + daylight.night * 0.45;
    }
    made.composer.render(dt);
  }, 1);
  return null;
}
