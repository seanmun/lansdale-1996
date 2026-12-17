// Makes a character file small enough to download quickly.
//
//   node tools/characters/shrink.mjs <in.glb> <out.glb>
//
// Run it last, after adopt.mjs. It drops the clips inside the file (the game plays the ones in
// animations.glb), turns the PNG textures into 1024 px WebP, and packs the mesh with meshopt, which
// the game's loader (apps/web/src/scene/gltf.ts) unpacks. The shape itself is not simplified.
// Fetches the glTF-Transform command line tool with npx the first time.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [, , source, out] = process.argv;
if (!source || !out) throw new Error("usage: shrink.mjs <in.glb> <out.glb>");

const bytes = readFileSync(source);
const before = bytes.length;
const jsonLength = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
if (json.extensionsUsed?.includes("EXT_meshopt_compression")) throw new Error(`${source} has been shrunk already`);
delete json.animations;

// Same bytes with the shorter JSON; the tool below throws away the data nothing points at any more.
const text = Buffer.from(JSON.stringify(json));
const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const rest = bytes.subarray(20 + jsonLength);
const header = Buffer.from(bytes.subarray(0, 20));
header.writeUInt32LE(20 + padded.length + rest.length, 8);
header.writeUInt32LE(padded.length, 12);

const dir = mkdtempSync(join(tmpdir(), "shrink-"));
try {
  const bare = join(dir, "bare.glb");
  writeFileSync(bare, Buffer.concat([header, padded, rest]));
  const off = ["simplify", "join", "flatten", "instance", "palette"].flatMap((o) => [`--${o}`, "false"]);
  execFileSync("npx", ["--yes", "@gltf-transform/cli@4.5.1", "optimize", bare, out, "--compress", "meshopt", "--texture-compress", "webp", "--texture-size", "1024", ...off], { stdio: ["ignore", "ignore", "inherit"] });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${out}: ${(before / 1e6).toFixed(1)} MB -> ${(statSync(out).size / 1e6).toFixed(2)} MB`);
