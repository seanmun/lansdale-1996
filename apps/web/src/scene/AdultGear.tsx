import { createPortal } from "@react-three/fiber";
import type { Object3D } from "three";
import { adults, type AdultLook } from "./adults";

export function AdultGear({root, look}: {root: Object3D; look: AdultLook}) {
  const index = adults.indexOf(look);
  const head = root.getObjectByName("mixamorigHead");
  const neck = root.getObjectByName("mixamorigNeck");
  const scarf = ["","#ad483b","#c9a056","","","#e4ce9a","","#99373b","#542c29","","#923842","#52685e"][index];
  const glasses = [1,2,7,11].includes(index);
  const woman = look.rig === "lisa";
  if (look.rider && head) return <>
    {["Left","Right"].map(side=>{
      const arm = root.getObjectByName("mixamorig"+side+"Arm");
      return arm && createPortal(<group>
        <mesh position-y={0.075} scale={[0.114,0.138,0.115]}>
          <sphereGeometry args={[1,12,10]}/><meshStandardMaterial color="#191e28"/>
        </mesh>
        <mesh position-y={0.14}>
          <cylinderGeometry args={[0.101,0.113,0.032,14]}/><meshStandardMaterial color="#e4e6df"/>
        </mesh>
      </group>,arm);
    })}
    {createPortal(
    <group position={[0,0.16,0.01]}>
      <mesh scale={[0.205,0.224,0.225]} castShadow>
        <sphereGeometry args={[1,24,16]}/><meshStandardMaterial color="#171d28" roughness={0.32}/>
      </mesh>
      <mesh scale={[0.208,0.228,0.229]}>
        <sphereGeometry args={[1,24,10,0,Math.PI*2,0,1.12]}/><meshStandardMaterial color={look.coat}/>
      </mesh>
      <mesh scale={[0.216,0.232,0.245]}>
        <sphereGeometry args={[1,24,8,0.32,Math.PI-0.64,1.2,0.67]}/>
        <meshStandardMaterial color="#507c92" roughness={0.13} metalness={0.48}/>
      </mesh>
      <mesh position={[0,-0.116,0.122]} scale={[0.154,0.083,0.115]}>
        <sphereGeometry args={[1,16,10]}/><meshStandardMaterial color="#141921"/>
      </mesh>
      <mesh position={[0,0.099,0.146]} scale={[0.19,0.018,0.127]} rotation-x={0.08}>
        <sphereGeometry args={[1,16,8]}/><meshStandardMaterial color={look.coat}/>
      </mesh>
      {[-1,1].map(side=><mesh key={side} position={[side*0.201,0,0.025]} rotation-z={Math.PI/2}>
        <cylinderGeometry args={[0.038,0.038,0.018,12]}/><meshStandardMaterial color="#bbc4cd"/>
      </mesh>)}
    </group>,head)}
  </>;
  return <>
    {head && glasses && createPortal(<group position={[0,woman?0.136:0.148,woman?0.149:0.154]}>
      {[-1,1].map(side => <group key={side} position-x={side*0.057} rotation-y={side*0.22}>
        <mesh scale-y={0.82}><torusGeometry args={[0.047,0.0045,6,20]}/><meshStandardMaterial color="#382523"/></mesh>
        <mesh position={[side*0.048,0.008,-0.054]}><boxGeometry args={[0.008,0.011,0.11]}/><meshStandardMaterial color="#382523"/></mesh>
      </group>)}
      <mesh position-z={0.011}><boxGeometry args={[0.026,0.009,0.01]}/><meshStandardMaterial color="#382523"/></mesh>
    </group>,head)}
    {neck && scarf && createPortal(<group position={[0,-0.016,0.012]} rotation-z={0.04} scale={look.rig === "driver" ? 1 : 0.78}>
      <mesh rotation-x={Math.PI/2} scale={[1.12,1,1]}>
        <torusGeometry args={[0.145,0.038,9,24]}/><meshStandardMaterial color={scarf}/>
      </mesh>
      <mesh position={[0,-0.046,0.009]} rotation={[Math.PI/2,0.13,0]} scale={[1.1,1,1]}>
        <torusGeometry args={[0.158,0.035,8,24]}/><meshStandardMaterial color={scarf}/>
      </mesh>
    </group>,neck)}
  </>;
}
