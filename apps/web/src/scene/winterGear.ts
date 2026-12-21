import * as THREE from "three";

// Sean's packed GLB shares one atlas and one skinned primitive. Work in the
// original T-pose, in metres, so the detailing travels with the animation.
const fitted = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function winterGear(mesh: THREE.SkinnedMesh) {
  const cached = fitted.get(mesh.geometry);
  if (cached) return cached;
  const geometry = mesh.geometry.clone();
  const positions = geometry.getAttribute("position");
  const rest = new THREE.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  const p = new THREE.Vector3();
  const smooth = THREE.MathUtils.smoothstep;
  // The inverse binds include the uniform scale and offset used to pack positions.
  const unpack = mesh.skeleton.bones[0]!.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[0]!);
  const pack = unpack.clone().invert();
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(unpack);
    rest.setXYZ(i, p.x, p.y, p.z);
    const x = Math.abs(p.x);
    if (x > 0.52) {
      // Insulated gloves, with the fingertips curved in towards the palm.
      const curl = smooth(x, 0.60, 0.75);
      p.y = 1.072 + (p.y - 1.072) * 1.48 - 0.042 * curl;
      p.z *= 1.13;
      p.x -= Math.sign(p.x) * curl * 0.025;
    } else if (x > 0.20 && p.y > 0.9) {
      const loft = 1 + smooth(x, 0.2, 0.26) * (0.17 + 0.06 * Math.cos(68 * x));
      p.y = 1.06 + (p.y - 1.06) * loft;
      p.z *= loft;
    } else if (p.y < 0.16) {
      const ankle = 1 - smooth(p.y, 0.09, 0.16);
      p.x += (p.x - Math.sign(p.x) * 0.103) * ankle * 0.11;
      p.z *= 1 + ankle * 0.075;
    } else if (p.y < 1.04) {
      const loft = smooth(p.y, 0.55, 0.68) * (1 - smooth(p.y, 0.9, 1.04));
      p.x *= 1 + 0.075 * loft;
      p.z *= 1 + 0.12 * loft;
    }
    p.applyMatrix4(pack);
    positions.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.setAttribute("restPosition", rest);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  fitted.set(mesh.geometry, geometry);
  return geometry;
}

// Keep the darker folds from the atlas under the glove and boot colors.
export const winterColors = `
  float wrist = abs(vRest.x);
  float height = vRest.y;
  float shade = 0.45 + 0.65 * diffuseColor.r;
  if (wrist > 0.49) {
    vec3 wool = vec3(0.021, 0.038, 0.093);
    if (wrist < 0.548) {
      wool *= 0.8 + 0.2 * cos(720.0 * vRest.z);
      if (wrist > 0.512 && wrist < 0.524) wool = vec3(0.48, 0.024, 0.034);
      if (wrist > 0.529 && wrist < 0.534) wool = vec3(0.72);
    }
    diffuseColor.rgb = wool * shade;
  } else if (height < 0.135) {
    vec3 leather = height < 0.034 ? vec3(0.036,0.026,0.025) : vec3(0.32,0.131,0.044);
    if (height > 0.034 && height < 0.042) leather = vec3(0.54,0.32,0.15);
    diffuseColor.rgb = mix(leather * shade, diffuseColor.rgb, smoothstep(0.10,0.135,height));
  } else if (height > 0.59 && height < 0.645 && wrist < 0.215) {
    if (height < 0.604) diffuseColor.rgb = vec3(0.44,0.015,0.024);
    else if (height < 0.612) diffuseColor.rgb = vec3(0.66);
    else diffuseColor.rgb *= 0.82;
  }
`;
