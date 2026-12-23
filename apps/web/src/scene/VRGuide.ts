import { Anim, SnowState } from "@lansdale/shared";
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Group } from "three";
import { useHud } from "../game/store";
import type { Game } from "../game/Game";

const key = "lansdale.vr.tutorial.v1";
const steps = [
  ["Look around", "Turn your head to explore. Look at your left wrist for controls."],
  ["Move", "Push the left stick to walk. Flick the right stick to turn."],
  ["Jump", "Press A on your right controller."],
  ["Pack snow", "Stand still on snowy grass. Squeeze either side grip."],
  ["Throw", "Hold either trigger to charge. Aim or swing and release."],
  ["Climb", "Walk into a low fence while holding A."],
];
const pigHints = {
  near: ["Y   Grab the pig", "Two players must grab the pig to lift it."],
  wait: ["Waiting for help", "Ask another player to grab the pig. Press Y to let go."],
  carry: ["Carrying the pig", "Look to aim. Squeeze and release either trigger to heave."],
};
const controls = [
  "Left stick   Move      Right stick   Turn", "Hold B or click + hold right stick   Rearview", "A   Jump       Y   Grab or drop pig",
  "Hold A + move into a fence to climb", "Either side grip    Pack on snow",
  "Either trigger    Charge, aim, release",
];

// Draw into the stereo scene. Browser overlays disappear inside an immersive session.
export class VRGuide {
  private canvas = document.createElement("canvas");
  private texture = new CanvasTexture(this.canvas);
  private panel = new Mesh(new PlaneGeometry(1,1), new MeshBasicMaterial({
    map:this.texture, transparent:true, depthTest:false, depthWrite:false, toneMapped:false, fog:false,
  }));
  private done = new Set<number>();
  private start = new Vector3();
  private eye = new Vector3();
  private gaze = new Vector3();
  private wrist = new Vector3();
  private previous = "";
  private pressed = false;
  private reading = false;
  private active = true;

  constructor(root: Group, direction: Vector3) {
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.texture.colorSpace = SRGBColorSpace;
    this.start.copy(direction);
    this.panel.renderOrder = 10000;
    this.panel.frustumCulled = false;
    root.add(this.panel);
    try { this.active = localStorage.getItem(key) !== "done"; } catch {}
  }

  update(game: Game, position: DOMPointReadOnly, orientation: Quaternion, left: Group,
    moving: boolean, jump: boolean, thrown: boolean, skip: boolean) {
    this.eye.copy(position);
    this.gaze.set(0,0,-1).applyQuaternion(orientation);
    this.wrist.copy(left.position).sub(this.eye);
    const distance = this.wrist.length();
    this.reading = left.visible && distance > 0.2 && distance < 0.95 &&
      this.wrist.normalize().dot(this.gaze) > (this.reading ? 0.88 : 0.975);
    if (this.active) {
      if (this.gaze.dot(this.start) < 0.94) this.done.add(0);
      if (moving && (game.selfAnim === Anim.Walk || game.selfAnim === Anim.Run)) this.done.add(1);
      if (jump && game.selfAnim === Anim.Air) this.done.add(2);
      if (game.self?.snow === SnowState.Holding) this.done.add(3);
      if (thrown) this.done.add(4);
      if (game.selfAnim === Anim.Climb) this.done.add(5);
      if (skip && !this.pressed) this.done.add(steps.findIndex((_,i) => !this.done.has(i)));
      this.pressed = skip;
      if (this.done.size >= steps.length) {
        this.active = false;
        try { localStorage.setItem(key,"done"); } catch {}
      }
    }
    const {pig, nearSled, nearDoor} = useHud.getState();
    this.panel.visible = !game.self?.caughtUntil && (this.active || this.reading || !!pig || nearSled || nearDoor);
    if (!this.panel.visible) return;
    const index = steps.findIndex((_,i) => !this.done.has(i));
    const id = this.reading ? "wrist" : nearDoor ? "door" : nearSled ? "sled" : pig || String(index);
    if (id !== this.previous) {
      this.previous = id;
      this.paint(index, nearDoor ? ["Y   Knock", "Give them a moment to answer."] : nearSled ? ["Y   Ride sled", "Look downhill toward the pool lot."] : pig ? pigHints[pig] : undefined);
    }
    this.panel.quaternion.copy(orientation);
    if (this.reading) {
      const width = Math.max(0.28,distance)*0.86;
      this.panel.scale.set(width,width/2,1);
      this.panel.position.set(0,width*0.25,0).applyQuaternion(orientation).add(left.position);
    } else {
      this.panel.scale.set(1.12,0.56,1);
      this.panel.position.set(0,-0.34,-1.55).applyQuaternion(orientation).add(this.eye);
    }
  }

  private paint(index: number, pig?: string[]) {
    const ctx = this.canvas.getContext("2d")!;
    ctx.clearRect(0,0,1024,512);
    ctx.fillStyle = "rgba(9,26,50,0.94)";
    ctx.beginPath();
    ctx.roundRect(0,this.reading ? 0 : 130,1024,this.reading ? 512 : 252,32);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#96deff";
    ctx.font = "bold 36px sans-serif";
    if (this.reading) {
      ctx.fillText("LANSDALE  /  CONTROLS",512,61);
      ctx.fillStyle = "white";
      ctx.font = "bold 42px sans-serif";
      controls.forEach((line,i) => ctx.fillText(line,512,135+i*65,955));
    } else {
      const [title, hint] = pig ?? steps[index]!;
      ctx.fillText(useHud.getState().nearDoor ? "FRONT PORCH" : useHud.getState().nearSled ? "POOL HILL" : pig ? "POOL PIG     ·     Y   Grab / let go" : "VR TRAINING   ·   " + (index+1) + " / 6      X  Skip step",512,188);
      ctx.fillStyle = "white";
      ctx.font = "bold 54px sans-serif";
      ctx.fillText(title!,512,261);
      ctx.font = "38px sans-serif";
      ctx.fillText(hint!,512,332,960);
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.panel.removeFromParent();
    this.panel.geometry.dispose();
    this.panel.material.dispose();
    this.texture.dispose();
  }
}
