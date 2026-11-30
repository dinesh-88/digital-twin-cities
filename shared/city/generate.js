import { rng } from '../rng.js';

const N = 14; // lattice nodes per side
const S = 40; // block spacing, world units ≈ metres
const HALF = ((N - 1) * S) / 2;
const EXTENT = 2 * HALF + 240;
const TERRAIN_RES = 80;

const noise = (x, z, k) =>
  Math.sin(x * 0.011 + k) * Math.cos(z * 0.013 - k) + 0.5 * Math.sin((x + z) * 0.023 + k * 2);
const riverX = (z) => Math.sin(z * 0.006) * 60;
const riverSide = (p) => Math.sign(p.x - riverX(p.z));
const lattice = (i, j) => [i * S - HALF, j * S - HALF];

const ARCHETYPES = {
  grid: { place: lattice, drop: 0.02, height: () => 0 },
  radial: {
    wrap: true,
    place: (i, j) => {
      const r = 20 + i * S * 0.55;
      const a = (j / N) * Math.PI * 2;
      return [r * Math.cos(a), r * Math.sin(a)];
    },
    drop: 0.04,
    height: (x, z, k) => noise(x, z, k) * 2,
  },
  organic: { place: lattice, jitter: 0.3, drop: 0.18, height: (x, z, k) => noise(x, z, k) * 10 },
  river: {
    place: lattice,
    jitter: 0.1,
    drop: 0.05,
    seaLevel: -1,
    height: (x, z) => Math.min(0, (Math.abs(x - riverX(z)) - 30) * 0.25),
    // push nodes out of the channel so every crossing edge joins lattice neighbours
    adjust: (x, z) => {
      const dx = x - riverX(z);
      return Math.abs(dx) < 25 ? [riverX(z) + (dx < 0 ? -25 : 25), z] : [x, z];
    },
    keepEdge: (a, b, j) => riverSide(a) === riverSide(b) || j % 4 === 0, // bridges
  },
  coastal: {
    place: lattice,
    jitter: 0.08,
    drop: 0.06,
    seaLevel: 0,
    height: (x, z, k) => ((x + HALF) / (2 * HALF)) * 28 - 7 + noise(x, z, k) * 3,
    mask: (x, z, h) => h > 0.8,
  },
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function generateCity({ seed, archetype }) {
  const A = ARCHETYPES[archetype];
  if (!A) throw new Error(`unknown archetype: ${archetype}`);
  const r = rng(seed);
  const k = r() * 10;
  const height = (x, z) => A.height(x, z, k);
  const sea = A.seaLevel ?? -Infinity;
  const key = (i, j) => i * N + j;

  // 1. lattice nodes
  const grid = new Map();
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let [x, z] = A.place(i, j);
      if (A.jitter) {
        x += (r() - 0.5) * 2 * A.jitter * S;
        z += (r() - 0.5) * 2 * A.jitter * S;
      }
      if (A.adjust) [x, z] = A.adjust(x, z);
      if (A.mask && !A.mask(x, z, height(x, z))) continue;
      grid.set(key(i, j), { x, z });
    }
  }

  // 2. lattice edges; every 4th row/column is a 2-lane main road
  const raw = [];
  const link = (p, q, j, lanes) => {
    const a = grid.get(p);
    const b = grid.get(q);
    if (!a || !b || r() < A.drop) return;
    if (A.keepEdge && !A.keepEdge(a, b, j)) return;
    raw.push([p, q, lanes]);
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i < N - 1) link(key(i, j), key(i + 1, j), j, j % 4 === 0 ? 2 : 1);
      if (j < N - 1 || A.wrap) link(key(i, j), key(i, (j + 1) % N), j, i % 4 === 0 ? 2 : 1);
    }
  }

  // 3. keep the largest connected component so every node is reachable
  const adj = new Map([...grid.keys()].map((g) => [g, []]));
  for (const [p, q] of raw) adj.get(p).push(q), adj.get(q).push(p);
  let comp = new Set();
  const seen = new Set();
  for (const start of grid.keys()) {
    if (seen.has(start)) continue;
    const c = new Set([start]);
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      for (const n of adj.get(stack.pop())) {
        if (!seen.has(n)) seen.add(n), c.add(n), stack.push(n);
      }
    }
    if (c.size > comp.size) comp = c;
  }

  // 4. compact ids
  const id = new Map();
  const nodes = [];
  for (const [g, p] of grid) {
    if (!comp.has(g)) continue;
    id.set(g, nodes.length);
    nodes.push({ x: p.x, y: height(p.x, p.z), z: p.z });
  }
  const edges = raw
    .filter(([p, q]) => comp.has(p) && comp.has(q))
    .map(([p, q, lanes]) => ({ a: id.get(p), b: id.get(q), lanes }));

  // 5. buildings: 2x2 lots per lattice cell whose four corners survived
  const buildings = [];
  const trees = [];
  const addTree = (x, z) => {
    const y = height(x, z);
    if (y > sea + 0.5) trees.push({ x, y, z, s: 0.7 + r() * 0.8 });
  };
  for (let i = 0; i < N - 1; i++) {
    for (let j = 0; j < (A.wrap ? N : N - 1); j++) {
      const cs = [key(i, j), key(i + 1, j), key(i + 1, (j + 1) % N), key(i, (j + 1) % N)];
      if (!cs.every((c) => id.has(c))) continue;
      const [c00, c10, c11, c01] = cs.map((c) => nodes[id.get(c)]);
      const lu = dist(c00, c10);
      const lv = dist(c00, c01);
      const rot = Math.atan2(c10.z - c00.z, c10.x - c00.x);
      for (const u of [0.3, 0.7]) {
        for (const v of [0.3, 0.7]) {
          const park = r() < 0.1;
          const x = (1 - u) * (1 - v) * c00.x + u * (1 - v) * c10.x + u * v * c11.x + (1 - u) * v * c01.x;
          const z = (1 - u) * (1 - v) * c00.z + u * (1 - v) * c10.z + u * v * c11.z + (1 - u) * v * c01.z;
          if (park) {
            for (let t = 0; t < 5; t++) addTree(x + (r() - 0.5) * lu * 0.35, z + (r() - 0.5) * lv * 0.35);
            continue;
          }
          const y = height(x, z);
          if (y < sea + 0.5) continue;
          const dc = Math.min(1, Math.hypot(x, z) / (HALF * 1.2));
          const roll = r();
          const type = roll < 0.08 ? 'industrial' : dc < 0.35 ? 'commercial' : 'residential';
          const h =
            type === 'commercial' ? 25 + r() * 70 * (1 - dc) : type === 'industrial' ? 8 + r() * 6 : 6 + r() * 12;
          const s = type === 'industrial' ? 0.4 : 0.3;
          buildings.push({ x, y, z, w: lu * s, d: lv * s, h, rot, type });
        }
      }
    }
  }

  // countryside trees outside the street lattice
  for (let t = 0; t < 900; t++) {
    const x = (r() - 0.5) * EXTENT;
    const z = (r() - 0.5) * EXTENT;
    if (Math.hypot(x, z) > HALF * (A.wrap ? 1.25 : 1.45)) addTree(x, z);
  }

  // 6. services, then substations spread by farthest-point sampling
  const free = () => buildings.filter((b) => b.type === 'residential' || b.type === 'commercial');
  for (const type of ['fire', 'fire', 'police', 'hospital']) {
    const pool = free();
    Object.assign(pool[Math.floor(r() * pool.length)], { type, h: 12 });
  }
  const subs = [];
  {
    const pool = free();
    subs.push(pool[Math.floor(r() * pool.length)]);
    while (subs.length < 5) {
      let best = null;
      let bestD = -1;
      for (const b of pool) {
        const d = Math.min(...subs.map((s) => dist(s, b)));
        if (d > bestD) (bestD = d), (best = b);
      }
      subs.push(best);
    }
  }
  for (const b of subs) Object.assign(b, { type: 'substation', h: 5 });
  const substations = subs.map((b, i) => ({ id: i, x: b.x, y: b.y, z: b.z }));
  for (const b of buildings) {
    let best = 0;
    for (const s of substations) if (dist(s, b) < dist(substations[best], b)) best = s.id;
    b.substation = best;
  }
  const plant = { x: HALF + 80, y: height(HALF + 80, -HALF), z: -HALF };

  // 7. traffic lights at junctions, cameras on a few of them
  const degree = nodes.map(() => 0);
  for (const e of edges) degree[e.a]++, degree[e.b]++;
  const lights = [];
  degree.forEach((d, n) => d >= 3 && lights.push({ node: n, offset: r() * 30 }));
  const cameras = [...lights]
    .sort(() => r() - 0.5)
    .slice(0, 8)
    .map(({ node }) => ({ node, x: nodes[node].x + 6, y: nodes[node].y + 20, z: nodes[node].z + 6 }));

  // 8. terrain samples, row-major from -z to +z (matches a rotated PlaneGeometry)
  const heights = new Float32Array(TERRAIN_RES * TERRAIN_RES);
  for (let row = 0; row < TERRAIN_RES; row++) {
    for (let col = 0; col < TERRAIN_RES; col++) {
      const t = EXTENT / (TERRAIN_RES - 1);
      heights[row * TERRAIN_RES + col] = height(-EXTENT / 2 + col * t, -EXTENT / 2 + row * t);
    }
  }

  return {
    archetype,
    seed,
    extent: EXTENT,
    seaLevel: A.seaLevel ?? null,
    terrain: { res: TERRAIN_RES, heights },
    nodes,
    edges,
    buildings,
    power: { plant, substations },
    lights,
    cameras,
    trees,
  };
}
