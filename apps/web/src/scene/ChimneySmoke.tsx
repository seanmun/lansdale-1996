import { daylight } from "./Sky";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { InstancedMesh, Object3D, Vector3 } from "three";
import type { Game } from "../game/Game";

// One batch per nearby section. Drift in a common wind with staggered emissions.
export function ChimneySmoke({sources,game}:{sources:Vector3[];game:Game}) {
  const batch = useRef<InstancedMesh>(null!);
  const puff = useRef(new Object3D());
  useFrame(({clock,camera})=>{
    const t = clock.elapsedTime;
    const sprite = puff.current;
    camera.getWorldQuaternion(sprite.quaternion);
    let count = 0;
    for (const source of sources) {
      const distance = Math.hypot(source.x-game.selfPos.x,source.z-game.selfPos.z);
      if (distance>85) continue;
      const draft = 0.8+0.23*Math.sin(source.x*9+source.z);
      for (let i=0;i<8;i++) {
        const age = (t*0.19*draft+i/8+Math.abs(source.x))%1;
        sprite.position.copy(source);
        sprite.position.x += age*age*(1+daylight.weather.wind*2.4)+age*0.45*Math.sin(t+source.z);
        sprite.position.y += age*5.2*draft;
        sprite.position.z += age*0.42*Math.sin(source.x+t*0.73);
        sprite.scale.setScalar((0.4+2.4*age)*Math.min(1,(1-age)*4,(85-distance)/12));
        sprite.updateMatrix();
        batch.current.setMatrixAt(count++,sprite.matrix);
      }
    }
    batch.current.count=count;
    batch.current.visible=count>0;
    if (count) batch.current.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh ref={batch} visible={false} args={[undefined,undefined,sources.length*8]} frustumCulled={false}>
    <planeGeometry/>
    <shaderMaterial transparent depthWrite={false}
      vertexShader={`varying vec2 coord;
        void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`}
      fragmentShader={`varying vec2 coord;
        void main(){float a=1.-smoothstep(.02,.5,length(coord-.5));
        gl_FragColor=vec4(.79,.81,.83,.18*a);}`}/>
  </instancedMesh>;
}
