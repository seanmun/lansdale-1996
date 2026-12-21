import { MathUtils, Vector4 } from "three";
import type { AvatarState } from "./Avatar";

// Per actor, shared between the vertex and fragment stages.
// x = eyelid closure, y = glance, z = focus, w = smile.
export function faceController() {
  const value = new Vector4(0, 0, 0, 0);
  let clock = 0;
  return { value, update(s: AvatarState, dt: number) {
    clock += dt;
    const phase = clock % 9.7;
    const blink = (start: number) =>
      MathUtils.smoothstep(phase, start, start + 0.075) * (1 - MathUtils.smoothstep(phase, start + 0.105, start + 0.22));
    const focus = MathUtils.damp(value.z, s.aiming ? 1 : 0, 10, dt);
    const glance = phase < 2.1 ? 0 : phase < 3.4 ? -1 : phase < 6.5 ? 0 : phase < 7.3 ? 0.8 : 0;
    value.set(
      Math.max(blink(2.02), blink(6.42), blink(6.76), 1 - MathUtils.smoothstep(s.sinceHit, 0.08, 0.28)),
      MathUtils.damp(value.y, glance * (1 - focus), 22, dt),
      focus,
      MathUtils.damp(value.w, s.sinceHit < 0.6 ? -1 : s.sinceThrow < 1.2 ? 1 : 0.45 - focus, 7, dt),
    );
  }};
}

// Positions are in Sean's unposed mesh in metres. Moving vertices before
// skinning keeps the expression attached to the head across all actions.
export const expression = `
  if (vRest.z > 0.11 && vRest.y > 1.18 && vRest.y < 1.40) {
    float cheek = length((vec2(abs(vRest.x), vRest.y)-vec2(0.048,1.239))/vec2(0.045,0.032));
    float brow = length((vec2(abs(vRest.x), vRest.y)-vec2(0.044,1.363))/vec2(0.06,0.023));
    transformed.y += (1.0-smoothstep(0.0,1.0,cheek))*face.w*(vRest.x < 0.0 ? 0.012 : 0.008);
    transformed.y += (1.0-smoothstep(0.0,1.0,brow))*(0.006*face.w-0.009*face.z);
  }
`;

export const complexion = `
  float eyeAA = clamp(fwidth(vRest.y)/0.024,0.035,0.24);
  if (vRest.y > 1.19 && vRest.z > 0.045 && vRest.y < 1.45) {
    vec2 p = vec2(vRest.x + 0.002, vRest.y);
    vec2 halfFace = vec2(abs(p.x), p.y);
    vec3 base = diffuseColor.rgb;
    // Chestnut locks and brows, with fine highlights following the swept fringe.
    if (p.y > 1.29 && base.r > base.g && base.g > 1.65*base.b && base.g > 0.045 && base.r < 0.53) {
      float strand = (p.x - 0.095*sin(14.0*(p.y-1.39))) * 195.0;
      float sheen = 0.83 + 0.13*sin(strand) + 0.055*cos(3.1*strand);
      diffuseColor.rgb *= vec3(0.74,0.57,0.48)*sheen;
    }
    if (vRest.z > 0.105) {
      float blush = 1.0-smoothstep(0.0,1.0,length((halfFace-vec2(0.072,1.277))/vec2(0.047,0.026)));
      diffuseColor.rgb *= mix(vec3(1.0),vec3(1.06,0.73,0.76),blush);
      vec2 cell = p*125.0;
      float seed = fract(sin(dot(floor(cell),vec2(23.1,71.7)))*458.7);
      float spot = length(fract(cell)-vec2(0.25+seed*0.5,0.3+fract(seed*5.0)*0.4));
      diffuseColor.rgb *= 1.0-0.32*blush*step(0.56,seed)*(1.0-smoothstep(0.08,0.23,spot));
      // Replace the baked pupils inside a softly feathered socket.
      vec2 q = (halfFace-vec2(0.063,1.314))/vec2(0.030,0.024);
      float socket = 1.0-smoothstep(1.10,1.36,length(q));
      if (socket > 0.0) {
        float arch = sqrt(max(0.0,1.0-q.x*q.x));
        float lower = -0.83*arch + 0.09*face.w;
        float upper = mix(arch*(0.96-0.27*face.z)+0.08*q.x,lower+0.38*arch,face.x);
        lower = mix(lower,upper,face.x);
        float aa = eyeAA;
        float aperture = min(min(q.y-lower,upper-q.y),1.0-abs(q.x));
        vec2 pupil = vec2((q.x+0.09)*sign(p.x)-face.y*0.20,q.y*0.8-0.025);
        float r = length(pupil);
        vec3 iris = mix(vec3(0.095,0.29,0.38),vec3(0.012,0.033,0.065),smoothstep(-0.48,0.32,pupil.y));
        iris *= 1.0-0.72*smoothstep(0.48,0.62,r);
        iris = mix(vec3(0.006,0.009,0.017),iris,smoothstep(0.31,0.38,r));
        iris += vec3(1.25)*(1.0-smoothstep(0.073,0.13,length(pupil-vec2(-0.16,0.21))));
        vec3 eye = mix(iris,vec3(0.93,0.89,0.83),smoothstep(0.60,0.67,r));
        eye *= 0.72+0.28*smoothstep(0.0,0.36,upper-q.y);
        vec3 lid = vec3(0.74,0.376,0.254)*(0.92+0.08*arch);
        vec3 color = mix(lid,eye,smoothstep(-aa,aa,aperture)*(1.0-face.x));
        float lash = max(abs(q.y-upper),abs(q.x)-0.92);
        color = mix(color,vec3(0.068,0.026,0.019),1.0-smoothstep(0.046,0.096+aa*0.5,lash));
        diffuseColor.rgb = mix(diffuseColor.rgb,color,socket);
      }
    }
  }
`;
