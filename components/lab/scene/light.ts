import * as THREE from "three";
import type { Station } from "./layout";
import { PALETTE, type SharedUniforms } from "./materials";
import { COUNT, GRID, shapeFor } from "./shapes";

/** Turn per second for each kind of stop. Flat subjects only sway. */
const SPIN: Partial<Record<Station["stop"]["kind"], { spin: number; sway: number; tilt: number }>> = {
  skills: { spin: 0, sway: 0.45, tilt: -0.35 },
  project: { spin: 0.16, sway: 0, tilt: 0 },
  experience: { spin: 0.16, sway: 0, tilt: 0 },
  champion: { spin: 0.2, sway: 0, tilt: 0 },
};
/** Subjects with a front keep facing the visitor. */
const FACING = new Set(["heart-health-monitor", "icsb-website", "auditos", "pipeline", "browser"]);

/** How far a stop's subject has turned at a given time. */
function turnOf(s: Station, time: number) {
  const spin = SPIN[s.stop.kind];
  if (!spin) return 0;
  if (FACING.has(s.stop.slug ?? "")) return Math.sin(time * 0.45) * 0.32 - s.stop.side * 0.25;
  return spin.tilt * s.stop.side + time * spin.spin + Math.sin(time * 0.4) * spin.sway;
}

/** One cloud of light that rebuilds itself into the next stop's subject as you scroll. */
export function createLight(stations: Station[], shared: SharedUniforms, count: number) {
  const data = new Float32Array(COUNT * 4 * stations.length);
  stations.forEach((station, i) => data.set(shapeFor(station.stop, i), i * COUNT * 4));
  const texture = new THREE.DataTexture(data, GRID, GRID * stations.length, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;

  const geometry = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));

  const uniforms = {
    ...shared,
    uShapes: { value: texture },
    uFrom: { value: 0 },
    uTo: { value: 0 },
    uMix: { value: 0 },
    uStride: { value: COUNT / count },
    uCenterFrom: { value: new THREE.Vector3() },
    uCenterTo: { value: new THREE.Vector3() },
    uTurnFrom: { value: 0 },
    uTurnTo: { value: 0 },
    uTintFrom: { value: new THREE.Color() },
    uTintTo: { value: new THREE.Color() },
    uScale: { value: 1 },
    uLevel: { value: 0 },
    /** Small, far-off figures need larger points to read. */
    uSize: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      precision highp float;
      uniform highp sampler2D uShapes;
      uniform int uFrom, uTo;
      uniform float uMix, uTime, uScale, uTurnFrom, uTurnTo, uStride, uFogDensity, uLevel;
      uniform vec2 uSize;
      uniform vec3 uCenterFrom, uCenterTo, uTintFrom, uTintTo;
      attribute vec4 aSeed;
      varying vec3 vColor;
      vec4 fetchPoint(int shape) {
        int id = int(float(gl_VertexID) * uStride);
        return texelFetch(uShapes, ivec2(id % ${GRID}, shape * ${GRID} + id / ${GRID}), 0);
      }
      // Points on a path carry their place along it above the units, as steps of 10.
      // A bright head with a fading tail then runs along the path.
      float glow(float w) {
        float place = floor(w / 10.0);
        float base = w - place * 10.0;
        if (place < 0.5) return base;
        return base * (0.45 + 2.6 * pow(fract(place / 64.0 - uTime * 0.17), 7.0));
      }
      vec3 turn(vec3 p, float a) {
        float c = cos(a), s = sin(a);
        return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
      }
      void main() {
        vec4 a = fetchPoint(uFrom);
        vec4 b = fetchPoint(uTo);
        float m = clamp(uMix * 1.7 - aSeed.x * 0.7, 0.0, 1.0);
        m = m * m * (3.0 - 2.0 * m);
        vec3 p = mix(uCenterFrom + turn(a.xyz, uTurnFrom), uCenterTo + turn(b.xyz, uTurnTo), m);
        float loose = sin(m * 3.14159);
        // In flight the points stream down the hall instead of moving in a block.
        float phase = aSeed.y * 6.2831 + uTime * 0.6 + p.z * 0.35;
        p += loose * vec3(cos(phase) * (0.4 + aSeed.z * 1.5), sin(phase * 1.1) * (0.3 + aSeed.w * 0.9), sin(phase * 0.7) * 1.2);
        p += 0.006 * vec3(sin(uTime * 1.3 + aSeed.x * 40.0), cos(uTime * 1.1 + aSeed.y * 40.0), sin(uTime + aSeed.z * 40.0));
        p.y = max(p.y, 0.03);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float bright = mix(glow(a.w), glow(b.w), m) * mix(1.0, 0.75, loose);
        // A slow scan line passes through whatever is being shown.
        bright *= 1.0 + 0.55 * (1.0 - smoothstep(0.0, 0.22, abs(fract(p.y * 0.2 - uTime * 0.09) - 0.5)));
        float fade = exp(-pow(-mv.z * uFogDensity * 0.55, 2.0)) * smoothstep(0.5, 2.2, -mv.z);
        vColor = mix(uTintFrom, uTintTo, m) * bright * fade * uLevel;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * mix(uSize.x, uSize.y, m) * (0.75 + aSeed.w * 0.7) * (0.8 + min(bright, 2.0) * 0.4) / -mv.z, 1.0, 14.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.1, 0.5, d));
        gl_FragColor = vec4(vColor * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const holo = PALETTE.holo.clone().multiplyScalar(0.36);
  const brass = PALETTE.brass.clone().multiplyScalar(0.36);
  const warm = new THREE.Color("#ffd9a8").multiplyScalar(0.36);
  /** Tints are kept low because overlapping points add up. */
  const tint = (s: Station) => {
    switch (s.stop.kind) {
      case "champion":
      case "wins":
      case "gallery":
        return brass;
      case "teaching":
      case "contact":
      case "hero":
        return warm;
      default:
        return holo;
    }
  };

  const center = new THREE.Vector3();
  const color = new THREE.Color();
  return {
    object: points,
    /** Lights the walls near wherever the cloud is right now. */
    center,
    color,
    update(progress: number, time: number, level: number) {
      const from = Math.min(stations.length - 1, Math.floor(progress));
      const to = Math.min(stations.length - 1, from + 1);
      const mix = progress - from;
      const a = stations[from];
      const b = stations[to];
      uniforms.uFrom.value = from;
      uniforms.uTo.value = to;
      uniforms.uMix.value = mix;
      uniforms.uCenterFrom.value.set(...a.focus);
      uniforms.uCenterTo.value.set(...b.focus);
      uniforms.uTurnFrom.value = turnOf(a, time);
      uniforms.uTurnTo.value = turnOf(b, time);
      uniforms.uTintFrom.value.copy(tint(a));
      uniforms.uTintTo.value.copy(tint(b));
      uniforms.uLevel.value = level;
      uniforms.uSize.value.set(a.stop.kind === "teaching" ? 1.9 : 1, b.stop.kind === "teaching" ? 1.9 : 1);
      center.lerpVectors(uniforms.uCenterFrom.value, uniforms.uCenterTo.value, mix);
      color.lerpColors(tint(a), tint(b), mix);
    },
    setScale(value: number) {
      uniforms.uScale.value = value;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
