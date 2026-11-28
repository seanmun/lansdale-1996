import { SNOW } from "@lansdale/shared";
import { loadBindings, type Action } from "./controls";

const MOUSE_SENSITIVITY = 0.005;
const TOUCH_SENSITIVITY = 0.007;
const KEY_TURN_SPEED = 2.4; // rad/s
const KEY_TILT_SPEED = 1.2; // rad/s
const MIN_DISTANCE = 2.5;
const MAX_DISTANCE = 12;
const MIN_PITCH = -1.0;
const MAX_PITCH = 1.0;

/** Keyboard and mouse state for the local player. Knows nothing about the network. */
export class InputController {
  bindings = loadBindings();
  /** Camera angles. The player moves relative to these and throws along them. */
  yaw = 0;
  pitch = -0.12;
  /** How far the camera sits behind the player, in meters. The mouse wheel changes it. */
  distance = 5.5;
  locked = false;
  /** When true (rebinding a key, typing) game keys are ignored. */
  suspended = false;
  onLockChange: ((locked: boolean) => void) | null = null;

  /** On-screen stick, each axis -1..1 (zero when not in use). */
  readonly touch = { mx: 0, mz: 0 };

  private keys = new Set<string>();
  private lookTouch: { id: number; x: number; y: number } | null = null;
  /** Distance between two fingers during a pinch, or null. */
  private pinch: number | null = null;
  private pressed = new Set<Action>();
  private mouseAim = false;
  private dragging = false;
  private throwReleased = false;
  private canvas: HTMLCanvasElement | null = null;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("pointerlockchange", this.onLock);
    canvas.addEventListener("mousedown", this.onMouseDown);
    canvas.addEventListener("contextmenu", this.onContextMenu);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", this.onTouchMove, { passive: false });
    canvas.addEventListener("touchend", this.onTouchEnd);
    canvas.addEventListener("touchcancel", this.onTouchEnd);
  }

  detach(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("pointerlockchange", this.onLock);
    this.canvas?.removeEventListener("mousedown", this.onMouseDown);
    this.canvas?.removeEventListener("contextmenu", this.onContextMenu);
    this.canvas?.removeEventListener("wheel", this.onWheel);
    this.canvas?.removeEventListener("touchstart", this.onTouchStart);
    this.canvas?.removeEventListener("touchmove", this.onTouchMove);
    this.canvas?.removeEventListener("touchend", this.onTouchEnd);
    this.canvas?.removeEventListener("touchcancel", this.onTouchEnd);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.canvas = null;
  }

  private down(action: Action): boolean {
    return this.keys.has(this.bindings[action]);
  }

  private arrow(dir: "Up" | "Down" | "Left" | "Right"): boolean {
    return this.keys.has(`Arrow${dir}`);
  }

  /** True while the player is steering the camera by hand (so it should not drift on its own). */
  get steeringCamera(): boolean {
    return this.dragging || this.lookTouch !== null || this.pinch !== null || this.arrow("Left") || this.arrow("Right");
  }

  /** Movement axes relative to the camera: mx right, mz away from the camera. */
  axes(): { mx: number; mz: number; jump: boolean; sprint: boolean } {
    const stick = Math.hypot(this.touch.mx, this.touch.mz);
    if (stick > 0) {
      // Pushing the stick all the way runs.
      return { mx: this.touch.mx / stick, mz: this.touch.mz / stick, jump: this.down("jump"), sprint: stick > 0.92 };
    }
    return {
      mx: (this.down("right") ? 1 : 0) - (this.down("left") ? 1 : 0),
      mz: (this.down("forward") ? 1 : 0) - (this.down("back") ? 1 : 0),
      jump: this.down("jump"),
      sprint: this.down("sprint"),
    };
  }

  /** Press or release an action from an on-screen button. */
  hold(action: Action, down: boolean): void {
    const code = this.bindings[action];
    if (down) {
      if (!this.keys.has(code)) {
        this.keys.add(code);
        this.pressed.add(action);
      }
    } else if (this.keys.delete(code) && action === "throw") {
      this.throwReleased = true;
    }
  }

  /** True while the throw button (mouse or key) is held: show the aiming arc. */
  get aiming(): boolean {
    return this.mouseAim || this.down("throw");
  }

  /** True once for each press of an action. */
  consume(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** True once after the throw button is released. */
  consumeThrow(): boolean {
    const r = this.throwReleased;
    this.throwReleased = false;
    return r;
  }

  /** Arrow keys swing the camera around the player, for trackpads and keyboard-only play. */
  update(dt: number): void {
    if (this.suspended) return;
    const turn = (this.arrow("Left") ? 1 : 0) - (this.arrow("Right") ? 1 : 0);
    const tilt = (this.arrow("Up") ? 1 : 0) - (this.arrow("Down") ? 1 : 0);
    this.yaw += turn * KEY_TURN_SPEED * dt;
    this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch + tilt * KEY_TILT_SPEED * dt));
  }

  /** Pitch a throw leaves the hand at: a little above the line of sight. */
  throwPitch(): number {
    return Math.max(SNOW.minPitch, Math.min(SNOW.maxPitch, this.pitch + 0.14));
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.suspended || e.target instanceof HTMLInputElement) return;
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    for (const action of Object.keys(this.bindings) as Action[]) {
      if (this.bindings[action] === e.code) this.pressed.add(action);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    // Stops Space from "clicking" a HUD button that still has focus.
    if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) e.preventDefault();
    if (this.keys.delete(e.code) && e.code === this.bindings.throw && !this.suspended) this.throwReleased = true;
  };

  private onBlur = () => {
    this.keys.clear();
    this.pressed.clear();
    this.mouseAim = false;
    this.dragging = false;
  };

  private onMouseDown = (e: MouseEvent) => {
    // The mouse is never captured: hold a button and drag to swing the camera.
    this.dragging = true;
    if (e.button === 0) this.mouseAim = true;
  };

  private onMouseUp = (e: MouseEvent) => {
    this.dragging = false;
    if (e.button !== 0 || !this.mouseAim) return;
    this.mouseAim = false;
    this.throwReleased = true;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.dragging) return;
    this.yaw -= e.movementX * MOUSE_SENSITIVITY;
    this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch - e.movementY * MOUSE_SENSITIVITY));
  };

  private onContextMenu = (e: Event) => e.preventDefault();

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.distance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, this.distance * Math.exp(e.deltaY * 0.0012)));
  };

  // Touch: dragging a finger on the scene (anywhere off the on-screen controls) turns the camera.
  private onTouchStart = (e: TouchEvent) => {
    e.preventDefault(); // also stops the browser synthesizing mouse events, scrolling and zooming
    // Two fingers on the scene pinch to zoom; one finger looks around.
    // (A thumb on the stick or a button is not on the scene, so it does not count.)
    const [a, b] = Array.from(e.targetTouches);
    if (a && b) {
      this.pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      this.lookTouch = null;
    } else if (a) {
      this.lookTouch = { id: a.identifier, x: a.clientX, y: a.clientY };
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    e.preventDefault();
    const [a, b] = Array.from(e.targetTouches);
    if (this.pinch !== null && a && b) {
      const spread = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (spread > 1) {
        // Spreading the fingers moves the camera in, as on a map.
        this.distance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, (this.distance * this.pinch) / spread));
        this.pinch = spread;
      }
      return;
    }
    const look = this.lookTouch;
    if (!look) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== look.id) continue;
      this.yaw -= (t.clientX - look.x) * TOUCH_SENSITIVITY;
      this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch - (t.clientY - look.y) * TOUCH_SENSITIVITY));
      look.x = t.clientX;
      look.y = t.clientY;
    }
  };

  private onTouchEnd = (e: TouchEvent) => {
    const [a, b] = Array.from(e.targetTouches);
    if (a && b) return;
    this.pinch = null;
    // The finger left over after a pinch carries on as the look finger.
    this.lookTouch = a ? { id: a.identifier, x: a.clientX, y: a.clientY } : null;
  };

  private onLock = () => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) this.mouseAim = false;
    this.onLockChange?.(this.locked);
  };
}
