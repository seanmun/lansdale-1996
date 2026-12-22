// Haptics are optional. A controller can disconnect between polling and pulsing.
export function pulse(pad: Gamepad | undefined, strength: number, ms: number) {
  const motor = (pad as (Gamepad & {
    hapticActuators?: { pulse?: (value: number, duration: number) => Promise<boolean> }[];
  }) | undefined)?.hapticActuators?.[0];
  try {
    if (motor?.pulse) void motor.pulse(strength, ms).catch(() => {});
  } catch {
    // Continue playing without vibration.
  }
}
