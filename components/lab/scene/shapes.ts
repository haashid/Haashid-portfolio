import type { Stop } from "../types";

/**
 * Every shape the light can take, as COUNT points of [x, y, z, brightness].
 * Shapes are centred on their focus point and about 2-3 metres across.
 */
export const GRID = 128;
export const COUNT = GRID * GRID;

type Vec = [number, number, number];
type Sampler = (i: number, n: number) => [number, number, number, number];

const TAU = Math.PI * 2;

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Splits the points between several parts by weight. */
function compose(parts: [number, Sampler][]) {
  const out = new Float32Array(COUNT * 4);
  const total = parts.reduce((sum, [w]) => sum + w, 0);
  let index = 0;
  parts.forEach(([weight, sample], p) => {
    const n = p === parts.length - 1 ? COUNT - index : Math.floor((weight / total) * COUNT);
    for (let i = 0; i < n && index < COUNT; i++, index++) out.set(sample(i, n), index * 4);
  });
  return out;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function segments(list: [Vec, Vec][], r: () => number, bright: number, jitter = 0.008): Sampler {
  const lengths = list.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  const total = lengths.reduce((a, b) => a + b, 0);
  return () => {
    let pick = r() * total;
    let i = 0;
    while (i < list.length - 1 && pick > lengths[i]) pick -= lengths[i++];
    const [a, b] = list[i];
    const t = r();
    const j = () => (r() - 0.5) * jitter * 2;
    return [lerp(a[0], b[0], t) + j(), lerp(a[1], b[1], t) + j(), lerp(a[2], b[2], t) + j(), bright * (0.7 + r() * 0.6)];
  };
}

function boxEdges(c: Vec, s: Vec): [Vec, Vec][] {
  const [x, y, z] = c;
  const [a, b, d] = [s[0] / 2, s[1] / 2, s[2] / 2];
  const out: [Vec, Vec][] = [];
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      out.push([[x - a, y + b * i, z + d * j], [x + a, y + b * i, z + d * j]]);
      out.push([[x + a * i, y - b, z + d * j], [x + a * i, y + b, z + d * j]]);
      out.push([[x + a * i, y + b * j, z - d], [x + a * i, y + b * j, z + d]]);
    }
  return out;
}

/** ORION: a block of the subsurface with a well drilled into the reservoir. */
function reservoir() {
  const r = random(1);
  const S = 1.25;
  const fold = (x: number, z: number, k: number) =>
    Math.sin(x * 1.7 + k * 0.5) * 0.16 + Math.cos(z * 1.9 - k * 0.4) * 0.13 + Math.exp(-(x * x + z * z) * 1.2) * 0.26;
  const depth = (k: number) => 0.85 - k * 0.42;
  return compose([
    [6, () => {
      const k = Math.floor(r() * 5);
      const line = r() < 0.62;
      let x = (r() * 2 - 1) * S;
      let z = (r() * 2 - 1) * S;
      if (line) {
        if (r() < 0.5) x = (Math.round(((x / S) * 0.5 + 0.5) * 11) / 11) * 2 * S - S;
        else z = (Math.round(((z / S) * 0.5 + 0.5) * 11) / 11) * 2 * S - S;
      }
      return [x, depth(k) + fold(x, z, k), z, k === 0 ? 0.55 : 0.32];
    }],
    [1.2, () => {
      const k = Math.floor(r() * 5);
      const t = (r() * 2 - 1) * S;
      const side = r() < 0.5 ? -S : S;
      const [x, z] = r() < 0.5 ? [t, side] : [side, t];
      return [x, depth(k) + fold(x, z, k), z, 1.1];
    }],
    [1, () => {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * 0.62;
      return [Math.cos(a) * d, depth(3) + fold(0, 0, 3) - 0.1 + (r() - 0.5) * 0.24 * (1 - d), Math.sin(a) * d * 0.8, 0.9];
    }],
    [0.4, segments([[[0.05, 1.75, 0.05], [0.05, 0.25, 0.05]], [[0.05, 0.25, 0.05], [0.0, -0.35, 0]]], r, 0.9, 0.012)],
    [0.5, segments([[[-0.22, 1.25, 0.05], [0.05, 1.85, 0.05]], [[0.32, 1.25, 0.05], [0.05, 1.85, 0.05]], [[-0.13, 1.45, 0.05], [0.23, 1.45, 0.05]]], r, 1.3)],
  ]);
}

/** NeuroMesh: sensors talking to each other across broken ground. */
function sensorMesh() {
  const r = random(2);
  const S = 1.55;
  const h = (x: number, z: number) =>
    -0.75 + Math.sin(x * 2.1 + 0.6) * Math.cos(z * 1.7) * 0.28 + Math.exp(-((x - 0.5) ** 2 + (z + 0.3) ** 2) * 2.2) * 0.75 + Math.sin(x * 5 + z * 4) * 0.05;
  const nodes: Vec[] = Array.from({ length: 15 }, (_, i) => {
    const a = i * 2.39996;
    const d = Math.sqrt((i + 0.5) / 15) * S * 0.92;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    return [x, h(x, z) + 0.5 + r() * 0.75, z];
  });
  const links: [Vec, Vec][] = [];
  nodes.forEach((a, i) => {
    nodes
      .map((b, j) => ({ j, d: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }))
      .filter((o) => o.j > i)
      .sort((p, q) => p.d - q.d)
      .slice(0, 3)
      .forEach((o) => links.push([a, nodes[o.j]]));
  });
  const stems = nodes.map((n): [Vec, Vec] => [n, [n[0], h(n[0], n[2]), n[2]]]);
  return compose([
    [5, () => {
      let x = (r() * 2 - 1) * S;
      let z = (r() * 2 - 1) * S;
      if (r() < 0.5) x = Math.round(x / 0.17) * 0.17;
      else z = Math.round(z / 0.17) * 0.17;
      const y = h(x, z);
      return [x, y, z, 0.3 + Math.max(0, y + 0.6) * 0.7];
    }],
    [2.4, segments(links, r, 0.9)],
    [0.7, segments(stems, r, 0.4)],
    [1.7, (i) => {
      const n = nodes[i % nodes.length];
      const a = r() * TAU;
      const u = r() * 2 - 1;
      const q = Math.sqrt(1 - u * u) * 0.075;
      return [n[0] + Math.cos(a) * q, n[1] + u * 0.075, n[2] + Math.sin(a) * q, 1.8];
    }],
  ]);
}

/** TrueHire: a voice as a ring of sound, with three reviewers around it. */
function voiceRing() {
  const r = random(3);
  const bars = 84;
  const heights = Array.from({ length: bars }, (_, i) => {
    const a = (i / bars) * TAU;
    return 0.1 + Math.abs(Math.sin(a * 3) * 0.42 + Math.sin(a * 7 + 1) * 0.3 + Math.sin(a * 13) * 0.18) * 0.95;
  });
  return compose([
    [6, () => {
      const i = Math.floor(r() * bars);
      const a = (i / bars) * TAU;
      const y = (r() * 2 - 1) * heights[i];
      const d = 1.18 + (r() - 0.5) * 0.03;
      return [Math.cos(a) * d, y, Math.sin(a) * d, 0.5 + (1 - Math.abs(y) / (heights[i] + 0.01)) * 0.9];
    }],
    [0.8, () => {
      const a = r() * TAU;
      return [Math.cos(a) * 1.55, 0, Math.sin(a) * 1.55, 0.5];
    }],
    [2.2, (i) => {
      const k = i % 3;
      const a = (k / 3) * TAU + 0.4;
      const b = r() * TAU;
      const u = r() * 2 - 1;
      const q = Math.sqrt(1 - u * u);
      const s = 0.21;
      return [Math.cos(a) * 1.55 + Math.cos(b) * q * s, u * s, Math.sin(a) * 1.55 + Math.sin(b) * q * s, 0.6];
    }],
    [0.8, (i) => {
      const a = ((i % 3) / 3) * TAU + 0.4;
      const t = r();
      return [Math.cos(a) * 1.55 * t, Math.sin(t * Math.PI) * 0.12, Math.sin(a) * 1.55 * t, 0.5];
    }],
  ]);
}

/** Weilchain Nexus: linked blocks climbing in a spiral. */
function blockChain() {
  const r = random(4);
  const n = 9;
  const at = (i: number): Vec => {
    const a = i * 0.98;
    return [Math.cos(a) * 0.95, -1.25 + i * 0.32, Math.sin(a) * 0.95];
  };
  const edges: [Vec, Vec][] = [];
  const inner: [Vec, Vec][] = [];
  const links: [Vec, Vec][] = [];
  for (let i = 0; i < n; i++) {
    edges.push(...boxEdges(at(i), [0.52, 0.52, 0.52]));
    inner.push(...boxEdges(at(i), [0.24, 0.24, 0.24]));
    if (i) links.push([at(i - 1), at(i)]);
  }
  return compose([
    [6, segments(edges, r, 0.85)],
    [2, segments(inner, r, 1.2)],
    [1.2, segments(links, r, 1.5, 0.02)],
    [1.2, () => {
      const c = at(Math.floor(r() * n));
      return [c[0] + (r() - 0.5) * 0.5, c[1] + (r() - 0.5) * 0.5, c[2] + (r() - 0.5) * 0.5, 0.22];
    }],
  ]);
}

/** Heart monitor: a beating heart with its ECG running through. */
function heart() {
  const r = random(5);
  const inside = (x: number, y: number, z: number) => {
    const a = x * x + 2.25 * z * z + y * y - 1;
    return a * a * a - x * x * y * y * y - 0.1125 * z * z * y * y * y;
  };
  const ecg = (t: number) => {
    const beat = ((t * 2.5) % 1 + 1) % 1;
    const bump = (c: number, w: number, h: number) => h * Math.exp(-(((beat - c) / w) ** 2));
    return bump(0.2, 0.05, 0.12) - bump(0.36, 0.018, 0.16) + bump(0.41, 0.02, 0.95) - bump(0.46, 0.02, 0.28) + bump(0.68, 0.06, 0.2);
  };
  return compose([
    [6.5, () => {
      // Walk out from the centre until the surface is crossed.
      const u = r() * 2 - 1;
      const a = r() * TAU;
      const q = Math.sqrt(1 - u * u);
      const d: Vec = [Math.cos(a) * q, u, Math.sin(a) * q];
      let lo = 0;
      let hi = 1.6;
      for (let k = 0; k < 18; k++) {
        const m = (lo + hi) / 2;
        if (inside(d[0] * m, d[1] * m, d[2] * m) < 0) lo = m;
        else hi = m;
      }
      const s = 1.02;
      return [d[0] * lo * s, d[1] * lo * s, d[2] * lo * s, 0.36 + r() * 0.3];
    }],
    [2.4, () => {
      const t = r() * 2 - 1;
      return [t * 1.9, ecg(t) * 0.8 - 0.1 + (r() - 0.5) * 0.02, 0.78, 1.7];
    }],
  ]);
}

/** AuditOS: a stack of ledgers, checked line by line. */
function ledger() {
  const r = random(6);
  const sheets = 6;
  const W = 1.9;
  const D = 1.35;
  return compose([
    [6, () => {
      const k = Math.floor(r() * sheets);
      const y = -1.0 + k * 0.32;
      const row = Math.floor(r() * 9);
      const length = 0.45 + 0.5 * Math.abs(Math.sin(row * 12.9 + k * 4.1));
      const start = r() < 0.72;
      const x = start ? -W / 2 + 0.15 + r() * length : W / 2 - 0.5 + r() * 0.32;
      return [x + k * 0.03, y, -D / 2 + 0.16 + row * 0.128, 0.35 + k * 0.09];
    }],
    [3, (i) => {
      const k = i % sheets;
      const y = -1.0 + k * 0.32;
      const t = r() * 2 - 1;
      const s = r() < 0.5 ? -1 : 1;
      const [x, z] = r() < 0.58 ? [(t * W) / 2, (s * D) / 2] : [(s * W) / 2, (t * D) / 2];
      return [x + k * 0.03, y, z, 0.9];
    }],
    [2.2, segments([[[-0.5, 1.15, 0], [-0.14, 0.82, 0]], [[-0.14, 0.82, 0], [0.62, 1.62, 0]]], r, 1.6, 0.035)],
  ]);
}

/** ICSB: the club's shield, with a keyhole. */
function shield() {
  const r = random(7);
  const half = (y: number) => (y > 0.1 ? 1.08 - Math.max(0, y - 0.95) * 0.9 : 1.08 * Math.sqrt(Math.max(0, 1 - ((0.1 - y) / 1.5) ** 1.7)));
  const z = (x: number, y: number) => 0.42 * (1 - (x / 1.15) ** 2) * (1 - (y / 1.7) ** 2);
  return compose([
    [1.2, () => {
      // The tip is nearly flat, so walk it by width instead of height.
      const x = (r() * 2 - 1) * 1.02;
      const y = 0.1 - 1.5 * (1 - (x / 1.08) ** 2) ** (1 / 1.7);
      const k = r() < 0.6 ? 1 : 0.84;
      return [x * k, y * (k < 1 ? 0.88 : 1), z(x * k, y) + 0.02, 1.0];
    }],
    [1.6, () => {
      const y = -0.6 + r() * 1.77;
      const s = r() < 0.5 ? -1 : 1;
      const k = r() < 0.6 ? 1 : 0.84;
      return [half(y) * s * k, y * (k < 1 ? 0.88 : 1), z(half(y) * k, y) + 0.02, 1.1];
    }],
    [0.6, () => {
      const x = (r() * 2 - 1) * 0.9;
      return [x, 1.17 + Math.cos((x / 0.9) * Math.PI * 0.5) * 0.12, z(x, 1.17), 1.1];
    }],
    [4.4, () => {
      let y = -1.3 + r() * 2.4;
      let x = (r() * 2 - 1) * half(y) * 0.82;
      // Circuit tracks run across the face.
      if (r() < 0.75) {
        if (r() < 0.5) y = Math.round(y / 0.16) * 0.16;
        else x = Math.round(x / 0.2) * 0.2;
      }
      const hole = Math.hypot(x, y - 0.18) < 0.42;
      return [x, y, z(x, y), hole ? 0.05 : 0.34];
    }],
    [1.8, () => {
      const a = r() * TAU;
      if (r() < 0.6) return [Math.cos(a) * 0.23, 0.26 + Math.sin(a) * 0.23, 0.5, 1.7];
      const t = r();
      const s = r() < 0.5 ? -1 : 1;
      return [s * lerp(0.1, 0.2, t), lerp(0.05, -0.42, t), 0.48, 1.7];
    }],
  ]);
}

/** Any project added later in the admin panel gets this one. */
function knot(seed: number) {
  const r = random(40 + seed);
  const p = 2 + (seed % 2);
  const q = 3 + (seed % 3);
  return compose([
    [1, () => {
      const t = r() * TAU;
      const d = 0.95 + 0.38 * Math.cos(q * t);
      const a = r() * TAU;
      const w = 0.14;
      return [d * Math.cos(p * t) + Math.cos(a) * w, 0.6 * Math.sin(q * t) + Math.sin(a) * w, d * Math.sin(p * t) + Math.cos(a) * w * 0.6, 0.4 + r() * 0.5];
    }],
  ]);
}

/** An ESP32 dev board: shield can, antenna trace, header pins. */
function board() {
  const r = random(8);
  const W = 1.5;
  const H = 2.7;
  const T = 0.09;
  const outline = boxEdges([0, 0, 0], [W, H, T]);
  const can = boxEdges([0, 0.42, 0.12], [1.0, 1.05, 0.16]);
  const chip = boxEdges([0.12, -0.66, 0.09], [0.34, 0.34, 0.08]);
  const usb = boxEdges([0, -1.3, 0.12], [0.46, 0.3, 0.18]);
  const pins: [Vec, Vec][] = [];
  for (let i = 0; i < 19; i++) {
    const y = -1.22 + i * 0.128;
    for (const s of [-1, 1]) pins.push([[s * 0.68, y, -0.26], [s * 0.68, y, 0.1]]);
  }
  const antenna: [Vec, Vec][] = [];
  for (let i = 0; i < 6; i++) {
    const x = -0.42 + i * 0.15;
    antenna.push([[x, 1.05, 0.06], [x, 1.26, 0.06]]);
    antenna.push([[x, i % 2 ? 1.05 : 1.26, 0.06], [x + 0.15, i % 2 ? 1.05 : 1.26, 0.06]]);
  }
  const tracks: [Vec, Vec][] = [];
  for (let i = 0; i < 16; i++) {
    const y = -1.1 + i * 0.075;
    const s = i % 2 ? 1 : -1;
    const x = s * (0.24 + r() * 0.12);
    tracks.push([[s * 0.66, y, 0.055], [x, y, 0.055]], [[x, y, 0.055], [x - s * 0.08, y + 0.12, 0.055]]);
  }
  return compose([
    [2, segments(outline, r, 0.9)],
    [1.6, segments(can, r, 1.1)],
    [0.7, segments(chip, r, 1.2)],
    [0.7, segments(usb, r, 1.0)],
    [2, segments(pins, r, 1.0)],
    [1, segments(antenna, r, 1.8)],
    [1.4, segments(tracks, r, 0.6)],
    [1.2, () => [(r() - 0.5) * 0.96, 0.42 + (r() - 0.5), 0.2, 0.2]],
    [0.9, () => [(r() - 0.5) * W, (r() - 0.5) * H, 0.045, 0.14]],
  ]);
}

/** The champion's cup. */
function cup() {
  const r = random(9);
  const profile: [number, number][] = [
    [0.62, -1.5], [0.62, -1.28], [0.46, -1.24], [0.2, -1.06], [0.13, -0.72], [0.2, -0.5], [0.52, -0.3], [0.82, 0.05], [0.96, 0.55], [1.0, 1.15], [1.06, 1.22],
  ];
  const at = (t: number): [number, number] => {
    const x = t * (profile.length - 1);
    const i = Math.min(profile.length - 2, Math.floor(x));
    return [lerp(profile[i][0], profile[i + 1][0], x - i), lerp(profile[i][1], profile[i + 1][1], x - i)];
  };
  return compose([
    [7, () => {
      const [d, y] = at(Math.sqrt(r()));
      const flute = r() < 0.55;
      const a = flute ? (Math.floor(r() * 36) / 36) * TAU : r() * TAU;
      return [Math.cos(a) * d, y, Math.sin(a) * d, flute ? 0.6 : 0.32];
    }],
    [1.5, () => {
      const [d, y] = [[1.06, 1.22], [0.62, -1.5], [0.62, -1.28], [0.96, 0.55]][Math.floor(r() * 4)];
      const a = r() * TAU;
      return [Math.cos(a) * d, y, Math.sin(a) * d, 1.2];
    }],
    [1.8, () => {
      const s = r() < 0.5 ? -1 : 1;
      const a = -Math.PI / 2 + r() * Math.PI;
      const b = r() * TAU;
      return [s * (0.86 + Math.cos(a) * 0.62 + Math.cos(b) * 0.05), 0.5 + Math.sin(a) * 0.5 + Math.sin(b) * 0.05, Math.sin(b) * 0.05, 0.9];
    }],
    [0.8, () => {
      const p = Math.floor(r() * 10);
      const t = r();
      const corner = (k: number): Vec => {
        const a = Math.PI / 2 + (k / 10) * TAU;
        const d = k % 2 ? 0.13 : 0.32;
        return [Math.cos(a) * d, 0.45 + Math.sin(a) * d, 0.99];
      };
      const a = corner(p);
      const b = corner(p + 1);
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), 0.99, 2.0];
    }],
  ]);
}

/** 320 people in raked rows, for the students who came to the workshops. */
function audience() {
  const r = random(10);
  const cols = 20;
  const rows = 16;
  const people = Array.from({ length: cols * rows }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const aisle = col >= cols / 2 ? 0.55 : -0.55;
    return {
      x: (col - (cols - 1) / 2) * 0.6 + aisle + (r() - 0.5) * 0.1,
      y: 0.75 + row * 0.3 + r() * 0.1,
      z: -row * 0.92 + (r() - 0.5) * 0.12,
      lit: 0.75 + r() * 0.8,
    };
  });
  return compose([
    [1, (i) => {
      const p = people[i % people.length];
      const a = r() * TAU;
      if (r() < 0.42) {
        const d = Math.sqrt(r()) * 0.075;
        return [p.x + Math.cos(a) * d, p.y + 0.24 + Math.sin(a) * d * 1.2, p.z, p.lit * 1.3];
      }
      const t = r() * Math.PI;
      const d = Math.sqrt(r());
      return [p.x + Math.cos(t) * 0.165 * d, p.y - 0.08 + Math.sin(t) * 0.2 * d, p.z, p.lit * 0.8];
    }],
  ]);
}

/** Tags a point with its place (0-1) along a path that light runs around. */
const along = (bright: number, place: number) => bright + 10 * (1 + Math.floor((((place % 1) + 1) % 1) * 63.99));

/** DevOps: every push runs round the loop, then down to the server. */
function pipeline() {
  const r = random(41);
  const at = (t: number): Vec => {
    const s = Math.sin(t);
    const c = Math.cos(t);
    const d = 1 + s * s;
    return [(1.62 * c) / d, 0.5 + (2.1 * s * c) / d, 0.2 * s];
  };
  const slabs = [0, 1, 2].map((i): [Vec, Vec] => [[0, -1.32 + i * 0.32, 0], [1.25, 0.24, 0.7]]);
  return compose([
    [7, () => {
      const t = r() * TAU;
      const [x, y, z] = at(t);
      const [u, v] = at(t + 0.01);
      const l = Math.hypot(u - x, v - y) || 1;
      const a = Math.floor(r() * 9) / 9 * TAU;
      const R = 0.115;
      const n = Math.cos(a) * R;
      return [x - ((v - y) / l) * n, y + ((u - x) / l) * n, z + Math.sin(a) * R, along(0.62, t / TAU)];
    }],
    [2, (i) => {
      const t = ((i % 8) / 8) * TAU + TAU / 16;
      const [x, y, z] = at(t);
      const u = r() * 2 - 1;
      const b = r() * TAU;
      const q = Math.sqrt(1 - u * u) * 0.2;
      return [x + Math.cos(b) * q, y + u * 0.2, z + Math.sin(b) * q, along(1.0, t / TAU)];
    }],
    [2.6, segments(slabs.flatMap(([c, s]) => boxEdges(c, s)), r, 0.85)],
    [0.5, (i) => {
      const slab = i % 3;
      const lamp = Math.floor(r() * 5);
      return [-0.48 + lamp * 0.12 + (r() - 0.5) * 0.03, -1.32 + slab * 0.32 + (r() - 0.5) * 0.03, 0.36, along(1.5, lamp / 5 + slab / 3)];
    }],
    [0.7, () => {
      const t = r();
      return [(r() - 0.5) * 0.03, lerp(0.42, -0.54, t), (r() - 0.5) * 0.03, along(1.1, t)];
    }],
  ]);
}

/** Multi-agent evaluation: three analysts report to one that writes the verdict. */
function agents() {
  const r = random(42);
  const core: Vec = [0, 0.35, 0];
  const analysts = [0, 1, 2].map((k): Vec => [Math.cos((k / 3) * TAU + 0.5) * 1.35, 0.85, Math.sin((k / 3) * TAU + 0.5) * 1.35]);
  const page: Vec[] = [[-0.5, -0.75, 0], [0.5, -0.75, 0], [0.5, -1.6, 0.35], [-0.5, -1.6, 0.35]];
  const on = (u: number, v: number): Vec => [-0.5 + u, lerp(-0.75, -1.6, v), lerp(0, 0.35, v)];
  const lines = [0.16, 0.3, 0.44, 0.58, 0.72].map((v, i): [Vec, Vec] => [on(0.12, v), on([0.6, 0.88, 0.8, 0.88, 0.5][i], v)]);
  const ball = (c: Vec, size: number, bands: number): [number, number, number] => {
    const a = r() * TAU;
    const p = r() < 0.6 ? (Math.floor(r() * bands) + 0.5) / bands * Math.PI : r() * Math.PI;
    return [c[0] + Math.sin(p) * Math.cos(a) * size, c[1] + Math.cos(p) * size, c[2] + Math.sin(p) * Math.sin(a) * size];
  };
  return compose([
    [3.4, () => [...ball(core, 0.46, 9), 0.6]],
    [3, (i) => [...ball(analysts[i % 3], 0.24, 6), 0.7]],
    [1.8, (i) => {
      const c = analysts[i % 3];
      const a = r() * TAU;
      return [c[0] + Math.cos(a) * 0.4, c[1] + Math.sin(a) * 0.14, c[2] + Math.sin(a) * 0.38, along(0.7, a / TAU)];
    }],
    [2.6, (i) => {
      const c = analysts[i % 3];
      const t = r();
      const lift = Math.sin(t * Math.PI) * (0.35 + Math.floor(r() * 3) * 0.12);
      return [lerp(c[0], core[0], t), lerp(c[1], core[1], t) + lift, lerp(c[2], core[2], t), along(0.75, t + (i % 3) / 3)];
    }],
    [0.6, () => {
      const t = r();
      return [(r() - 0.5) * 0.04, lerp(-0.1, -0.76, t), (r() - 0.5) * 0.04, along(1, t)];
    }],
    [1.3, segments(page.map((p, i): [Vec, Vec] => [p, page[(i + 1) % 4]]), r, 1)],
    [1.1, segments(lines, r, 0.9)],
  ]);
}

/** Research: a flask on the boil, ideas rising out of it. */
function flask() {
  const r = random(43);
  const outline = (y: number) => {
    if (y > 0.55) return 0.25;
    if (y > -1.25) return lerp(0.25, 1.08, ((0.55 - y) / 1.8) ** 1.1);
    return 1.08 - ((-1.25 - y) / 0.2) ** 2 * 0.18;
  };
  const ring = (y: number, size: number, bright: number): [number, number, number, number] => {
    const a = r() * TAU;
    return [Math.cos(a) * size, y + (r() - 0.5) * 0.012, Math.sin(a) * size, bright];
  };
  const bubbles = Array.from({ length: 34 }, () => {
    const t = r();
    const y = lerp(-1.25, 1.75, t);
    const room = y > 1.3 ? 0.35 : outline(y) * 0.75;
    const a = r() * TAU;
    const d = Math.sqrt(r()) * room;
    return { x: Math.cos(a) * d, y, z: Math.sin(a) * d, size: 0.035 + r() * 0.075, t };
  });
  return compose([
    [3.4, () => {
      const y = lerp(-1.45, 1.3, r());
      const a = (Math.floor(r() * 18) / 18) * TAU;
      const d = outline(y);
      return [Math.cos(a) * d, y, Math.sin(a) * d, 0.42];
    }],
    [0.9, () => ring(1.32, 0.31, 1.2)],
    [0.9, () => ring(-1.45, 0.9, 0.9)],
    [0.9, () => ring(-0.35, outline(-0.35), 1.2)],
    [1.2, () => {
      const y = [-0.65, -0.9, -1.15][Math.floor(r() * 3)];
      const a = r() * 0.5 + 1.2;
      return [Math.cos(a) * outline(y), y, Math.sin(a) * outline(y), 1.1];
    }],
    [3, () => {
      const y = lerp(-1.42, -0.36, r());
      const a = r() * TAU;
      const d = Math.sqrt(r()) * outline(y) * 0.97;
      return [Math.cos(a) * d, y, Math.sin(a) * d, 0.3];
    }],
    [3.2, (i) => {
      const b = bubbles[i % bubbles.length];
      const u = r() * 2 - 1;
      const a = r() * TAU;
      const q = Math.sqrt(1 - u * u) * b.size;
      return [b.x + Math.cos(a) * q, b.y + u * b.size, b.z + Math.sin(a) * q, along(0.95, b.t)];
    }],
  ]);
}

/** Web work: a page pulled apart into its layers, loading as you watch. */
function browser() {
  const r = random(44);
  const rect = (x: number, y: number, w: number, h: number, z: number): [Vec, Vec][] => {
    const p: Vec[] = [[x, y, z], [x + w, y, z], [x + w, y - h, z], [x, y - h, z]];
    return p.map((a, i): [Vec, Vec] => [a, p[(i + 1) % 4]]);
  };
  const fill = (x: number, y: number, w: number, h: number, z: number, bright: number): Sampler => () =>
    [x + r() * w, y - r() * h, z, bright];
  const bars: [number, number, number][] = [[-1.2, 0.55, 1.15], [-1.2, 0.36, 0.95], [-1.2, 0.1, 0.7], [-1.2, -0.02, 0.8]];
  const code: [Vec, Vec][] = [
    [[-0.42, 0.24, 0.95], [-0.72, 0, 0.95]], [[-0.72, 0, 0.95], [-0.42, -0.24, 0.95]],
    [[0.42, 0.24, 0.95], [0.72, 0, 0.95]], [[0.72, 0, 0.95], [0.42, -0.24, 0.95]],
    [[0.14, 0.34, 0.95], [-0.14, -0.34, 0.95]],
  ];
  return compose([
    [2.4, segments([...rect(-1.5, 1.15, 3, 2.3, -0.15), [[-1.5, 0.9, -0.15], [1.5, 0.9, -0.15]]], r, 0.95)],
    [0.8, (i) => {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * 0.045;
      return [-1.36 + (i % 3) * 0.14 + Math.cos(a) * d, 1.025 + Math.sin(a) * d, -0.13, 1.1];
    }],
    [0.9, () => {
      const t = r();
      return [lerp(-1.5, 1.5, t), 0.85 + (r() - 0.5) * 0.03, -0.13, along(0.9, t)];
    }],
    [1.8, fill(-1.5, 0.9, 3, 2.05, -0.15, 0.13)],
    [1.8, () => {
      const [x, y, w] = bars[Math.floor(r() * bars.length)];
      return [x + r() * w, y + (r() - 0.5) * (y > 0.3 ? 0.09 : 0.04), 0.2, 0.7];
    }],
    [1, segments(rect(0.25, 0.65, 1.05, 0.8, 0.3), r, 0.9)],
    [0.8, fill(0.25, 0.65, 1.05, 0.8, 0.3, 0.3)],
    [1.7, segments([-1.25, -0.4, 0.45].flatMap((x) => rect(x, -0.35, 0.75, 0.6, 0.5)), r, 0.85)],
    [2.2, segments(code, r, 1.25, 0.026)],
  ]);
}

/** Loose light hanging in the air of a hall. */
function drift(seed: number, size: Vec, bright: number, offset: Vec = [0, 0, 0]) {
  const r = random(seed);
  return compose([
    [1, () => [
      offset[0] + (r() - 0.5) * size[0],
      offset[1] + (r() - 0.5) * size[1],
      offset[2] + (r() - 0.5) * size[2],
      bright * r() ** 7 * 2.4,
    ]],
  ]);
}

/** Lights of boats and stars out over the water. */
function harbour() {
  const r = random(12);
  return compose([
    [1, () => {
      const x = (r() - 0.5) * 120;
      const y = 0.4 + r() ** 1.6 * 34;
      return [x, y, -r() * 70, 0.25 + r() ** 5 * 3.5];
    }],
  ]);
}

export function shapeFor(stop: Stop, index: number): Float32Array {
  switch (stop.kind) {
    case "hero":
      return drift(20, [15, 6, 26], 0.55, [0, 1, 4]);
    case "skills":
      return board();
    case "champion":
      return cup();
    case "wins":
    case "gallery":
      return drift(21 + index, [14, 7, 18], 0.3);
    case "teaching":
      return audience();
    case "records":
      return drift(22, [14, 7, 16], 0.35);
    case "contact":
      return harbour();
    case "about":
      return drift(23, [9, 5, 9], 0.5);
    case "experience":
    case "project":
      switch (stop.slug) {
        case "pipeline":
          return pipeline();
        case "agents":
          return agents();
        case "flask":
          return flask();
        case "browser":
          return browser();
        case "orion":
          return reservoir();
        case "neuromesh":
          return sensorMesh();
        case "truehire":
          return voiceRing();
        case "weilchain-nexus":
          return blockChain();
        case "heart-health-monitor":
          return heart();
        case "auditos":
          return ledger();
        case "icsb-website":
          return shield();
        default:
          return knot(index);
      }
  }
}
