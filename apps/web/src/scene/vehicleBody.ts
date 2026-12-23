import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Style = "minivan" | "wagon" | "sedan";
type Ring = [height: number, halfWidth: number, nose: number, tail: number, corner: number];
const rubber = "#15171b",
  trim = "#262830",
  chrome = "#adb5bd",
  snow = "#f2f6fa";

/** Loft rounded horizontal outlines. Local -Z is forward. */
function shell(rows: Ring[]) {
  const vertices: number[] = [],
    faces: number[] = [];
  const steps = 4,
    count = 4 * (steps + 1);
  for (const [y, w, front, back, r] of rows) {
    for (let k = 0; k < 4; k++) {
      const x = (k < 2 ? 1 : -1) * (w - r);
      const z = k === 0 || k === 3 ? front + r : back - r;
      for (let i = 0; i <= steps; i++) {
        const a = ((k + i / steps) * Math.PI) / 2;
        vertices.push(x + r * Math.sin(a), y, z - r * Math.cos(a));
      }
    }
  }
  const last = (rows.length - 1) * count;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % count ? i + 1 : i + 1 - count;
    faces.push(i, i + count, j, j, i + count, j + count);
  }
  for (let i = 1; i < count - 1; i++) faces.push(0, i, i + 1, last, last + i + 1, last + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function bodyBuilder() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string) => {
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const box = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
    add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
  const bar = (color: string, a: THREE.Vector3, b: THREE.Vector3, w: number, d: number) => {
    const g = new THREE.BoxGeometry(w, a.distanceTo(b), d);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
  };
  const finish = () => {
    const merged = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    return merged;
  };
  return { add, box, bar, finish };
}

/** A single coloured mesh for the static body and trim. Moving lights stay independent. */
export function vehicleBody(style: Style, width: number, length: number, height: number, paint: string, cover: "buried" | "dig" | "clear" | "dust" = "dust") {
  const { add, box, bar, finish } = bodyBuilder();
  const van = style === "minivan",
    sedan = style === "sedan";
  const w = width / 2,
    l = length / 2,
    belt = van ? 0.94 : 0.84;
  const front = -l + (van ? 0.83 : 1.21),
    rear = l - (sedan ? 0.76 : 0.12);
  const roof = height - 0.095,
    a = front + (van ? 0.75 : 0.58),
    b = rear - (sedan ? 0.49 : 0.15);
  add(
    shell([
      [0.23, w - 0.1, -l + 0.14, l - 0.14, 0.18],
      [0.34, w - 0.025, -l + 0.04, l - 0.04, 0.17],
      [0.49, w, -l + 0.03, l - 0.03, 0.15],
      [belt - 0.12, w, -l + 0.045, l - 0.055, 0.18],
      [belt - 0.055, w - 0.025, -l + 0.09, l - 0.09, 0.19],
      [belt, w - 0.055, front, rear, 0.1],
    ]),
    paint,
  );
  add(
    shell([
      [0.29, w - 0.02, -l, l, 0.19],
      [0.34, w + 0.01, -l - 0.03, l + 0.03, 0.2],
      [0.455, w + 0.01, -l - 0.03, l + 0.03, 0.2],
    ]),
    trim,
  );
  add(
    shell([
      [belt - 0.005, w - 0.052, front, rear, 0.1],
      [roof, w - 0.16, a, b, 0.14],
    ]),
    "#344653",
  );
  add(
    shell([
      [roof - 0.015, w - 0.145, a - 0.03, b + 0.03, 0.14],
      [height - 0.03, w - 0.17, a, b, 0.16],
      [height, w - 0.23, a + 0.07, b - 0.07, 0.16],
    ]),
    paint,
  );
  if (cover === "buried") {
    // One continuous cap from hood up the windshield and over the roof.
    add(shell([
      [belt-0.13,w-0.055,-l+0.06,l-0.075,0.17],
      [belt+0.085,w-0.015,-l+0.09,l-0.08,0.19],
      [belt+0.19,w-0.04,-l+0.31,sedan ? l-0.23 : l-0.09,0.24],
      [belt+0.25,w-0.06,front-0.14,rear+0.06,0.2],
      [height+0.045,w-0.1,a-0.18,b+0.12,0.24],
      [height+0.17,w-0.16,a-0.06,b-0.01,0.28],
      [height+0.23,w-0.32,a+0.2,b-0.22,0.26],
    ]),snow);
  } else if (cover !== "clear") {
    add(
      shell([
        [height - 0.01, w - 0.21, a + 0.06, b - 0.06, 0.18],
        [height + 0.045, w - 0.25, a + 0.1, b - 0.1, 0.2],
        [height + 0.077, w - 0.38, a + 0.25, b - 0.24, 0.18],
      ]),
      snow,
    );
    add(
      shell([
        [belt - 0.055, w - 0.12, -l + 0.19, front + 0.02, 0.12],
        [belt + 0.025, w - 0.2, -l + 0.38, front + 0.05, 0.1],
      ]),
      snow,
    );
    if (sedan)
      add(
        shell([
          [belt - 0.05, w - 0.12, rear, l - 0.18, 0.13],
          [belt + 0.025, w - 0.18, rear, l - 0.27, 0.11],
        ]),
        snow,
      );
  }
  if (cover === "dig") {
    // Snow still piled against the wipers and on the passenger side.
    add(shell([
      [belt-0.025,w-0.095,front-0.22,front+0.12,0.09],
      [belt+0.11,w-0.19,front-0.09,front+0.2,0.08],
    ]),snow);
    add(shell([
      [belt,0.25,front-0.08,front+0.18,0.07],
      [roof,0.17,a-0.055,a+0.09,0.05],
    ]).translate(w-0.38,0,0),snow);
  }
  if (cover === "dig") {
    // Leave a short lip of loose snow in the path of the shovel.
    add(shell([
      [0,0.82,-0.65,0.17,0.27],
      [0.09,0.7,-0.56,0.10,0.22],
      [0.18,0.35,-0.39,-0.06,0.15],
    ]).translate(0.08,0,-l),"#e1ebf4");
  }
  if (cover === "buried" || cover === "dig") {
    // Packed snow around tires, lower at the freshly shoveled front end.
    for (const end of [-1,1]) {
      const high = cover === "buried" ? (end === 1 ? 0.51 : 0.39) : end === 1 ? 0.34 : 0.13;
      add(shell([
        [0, w+0.21,-0.94,0.94,0.32],
        [high*0.65,w+0.13,-0.75,0.7,0.42],
        [high,w-0.04,-0.45,0.48,0.28],
      ]).translate(0,0,end*(l-0.83)),"#d8e2ec");
    }
  }
  const lampY = sedan ? 0.62 : belt - 0.235;
  box(trim, 0, lampY, -l + 0.04, 0.76, 0.195, 0.07);
  for (const y of [-0.06, 0, 0.06]) box(chrome, 0, lampY + y, -l, 0.7, 0.018, 0.025);
  box("#254378", 0, 0.575, l - 0.04, 0.33, 0.16, 0.055);
  box("#efc247", 0, 0.59, l - 0.01, 0.26, 0.036, 0.018);
  if (!sedan) {
    // Liftgate handle, rubber window seal and a parked rear wiper.
    box(trim, 0, belt - 0.03, rear + 0.024, width - 0.27, 0.055, 0.05);
    box(chrome, 0, 0.755, l - 0.055, 0.34, 0.035, 0.035);
    bar(
      trim,
      new THREE.Vector3(0, belt + 0.035, rear + 0.015),
      new THREE.Vector3(-0.49, belt + 0.135, rear - 0.008),
      0.027,
      0.025,
    );
  }
  for (const s of [-1, 1]) {
    const pillar = (lower: number, upper: number, depth: number) =>
      bar(paint, new THREE.Vector3(s * (w - 0.065), belt, lower), new THREE.Vector3(s * (w - 0.17), roof, upper), 0.065, depth);
    pillar(front + 0.105, a + 0.11, 0.115);
    pillar(rear - 0.105, b - 0.12, 0.19);
    pillar(a + 0.64, a + 0.64, 0.105);
    if (!sedan) pillar(b - 0.91, b - 0.91, 0.11);
    box(chrome, s * (w - 0.047), belt, (front + rear) / 2, 0.038, 0.032, rear - front - 0.16);
    if (van) {
      box("#734224", s * w, 0.652, 0, 0.022, 0.31, length - 0.54);
      for (const y of [0.53, 0.59, 0.74, 0.8]) box("#aa7548", s * (w + 0.013), y, 0, 0.012, 0.013, length - 0.56);
    }
    for (const z of [a + 0.49, a + 1.34]) box(chrome, s * (w + 0.01), belt - 0.135, z, 0.036, 0.04, 0.19);
    box(trim, s * (w + 0.025), belt + 0.105, front + 0.34, 0.21, 0.125, 0.16);
    box(chrome, s * (w + 0.04), belt + 0.11, front + 0.423, 0.16, 0.08, 0.01);
    if (!sedan) {
      box(trim, s * (w - 0.2), height + 0.035, (a + b) / 2, 0.05, 0.075, b - a - 0.24);
      box(trim, 0, height + 0.087, (a + b) / 2 + s * (b - a) * 0.32, width - 0.36, 0.038, 0.055);
      box("#f9ecc6", s * (w - 0.275), lampY, -l + 0.045, 0.34, 0.16, 0.07);
      box(trim, s * (w - 0.195), 0.63, l - 0.06, 0.225, 0.345, 0.095);
      box("#a1252b", s * (w - 0.195), 0.59, l - 0.022, 0.205, 0.215, 0.055);
      box("#dc8236", s * (w - 0.195), 0.74, l - 0.022, 0.205, 0.075, 0.055);
      box("#eee4cd", s * (w - 0.195), 0.61, l + 0.009, 0.16, 0.04, 0.012);
    }
    box("#dc8236", s * (w - 0.086), lampY, -l + 0.085, 0.095, 0.16, 0.07);
    for (const end of [-1, 1]) {
      const z = end * (l - 0.83);
      const disc = (color: string, r: number, thick: number, offset: number) =>
        add(new THREE.CylinderGeometry(r, r, thick, cover === "dust" ? 20 : 12).rotateZ(Math.PI / 2).translate(s * (w + offset), 0.32, z), color);
      add(
        new THREE.CylinderGeometry(0.37, 0.37, 0.042, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(s * w, 0.32, z),
        "#101115",
      );
      disc(rubber, 0.32, 0.21, -0.051);
      disc(chrome, 0.211, 0.024, 0.055);
      disc("#646c74", 0.165, 0.015, 0.069);
      if (cover !== "dust") continue;
      disc(chrome, 0.09, 0.019, 0.081);
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4;
        add(
          new THREE.BoxGeometry(0.018, 0.15, 0.036)
            .translate(0, 0.125, 0)
            .rotateX(angle)
            .translate(s * (w + 0.08), 0.32, z),
          chrome,
        );
      }
    }
  }
  return finish();
}

// The snowplow's blade and beacon extend beyond its chassis. All dimensions are metres.
export function truckBody(kind: "pickup" | "jeep" | "plow", w: number, l: number, paint: string, bladeWidth = 0) {
  const { add, box, bar, finish } = bodyBuilder();
  const plow = kind === "plow",
    jeep = kind === "jeep";
  const nose = plow ? -2.92 : -l,
    tail = plow ? 3.3 : l;
  const belt = plow ? 1.88 : 1.12,
    roof = plow ? 2.82 : 1.8;
  const front = plow ? -2.04 : jeep ? -0.62 : -1.36;
  const back = plow ? -0.56 : jeep ? 1.82 : 0.26;
  const rake = jeep ? 0.18 : plow ? 0.27 : 0.46;
  const radius = plow ? 0.5 : 0.42;
  const floor = plow ? 0.93 : 0.47;
  const steel = "#43494f";
  const glass = "#344855";
  const cabColor = jeep ? trim : paint;
  const cab = w - 0.09;
  const hood = w - (jeep ? 0.28 : plow ? 0.25 : 0.07);
  const grille = plow ? 1.49 : 0.91;
  const end = jeep ? tail : back;
  box(rubber, 0, floor - 0.07, 0, w * 1.52, 0.22, l * 1.87);
  add(
    shell([
      [floor, w - 0.12, front - 0.14, end - 0.05, 0.13],
      [floor + 0.11, w - 0.035, front - 0.24, end, 0.12],
      [belt, cab, front, end, 0.1],
    ]),
    paint,
  );
  add(
    shell([
      [floor, hood - 0.06, nose + 0.05, front + 0.28, 0.1],
      [belt - 0.19, hood, nose, front + 0.24, 0.12],
      [belt - 0.09, hood - 0.05, nose + 0.06, front + 0.23, 0.12],
      [belt, hood - 0.1, front - 0.06, front + 0.18, 0.05],
    ]),
    paint,
  );
  add(
    shell([
      [belt - 0.09, hood - 0.13, nose + 0.19, front, 0.1],
      [belt + 0.015, hood - 0.22, nose + 0.42, front + 0.03, 0.1],
    ]),
    snow,
  );
  add(
    shell([
      [belt - 0.01, cab, front, back, 0.09],
      [roof, cab - 0.095, front + rake, back - 0.07, 0.12],
    ]),
    glass,
  );
  add(
    shell([
      [roof - 0.06, cab - 0.05, front + rake - 0.06, back - 0.02, 0.12],
      [roof + 0.04, cab - 0.11, front + rake, back - 0.07, 0.14],
    ]),
    cabColor,
  );
  add(
    shell([
      [roof + 0.03, cab - 0.12, front + rake + 0.01, back - 0.09, 0.13],
      [roof + 0.11, cab - 0.22, front + rake + 0.13, back - 0.21, 0.14],
    ]),
    snow,
  );
  box(jeep ? paint : steel, 0, grille, nose, plow ? 1.12 : 0.89, plow ? 0.65 : 0.35, 0.07);
  for (let k = -3; k <= 3; k++) {
    if (jeep) box(rubber, k * 0.105, grille, nose - 0.04, 0.062, 0.28, 0.03);
    else box(chrome, 0, grille + k * (plow ? 0.085 : 0.043), nose - 0.04, plow ? 1.03 : 0.84, 0.018, 0.035);
  }
  for (const z of [nose, tail]) box(jeep ? trim : chrome, 0, floor + 0.09, z, w * 2, 0.17, 0.17);
  for (const s of [-1, 1]) {
    const post = (z: number, to: number, depth: number) =>
      bar(cabColor, new THREE.Vector3(s * (cab - 0.02), belt, z), new THREE.Vector3(s * (cab - 0.115), roof, to), 0.09, depth);
    post(front + 0.08, front + rake + 0.08, 0.11);
    post(back - 0.09, back - 0.16, 0.18);
    if (jeep) post(0.53, 0.53, 0.15);
    const door = jeep ? 0.36 : back - 0.3;
    box(chrome, s * cab, belt - 0.13, door, 0.12, 0.045, 0.2);
    box(trim, s * (w + 0.02), belt + 0.18, front + 0.24, 0.29, plow ? 0.33 : 0.15, 0.14);
    box(chrome, s * (w + 0.02), belt + 0.18, front + 0.315, 0.24, plow ? 0.28 : 0.1, 0.02);
    box(steel, s * (w - 0.05), floor - 0.06, (front + door) / 2, 0.3, 0.09, door - front + 0.3);
    box("#df8122", s * (hood - 0.085), grille - 0.15, nose + 0.04, 0.16, 0.075, 0.1);
    for (const z of plow ? [-2.28, 1.1, 2.3] : [nose + (jeep ? 0.72 : 0.94), tail - (jeep ? 0.76 : 1)]) {
      const axle = (r: number, depth: number, x: number, color: string) =>
        add(new THREE.CylinderGeometry(r, r, depth, 24).rotateZ(Math.PI / 2).translate(s * x, radius, z), color);
      axle(radius, 0.34, w - 0.11, rubber);
      axle(radius * 0.64, 0.04, w + 0.065, chrome);
      axle(radius * 0.48, 0.03, w + 0.09, steel);
      axle(radius * 0.27, 0.045, w + 0.12, chrome);
      for (let k = 0; k < 6; k++) {
        const angle = (k * Math.PI) / 3;
        add(
          new THREE.CylinderGeometry(0.028, 0.028, 0.03, 6)
            .rotateZ(Math.PI / 2)
            .translate(s * (w + 0.11), radius + radius * 0.38 * Math.sin(angle), z + radius * 0.38 * Math.cos(angle)),
          chrome,
        );
      }
      const arch = new THREE.TorusGeometry(radius + 0.045, 0.054, 6, 16, Math.PI).rotateY(Math.PI / 2);
      add(arch.translate(s * w, radius, z), jeep ? trim : paint);
    }
  }
  if (jeep) {
    add(new THREE.TorusGeometry(0.31, 0.12, 10, 28).translate(0, 1.17, tail + 0.1), rubber);
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.18, 20).rotateX(Math.PI / 2).translate(0, 1.17, tail + 0.12), chrome);
    box(trim, 0, 1.17, tail + 0.23, 0.18, 0.14, 0.05);
  } else {
    const bed = back + 0.065,
      mid = (tail + bed) / 2,
      length = tail - bed;
    const lip = plow ? 2.5 : belt;
    const enamel = plow ? "#b9851a" : paint;
    box(enamel, 0, floor + 0.12, mid, w * 1.9, 0.24, length);
    for (const s of [-1, 1]) {
      box(enamel, s * (w - 0.08), (lip + floor) / 2, mid, 0.15, lip - floor, length);
      box(plow ? paint : chrome, s * (w - 0.08), lip, mid, 0.18, 0.055, length);
      if (plow)
        for (let i = 0; i <= 5; i++)
          box(paint, s * w, (lip + floor) / 2, bed + 0.08 + ((length - 0.16) * i) / 5, 0.08, lip - floor, 0.1);
    }
    box(enamel, 0, (lip + floor) / 2, tail - 0.07, w * 2 - 0.3, lip - floor, 0.14);
    box(trim, 0, lip - 0.14, tail, 0.34, 0.075, 0.03);
    add(
      shell([
        [lip - 0.25, w - 0.13, bed, tail - 0.11, 0.12],
        [lip - 0.045, w - 0.17, bed + 0.05, tail - 0.15, 0.18],
        [lip + (plow ? 0.31 : 0.035), w - 0.54, bed + 0.52, tail - 0.6, 0.23],
      ]),
      snow,
    );
  }
  if (plow) {
    box(steel, 0, 0.6, -3.1, 0.85, 0.25, 0.97);
    for (const side of [-1, 1]) {
      bar(
        steel,
        new THREE.Vector3(side * 0.36, 0.68, -2.82),
        new THREE.Vector3(side * 0.81, 0.45, -3.54 + side * 0.3),
        0.13,
        0.13,
      );
      bar(
        chrome,
        new THREE.Vector3(side * 0.34, 1.02, -2.87),
        new THREE.Vector3(side * 0.65, 0.68, -3.51 + side * 0.24),
        0.065,
        0.065,
      );
    }
    const blade = (g: THREE.BufferGeometry, color: string) => add(g.rotateY(-0.36).translate(0.05, 0.58, -3.5), color);
    const width = bladeWidth + 0.5;
    // A rolled steel moldboard, with a dark replaceable cutting edge.
    for (let i = 0; i < 8; i++) {
      const angle = (i - 3.5) * 0.18;
      blade(
        new THREE.BoxGeometry(width, 0.16, 0.095)
          .rotateX(-angle)
          .translate(0, 0.8 * Math.sin(angle), 0.8 * (Math.cos(angle) - 1)),
        i === 0 ? steel : "#f2c626",
      );
    }
    for (const s of [-1, 1])
      blade(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 6).translate(s * (width / 2 - 0.06), 0.67, -0.14), "#f66a17");
  }
  return finish();
}
