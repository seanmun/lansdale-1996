// Fits a character rigged through the Meshy API to the skeleton the game's clips are made for.
//
//   node tools/characters/adopt.mjs <rigged.glb> <out.glb>
//
// The API's rig is the same skeleton as the other characters', but its bones go by other names
// and its bones are in centimetres under an armature scaled to 0.01. This renames the bones, bakes
// the scale so the skeleton is in metres like the rest, and drops the clip that comes with it.
import { readFileSync, writeFileSync } from "node:fs";

const [, , source, out] = process.argv;
if (!source || !out) throw new Error("usage: adopt.mjs <rigged.glb> <out.glb>");

// The API numbers the spine from the top down: Spine02 is the bone above the hips.
const NAMES = { Spine02: "Spine", Spine01: "Spine1", Spine: "Spine2", neck: "Neck", head_end: "HeadTop_End" };
/** Leaf bones the clips name that the API's rig leaves out: empty nodes keep the mixer quiet. */
const LEAVES = { LeftHand: "LeftHandMiddle4", RightHand: "RightHandMiddle4", LeftToeBase: "LeftToe_End", RightToeBase: "RightToe_End" };

const bytes = readFileSync(source);
const jsonLength = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
const bin = Buffer.from(bytes.subarray(20 + jsonLength + 8));

const skin = json.skins[0];
// The node the skeleton hangs from, when it carries the centimetres-to-metres scale.
const armature = json.nodes.find((n) => n.scale && Math.abs(n.scale[0] - 1) > 0.01 && (n.children ?? []).some((c) => skin.joints.includes(c)));
const scale = armature?.scale[0] ?? 1;
if (armature && armature.scale.some((v) => Math.abs(v - scale) > scale * 1e-4)) throw new Error("the armature is not scaled evenly");

if (armature) {
  // The mesh is in metres already. The bones move to metres, and each inverse bind matrix
  // (column-major) gets the scale the armature used to apply: its top three rows.
  const a = json.accessors[skin.inverseBindMatrices];
  if (a.componentType !== 5126) throw new Error("expected floats");
  const view = json.bufferViews[a.bufferView];
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = view.byteStride ?? 64;
  for (let i = 0; i < a.count; i++) {
    for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14]) bin.writeFloatLE(bin.readFloatLE(start + i * stride + k * 4) * scale, start + i * stride + k * 4);
  }
  for (const j of skin.joints) {
    const n = json.nodes[j];
    if (n.translation) n.translation = n.translation.map((v) => v * scale);
    // Rounding noise from the export, not a real scale.
    if (n.scale?.every((v) => Math.abs(v - 1) < 1e-3)) delete n.scale;
  }
  delete armature.scale;
}

for (const j of skin.joints) {
  const n = json.nodes[j];
  const leaf = LEAVES[n.name];
  if (/^(Hips|Spine|Spine01|Spine02|neck|Head|head_end|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase))$/.test(n.name)) n.name = `mixamorig:${NAMES[n.name] ?? n.name}`;
  if (leaf) {
    json.nodes.push({ name: `mixamorig:${leaf}` });
    (n.children ??= []).push(json.nodes.length - 1);
  }
}
delete json.animations;

let text = Buffer.from(JSON.stringify(json));
if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
const chunk = (length, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(length, 0);
  b.writeUInt32LE(type, 4);
  return b;
};
writeFileSync(out, Buffer.concat([header, chunk(text.length, 0x4e4f534a), text, chunk(bin.length, 0x004e4942), bin]));
console.log(`wrote ${out}: scale ${scale} baked, ${skin.joints.length} bones`);
