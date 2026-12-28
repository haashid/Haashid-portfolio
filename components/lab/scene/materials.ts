import * as THREE from "three";
import { HALL } from "./layout";

export const ACCENTS = 4;

export const PALETTE = {
  petrol: new THREE.Color("#0f3a49"),
  dusk: new THREE.Color("#4a3a3c"),
  tungsten: new THREE.Color("#ffa04a"),
  amber: new THREE.Color("#ff7a1c"),
  holo: new THREE.Color("#8fe9e4"),
  brass: new THREE.Color("#ffbe5c"),
  moon: new THREE.Color("#7fb9d6"),
};

/** Uniforms every material in the lab shares, so one update reaches all of them. */
export function createSharedUniforms(noise: THREE.Texture) {
  return {
    uTime: { value: 0 },
    /** Distance the lights have switched on down the hall, in metres. */
    uWave: { value: -30 },
    /** 1 normally, -1 while drawing the floor reflection. */
    uFlip: { value: 1 },
    uFogColor: { value: PALETTE.petrol.clone().multiplyScalar(0.32) },
    uFogDensity: { value: 0.03 },
    uNoise: { value: noise },
    uAccentPos: { value: Array.from({ length: ACCENTS }, () => new THREE.Vector3(0, -100, 0)) },
    uAccentColor: { value: Array.from({ length: ACCENTS }, () => new THREE.Color(0, 0, 0)) },
  };
}
export type SharedUniforms = ReturnType<typeof createSharedUniforms>;

/** Tileable value noise. R: blotches, G: grain, B: wide puddles. */
export function createNoiseTexture(size = 256) {
  const lattice = (cells: number, seed: number) => {
    const grid = new Float32Array(cells * cells);
    let state = seed;
    for (let i = 0; i < grid.length; i++) {
      state = (state * 16807) % 2147483647;
      grid[i] = state / 2147483647;
    }
    return (u: number, v: number) => {
      const x = u * cells;
      const y = v * cells;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)];
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return top + (bottom - top) * sy;
    };
  };
  const fbm = (base: number, octaves: number, seed: number) => {
    const layers = Array.from({ length: octaves }, (_, i) => lattice(base * 2 ** i, seed + i * 97));
    return (u: number, v: number) => {
      let sum = 0;
      let weight = 0;
      layers.forEach((layer, i) => {
        const w = 0.5 ** i;
        sum += layer(u, v) * w;
        weight += w;
      });
      return sum / weight;
    };
  };
  const blotch = fbm(4, 5, 11);
  const grain = fbm(32, 3, 401);
  const puddle = fbm(3, 3, 907);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      data[i] = blotch(u, v) * 255;
      data[i + 1] = grain(u, v) * 255;
      data[i + 2] = puddle(u, v) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const worldVertex = /* glsl */ `
  uniform float uFlip;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 local = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 world = modelMatrix * local;
    vNormalW = normalize(mat3(modelMatrix) * n);
    vNormalW.y *= uFlip;
    vWorld = world.xyz;
    vWorld.y *= uFlip;
    vec4 mv = viewMatrix * world;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

/**
 * The lamps repeat every bay, so each fragment only needs its nearest few.
 * That gives a hall with dozens of lamps for the price of six.
 */
const lighting = /* glsl */ `
  uniform float uTime, uWave, uFogDensity;
  uniform vec3 uFogColor;
  uniform sampler2D uNoise;
  uniform vec3 uAccentPos[${ACCENTS}];
  uniform vec3 uAccentColor[${ACCENTS}];
  const float HALF_W = ${HALL.halfWidth.toFixed(1)};
  const float HEIGHT = ${HALL.height.toFixed(1)};
  const float BAY = ${HALL.bay.toFixed(1)};

  float hash1(float n) { return fract(sin(n * 91.7) * 4375.85); }

  float lampOn(float lampZ, float side) {
    float d = uWave + lampZ + hash1(lampZ + side) * 5.0;
    float on = smoothstep(0.0, 1.0, d);
    float flicker = step(0.35, fract(sin(floor(uTime * 22.0) + lampZ) * 437.5));
    return on * mix(flicker, 1.0, smoothstep(1.0, 7.0, d));
  }

  vec3 shade(vec3 p, vec3 n, float gloss) {
    vec3 sum = vec3(0.0);
    float k0 = floor(p.z / BAY + 0.5);
    for (int i = -1; i <= 1; i++) {
      float lz = (k0 + float(i)) * BAY;
      for (int s = 0; s < 2; s++) {
        float side = s == 0 ? -1.0 : 1.0;
        vec3 l = vec3(side * (HALF_W - 0.62), 0.12, lz) - p;
        float d2 = dot(l, l);
        float ndl = max(dot(n, l) / sqrt(d2 + 0.001), 0.0);
        sum += vec3(1.0, 0.49, 0.19) * ndl * lampOn(lz, side) * 5.2 / (0.55 + d2 * 0.9);
      }
    }
    // Moonlight through the roof slot, cut by the cross beams.
    float awake = smoothstep(-24.0, -2.0, uWave);
    vec3 dir = normalize(vec3(-0.42, 1.0, 0.16));
    float t = (HEIGHT - p.y) / dir.y;
    vec3 roof = p + dir * t;
    float slot = 1.0 - smoothstep(0.9, 1.7, abs(roof.x));
    float beam = smoothstep(0.35, 0.9, abs(fract(roof.z / BAY) - 0.5) * BAY);
    sum += vec3(0.24, 0.47, 0.62) * slot * beam * max(dot(n, dir), 0.0) * 0.9 * awake;
    sum += vec3(0.05, 0.11, 0.14) * (0.55 + 0.45 * n.y) * (0.35 + 0.65 * awake);
    for (int i = 0; i < ${ACCENTS}; i++) {
      vec3 l = uAccentPos[i] - p;
      float d2 = dot(l, l);
      float ndl = max(dot(n, l) / sqrt(d2 + 0.001), 0.0);
      sum += uAccentColor[i] * (ndl * 0.85 + 0.15) / (1.0 + d2 * 0.35);
    }
    // Soft contact shade where surfaces meet.
    float shadeX = abs(n.x) < 0.5 ? exp(-(HALF_W - abs(p.x)) * 1.3) : 0.0;
    float shadeY = abs(n.y) < 0.5 ? exp(-(HEIGHT - p.y) * 0.8) + exp(-p.y * 3.0) * 0.35 : 0.0;
    return sum * (1.0 - 0.6 * clamp(shadeX + shadeY, 0.0, 1.0));
  }

  vec3 applyFog(vec3 color, float depth) {
    float f = 1.0 - exp(-pow(depth * uFogDensity, 2.0));
    return mix(color, uFogColor, clamp(f, 0.0, 1.0));
  }
`;

const concreteFragment = /* glsl */ `
  ${lighting}
  uniform vec3 uTint;
  uniform float uSeams;
  #ifdef USE_IMAGE
    uniform sampler2D uImage;
  #endif
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;
  varying float vDepth;

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 an = abs(n);
    vec2 uv = an.y > 0.5 ? vWorld.xz : (an.x > 0.5 ? vWorld.zy : vWorld.xy);
    vec3 wide = texture2D(uNoise, uv * 0.055).rgb;
    vec3 fine = texture2D(uNoise, uv * 0.42).rgb;

    // Board-marked panels with tie holes, like cast formwork.
    vec2 panel = uv / vec2(3.0, 2.0);
    vec2 edge = abs(fract(panel) - 0.5);
    float seam = 1.0 - max(smoothstep(0.488, 0.497, edge.x), smoothstep(0.482, 0.496, edge.y)) * 0.55 * uSeams;
    vec2 tie = (abs(fract(panel) - 0.5) - vec2(0.36, 0.3)) * vec2(3.0, 2.0);
    float hole = 1.0 - (1.0 - smoothstep(0.035, 0.055, length(tie))) * 0.75 * uSeams;
    float panelTone = 0.9 + 0.2 * hash1(floor(panel.x) * 3.1 + floor(panel.y) * 17.3);

    vec3 albedo = uTint * (0.55 + wide.r * 0.75) * (0.82 + fine.g * 0.36) * mix(1.0, panelTone, uSeams);
    albedo *= seam * hole;
    // Rain streaks from the roof slot.
    float streak = texture2D(uNoise, vec2(uv.x * 0.35, uv.y * 0.02)).g;
    albedo *= 1.0 - 0.28 * smoothstep(0.5, 0.75, streak) * (1.0 - an.y) * uSeams;

    float e = 0.02;
    vec2 grad = vec2(
      texture2D(uNoise, uv * 0.42 + vec2(e, 0.0)).g - fine.g,
      texture2D(uNoise, uv * 0.42 + vec2(0.0, e)).g - fine.g
    );
    vec3 bump = an.y > 0.5 ? vec3(grad.x, 0.0, grad.y) : (an.x > 0.5 ? vec3(0.0, grad.y, grad.x) : vec3(grad.x, grad.y, 0.0));
    n = normalize(n - bump * 0.7);

    #ifdef USE_IMAGE
      albedo = texture2D(uImage, vUv).rgb * (0.8 + fine.g * 0.25);
    #endif

    vec3 color = albedo * shade(vWorld, n, 0.0);
    gl_FragColor = vec4(applyFog(color, vDepth), 1.0);
  }
`;

export function concreteMaterial(
  shared: SharedUniforms,
  options: { tint?: string; seams?: number; image?: THREE.Texture } = {},
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uTint: { value: new THREE.Color(options.tint ?? "#8d9694") },
      uSeams: { value: options.seams ?? 1 },
      ...(options.image ? { uImage: { value: options.image } } : {}),
    },
    defines: options.image ? { USE_IMAGE: "" } : {},
    vertexShader: worldVertex,
    fragmentShader: concreteFragment,
  });
}

export function wetFloorMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uMirror: { value: null as THREE.Texture | null },
      uMirrorOn: { value: 1 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
      ${lighting}
      uniform sampler2D uMirror;
      uniform float uMirrorOn;
      uniform vec2 uResolution;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vec2 uv = vWorld.xz;
        vec3 wide = texture2D(uNoise, uv * 0.045).rgb;
        vec3 fine = texture2D(uNoise, uv * 0.5).rgb;
        float wet = smoothstep(0.36, 0.6, wide.b + (fine.r - 0.5) * 0.16);
        vec2 joint = abs(fract(uv / vec2(4.0, 6.0)) - 0.5);
        float seam = 1.0 - max(smoothstep(0.494, 0.498, joint.x), smoothstep(0.496, 0.4985, joint.y)) * 0.6;

        vec3 albedo = vec3(0.2, 0.225, 0.225) * (0.5 + wide.r * 0.8) * (0.8 + fine.g * 0.4) * seam;
        albedo *= mix(1.0, 0.42, wet);
        vec3 color = albedo * shade(vWorld, vec3(0.0, 1.0, 0.0), 0.0);

        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(view.y, 0.0, 1.0), 3.2);
        vec2 screen = gl_FragCoord.xy / uResolution;
        vec2 ripple = (texture2D(uNoise, uv * 0.9 + uTime * 0.004).rg - 0.5) * mix(0.05, 0.008, wet);
        ripple.x *= 0.45;
        float blur = mix(4.4, 1.1, wet);
        vec3 mirror = textureLod(uMirror, screen + ripple, blur).rgb * 0.6
                    + textureLod(uMirror, screen + ripple * 2.0, blur + 1.4).rgb * 0.4;
        color += mirror * uMirrorOn * fresnel * mix(0.42, 1.0, wet) * seam;
        gl_FragColor = vec4(applyFog(color, vDepth), 1.0);
      }
    `,
  });
}

/** An LED matrix: every pixel of the text is one lamp that switches on by itself. */
export function ledMaterial(shared: SharedUniforms, map: THREE.Texture, cols: number, rows: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uMap: { value: map },
      uGrid: { value: new THREE.Vector2(cols, rows) },
      uPower: { value: 0 },
      uColor: { value: new THREE.Color(1, 0.4, 0.09) },
    },
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec2 uGrid;
      uniform float uPower, uTime, uFogDensity;
      uniform vec3 uColor, uFogColor;
      varying vec2 vUv;
      varying float vDepth;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 g = vUv * uGrid;
        vec2 id = floor(g);
        float px = max(fwidth(g.x), fwidth(g.y));
        float far = smoothstep(0.28, 0.75, px);
        float value = mix(texture2D(uMap, (id + 0.5) / uGrid).r, texture2D(uMap, vUv).r, far);
        float lamp = mix(1.0 - smoothstep(0.3, 0.44, length(fract(g) - 0.5)), 0.5, far);
        float r = hash(id);
        float gate = uPower * 1.5 - id.x / uGrid.x * 0.8 - r * 0.35;
        float on = smoothstep(0.0, 0.04, gate);
        on *= mix(step(0.4, hash(id + floor(uTime * 18.0))), 1.0, smoothstep(0.04, 0.3, gate));
        vec3 color = vec3(0.006, 0.01, 0.012) + vec3(0.03, 0.022, 0.018) * lamp;
        color += uColor * value * on * lamp * (2.1 + r * 0.7);
        float f = 1.0 - exp(-pow(vDepth * uFogDensity * 0.7, 2.0));
        gl_FragColor = vec4(mix(color, uFogColor, clamp(f, 0.0, 1.0)), 1.0);
      }
    `,
  });
}

/** The lamp tubes themselves. */
export function tubeMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
      ${lighting}
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        float z = floor(vWorld.z / BAY + 0.5) * BAY;
        vec3 color = vec3(3.4, 1.75, 0.72) * lampOn(z, sign(vWorld.x)) + 0.01;
        gl_FragColor = vec4(applyFog(color, vDepth * 0.7), 1.0);
      }
    `,
  });
}

/** Additive glow used for light shafts, lamp halos and headlight cones. */
export function glowMaterial(shared: SharedUniforms, color: THREE.Color, strength: number, shaft = false) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uColor: { value: color }, uStrength: { value: strength } },
    defines: shaft ? { SHAFT: "" } : {},
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength, uTime, uWave, uFogDensity;
      uniform sampler2D uNoise;
      varying vec3 vWorld;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        #ifdef SHAFT
          float side = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x));
          float drift = texture2D(uNoise, vec2(vUv.x * 0.3 + vWorld.z * 0.05, vUv.y * 0.16 + uTime * 0.006)).r;
          float a = side * pow(vUv.y, 1.3) * smoothstep(0.25, 0.8, drift) * smoothstep(-24.0, -2.0, uWave);
          a *= smoothstep(1.0, 7.0, vDepth);
        #else
          float a = pow(max(0.0, 1.0 - length(vUv - 0.5) * 2.0), 2.4);
          a *= smoothstep(0.0, 3.0, uWave + vWorld.z);
        #endif
        a *= exp(-pow(vDepth * uFogDensity, 2.0));
        gl_FragColor = vec4(uColor * uStrength * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
