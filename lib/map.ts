import * as THREE from 'three';
import { PROJECTS } from './content';

// AmirChi Island layout, all in world metres on the ground plane (x, z). Shared by the 3D scene and the minimap.
export type V2 = [number, number];

// coastline radius at angle a (around the origin)
export const islandR = (a: number) => 100 + 9 * Math.sin(3 * a + 1) + 5 * Math.sin(5 * a + 2) + 3 * Math.sin(9 * a);
export const COAST: V2[] = Array.from({ length: 180 }, (_, i) => {
  const a = (i / 180) * Math.PI * 2, r = islandR(a);
  return [Math.sin(a) * r, Math.cos(a) * r];
});
export const insideIsland = (x: number, z: number, margin = 0) => Math.hypot(x, z) < islandR(Math.atan2(x, z)) - margin;

const curve = (pts: V2[], closed: boolean, n: number): V2[] =>
  new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal')
    .getSpacedPoints(n).slice(0, closed ? -1 : undefined).map((v) => [v.x, v.z]);

// one winding loop road from the start plaza through every zone and back
export const ROAD_W = 7;
export const ROAD = curve([[0, 8], [0, -14], [8, -32], [26, -44], [46, -34], [56, -14], [62, 8], [56, 30], [40, 48], [18, 60], [-6, 64],
  [-28, 54], [-48, 36], [-62, 12], [-60, -14], [-46, -38], [-24, -34], [-10, -14]], true, 700);

// a river across the north of the island (the road bridges it twice) and a few ponds
export const RIVER_W = 9;
export const RIVER = curve([[-128, 46], [-96, 32], [-72, 38], [-52, 28], [-34, 44], [-12, 36], [6, 44], [24, 30], [44, 36], [62, 26], [84, 40], [104, 30], [128, 36]], false, 500);
export const LAKES: [number, number, number][] = [[-30, -5, 9], [30, -10, 8], [0, -62, 10]];

export const distTo = (pts: V2[], x: number, z: number) => {
  let d = Infinity;
  for (const [px, pz] of pts) d = Math.min(d, (px - x) ** 2 + (pz - z) ** 2);
  return Math.sqrt(d);
};
export const nearest = (pts: V2[], x: number, z: number) => pts.reduce((b, p) => ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (b[0] - x) ** 2 + (b[1] - z) ** 2 ? p : b));

export const START: V2 = [0, 6];

// where each project's zone (booth + themed props) stands; the trigger pad is the closest road point
const BOOTHS: Record<string, V2> = {
  radar: [24, -58], plate: [70, -18], smarthome: [76, 12], kiosk: [20, 75], dungeon: [-34, 68],
};
export const LIGHTHOUSE: V2 = [-58, -52]; // landmark on the south-west hill
export const ZONES = PROJECTS.map((p) => {
  const [x, z] = BOOTHS[p.id];
  // trigger pad: the closest road point whose whole ring stays off the bridge decks
  const dry = ROAD.filter(([rx, rz]) => RIVER.every(([qx, qz]) => Math.hypot(rx - qx, rz - qz) > RIVER_W * 1.35 + 7));
  const pad = nearest(dry, x, z);
  return { id: p.id, x, z, pad, yaw: Math.atan2(pad[0] - x, pad[1] - z), padDist: Math.hypot(pad[0] - x, pad[1] - z) };
});

export const RAMPS: [number, number, number][] = [[-14, -50, 0.6], [34, 20, 2.2], [-40, 18, -0.8]]; // x, z, yaw

// ---- terrain ------------------------------------------------------------------------------------
// Height field over a SIZE×SIZE square, sampled on a GRID×GRID quad grid. Water level is y = 0.
// Rolling land with bumpy hills away from the road, a carved river channel and lake beds, a beach sloping into the sea.
export const SIZE = 280, GRID = 256, CELL = SIZE / GRID;
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x: number, z: number) => {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const fbm = (x: number, z: number) => vnoise(x, z) * 0.5 + vnoise(x * 2.03 + 17, z * 2.03) * 0.25 + vnoise(x * 4.1, z * 4.1 + 31) * 0.125;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// the road's own height: only the slow rolling component, so it never gets steep
export const roadH = (x: number, z: number) => 0.7 + fbm(x / 70, z / 70) * 3;

// distance fields to the road and river, stamped onto the grid (cheap lookups for terrain, grass, trees)
const N1 = GRID + 1;
const idx = (x: number, z: number) => [(x + SIZE / 2) / CELL, (z + SIZE / 2) / CELL] as const;
function stamp(pts: V2[], reach: number) {
  const f = new Float32Array(N1 * N1).fill(reach);
  const r = Math.ceil(reach / CELL);
  for (const [px, pz] of pts) {
    const [gx, gz] = idx(px, pz);
    for (let j = Math.max(0, Math.floor(gz) - r); j <= Math.min(GRID, Math.ceil(gz) + r); j++)
      for (let i = Math.max(0, Math.floor(gx) - r); i <= Math.min(GRID, Math.ceil(gx) + r); i++) {
        const d = Math.hypot(i * CELL - SIZE / 2 - px, j * CELL - SIZE / 2 - pz), k = j * N1 + i;
        if (d < f[k]) f[k] = d;
      }
  }
  return f;
}
const ROAD_D = stamp(ROAD, 30), RIVER_D = stamp(RIVER, 30);
const sample = (f: Float32Array, x: number, z: number) => {
  const [gx, gz] = idx(x, z);
  const i = Math.min(GRID - 1, Math.max(0, Math.floor(gx))), j = Math.min(GRID - 1, Math.max(0, Math.floor(gz)));
  const u = Math.min(1, Math.max(0, gx - i)), v = Math.min(1, Math.max(0, gz - j)), k = j * N1 + i;
  return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + N1] * (1 - u) + f[k + N1 + 1] * u) * v;
};
export const roadDist = (x: number, z: number) => sample(ROAD_D, x, z);
export const riverDist = (x: number, z: number) => sample(RIVER_D, x, z);

// flat pads: start plaza and each zone sit level at their road height
const FLATS: [number, number, number][] = [[START[0], START[1] - 3, 16], ...ZONES.map((zn) => [zn.x, zn.z, 18] as [number, number, number])];
export const FLAT_H = FLATS.map(([x, z]) => roadH(x, z));

function heightRaw(x: number, z: number) {
  const dRoad = roadDist(x, z), dRiver = riverDist(x, z);
  const base = roadH(x, z);
  let open = smooth(ROAD_W / 2 + 1, ROAD_W / 2 + 14, dRoad);             // 0 on the road, 1 out in the wild
  let h = base;
  const nearBridge = smooth(RIVER_W * 1.4, RIVER_W * 1.4 + 10, dRiver); // pads fade out before a bridge, so the ground meets the deck
  FLATS.forEach(([fx, fz, r], i) => {
    const k = 1 - (1 - smooth(r, r + 10, Math.hypot(x - fx, z - fz))) * nearBridge;
    h = FLAT_H[i] + (h - FLAT_H[i]) * k; open *= k;
  });
  h += open * (Math.max(0, fbm(x / 24 + 5, z / 24 + 9) - 0.32) * 7 + (fbm(x / 6, z / 6) - 0.4) * 0.5);   // hills + small bumps
  // river: banks dip toward a channel ~1.4 m under the water line; it narrows and widens along its course
  const w = RIVER_W / 2 * (0.75 + fbm(x / 30, z / 30) * 0.6);
  h = Math.min(h, -1.4 + (h + 1.4) * smooth(w * 0.55, w + 5, dRiver));
  for (const [lx, lz, lr] of LAKES) h = Math.min(h, -1.2 + (h + 1.2) * smooth(lr * 0.6, lr + 4, Math.hypot(x - lx, z - lz)));
  // coast: land sinks under the sea past the beach
  const R = islandR(Math.atan2(x, z)), d = Math.hypot(x, z);
  return -3.5 + (h + 3.5) * smooth(R + 8, R - 10, d);
}

export const HEIGHTS = (() => {
  const H = new Float32Array(N1 * N1);
  for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) H[j * N1 + i] = heightRaw(i * CELL - SIZE / 2, j * CELL - SIZE / 2);
  return H;
})();
export const heightAt = (x: number, z: number) => sample(HEIGHTS, x, z);

const segDist = (x: number, z: number, [ax, az]: V2, [bx, bz]: V2) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
// beach corner: the widest gentle stretch of sand on the coast, away from zones, road and river
const BEACH_PICK = (() => {
  let best = { w: -1, a: 0, r: 80 };
  for (let a = 0; a < Math.PI * 2; a += 0.04) {
    const s = Math.sin(a), c = Math.cos(a);
    let r1 = 0, r2 = 0;
    for (let r = 60; r < 130 && !r2; r += 0.5) { const h = heightAt(s * r, c * r); if (!r1 && h < 1.6) r1 = r; if (r1 && h < 0.3) r2 = r; }
    const r = (r1 + r2) / 2, x = s * r, z = c * r;
    if (!r2 || roadDist(x, z) < 18 || riverDist(x, z) < 22 || ZONES.some((zn) => Math.hypot(x - zn.x, z - zn.z) < 30)) continue;
    // the dirt track (nearest road point → beach) must stay clear of every project zone
    const ex = x - s * 7, ez = z - c * 7, rp = nearest(ROAD, ex, ez);
    if (ZONES.some((zn) => segDist(zn.x, zn.z, rp, [ex, ez]) < 28)) continue;
    if (r2 - r1 > best.w) best = { w: r2 - r1, a, r };
  }
  return best;
})();
export const BEACH: V2 = [Math.sin(BEACH_PICK.a) * BEACH_PICK.r, Math.cos(BEACH_PICK.a) * BEACH_PICK.r];
export const BEACH_YAW = BEACH_PICK.a; // local +Z points out to sea: the loungers face the water

// dirt track from the closest road point to the back of the beach (a gentle curve)
export const BEACH_END: V2 = [BEACH[0] - Math.sin(BEACH_YAW) * 7, BEACH[1] - Math.cos(BEACH_YAW) * 7];
export const BEACH_PATH: V2[] = (() => {
  const [ex, ez] = BEACH_END, d = (p: V2) => Math.hypot(p[0] - ex, p[1] - ez);
  const [sx, sz] = ROAD.reduce((b, p) => (d(p) < d(b) ? p : b));
  const L = Math.hypot(ex - sx, ez - sz), cx = (sx + ex) / 2 + ((ez - sz) / L) * L * 0.18, cz = (sz + ez) / 2 - ((ex - sx) / L) * L * 0.18;
  const n = Math.max(8, Math.ceil(L / 1.2));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sz + 2 * u * t * cz + t * t * ez] as V2;
  });
})();
export const pathDist = (x: number, z: number) => {
  let m = Infinity;
  for (let i = 1; i < BEACH_PATH.length; i++) {
    const [ax, az] = BEACH_PATH[i - 1], [bx, bz] = BEACH_PATH[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return m;
};

// sunset ending: walk from the beach out to sea until the sand meets the water; the car stops just short of it
const SEA_DIR: V2 = [Math.sin(BEACH_YAW), Math.cos(BEACH_YAW)];
const LANE = 4; // the car's lane runs 4 m to the side of the loungers (beach-local +x)
const lane = (r: number): V2 => [BEACH[0] + SEA_DIR[0] * r + SEA_DIR[1] * LANE, BEACH[1] + SEA_DIR[1] * r - SEA_DIR[0] * LANE];
const EDGE = (() => { let r = -10; while (r < 30 && heightAt(...lane(r)) > 0.6) r += 0.25; return r; })(); // where the lane meets the surf
export const SUNSET_STOP = lane(EDGE - 4), SUNSET_RING = lane(EDGE - 14);
export { SEA_DIR };
