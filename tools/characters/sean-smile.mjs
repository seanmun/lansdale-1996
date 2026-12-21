// Adjust only the mouth of the adopted Sean rigs, in bind-pose metres.
// Run before meshopt quantization. Leave the source rig and UVs intact.
import { readFileSync, writeFileSync } from "node:fs";

const [, , source, output] = process.argv;
const bytes = readFileSync(source);
const end = 20 + bytes.readUInt32LE(12);
const model = JSON.parse(bytes.subarray(20, end).toString());
const positions = model.accessors[model.meshes[0].primitives[0].attributes.POSITION];
const view = model.bufferViews[positions.bufferView];
const giants = process.argv[4] === "giants";
if (positions.componentType !== 5126 || positions.count !== (giants ? 33096 : 20828) || view.byteStride)
  throw Error("Expected the matching uncompressed Sean model from adopt.mjs");
const xyz = new Float32Array(bytes.buffer,
  bytes.byteOffset + end + 8 + (view.byteOffset ?? 0) + (positions.byteOffset ?? 0), positions.count * 3);

// Keep most of the original smile and the distinctive front teeth.
const closure = giants ? 0.52 : 0.4;
for (let i = 0; i < xyz.length; i += 3) {
  const x = Math.abs(xyz[i]);
  const dy = xyz[i + 1] - (giants ? 1.314 : 1.329);
  if (xyz[i + 2] < 0.04 || x >= 0.024 || Math.abs(dy) >= 0.016) continue;
  // Preserve the corners and soften the transition into the nose and chin.
  const width = Math.min(1, (0.024 - x) / 0.011);
  const falloff = Math.min(1, (0.016 - Math.abs(dy)) / 0.011);
  const weight = width * falloff;
  xyz[i + 1] -= closure * dy * weight;
  // Bring the recessed mouth surface forward as the lips come together.
  const surface = (giants ? 0.069 : 0.066) - 23 * x * x;
  xyz[i + 2] += Math.max(0, surface - xyz[i + 2]) * weight * closure;
}
writeFileSync(output, bytes);
