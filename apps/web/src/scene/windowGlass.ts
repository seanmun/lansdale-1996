import * as THREE from "three";
import { daylight } from "./Sky";

// Four reusable interiors. Red stores light, green frost and blue the
// unevenness of the glass. No scene copy or second camera is needed.
export function makeWindowAtlas(random: () => number) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 512;
  const ctx = tile.getContext("2d")!;
  for (let i=0; i<4; i++) {
    ctx.save();
    ctx.translate((i%2)*256, Math.floor(i/2)*256);
    ctx.beginPath();
    ctx.rect(0,0,256,256);
    ctx.clip();
    const room = ctx.createLinearGradient(0,0,0,256);
    room.addColorStop(0,"#362000");
    room.addColorStop(0.46,"#ab7000");
    room.addColorStop(1,"#432100");
    ctx.fillStyle=room;
    ctx.fillRect(0,0,256,256);
    if (i===0) {
      // A blind drawn part way down.
      ctx.fillStyle="#7e4400";
      ctx.fillRect(0,0,256,94);
      ctx.fillStyle="#4c2800";
      for (let y=0; y<94; y+=9) ctx.fillRect(0,y,256,2);
    } else {
      for (const side of [0,1]) {
        ctx.save();
        if (side) { ctx.translate(256,0); ctx.scale(-1,1); }
        const reach = 34+random()*40;
        for (let j=0; j<8; j++) {
          const w=reach*(1-j/8);
          ctx.fillStyle=j%2 ? "#4b2100" : "#632400";
          ctx.beginPath();
          ctx.moveTo(0,0);
          ctx.lineTo(w,0);
          ctx.quadraticCurveTo(w*0.36,165,w*0.83,256);
          ctx.lineTo(0,256);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    if (i>=2) {
      const lamp = i===3;
      const x = lamp ? 157 : 113, y = lamp ? 158 : 176;
      const halo = ctx.createRadialGradient(x,y,2,x,y,lamp ? 121 : 73);
      halo.addColorStop(0,"#ff8800");
      halo.addColorStop(1,"rgba(255,90,0,0)");
      ctx.fillStyle=halo;
      ctx.fillRect(0,0,256,256);
      ctx.fillStyle="#351200";
      ctx.fillRect(x-4,y,8,236-y);
      ctx.fillRect(x-24,233,48,7);
      if (lamp) {
        ctx.beginPath();
        ctx.moveTo(x-28,y-29);
        ctx.lineTo(x+28,y-29);
        ctx.lineTo(x+44,y+26);
        ctx.lineTo(x-44,y+26);
        ctx.closePath();
        ctx.fillStyle="#ffdb00";
        ctx.fill();
        ctx.fillStyle="#a85600";
        ctx.fillRect(x-44,y+25,88,4);
      } else {
        ctx.fillStyle="#d7a600";
        ctx.fillRect(x-6,y+13,12,45);
        ctx.fillStyle="#ffff00";
        ctx.beginPath();
        ctx.ellipse(x,y,5,12,0.13,0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  const pixels=ctx.getImageData(0,0,512,512);
  for (let y=0;y<512;y++) for (let x=0;x<512;x++) {
    const offset=(y*512+x)*4;
    const u=x%256, v=y%256;
    const wave=Math.sin(x*0.12+y*0.05)+Math.sin(y*0.19-x*0.08);
    const border=Math.min(u,255-u,v*1.35,(255-v)*0.59);
    const ice=Math.max(0,1-(border+wave*2.9+random()*8)/(x<256 ? 31 : 20));
    pixels.data[offset+1]=ice*(136+119*random());
    pixels.data[offset+2]=128+wave*39+random()*18;
  }
  ctx.putImageData(pixels,0,0);
  const atlas=new THREE.CanvasTexture(tile);
  atlas.flipY=false;
  return atlas;
}

type Shader = Parameters<THREE.MeshStandardMaterial["onBeforeCompile"]>[0];

export function windowGlass(shader: Shader, atlas: THREE.Texture, lit: boolean, color: string, viewer: THREE.Vector3, transparent = false) {
  shader.uniforms.uViewer={value:viewer};
  shader.uniforms.uRoomTime={get value(){return performance.now()/1000;}};
  shader.uniforms.uGlassColor={value:new THREE.Color(color)};
  shader.uniforms.uGlassAtlas={value:atlas};
  shader.uniforms.uSunRay={value:daylight.sunRay};
  shader.uniforms.uSkyDay={get value(){return 1-daylight.night;}};
  shader.vertexShader = `
    uniform vec3 uViewer;
    uniform vec3 uGlassColor;
    varying vec3 vToPane;
    varying vec3 vPane;
    varying vec3 vGlassRay;
    varying vec2 vRoomSlope;
  ` + shader.vertexShader.replace("#include <color_vertex>", `
    #include <color_vertex>
    vToPane = position-uViewer;
    vPane = vec3(0.);
    vGlassRay = vec3(0.);
    vRoomSlope = vec2(0.);
    vec3 glassDelta = color.rgb-uGlassColor;
    if(dot(glassDelta,glassDelta)<0.000001) {
      vPane = vec3(mod(uv.x,2.),1.-mod(uv.y,2.),1.+floor(uv.x/2.)+4.*floor(uv.y/2.));
      vec3 sight = position-cameraPosition;
      vGlassRay = reflect(sight,normal);
      if(uv.y>=160. && abs(normal.y)<.1) {
        vec3 right = cross(vec3(0.,1.,0.),normal);
        vRoomSlope = vec2(dot(right,sight),-sight.y)/max(.06,-dot(sight,normal));
      }
    }
  `);
  shader.fragmentShader = `
    uniform sampler2D uGlassAtlas;
    uniform vec3 uSunRay;
    uniform float uSkyDay, uRoomTime;
    varying vec3 vToPane;
    varying vec3 vPane;
    varying vec3 vGlassRay;
    varying vec2 vRoomSlope;
  ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
    if(vPane.z>0.5) {
      float tileIndex = floor(vPane.z-0.5);
      float id = mod(tileIndex,4.);
      vec2 origin = vec2(mod(id,2.),floor(id*0.5));
      vec2 paneUV = (origin+clamp(vPane.xy,0.012,0.988))*0.5;
      vec3 pane = texture2D(uGlassAtlas,paneUV).rgb;
      vec3 ray = normalize(vGlassRay);
      float warp = pane.b-0.5;
      float fade = 1.-smoothstep(16.,42.,length(vGlassRay));
      float ice = pane.g*fade;
      float day = uSkyDay;
      float lightOn = ${lit ? "vWindowLight.x" : "0."};
      float interior = texture2D(uGlassAtlas,paneUV+vec2(warp,-warp)*0.009*fade).r;
      // Keep the glass fixed. Project nearby household objects and the back
      // wall separately, then occlude both with the foreground curtains.
      float depthBlend = 1.-smoothstep(15.,32.,length(vGlassRay));
      vec2 roomUV = vPane.xy;
      bool closed = tileIndex>=640.;
      if(closed) {
        float fold = vPane.x*(9.+id)*6.283;
        float seam = smoothstep(0.,.024,abs(vPane.x-.5));
        interior = (.52+.075*cos(fold)+.025*sin(2.*fold)+.035*id)*(.74+.26*seam);
      } else if(tileIndex>=320. && depthBlend>0.) {
        float seed = floor(tileIndex*.25)-80.;
        vec2 slope = vRoomSlope*vec2(1.,.68);
        vec2 drape = vPane.xy+slope*.055;
        float gap = min(drape.x,1.-drape.x);
        float opening = id<.5 ? smoothstep(.36,.385,drape.y)
          : smoothstep(.16,.20,gap-.16*pow(abs(drape.y-.62),2.));
        vec2 wall = vPane.xy+slope*(2.6+.4*fract(seed*.37));
        vec2 frame = abs(wall-vec2(.75-fract(seed*.43),.28));
        float border = max(frame.x-.41,frame.y-.24);
        float back = .58-.23*smoothstep(.69,.72,wall.y);
        back -= .31*(1.-smoothstep(-.01,.02,border));
        back += .19*(1.-smoothstep(-.08,-.05,border));
        float side = smoothstep(1.25,1.30,abs(wall.x-.5));
        back = mix(back,.235+.1*fract(seed*.74),side);
        back = mix(back,.39,smoothstep(.93,.98,-wall.y));
        roomUV += slope*1.55;
        vec2 item = vPane.xy+slope*(id>2.5 ? 1.12 : .19);
        vec2 itemUV = (origin+clamp(item,.012,.988))*.5;
        float objectLight = texture2D(uGlassAtlas,itemUV).r;
        vec2 delta = abs(item-(id>2.5 ? vec2(.613,.62) : vec2(.442,.70)));
        float mask = id>2.5 ? 1.-smoothstep(.17,.20,delta.x) : 1.-smoothstep(.07,.12,delta.x);
        mask *= smoothstep(.38,.50,item.y)*(1.-smoothstep(.92,.96,item.y));
        if(id>1.5) back = mix(back,objectLight,mask);
        float curtain = texture2D(uGlassAtlas,(origin+clamp(drape,.012,.988))*.5).r;
        interior = mix(interior,mix(curtain,back,opening),depthBlend);
      }
      float sky = smoothstep(-0.12,0.25,ray.y+warp*0.09);
      vec3 reflected = mix(vec3(0.06,0.09,0.14),vec3(0.38,0.54,0.74),sky);
      reflected += vec3(0.32,0.36,0.40)*smoothstep(0.14,0.52,-ray.y);
      float glint = max(dot(ray,uSunRay),0.);
      float glare = min(0.85,pow(glint,50.)*0.42+pow(glint,450.)*0.65);
      vec3 warm = vec3(1.,0.56,0.21)*interior*interior;
      warm += vec3(1.,0.8,0.48)*smoothstep(0.88,1.,interior);
      // A soft silhouette crosses behind the curtains, independently per room.
      if (!closed && lightOn>0.5 && fade>0. && day<0.95) {
        float phase = mod(floor(tileIndex/4.),80.);
        float pass = mod(uRoomTime+phase,49.)*0.46-0.28;
        vec2 local = roomUV-vec2(pass,0.32+0.018*sin(pass*16.));
        float head = 1.-smoothstep(0.083,0.16,length(local*vec2(1.,1.15)));
        float body = 1.-smoothstep(0.15,0.26,length((local-vec2(0.,0.39))*vec2(1.,0.56)));
        float silhouette = max(head,body)*fade*(1.-day)*smoothstep(0.04,0.24,vPane.x)*(1.-smoothstep(0.76,0.96,vPane.x));
        warm *= 1.-0.73*silhouette;
      }
      outgoingLight *= 0.49+0.35*interior;
      outgoingLight = mix(outgoingLight,warm,lightOn*(0.86-0.44*day));
      // Use the player's eye position even when the chase camera trails several metres behind.
      float abovePorch = max(0.,abs(vToPane.y)-2.1);
      float daylightScreen = day*smoothstep(1.4,2.6,length(vec3(vToPane.xz,abovePorch)));
      float nearby = step(256.,tileIndex)*depthBlend;
      outgoingLight = mix(outgoingLight,reflected,mix(day*(0.47-0.22*lightOn)*(1.-.45*nearby),.96,daylightScreen));
      outgoingLight = mix(outgoingLight,vec3(0.74,0.87,1.)*(0.11+0.75*day+0.19*lightOn),ice);
      outgoingLight += vec3(1.,0.87,0.64)*glare*day*(1.-ice);
      ${transparent ? `
        float rim=pow(1.-abs(ray.x),4.);
        outgoingLight=mix(reflected*(.14+.76*day),vec3(.74,.87,1.)*(.23+.71*day),ice);
        outgoingLight+=vec3(1.,.87,.64)*glare*day;
        diffuseColor.a=mix(clamp(.045+.12*day+.74*ice+.48*rim+glare*day,0.,.94),.98,daylightScreen);
      ` : ""}
    }
    #include <opaque_fragment>
  `);
}
