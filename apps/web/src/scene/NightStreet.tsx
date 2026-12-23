import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, ShaderMaterial } from "three";
import { sfx } from "../game/audio";
import type { Game } from "../game/Game";
import { daylight } from "./Sky";

// Paved alley mouths. Only reflected light moves, leaving the roads traversable.
const turns = [[53,36.4,1],[-67,125.5,1],[-65,232.7,1],[81,306,0]] as const;

export function NightStreet({game}:{game:Game}) {
  const beam = useRef<Group>(null!);
  const material = useRef<ShaderMaterial>(null!);
  const schedule = useRef({bark:0,turn:0,site:0});
  useFrame(({clock})=>{
    const now = clock.elapsedTime, next = schedule.current;
    beam.current.visible = false;
    if (daylight.night<0.8) {
      next.turn = 0;
      return;
    }
    if (now>=next.bark) {
      const angle = Math.random()*Math.PI*2;
      if (next.bark) sfx.bark(19*Math.cos(angle),19*Math.sin(angle),game.input.yaw);
      next.bark = now+45+Math.random()*50;
    }
    if (!next.turn) {
      const {x,z} = game.selfPos;
      next.site = turns.findIndex(([a,b])=>Math.hypot(x-a,z-b)<40);
      next.turn = now+(next.site<0?1:4);
    }
    const age = now-next.turn;
    if (age<0) return;
    if (next.site<0) { next.turn=0; return; }
    if (age>6) {
      next.turn = now+65+Math.random()*60;
      next.site = -1;
      return;
    }
    const [x,z,east] = turns[next.site]!;
    const yaw = -(east ? 0 : Math.PI/2) - Math.PI/2*Math.min(1,age/2);
    beam.current.visible = true;
    beam.current.rotation.y = yaw;
    beam.current.position.set(x-Math.sin(yaw)*age*2,0.085,z-Math.cos(yaw)*age*2);
    material.current.uniforms.power!.value = Math.min(1,age,6-age)*0.38;
  });
  return <group ref={beam} visible={false}>
    <mesh rotation-x={-Math.PI/2} position-z={-4}>
      <planeGeometry args={[6,8]}/>
      <shaderMaterial ref={material} transparent depthWrite={false} blending={AdditiveBlending}
        uniforms={{power:{value:0}}}
        vertexShader={`varying vec2 v;
          void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
        fragmentShader={`varying vec2 v; uniform float power;
          void main(){
            float d=(abs(v.x-.5)-.11)/(.06+.22*v.y);
            float light=exp(-d*d)*smoothstep(0.,.16,v.y)*(1.-smoothstep(.22,1.,v.y));
            gl_FragColor=vec4(1.,.84,.55,light*power);
          }`}/>
    </mesh>
  </group>;
}
