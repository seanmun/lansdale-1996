import * as THREE from "three";
import { alleySurface, snowNoise, snowHash, type Rect } from "@lansdale/shared";

export function alleyMesh(alley: Rect, part: Rect) {
  const w = part.maxX-part.minX, h = part.maxZ-part.minZ;
  const g = new THREE.PlaneGeometry(w,h,Math.ceil(w/0.18),Math.ceil(h/0.18));
  g.rotateX(-Math.PI/2).translate(part.minX+w/2,0,part.minZ+h/2);
  const pos = g.attributes.position!, uv = g.attributes.uv!;
  const color = new THREE.BufferAttribute(new Float32Array(pos.count*3),3);
  const horizontal = alley.maxX-alley.minX > alley.maxZ-alley.minZ;
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i);
    const s = alleySurface(alley,x,z);
    pos.setY(i,s.height);
    uv.setXY(i,(horizontal?z:x)/4,(horizontal?x:z)/4);
    // Store the basin contour, snow brightness and compression for the material.
    color.setXYZ(i,s.ice,0.58+s.rough*0.18+s.drift*0.16+s.bank*0.07,s.rut);
  }
  g.setAttribute("color",color);
  g.computeVertexNormals();
  return g;
}

// Bake grain and fractured ice once for all alley sections.
export function alleyMaterial() {
  const size=256;
  const bytes=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const u=i/size,v=j/size,k=(j*size+i)*4;
    const cloud=snowNoise(u*9,v*9,9);
    const vein=snowNoise(u*5,v*5,5)+0.12*cloud;
    bytes[k]=snowHash(i,j)*255;
    bytes[k+1]=cloud*255;
    bytes[k+2]=Math.max(0,1-Math.abs(vein-0.56)*70)*255;
    bytes[k+3]=255;
  }
  const map=new THREE.DataTexture(bytes,size,size);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  const material=new THREE.MeshStandardMaterial({map,vertexColors:true});
  material.onBeforeCompile = shader => {
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <map_fragment>", `
        vec3 grain = texture2D(map,vMapUv).rgb;
        float distanceToIce = vColor.r + (grain.g-.5)*.19 + (grain.r-.5)*.085;
        float frozen = 1.-smoothstep(.83,.92,distanceToIce);
        float rim = 1.-smoothstep(.02,.34,abs(distanceToIce-.98));
        float tread = .5+.5*cos(vMapUv.y*260.+abs(fract(vMapUv.x*5.)-.5)*6.);
        float value = vColor.g + (grain.r-.5)*.19 + (grain.g-.5)*.15
          - vColor.b*(.13+.19*grain.g+.07*tread) - rim*.27;
        vec3 snow = vec3(value-.056,value,value+.064);
        vec3 ice = mix(vec3(.105,.205,.29),vec3(.34,.56,.69),grain.g);
        float crack = 1.-smoothstep(.009,.035,abs(grain.g-.53));
        ice += .46*grain.b + .14*crack + .16*rim + .08*pow(grain.r,10.);
        ice *= .72 + .30*smoothstep(.23,.9,distanceToIce);
        diffuseColor.rgb = mix(snow,ice,frozen);
      `)
      .replace("#include <color_fragment>", "")
      .replace("#include <roughnessmap_fragment>", `
        float roughnessFactor = mix(.94,.12,frozen);
      `)
      .replace("#include <opaque_fragment>", `
        float glint = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight += frozen * glint * vec3(.38,.51,.62) * min(1.,outgoingLight.b*4.);
        #include <opaque_fragment>
      `);
  };
  return material;
}
