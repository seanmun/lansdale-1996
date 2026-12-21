import {
  Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion,
  Vector3, WebGLRenderTarget, type Scene, type WebGLRenderer,
} from "three";

// One shared image for both eyes, like a small monitor above the sightline.
export class VRMirror {
  private target = new WebGLRenderTarget(512, 192);
  private rear = new PerspectiveCamera(47, 512/192, 0.1, 55);
  private panel = new Group();
  private geometry = new PlaneGeometry(1, 1);
  private border = new MeshBasicMaterial({
    color: "#172338", depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false,
  });
  private screen = new MeshBasicMaterial({
    map: this.target.texture, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false,
  });
  private orientation = new Quaternion();
  private eye = new Vector3();
  private next = 0;

  constructor(private root: Group) {
    const frame = new Mesh(this.geometry, this.border);
    const image = new Mesh(this.geometry, this.screen);
    frame.scale.set(1.01, 0.41, 1);
    image.scale.set(0.96, 0.36, 1);
    // Reverse the rear camera horizontally so a pursuer on your left stays on your left.
    this.target.texture.repeat.x = -1;
    this.target.texture.offset.x = 1;
    frame.renderOrder = 9000;
    image.renderOrder = 9001;
    this.panel.add(frame, image);
    root.add(this.panel);
  }

  hide() {
    this.panel.visible = false;
    this.next = 0;
  }

  update(gl: WebGLRenderer, scene: Scene, head: XRRigidTransform, yaw: number, now: number) {
    this.eye.copy(head.position);
    this.orientation.copy(head.orientation);
    this.panel.visible = true;
    this.panel.position.set(0, 0.52, -1.55).applyQuaternion(this.orientation).add(this.eye);
    this.panel.quaternion.copy(this.orientation);
    // Track the headset every frame, but only refresh the rear feed at up to 24 Hz.
    if (now < this.next) return;
    this.next = now + 1000 / 24;
    this.rear.position.copy(this.eye).applyQuaternion(this.root.quaternion).add(this.root.position);
    this.rear.rotation.set(-0.08, yaw + Math.PI, 0, "YXZ");
    const previous = gl.getRenderTarget();
    const xr = gl.xr.enabled;
    const shadows = gl.shadowMap.autoUpdate;
    try {
      this.root.visible = false;
      gl.xr.enabled = false;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(this.target);
      gl.render(scene, this.rear);
    } finally {
      gl.setRenderTarget(previous);
      gl.shadowMap.autoUpdate = shadows;
      gl.xr.enabled = xr;
      this.root.visible = true;
    }
  }

  dispose() {
    this.panel.removeFromParent();
    this.target.dispose();
    this.geometry.dispose();
    this.border.dispose();
    this.screen.dispose();
  }
}
