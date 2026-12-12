// Makes a new character from an existing one by swapping its base colour texture.
// The mesh, skeleton and other maps are kept, so the shared animations fit as they are.
//   node tools/characters/reskin.mjs <source.glb> <base-colour.jpg|png> <out.glb>
import fs from "node:fs";

const [source, texture, out] = process.argv.slice(2);
if (!source || !texture || !out) throw new Error("usage: reskin.mjs <source.glb> <texture> <out.glb>");
const buf = fs.readFileSync(source);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
const bin = buf.subarray(20 + jsonLen + 8);

const material = json.materials.find((m) => m.pbrMetallicRoughness?.baseColorTexture);
const image = json.images[json.textures[material.pbrMetallicRoughness.baseColorTexture.index].source];
const paint = fs.readFileSync(texture);
image.mimeType = texture.endsWith(".png") ? "image/png" : "image/jpeg";

// Lay the buffer out again, with the new picture in place of the old.
const parts = [];
let at = 0;
json.bufferViews.forEach((view, i) => {
  const start = view.byteOffset ?? 0;
  const data = i === image.bufferView ? paint : bin.subarray(start, start + view.byteLength);
  view.byteOffset = at;
  view.byteLength = data.length;
  const pad = (4 - (data.length % 4)) % 4;
  parts.push(data, Buffer.alloc(pad));
  at += data.length + pad;
});
json.buffers[0].byteLength = at;

let text = Buffer.from(JSON.stringify(json));
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(12 + 8 + text.length + 8 + at, 8);
const chunk = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
fs.writeFileSync(out, Buffer.concat([head, chunk(text.length, 0x4e4f534a), text, chunk(at, 0x004e4942), ...parts]));
console.log(out, fs.statSync(out).size);
