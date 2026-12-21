import { SNOW, type ThrowMessage } from "@lansdale/shared";

export function snap(axis: number, latched: boolean) {
  if (Math.abs(axis) < 0.35) return { turn: 0, latched: false };
  if (latched || Math.abs(axis) < 0.75) return { turn: 0, latched };
  return { turn: -Math.sign(axis) * Math.PI / 6, latched: true };
}

type Direction = { x: number; y: number; z: number };

export function release(velocity: Direction, ray: Direction, rotation: number, charge: number): ThrowMessage {
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const swing = speed >= 1.2;
  const { x, y, z } = swing ? velocity : ray;
  const pitch = Math.atan2(y, Math.hypot(x, z)) + (swing ? 0 : 0.21);
  const yaw = rotation + Math.atan2(-x, -z);
  return {
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch: Math.max(SNOW.minPitch, Math.min(SNOW.maxPitch, pitch)),
    power: swing ? Math.min(1, speed / 6) : charge,
  };
}
