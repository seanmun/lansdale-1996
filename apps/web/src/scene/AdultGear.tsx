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
