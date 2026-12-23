import * as THREE from "three";

type Rig = "driver" | "lisa" | "jason";
function look(rig: Rig, height: number, width: number, head: number, coat: string, pants: string, trim: string, skin: string, hair: string) {
  return { rig, height, width, head, coat, pants, trim, skin, hair };
}

// Classic rigs share the walk, shovel and fall skeleton. Heights are in metres.
export const adults = [
  look("driver",1.86,1.02,1.08,"#9c3235","#40566d","#242736","#ce9779","#563529"),
  look("lisa",1.71,0.97,0.76,"#1d6968","#383b4e","#e5d6bc","#a56546","#352421"),
  look("jason",1.89,1.04,0.85,"#39567b","#383a46","#d4baa1","#dba683","#433125"),
  look("lisa",1.78,1.08,0.80,"#753347","#414b62","#252838","#efb698","#a35531"),
  look("driver",1.77,1.10,1.12,"#265747","#514740","#a6844c","#935337","#292020"),
  look("lisa",1.66,1.04,0.81,"#b16733","#323746","#385469","#d4936b","#543328"),
  look("jason",1.81,1.14,0.89,"#814434","#242935","#293d3f","#895238","#241c1a"),
  look("lisa",1.75,0.94,0.75,"#384b80","#554345","#ecddc7","#eab596","#cf9c58"),
  look("driver",1.92,0.92,1.04,"#bd822e","#394151","#394b58","#dfab90","#ada597"),
  look("lisa",1.69,1.12,0.79,"#932f38","#293744","#4a3435","#82482e","#241c1b"),
  look("jason",1.84,0.96,0.87,"#427260","#594638","#a89576","#b67957","#443025"),
  look("lisa",1.73,1.01,0.78,"#693e69","#344c54","#c4adb1","#c98d70","#91857c"),
];
export type AdultLook = typeof adults[number] & {rider?: boolean};
export const riders: AdultLook[] = ["#ce2931","#f2af1c","#237bdd"].map(coat=>({
  ...look("driver",1.86,1,1,coat,"#212839","#161d2a","#b68b6f","#171b23"), rider:true
}));

export function adultFor(key: string | number) {
  let index = 0;
  if (typeof key === "number") index = key;
  else for (const c of key) index = (Math.imul(index,31)+c.charCodeAt(0)) >>> 0;
  return adults[index % adults.length]!;
}

// Each source atlas has different dyes. Preserve baked folds, stitching and facial
// detail. Cache a bounded set of smaller, independent maps for the adult cast.
const wardrobe = new WeakMap<AdultLook, THREE.Texture>();
export function outfit(map: THREE.Texture, person: AdultLook) {
  const cached = wardrobe.get(person);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(map.image as CanvasImageSource,0,0,512,512);
  const pixels = ctx.getImageData(0,0,512,512);
  const data = pixels.data;
  const rgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB().toArray();
  const coat = rgb(person.coat), pants = rgb(person.pants), trim = rgb(person.trim);
  const skin = rgb(person.skin), hair = rgb(person.hair);
  for (let i=0; i<data.length; i+=4) {
    const r=data[i]!, g=data[i+1]!, b=data[i+2]!;
    // Eye islands share the bright neutral palette used by jacket and hat fabric.
    // Preserve their whites, highlights and irises before applying wardrobe dyes.
    const x = (i/4)%512, y = Math.floor(i/2048);
    const eye = person.rig==="lisa"
      ? (x<24 && y<34) || (x>194 && x<237 && y>54 && y<94) || (x>305 && x<339 && y>139 && y<181)
      : person.rig==="jason"
      ? (x>195 && x<226 && y>184 && y<212) || (x>53 && x<86 && y>368 && y<407) || (x>173 && x<211 && y>105 && y<151)
      : (x<61 && y>460) || (x>284 && x<318 && y>471) || (x>484 && y>482) || (x>155 && x<190 && y>316 && y<344) || (x>354 && x<386 && y>418 && y<446);
    if (eye && Math.min(r,g,b)>135 && Math.max(r,g,b)-Math.min(r,g,b)<45) {
      const white = Math.min(251,Math.round((r+g+b)/3)+15);
      data[i]=data[i+1]=white;
      data[i+2]=white+3;
      continue;
    }
    let value = Math.max(r,g,b);
    let tint: number[] | undefined;
    let base = 1;
    if (person.rig === "driver") {
      if (person.rider && r>g*1.18 && g>b*1.65) { tint=trim; base=125; }
      else if (r > g*1.85 && r > b*1.75) { tint=coat; base=128; }
      else if (b>r*1.32 && b>g) { tint=b<67 ? trim : pants; base=b<67 ? 44 : 99; }
      else if (r>g*1.08 && g>b && b>g*0.64) { tint=r<132 ? hair : skin; base=r<132 ? 105 : 175; }
    } else if (person.rig === "lisa") {

      // Only the two front panels have lettering. Keep one local fan.
      const chest = (x>224 && x<261 && y>211 && y<258) || (x>120 && x<162 && y>441 && y<502);
      if (chest && person !== adults[7]) { tint=coat; value=226; base=230; }
      else if (r>g*1.18 && b>g*1.06) { tint=pants; base=230; }
      else if (r>g*1.1 && g>b*1.7) { tint=hair; base=192; }
      else if (r>g*1.1 && g>b && r>105) { tint=skin; base=228; }
      else if (value>145 && r-b<30) { tint=coat; base=230; }
    } else {
      if (b>r*1.35 && b>g) { tint=g>34 ? pants : coat; base=g>34 ? 78 : 40; }
      else if (r>g*1.1 && g>b && r>105) { tint=skin; base=218; }
      else if (value>145 && r-b<35) { tint=trim; base=208; }
    }
    if (!tint) continue;
    const light = value * 255 / base;
    for (let k=0; k<3; k++) data[i+k] = tint[k]! * light;
  }
  ctx.putImageData(pixels,0,0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = map.flipY;
  texture.colorSpace = map.colorSpace;
  wardrobe.set(person,texture);
  return texture;
}
