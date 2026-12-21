// Check the optimized 30k Meshy kids against the game's shared skeleton.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const files = process.argv.slice(2);
assert(files.length, "Pass one or more optimized character GLBs");
for (const path of files) {
  const data = readFileSync(path);
  assert.equal(data.toString("ascii", 0, 4), "glTF");
  assert.equal(data.readUInt32LE(4), 2);
  assert.equal(data.readUInt32LE(8), data.length);
  assert.equal(data.toString("ascii", 16, 20), "JSON");
  const json = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
  const joints = json.skins[0].joints.map(i => json.nodes[i].name);
  assert.equal(joints.length, 24);
  for (const name of ["Hips", "Head", "RightHand", "LeftFoot", "RightFoot"])
    assert(joints.includes("mixamorig:" + name), name);
  let triangles = 0;
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) {
    assert.equal(primitive.mode ?? 4, 4);
    const indices = json.accessors[primitive.indices];
    assert.equal(indices.type, "SCALAR");
    triangles += indices.count / 3;
  }
  // Meshy targets 30k but the remesher can vary slightly.
  assert(Math.abs(triangles - 30000) <= 1500, `Expected 30k ±5%, got ${triangles}`);
  console.log(path, joints.length, "joints,", triangles, "triangles");
}
