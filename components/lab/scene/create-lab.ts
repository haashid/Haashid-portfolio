import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { LabContent } from "../types";
import { planLab } from "./layout";
import { createLight } from "./light";
import { createNoiseTexture, createSharedUniforms, PALETTE, wetFloorMaterial } from "./materials";
import { buildRooms } from "./rooms";
import { COUNT } from "./shapes";

export interface LabOptions {
  content: LabContent;
  /** Lit signs. */
  font: string;
  /** Drawer labels. */
  textFont: string;
  /** Skip all movement: the camera cuts between stops and nothing idles. */
  still: boolean;
  /** Phones and small machines start on lighter settings. */
  light: boolean;
  /** Where the visitor is on load, so a mid-page refresh starts in place. */
  progress: number;
  /** Skip the power-up at the start. */
  awake: boolean;
}

export interface Lab {
  /** progress: stop index with fraction. hold: 0-1 through the current stop's own scroll. */
  setProgress(progress: number, hold: number): void;
  setPointer(x: number, y: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

const QUALITY = [
  { ratio: 1.5, mirror: 0.5 },
  { ratio: 1.15, mirror: 0.4 },
  { ratio: 0.9, mirror: 0.3 },
  { ratio: 0.7, mirror: 0 },
];

function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0a1a20");
  const panel = (color: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel("#ffb066", 7, 5, 1.4, -6, -1, 1);
  panel("#ffb066", 7, 5, 1.4, 6, -1, -1);
  panel("#bfe4f2", 3.2, 3, 8, 0.5, 7, 0);
  panel("#ffe2bd", 4, 2, 5, 2, 2, 7);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.03);
  generator.dispose();
  return target;
}

const clamp = THREE.MathUtils.clamp;
/** Eases from 0 at `a` to 1 at `b`. Unlike three's own version, `a` may be the larger one. */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createLab(canvas: HTMLCanvasElement, options: LabOptions): Lab {
  const { content, still, light: lite } = options;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 700);
  const noise = createNoiseTexture();
  const shared = createSharedUniforms(noise);
  const fogColor = shared.uFogColor.value;
  scene.background = fogColor;
  const fog = new THREE.FogExp2(0, shared.uFogDensity.value);
  fog.color = fogColor;
  scene.fog = fog;

  const plan = planLab(content.stops);
  const environment = studioEnvironment(renderer);
  const rooms = buildRooms(plan, content, shared, environment.texture, options.font, options.textFont);
  scene.add(rooms.root);
  const cloud = createLight(plan.stations, shared, lite ? COUNT / 2 : COUNT);
  rooms.root.add(cloud.object);

  const mirror = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const floorUniforms = rooms.floorMaterial.uniforms as ReturnType<typeof wetFloorMaterial>["uniforms"];
  floorUniforms.uMirror.value = mirror.texture;

  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.6, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // Edge smoothing after the fact costs a tenth of multisampling on integrated graphics.
  composer.addPass(new FXAAPass());

  let width = 1;
  let height = 1;
  let level = lite ? 2 : 0;
  let cloudScale = 1;

  function applySize() {
    const q = QUALITY[level];
    const ratio = Math.min(window.devicePixelRatio || 1, lite ? Math.max(q.ratio, 1) : q.ratio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    bloom.setSize((width * ratio) / 2, (height * ratio) / 2);
    const on = q.mirror > 0;
    floorUniforms.uMirrorOn.value = on ? 1 : 0;
    if (on) mirror.setSize(Math.max(2, Math.round(width * ratio * q.mirror)), Math.max(2, Math.round(height * ratio * q.mirror)));
    renderer.getDrawingBufferSize(floorUniforms.uResolution.value);
    camera.aspect = width / height;
    cloudScale = height * ratio * 0.027;
    dirty = true;
  }

  // ── State ──────────────────────────────────────────────
  let dirty = true;
  let target = options.progress;
  let current = options.progress;
  let targetHold = 0;
  let hold = 0;
  const pointer = new THREE.Vector2();
  const pointerSmooth = new THREE.Vector2();
  const startedInside = still || options.awake || options.progress > 0.2;
  let wave = startedInside ? 1000 : -30;
  let time = 0;
  let last = performance.now();
  let frame = 0;
  let slow = 0;
  let counted = 0;
  /** Average frame time just before the last step down, or 0 if there was none. */
  let before = 0;
  let settled = false;

  const last_ = plan.stations.length - 1;
  const contact = plan.stations[last_].stop.kind === "contact" ? last_ : -1;
  const championIndex = plan.stations.findIndex((s) => s.stop.kind === "champion");
  const teachingIndex = plan.stations.findIndex((s) => s.stop.kind === "teaching");
  const position = new THREE.Vector3();
  const look = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  function aim() {
    const i = clamp(Math.floor(current), 0, last_);
    const j = Math.min(last_, i + 1);
    const t = current - i;
    const eased = t * t * (3 - 2 * t);
    const from = plan.stations[i];
    const to = plan.stations[j];
    const aspect = width / height;
    const tall = aspect < 0.9;
    position.lerpVectors(a.set(...(tall ? from.tallCamera : from.camera)), b.set(...(tall ? to.tallCamera : to.camera)), eased);
    look.lerpVectors(a.set(...(tall ? from.tallLook : from.look)), b.set(...(tall ? to.tallLook : to.look)), eased);
    // On squarish windows the hero text needs more height, so the sign moves up.
    if (!tall) look.y -= Math.max(0, 1 - current) * 1.5 * smooth(1.7, 1.1, aspect);
    if (tall) camera.fov = THREE.MathUtils.lerp(from.tallFov, to.tallFov, eased);
    else camera.fov = clamp(45 * (1.6 / aspect) ** 0.65, 38, 62);
    if (!still) {
      const push = (hold - 0.5) * 1.1;
      position.z -= push;
      position.x += pointerSmooth.x * 0.28;
      position.y += pointerSmooth.y * -0.14 + Math.sin(time * 0.5) * 0.015;
    }
    camera.position.copy(position);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function draw() {
    const dawn = contact < 0 ? 0 : smooth(contact - 0.75, contact - 0.05, current);
    shared.uTime.value = time;
    shared.uWave.value = wave;
    fogColor.copy(PALETTE.petrol).multiplyScalar(0.3 * smooth(-30, 6, wave) + 0.02).lerp(PALETTE.dusk, dawn * 0.4);
    shared.uFogDensity.value = fog.density = THREE.MathUtils.lerp(0.027, 0.006, dawn);
    rooms.dawn.value = dawn;

    const appear = smooth(-6, 14, wave);
    cloud.update(current, time, appear);
    aim();
    rooms.update(camera.position.z, teachingIndex < 0 ? 0 : clamp((current - teachingIndex + 0.45) / 0.9 + (hold - 0.5) * 0.1, 0, 1));

    const pos = shared.uAccentPos.value;
    const col = shared.uAccentColor.value;
    let nearest = Infinity;
    rooms.signs.forEach((sign, i) => {
      const ahead = camera.position.z - sign.position.z;
      // Signs light up only for their own room, so none glow behind another room's text.
      const wanted = wave > 3 && Math.abs(current - sign.stop - (i === 0 ? 0 : 0.2)) < 0.8;
      if (still) sign.power.value = wanted ? 1 : 0;
      else sign.power.value = clamp(sign.power.value + delta * (wanted ? 0.62 : -1.2), 0, 1);
      if (Math.abs(ahead) < nearest) {
        nearest = Math.abs(ahead);
        pos[0].copy(sign.position);
        pos[0].z += 1.6;
        pos[0].y -= 1.2;
        col[0].copy(PALETTE.amber).multiplyScalar(3.6 * smooth(0.1, 0.9, sign.power.value) * smooth(40, 20, nearest));
      }
    });
    pos[1].copy(cloud.center);
    col[1].copy(cloud.color).multiplyScalar(3.4 * appear * (1 - dawn));
    if (championIndex >= 0) {
      const f = plan.stations[championIndex].focus;
      pos[2].set(f[0], 7.4, f[2] + 1);
      col[2].copy(PALETTE.brass).multiplyScalar(9 * smooth(championIndex - 0.9, championIndex, current) * smooth(championIndex + 1.8, championIndex + 1, current));
    }
    pos[3].set(0, 3.2, plan.end - 3);
    col[3].copy(PALETTE.tungsten).multiplyScalar(7 * dawn);

    if (floorUniforms.uMirrorOn.value) {
      // For a floor at y = 0, a mirror image is the same view with the room flipped.
      rooms.skipInMirror.forEach((o) => (o.visible = false));
      rooms.root.scale.y = -1;
      shared.uFlip.value = -1;
      cloud.setScale(cloudScale * QUALITY[level].mirror);
      renderer.setRenderTarget(mirror);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      rooms.root.scale.y = 1;
      shared.uFlip.value = 1;
      rooms.skipInMirror.forEach((o) => (o.visible = true));
    }
    cloud.setScale(cloudScale);
    composer.render();
  }

  let delta = 0;
  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    const raw = now - last;
    last = now;
    delta = Math.min(raw / 1000, 0.05);

    if (still) {
      const next = Math.round(target);
      if (next !== current) {
        current = next;
        dirty = true;
      }
      // Photos arrive after first paint, so refresh now and then.
      time = 0;
      if (dirty || frame % 30 === 0) draw();
      dirty = false;
      return;
    }

    time += delta;
    const ease = 1 - Math.exp(-delta * 5.5);
    current += (target - current) * ease;
    if (Math.abs(target - current) < 0.0004) current = target;
    hold += (targetHold - hold) * ease;
    pointerSmooth.lerp(pointer, 1 - Math.exp(-delta * 2.5));
    if (wave < 1000) wave += delta * (wave < 8 ? 13 : 46);
    draw();

    // Step quality down if this machine cannot keep up. If a step does not help, the browser is
    // holding frames back (battery saver, background window), so put the quality back.
    if (!settled && raw < 250 && time > 2.5) {
      counted++;
      slow += raw;
      if (counted === 45) {
        const average = slow / counted;
        if (before && average > before * 0.9) {
          level--;
          settled = true;
          applySize();
        } else if (average > 25 && level < QUALITY.length - 1) {
          before = average;
          level++;
          applySize();
        } else {
          before = 0;
        }
        counted = 0;
        slow = 0;
      }
    }
  }

  const onVisibility = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  frame = requestAnimationFrame(loop);

  return {
    setProgress(progress, holdAmount) {
      target = clamp(progress, 0, last_);
      targetHold = holdAmount;
    },
    setPointer(x, y) {
      pointer.set(x, y);
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      applySize();
    },
    dispose() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      rooms.dispose();
      cloud.dispose();
      noise.dispose();
      mirror.dispose();
      environment.dispose();
      bloom.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
