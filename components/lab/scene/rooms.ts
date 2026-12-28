import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { LabContent } from "../types";
import { HALL, type LabPlan, type Station } from "./layout";
import { concreteMaterial, glowMaterial, ledMaterial, PALETTE, tubeMaterial, wetFloorMaterial, type SharedUniforms } from "./materials";

const W = HALL.halfWidth;
const H = HALL.height;
const BAY = HALL.bay;

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export interface LedSign {
  mesh: THREE.Mesh;
  power: { value: number };
  position: THREE.Vector3;
  /** Index of the stop this sign belongs to. */
  stop: number;
}

function ledSign(text: string, font: string, shared: SharedUniforms, width: number, height: number, rows: number, stop: number): LedSign {
  const cols = Math.round((width / height) * rows);
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  c.fillStyle = "#000";
  c.fillRect(0, 0, cols, rows);
  c.fillStyle = "#fff";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const upper = text.toUpperCase();
  c.fontStretch = "expanded";
  let size = rows * 1.12;
  const set = () => {
    c.font = `800 ${size}px ${font}`;
  };
  set();
  const room = cols - rows * 0.28;
  const measured = c.measureText(upper).width;
  if (measured > room) {
    size *= room / measured;
    set();
  }
  const m = c.measureText(upper);
  c.fillText(upper, cols / 2, rows / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  const material = ledMaterial(shared, texture, cols, rows);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  return { mesh, power: material.uniforms.uPower as { value: number }, position: mesh.position, stop };
}

/** The parts cabinet: one row per skill category, one labelled drawer per skill. */
function drawerTexture(drawers: LabContent["drawers"], font: string) {
  const rows = Math.max(1, drawers.length);
  const cols = Math.max(4, ...drawers.map((d) => d.items.length)) + 1;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  c.fillStyle = "#0b1114";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.textBaseline = "middle";
  const fit = (text: string, max: number, start: number, weight: number) => {
    let size = start;
    do c.font = `${weight} ${size--}px ${font}`;
    while (c.measureText(text).width > max && size > 10);
  };
  drawers.forEach((group, row) => {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 5;
      const y = row * ch + 5;
      const w = cw - 10;
      const h = ch - 10;
      const plate = col === 0;
      const steel = c.createLinearGradient(0, y, 0, y + h);
      steel.addColorStop(0, plate ? "#c47a2c" : "#6d8288");
      steel.addColorStop(1, plate ? "#8f5317" : "#3f5258");
      c.fillStyle = steel;
      c.fillRect(x, y, w, h);
      c.fillStyle = "rgba(255,255,255,.25)";
      c.fillRect(x, y, w, 3);
      const item = plate ? group.name : group.items[col - 1];
      if (!item) continue;
      if (plate) {
        c.fillStyle = "#fff3df";
        c.textAlign = "left";
        const words = item.split(" / ");
        words.forEach((word, i) => {
          fit(word, w - 28, 34, 700);
          c.fillText(word, x + 14, y + h / 2 + (i - (words.length - 1) / 2) * 38);
        });
      } else {
        c.fillStyle = "#e9e6d6";
        c.fillRect(x + w * 0.09, y + h * 0.16, w * 0.82, h * 0.42);
        c.fillStyle = "#14262c";
        c.textAlign = "center";
        fit(item, w * 0.76, 32, 600);
        c.fillText(item, x + w / 2, y + h * 0.38);
        c.fillStyle = "#1a262a";
        c.beginPath();
        c.roundRect(x + w * 0.36, y + h * 0.7, w * 0.28, h * 0.13, 6);
        c.fill();
      }
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Small screens on the benches, each tracing its own signal. */
function scopeMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vId; varying float vZ; varying float vDepth;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vId = float(gl_InstanceID);
        vZ = w.z;
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWave, uFogDensity;
      uniform vec3 uFogColor;
      varying vec2 vUv; varying float vId; varying float vZ; varying float vDepth;
      void main() {
        float x = vUv.x * 9.0 + uTime * (0.6 + fract(vId * 0.37));
        float kind = mod(vId, 3.0);
        float y = kind < 1.0 ? sin(x * 2.0) * 0.25
                : kind < 2.0 ? sign(sin(x * 1.6)) * 0.22
                : exp(-pow(fract(x * 0.35) - 0.4, 2.0) * 900.0) * 0.36 + sin(x) * 0.02;
        float w = fwidth(y - vUv.y) + 0.02;
        float line = 1.0 - smoothstep(0.0, w, abs(vUv.y - 0.5 - y));
        vec2 grid = abs(fract(vUv * vec2(8.0, 5.0)) - 0.5);
        float lines = step(0.47, max(grid.x, grid.y)) * 0.08;
        vec3 color = (vec3(0.02, 0.07, 0.075) + vec3(0.35, 0.9, 0.86) * (lines + line * 1.5)) * smoothstep(0.0, 4.0, uWave + vZ - 3.0);
        float f = 1.0 - exp(-pow(vDepth * uFogDensity, 2.0));
        gl_FragColor = vec4(mix(color, uFogColor, clamp(f, 0.0, 1.0)), 1.0);
      }
    `,
  });
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, matrices.length));
  mesh.count = matrices.length;
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.computeBoundingSphere();
  return mesh;
}

const place = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(sx, sy, sz),
  );

function buildCar(shared: SharedUniforms, environment: THREE.Texture) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: "#ff7a1c", metalness: 0.35, roughness: 0.35, envMap: environment, envMapIntensity: 1.1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1c2426", metalness: 0.5, roughness: 0.6, envMap: environment, envMapIntensity: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: "#aebcbd", metalness: 1, roughness: 0.3, envMap: environment });
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    car.add(mesh);
    return mesh;
  };
  add(box(0.5, 0.08, 1.15, 0, 0.24, 0), dark);
  add(box(0.42, 0.16, 0.46, 0, 0.36, 0.32), paint);
  add(box(0.34, 0.1, 0.3, 0, 0.34, 0.64), paint);
  add(box(0.4, 0.1, 0.34, 0, 0.34, -0.36), paint);
  add(box(0.62, 0.03, 0.18, 0, 0.72, -0.62), paint);
  // Circuit board and battery stay on show, as on the workshop build.
  add(box(0.24, 0.03, 0.3, 0, 0.3, -0.06), new THREE.MeshStandardMaterial({ color: "#1c6a5a", roughness: 0.5, envMap: environment }));
  for (const x of [-0.19, 0.19]) {
    const bar = (a: THREE.Vector3, b: THREE.Vector3) => {
      const mesh = add(new THREE.CylinderGeometry(0.016, 0.016, a.distanceTo(b), 8), steel);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    };
    bar(new THREE.Vector3(x, 0.42, 0.14), new THREE.Vector3(x * 0.8, 0.66, -0.1));
    bar(new THREE.Vector3(x * 0.8, 0.66, -0.1), new THREE.Vector3(x, 0.38, -0.44));
    bar(new THREE.Vector3(x, 0.36, -0.5), new THREE.Vector3(x * 1.1, 0.72, -0.62));
  }
  const wheels: THREE.Object3D[] = [];
  const tyre = new THREE.CylinderGeometry(0.19, 0.19, 0.17, 24).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.1, 0.1, 0.18, 6).rotateZ(Math.PI / 2);
  for (const x of [-0.38, 0.38])
    for (const z of [-0.42, 0.42]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, 0.19, z);
      wheel.add(new THREE.Mesh(tyre, dark), new THREE.Mesh(rim, steel));
      car.add(wheel);
      wheels.push(wheel);
    }
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6).rotateX(-Math.PI / 2).translate(0, 0.02, 2.0), glowMaterial(shared, PALETTE.tungsten, 0.7));
  car.add(beam);
  for (const x of [-0.12, 0.12]) {
    const lamp = add(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2.2) }));
    lamp.position.set(x, 0.35, 0.79);
  }
  car.scale.setScalar(1.35);
  return { car, wheels };
}

export function buildRooms(
  plan: LabPlan,
  content: LabContent,
  shared: SharedUniforms,
  environment: THREE.Texture,
  font: string,
  textFont: string,
) {
  const root = new THREE.Group();
  const { stations, start, end } = plan;
  const length = start - end;
  const middle = (start + end) / 2;
  const find = (kind: string) => stations.find((s) => s.stop.kind === kind);

  const concrete = concreteMaterial(shared);
  const steel = concreteMaterial(shared, { tint: "#4b5a5e", seams: 0 });
  const wood = concreteMaterial(shared, { tint: "#a8794c", seams: 0 });

  // Shell
  const shell = [
    box(0.5, H, length, -W - 0.25, H / 2, middle),
    box(0.5, H, length, W + 0.25, H / 2, middle),
    box(W - 1.3, 0.9, length, -(W + 1.3) / 2, H + 0.45, middle),
    box(W - 1.3, 0.9, length, (W + 1.3) / 2, H + 0.45, middle),
  ];
  const lamps: THREE.Matrix4[] = [];
  const halos: THREE.Matrix4[] = [];
  const shafts: THREE.BufferGeometry[] = [];
  for (let k = Math.floor(end / BAY); k * BAY < start; k++) {
    const z = k * BAY;
    if (z + 3 > end && z + 3 < start) {
      shell.push(box(0.5, H, 0.7, -W + 0.25, H / 2, z + 3), box(0.5, H, 0.7, W - 0.25, H / 2, z + 3));
      shell.push(box(2.7, 0.8, 0.7, 0, H + 0.4, z + 3));
    }
    if (z < end + 1) continue;
    for (const s of [-1, 1]) {
      lamps.push(place(s * (W - 0.62), 0.07, z));
      halos.push(place(s * (W - 0.5), 0.16, z, -s * Math.PI * 0.5));
    }
    for (const dz of [-1.2, 0.9]) {
      const g = new THREE.BufferGeometry();
      const top = z + dz;
      const drop = [4.2, -1.6];
      g.setAttribute("position", new THREE.Float32BufferAttribute([-1.2, H, top, 1.2, H, top, -1.5 + drop[0], 0, top + drop[1], 1.5 + drop[0], 0, top + drop[1]], 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
      g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      g.setIndex([0, 2, 1, 1, 2, 3]);
      shafts.push(g);
    }
  }
  // A gateway wherever one kind of room meets another.
  stations.forEach((s, i) => {
    if (i === 0 || s.stop.kind === stations[i - 1].stop.kind || s.stop.kind === "wins" || s.stop.kind === "gallery") return;
    const z = s.z + 2.4;
    shell.push(box(16, 3, 0.9, 0, H - 1.5, z), box(2.2, H, 0.9, -W + 1.1, H / 2, z), box(2.2, H, 0.9, W - 1.1, H / 2, z));
  });
  // The far end is open to the sea, behind two slim columns.
  shell.push(box(0.35, H, 0.5, -3.4, H / 2, end + 0.4), box(0.35, H, 0.5, 3.4, H / 2, end + 0.4));
  root.add(new THREE.Mesh(mergeGeometries(shell), concrete));

  const floorMaterial = wetFloorMaterial(shared);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, length).rotateX(-Math.PI / 2).translate(0, 0, middle), floorMaterial);
  root.add(floor);

  root.add(instanced(new THREE.BoxGeometry(0.12, 0.1, 1.1), tubeMaterial(shared), lamps));
  root.add(instanced(new THREE.PlaneGeometry(2.6, 1.0), glowMaterial(shared, PALETTE.tungsten, 1.3), halos));
  const shaftMesh = new THREE.Mesh(mergeGeometries(shafts), glowMaterial(shared, PALETTE.moon, 0.13, true));
  shaftMesh.renderOrder = 2;
  root.add(shaftMesh);

  // LED signs
  const signs: LedSign[] = [];
  const hang = (text: string, w: number, h: number, rows: number, y: number, z: number, station: Station) => {
    if (!text) return;
    const sign = ledSign(text, font, shared, w, h, rows, stations.indexOf(station));
    sign.mesh.position.set(0, y, z);
    root.add(sign.mesh);
    root.add(new THREE.Mesh(mergeGeometries([
      box(w + 0.3, h + 0.3, 0.3, 0, y, z - 0.17),
      box(0.07, H - y - h / 2, 0.07, -w * 0.4, (H + y + h / 2) / 2, z - 0.17),
      box(0.07, H - y - h / 2, 0.07, w * 0.4, (H + y + h / 2) / 2, z - 0.17),
    ]), steel));
    signs.push(sign);
  };
  const hero = find("hero");
  if (hero) hang(content.signs.hero, 13.2, 3.1, 40, 5.3, hero.z - 4, hero);
  const champion = find("champion");
  if (champion) hang(content.signs.champion, 10.5, 1.7, 24, 7.7, champion.z - 15, champion);
  const teaching = find("teaching");
  if (teaching) hang(content.signs.teaching, 12.5, 1.9, 26, 7.9, teaching.z - 24.5, teaching);

  // Parts cabinet
  const textures: THREE.Texture[] = [];
  const skills = find("skills");
  if (skills && content.drawers.length) {
    const image = drawerTexture(content.drawers, textFont);
    textures.push(image);
    const s = skills.stop.side;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(12, 5.6), concreteMaterial(shared, { image }));
    front.rotation.y = (-s * Math.PI) / 2;
    front.position.set(s * (W - 1.0), 3.25, skills.z - 9);
    root.add(front, new THREE.Mesh(box(0.95, 6.1, 12.4, s * (W - 0.5), 3.15, skills.z - 9), steel));
  }

  // Workbenches and plinths through the project rooms
  const rand = seeded(77);
  const bench: THREE.BufferGeometry[] = [];
  const gear: THREE.BufferGeometry[] = [];
  const plinth: THREE.BufferGeometry[] = [];
  const scopes: THREE.Matrix4[] = [];
  const pools: THREE.Matrix4[] = [];
  const pool = (x: number, y: number, z: number, scale: number) =>
    pools.push(new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(place(x, y, z, 0, scale, 1, scale)));
  stations.forEach((station) => {
    const [fx, , fz] = station.focus;
    const { kind } = station.stop;
    if (kind === "project" || kind === "experience" || kind === "skills") {
      plinth.push(new THREE.CylinderGeometry(0.85, 0.92, 0.42, 48).translate(fx, 0.21, fz).toNonIndexed());
      pool(fx, 0.44, fz, 1.9);
    }
    if (kind !== "project" && kind !== "experience") return;
    for (const s of [-1, 1]) {
      const x = s * (W - 1.35);
      const z = station.z - 6;
      bench.push(box(1.1, 0.07, 5.0, x, 0.95, z));
      gear.push(box(0.9, 0.05, 4.6, x, 0.3, z));
      for (const dz of [-2.35, 2.35]) for (const dx of [-0.45, 0.45]) gear.push(box(0.06, 0.92, 0.06, x + dx, 0.46, z + dz));
      gear.push(box(0.3, 0.04, 4.8, x + s * 0.4, 1.75, z), box(0.04, 0.8, 0.04, x + s * 0.5, 1.36, z - 2.3), box(0.04, 0.8, 0.04, x + s * 0.5, 1.36, z + 2.3));
      for (let i = 0; i < 9; i++) {
        const w = 0.15 + rand() * 0.3;
        const h = 0.1 + rand() * 0.3;
        const shelf = rand() < 0.45;
        gear.push(box(w * 0.7, h, w, x + s * (shelf ? 0.4 : rand() * 0.4), (shelf ? 1.77 : 0.985) + h / 2, z - 2.1 + rand() * 4.2));
      }
      for (const dz of [-1.4 + rand(), 1.1 + rand() * 0.6]) {
        gear.push(box(0.4, 0.42, 0.62, x + s * 0.08, 1.2, z + dz));
        scopes.push(place(x - s * 0.125, 1.21, z + dz, (-s * Math.PI) / 2));
      }
    }
  });

  // Trophy hall: one plinth and one matching trophy for every win
  const trophies: THREE.Matrix4[] = [];
  if (champion) {
    const [cx, , cz] = champion.focus;
    plinth.push(
      new THREE.CylinderGeometry(1.7, 1.8, 0.35, 64).translate(cx, 0.175, cz).toNonIndexed(),
      new THREE.CylinderGeometry(1.25, 1.35, 1.15, 64).translate(cx, 0.9, cz).toNonIndexed(),
    );
    pool(cx, 1.5, cz, 3.0);
    for (let i = 0; i < content.trophyCount; i++) {
      const s = i % 2 ? -1 : 1;
      const z = champion.z - 4 - Math.floor(i / 2) * 5.2 - (s < 0 ? 2.6 : 0);
      if (Math.abs(s * 5.4 - cx) < 2 && Math.abs(z - cz) < 2) continue;
      plinth.push(box(0.7, 1.05, 0.7, s * 5.4, 0.525, z).toNonIndexed());
      trophies.push(place(s * 5.4, 1.05, z, rand() * 3));
      pool(s * 5.4, 1.065, z, 0.9);
    }
    const profile = [[0, 0], [0.2, 0], [0.2, 0.08], [0.09, 0.13], [0.045, 0.24], [0.06, 0.33], [0.19, 0.42], [0.25, 0.6], [0.27, 0.82], [0.25, 0.82], [0.22, 0.6], [0, 0.45]];
    const cup = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48).toNonIndexed();
    const handle = (s: number) => new THREE.TorusGeometry(0.13, 0.017, 8, 20, Math.PI * 1.15).rotateZ(s > 0 ? -Math.PI * 0.55 : Math.PI * 0.4).translate(s * 0.25, 0.63, 0).toNonIndexed();
    const brass = new THREE.MeshStandardMaterial({ color: "#d99a3d", metalness: 1, roughness: 0.24, envMap: environment, envMapIntensity: 1.25 });
    root.add(instanced(mergeGeometries([cup, handle(1), handle(-1)]), brass, trophies));
  }

  if (bench.length) root.add(new THREE.Mesh(mergeGeometries(bench), wood));
  if (gear.length) root.add(new THREE.Mesh(mergeGeometries(gear), steel));
  if (plinth.length) root.add(new THREE.Mesh(mergeGeometries(plinth), concreteMaterial(shared, { tint: "#7d8785", seams: 0 })));
  if (scopes.length) root.add(instanced(new THREE.PlaneGeometry(0.5, 0.32), scopeMaterial(shared), scopes));
  const poolMesh = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(shared, PALETTE.holo, 0.55), pools);
  root.add(poolMesh);

  // Photographs from the day, loaded only when the visitor gets near them
  const loader = new THREE.TextureLoader();
  const pending: { z: number; load: () => void }[] = [];
  const frames: THREE.BufferGeometry[] = [];
  const picture = (photo: { src: string; ratio: number }, side: number, y: number, z: number, h: number) => {
    const w = h * photo.ratio;
    const material = new THREE.MeshBasicMaterial({ color: "#05090b" });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.rotation.y = (-side * Math.PI) / 2;
    mesh.position.set(side * (W - 0.12), y, z);
    root.add(mesh);
    frames.push(box(0.1, h + 0.14, w + 0.14, side * (W - 0.06), y, z));
    pending.push({
      z,
      load: () =>
        loader.load(photo.src, (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          textures.push(texture);
          material.map = texture;
          material.color.set("#d8d4cc");
          material.needsUpdate = true;
        }),
    });
  };
  if (champion) {
    const run = { [1]: champion.z - 3, [-1]: champion.z - 6 } as Record<number, number>;
    content.photos.forEach((photo, i) => {
      const side = i % 2 ? -champion.stop.side : champion.stop.side;
      const h = photo.ratio > 1.2 ? 2.2 : 2.9;
      const w = h * photo.ratio;
      picture(photo, side, 3.5, run[side] - w / 2, h);
      run[side] -= w + 1.25;
    });
  }

  let car: ReturnType<typeof buildCar> | null = null;
  if (teaching) {
    const [, , fz] = teaching.focus;
    const risers: THREE.BufferGeometry[] = [];
    for (let row = 0; row < 16; row++) {
      const h = 0.35 + row * 0.3;
      for (const s of [-1, 1]) risers.push(box(6.6, h, 0.92, s * 4.25, h / 2, fz - row * 0.92));
    }
    root.add(new THREE.Mesh(mergeGeometries(risers), concreteMaterial(shared, { tint: "#6a7472", seams: 0 })));
    content.posters.forEach((poster, i) => picture(poster, i % 2 ? -1 : 1, 3.4, teaching.z - 4.6, 3));
    car = buildCar(shared, environment);
    root.add(car.car);
  }
  if (frames.length) root.add(new THREE.Mesh(mergeGeometries(frames), concreteMaterial(shared, { tint: "#2c3538", seams: 0 })));

  // Beyond the last wall: water, and the last light on the horizon.
  const dawn = { value: 0 };
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 260).translate(0, 118, end - 330),
    new THREE.ShaderMaterial({
      uniforms: { uDawn: dawn, uFogColor: shared.uFogColor, uFlip: shared.uFlip },
      vertexShader: `uniform float uFlip; varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; vP.y *= uFlip; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uDawn; uniform vec3 uFogColor; varying vec3 vP;
        void main(){
          float h = max(vP.y, 0.0) / 150.0;
          vec3 c = mix(vec3(0.78,0.2,0.045), vec3(0.2,0.075,0.075), smoothstep(0.0,0.22,h));
          c = mix(c, vec3(0.02,0.055,0.08), smoothstep(0.12,0.5,h));
          c = mix(c, vec3(0.005,0.018,0.03), smoothstep(0.4,1.1,h));
          float d = length(vec2(vP.x + 0.0, vP.y - 13.0));
          c += vec3(1.0,0.36,0.1) * exp(-d * 0.032) * 0.5;
          c = mix(c, vec3(3.6,1.25,0.28), (1.0 - smoothstep(16.6, 17.5, d)));
          gl_FragColor = vec4(mix(uFogColor, c, uDawn), 1.0);
        }`,
      depthWrite: true,
    }),
  );
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 330).rotateX(-Math.PI / 2).translate(0, -0.6, end - 165),
    new THREE.ShaderMaterial({
      uniforms: { uDawn: dawn, uFogColor: shared.uFogColor, uTime: shared.uTime, uNoise: shared.uNoise, uEnd: { value: end } },
      vertexShader: `varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uDawn, uTime, uEnd; uniform vec3 uFogColor; uniform sampler2D uNoise; varying vec3 vP;
        void main(){
          float dist = uEnd - vP.z;
          vec2 q = vP.xz * vec2(0.012, 0.05);
          float a = texture2D(uNoise, q + vec2(uTime*0.006, uTime*0.012)).r;
          float b = texture2D(uNoise, q * 2.7 - vec2(uTime*0.009, uTime*0.01)).r;
          float wave = smoothstep(0.4, 0.72, (a + b) * 0.5 + 0.02);
          float path = exp(-pow(vP.x / (5.0 + dist * 0.07), 2.0));
          vec3 c = mix(vec3(0.015,0.05,0.07), vec3(0.42,0.12,0.045), smoothstep(30.0, 330.0, dist));
          c += vec3(1.9,0.62,0.16) * path * smoothstep(0.42,0.66,(a+b)*0.5) * (0.25 + 0.75*smoothstep(0.0,240.0,dist));
          c += vec3(0.02,0.035,0.045) * wave;
          gl_FragColor = vec4(mix(uFogColor, c, uDawn), 1.0);
        }`,
    }),
  );
  root.add(sky, sea);

  return {
    root,
    floor,
    floorMaterial,
    signs,
    dawn,
    /** Hidden while the floor reflection is drawn. */
    skipInMirror: [floor, sea, shaftMesh, poolMesh] as THREE.Object3D[],
    update(cameraZ: number, teachingProgress: number) {
      for (let i = pending.length - 1; i >= 0; i--) {
        if (cameraZ - pending[i].z < 42) pending.splice(i, 1)[0].load();
      }
      if (car && teaching) {
        // The car crosses in front of the first row as you scroll past.
        const t = teachingProgress;
        const x = teaching.stop.side * (-4 + t * 11);
        car.car.position.set(x, 0, teaching.focus[2] + 1.5 + Math.sin(t * Math.PI) * 0.9);
        const heading = Math.atan2(11 * teaching.stop.side, Math.cos(t * Math.PI) * Math.PI * 0.9);
        car.car.rotation.y = heading;
        car.wheels.forEach((wheel) => {
          wheel.rotation.x = (t * 11) / 0.25;
        });
      }
    },
    dispose() {
      textures.forEach((t) => t.dispose());
      signs.forEach((s) => ((s.mesh.material as THREE.ShaderMaterial).uniforms.uMap.value as THREE.Texture).dispose());
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.geometry) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
      });
    },
  };
}
