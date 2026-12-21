// Builds apps/web/public/models/animations.glb: the one set of clips every character plays.
//
//   node tools/characters/build-animations.mjs
//
// Characters share a skeleton (same bone names), so a clip made for one drives them all. This
// takes the clips the game uses out of the character files that happen to carry them, keeps the
// skeleton they were made on and drops the meshes and textures. Only rotations are kept, plus the
// hips' position: bone lengths stay each character's own. A new character needs no clips at all.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../../apps/web/public/models/", import.meta.url));
/**
 * Which file each clip comes from. The first file's skeleton is the one the set is made on.
 * The clips came with the first Sean and Tom, whose files have since been replaced by ones without
 * clips (see shrink.mjs), so they are carried over from the set itself. To add a clip, export it on
 * any character, uncompressed, and list that file here.
 */
const SOURCES = [
  ["animations.glb", ["Running", "Walking", "Walking_Woman", "Female_Crouch_Pick_Throw_Forward", "Hit_Reaction", "run_fast_2_inplace", "Big_Wave_Hello", "climbing_up_wall"]],
];
const HIPS = /Hips$/;

function readGlb(file) {
  const bytes = readFileSync(file.startsWith("/") ? file : dir + file);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  const bin = bytes.subarray(20 + jsonLength + 8);
  return { json, bin };
}

/** The floats of one accessor, copied out. */
function floats({ json, bin }, index) {
  const a = json.accessors[index];
  if (a.componentType !== 5126) throw new Error("expected float animation data");
  const view = json.bufferViews[a.bufferView];
  if (view.byteStride) throw new Error("interleaved animation data is not handled");
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Float32Array(a.count * width);
  for (let i = 0; i < out.length; i++) out[i] = bin.readFloatLE(start + i * 4);
  return { type: a.type, count: a.count, data: out };
}

const base = readGlb(SOURCES[0][0]);
// The skeleton: every node under the scene's root, without meshes or skins.
const keep = [];
const walk = (i) => {
  const n = base.json.nodes[i];
  if (n.mesh !== undefined) return;
  keep.push(i);
  for (const c of n.children ?? []) walk(c);
};
for (const root of base.json.scenes[base.json.scene ?? 0].nodes) walk(root);
const newIndex = new Map(keep.map((old, i) => [old, i]));
const nodes = keep.map((old) => {
  const { mesh, skin, children, ...rest } = base.json.nodes[old];
  const kids = (children ?? []).filter((c) => newIndex.has(c)).map((c) => newIndex.get(c));
  return kids.length ? { ...rest, children: kids } : rest;
});
const byName = new Map(nodes.map((n, i) => [n.name, i]));
const hipsHeight = (glb) => glb.json.nodes.find((n) => HIPS.test(n.name ?? "")).translation[1];

const accessors = [];
const chunks = [];
let offset = 0;
function store({ type, count, data }, isTime) {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  chunks.push(bytes);
  const accessor = { bufferView: accessors.length, componentType: 5126, count, type };
  if (isTime) {
    accessor.min = [data[0]];
    accessor.max = [data[data.length - 1]];
  }
  accessors.push({ accessor, view: { buffer: 0, byteOffset: offset, byteLength: bytes.length } });
  offset += bytes.length;
  return accessors.length - 1;
}

const animations = [];
for (const [file, names] of SOURCES) {
  const glb = file === SOURCES[0][0] ? base : readGlb(file);
  // A clip from another character has its hips at that character's height: bring it to the base's.
  const ratio = hipsHeight(base) / hipsHeight(glb);
  for (const name of names) {
    const src = glb.json.animations.find((a) => a.name === name);
    if (!src) throw new Error(`${file} has no clip "${name}"`);
    const times = new Map();
    const samplers = [];
    const channels = [];
    for (const ch of src.channels) {
      const node = glb.json.nodes[ch.target.node];
      const target = byName.get(node.name);
      if (target === undefined) continue;
      const hips = HIPS.test(node.name);
      if (ch.target.path !== "rotation" && !(ch.target.path === "translation" && hips)) continue;
      const s = src.samplers[ch.sampler];
      if (!times.has(s.input)) times.set(s.input, store(floats(glb, s.input), true));
      const values = floats(glb, s.output);
      if (ch.target.path === "translation") for (let i = 0; i < values.data.length; i++) values.data[i] *= ratio;
      samplers.push({ input: times.get(s.input), output: store(values, false), interpolation: s.interpolation ?? "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: target, path: ch.target.path } });
    }
    animations.push({ name, samplers, channels });
  }
}

const json = {
  asset: { version: "2.0", generator: "lansdale tools/characters/build-animations.mjs" },
  scene: 0,
  scenes: [{ name: "Skeleton", nodes: base.json.scenes[base.json.scene ?? 0].nodes.filter((i) => newIndex.has(i)).map((i) => newIndex.get(i)) }],
  nodes,
  animations,
  accessors: accessors.map((a) => a.accessor),
  bufferViews: accessors.map((a) => a.view),
  buffers: [{ byteLength: offset }],
};
const pad = (buf, fill) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), fill)]) : buf);
const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
const binChunk = pad(Buffer.concat(chunks), 0);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const chunkHeader = (length, type) => {
  const h = Buffer.alloc(8);
  h.writeUInt32LE(length, 0);
  h.writeUInt32LE(type, 4);
  return h;
};
writeFileSync(dir + "animations.glb", Buffer.concat([header, chunkHeader(jsonChunk.length, 0x4e4f534a), jsonChunk, chunkHeader(binChunk.length, 0x004e4942), binChunk]));
console.log(`animations.glb: ${animations.length} clips, ${nodes.length} nodes, ${((12 + 16 + jsonChunk.length + binChunk.length) / 1024).toFixed(0)} KB`);
