'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { BEACH, BEACH_PATH, BEACH_YAW, SEA_DIR, SUNSET_STOP, heightAt } from '@/lib/map';

// no palm on the sunset lane or between the cutscene camera (behind and beside the parked car) and the sea
const clearOfShot = (x: number, z: number) => {
  const dx = x - SUNSET_STOP[0], dz = z - SUNSET_STOP[1], along = dx * SEA_DIR[0] + dz * SEA_DIR[1], side = Math.abs(dx * SEA_DIR[1] - dz * SEA_DIR[0]);
  return !(along > -18 && along < 30 && side < 9);
};
import { windy } from './Nature';

// Palm beach at the end of a dirt track: a grove of curved palms and a wooden deck with loungers,
// an umbrella, a cooler, a surfboard rack and string lights.
const [BX, BZ] = BEACH;
const local = (x: number, z: number) => {
  const c = Math.cos(BEACH_YAW), s = Math.sin(BEACH_YAW);
  return [BX + x * c + z * s, BZ - x * s + z * c] as const;
};

// ── the camp: a level wooden deck on posts at the top of the beach bank, so nothing has to sit on the slope ──
const DW = 9, DD = 5.5, DX = -6; // deck size along the shore (x) and towards the sea (z), centre x (beach-local)
const DECK = (() => {
  const h = (x: number, z: number) => heightAt(...local(x, z));
  let cz = 1; // slide inland until the sea-side posts stand on dry ground
  while (Math.min(h(DX - DW / 2, cz + DD / 2), h(DX + DW / 2, cz + DD / 2)) < 0.5 && cz > -20) cz -= 0.5;
  let top = -Infinity;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) top = Math.max(top, h(DX - DW / 2 + (DW * i) / 4, cz - DD / 2 + (DD * j) / 3));
  return { cz, top: top + 0.35, h };
})();
const onDeck = (x: number, z: number) => Math.abs(x - DX) < DW / 2 + 1.5 && Math.abs(z - DECK.cz) < DD / 2 + 1.5;

// every part gets a flat vertex colour and is de-indexed, so all of them merge into one mesh
const paint = (g: THREE.BufferGeometry, hex: string) => {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex);
  n.deleteAttribute('uv');
  n.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  return n;
};

function palmGeo() {
  // trunk: 12 rings along a bending curve, alternating bark tones, slightly flared at each ring
  const trunk: THREE.BufferGeometry[] = [], top = new THREE.Vector3();
  for (let k = 0; k < 12; k++) {
    const t = k / 12, y = t * 6.4, bend = t * t * 2.1, r = 0.26 - t * 0.1;
    const seg = new THREE.CylinderGeometry(r * 0.92, r * 1.08, 0.56, 8).rotateZ(-t * 0.45).translate(bend, y + 0.28, 0);
    trunk.push(paint(seg, k % 2 ? '#8a6446' : '#a47a54'));
    top.set(bend + 0.15, y + 0.6, 0);
  }
  // fronds: an arching rib with leaflets on both sides, two greens
  const leaves: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + (k % 2) * 0.25, len = 3.6 + (k % 3) * 0.4, lift = k % 2 ? 0.9 : 0.4;
    const pos: number[] = [], N = 9;
    const rib = (v: number) => [0, lift * Math.sin(v * Math.PI * 0.8) - v * v * 2.2, v * len];
    for (let i = 0; i < N; i++) {
      const v0 = i / N, v1 = (i + 1) / N, w = 0.85 * Math.sin((v0 + 0.08) * Math.PI) + 0.1;
      const [x0, y0, z0] = rib(v0), [x1, y1, z1] = rib(v1);
      for (const s of [-1, 1]) pos.push(x0, y0, z0, x1, y1, z1, x0 + s * w, y0 - 0.35 * w, z0 + 0.45 * w * (1 + v0));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    leaves.push(paint(g.rotateY(a).translate(top.x, top.y, top.z), k % 3 ? '#4f9a3c' : '#6fb24a'));
  }
  // coconuts under the crown
  [0, 2.1, 4.2].forEach((a) => leaves.push(paint(new THREE.IcosahedronGeometry(0.2, 0).translate(top.x + Math.cos(a) * 0.25, top.y - 0.3, Math.sin(a) * 0.25), '#5b3a22')));
  return { trunk: mergeGeometries(trunk)!, crown: mergeGeometries(leaves)!, top };
}

function Palms() {
  const { trunkMesh, crownMesh, spots } = useMemo(() => {
    // candidates around the loungers; keep only the ones on dry sand (crowns lean out over the water)
    const spots = [[-9, -2, 0.3], [-6.5, 2, 2.2], [8, -3, 3.6], [11, 1, 5.0], [-14, 0, 1.2], [6, -11, 4.4], [-11, -10, 5.6], [15, -6, 2.8], [-3, 3, 0.9], [-18, -5, 3.1], [18, 0, 0.6], [12, -12, 2]].map(([x, z, r]) => {
      const [wx, wz] = local(x, z); return { lx: x, lz: z, x: wx, z: wz, y: heightAt(wx, wz) - 0.1, r: r + BEACH_YAW, s: 0.8 + ((Math.abs(x * 7 + z) % 4) * 0.08) };
    }).filter((p) => p.y > 0.35 && clearOfShot(p.x, p.z) && !onDeck(p.lx, p.lz));
    const { trunk, crown } = palmGeo(), o = new THREE.Object3D();
    const trunkMesh = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), spots.length);
    const crownMesh = new THREE.InstancedMesh(crown, windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }), 0.012, 4), spots.length);
    spots.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.r, 0); o.scale.setScalar(p.s); o.updateMatrix();
      trunkMesh.setMatrixAt(i, o.matrix); crownMesh.setMatrixAt(i, o.matrix);
    });
    trunkMesh.castShadow = crownMesh.castShadow = true;
    return { trunkMesh, crownMesh, spots };
  }, []);
  return (
    <>
      <primitive object={trunkMesh} /><primitive object={crownMesh} />
      <RigidBody type="fixed" colliders={false}>
        {spots.map((p, i) => <CylinderCollider key={i} args={[1.5, 0.28]} position={[p.x, p.y + 1.5, p.z]} />)}
      </RigidBody>
    </>
  );
}

// dirt track ribbon draped on the ground, with darker shoulders
function Track() {
  const [road, edge] = useMemo(() => [3.6, 5].map((w) => {
    const pos: number[] = [], idx: number[] = [], P = BEACH_PATH, n = P.length;
    P.forEach(([x, z], i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = (-(b[1] - a[1]) / l) * w / 2, nz = ((b[0] - a[0]) / l) * w / 2, lift = w > 4 ? 0.05 : 0.08;
      pos.push(x + nx, heightAt(x + nx, z + nz) + lift, z + nz, x - nx, heightAt(x - nx, z - nz) + lift, z - nz);
      if (i < n - 1) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }), []);
  return (
    <>
      <mesh geometry={edge} receiveShadow><meshStandardMaterial color="#9a7452" roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={road} receiveShadow><meshStandardMaterial color="#c9a172" roughness={1} side={THREE.DoubleSide} /></mesh>
    </>
  );
}

const B = ({ p, s, c, r }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: [number, number, number] }) => (
  <mesh position={p} rotation={r} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.8} /></mesh>
);

function Lounger({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0]}>
      {[-0.95, 0.95].flatMap((z) => [-0.4, 0.4].map((lx) => <B key={`${z}${lx}`} p={[lx, 0.18, z]} s={[0.06, 0.36, 0.06]} c="#f7efe2" />))}
      <B p={[0, 0.38, 0.35]} s={[0.85, 0.08, 1.5]} c="#f7efe2" />
      <B p={[0, 0.66, -0.68]} s={[0.85, 0.08, 0.9]} c="#f7efe2" r={[0.65, 0, 0]} />
      {[0, 1, 2, 3, 4].map((k) => <B key={k} p={[-0.32 + k * 0.16, 0.45, 0.35]} s={[0.16, 0.06, 1.45]} c={k % 2 ? '#fff' : '#ff7a3d'} />)}
      {[0, 1, 2, 3, 4].map((k) => <B key={`b${k}`} p={[-0.32 + k * 0.16, 0.71, -0.64]} s={[0.16, 0.06, 0.85]} c={k % 2 ? '#fff' : '#ff7a3d'} r={[0.65, 0, 0]} />)}
    </group>
  );
}

// deck: planks on beams, posts down to the ground, steps on the inland side, a low rope rail facing the sea,
// two loungers under an umbrella, a cooler, a surfboard in a rack and warm string lights for the sunset
function Deck({ y0 }: { y0: number }) {
  const { cz, top, h } = DECK, T = top - y0;
  const posts = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
      const x = DX - DW / 2 + 0.25 + ((DW - 0.5) * i) / 3, z = cz - DD / 2 + 0.25 + ((DD - 0.5) * j) / 2;
      out.push([x, z, h(x, z) - y0 - 0.4]); // sunk a little into the sand
    }
    return out;
  }, [cz, h, y0]);
  const steps = Math.max(0, Math.round((top - h(DX, cz - DD / 2 - 0.6)) / 0.28) - 1);
  const wood = '#b07a4a', dark = '#7a4e2c';
  return (
    <group>
      {posts.map(([x, z, g]) => <B key={`${x}${z}`} p={[x, (g + T - 0.12) / 2, z]} s={[0.22, T - 0.12 - g, 0.22]} c={dark} />)}
      {[-1, 0, 1].map((k) => <B key={k} p={[DX, T - 0.2, cz + k * (DD / 2 - 0.25)]} s={[DW, 0.16, 0.18]} c={dark} />)}
      {Array.from({ length: 13 }, (_, k) => <B key={k} p={[DX, T - 0.06, cz - DD / 2 + 0.21 + k * ((DD - 0.42) / 12)]} s={[DW, 0.1, 0.38]} c={k % 2 ? wood : '#bd8752'} />)}
      {/* steps down to the track */}
      {Array.from({ length: steps }, (_, k) => <B key={k} p={[DX + 2.6, T - 0.28 * (k + 1), cz - DD / 2 - 0.3 - k * 0.32]} s={[1.6, 0.1, 0.34]} c={wood} />)}
      {/* low rope rail on the sea side */}
      {[-4.2, -1.4, 1.4, 4.2].map((x) => <B key={x} p={[DX + x, T + 0.4, cz + DD / 2 - 0.12]} s={[0.12, 0.8, 0.12]} c={dark} />)}
      <B p={[DX, T + 0.72, cz + DD / 2 - 0.12]} s={[8.5, 0.05, 0.05]} c="#e8d8b8" />
      {/* loungers facing the sea under one umbrella */}
      <group position={[DX - 1.2, T, cz + 0.6]}>
        <Lounger x={-1.1} /><Lounger x={1.1} />
        <B p={[0, 1.3, -0.4]} s={[0.07, 2.6, 0.07]} c="#f7efe2" />
        <mesh position={[0, 2.6, -0.4]} castShadow><coneGeometry args={[1.9, 0.6, 10, 1, true]} /><meshStandardMaterial color="#ff6b8b" side={THREE.DoubleSide} flatShading /></mesh>
        <mesh position={[0, 2.62, -0.4]} rotation-y={Math.PI / 10}><coneGeometry args={[1.92, 0.6, 5, 1, true]} /><meshStandardMaterial color="#fff" side={THREE.DoubleSide} flatShading transparent opacity={0.85} /></mesh>
      </group>
      {/* cooler and a towel */}
      <group position={[DX + 2.2, T, cz + 1.3]} rotation-y={0.3}>
        <B p={[0, 0.25, 0]} s={[0.8, 0.5, 0.5]} c="#3d8bb8" /><B p={[0, 0.53, 0]} s={[0.84, 0.08, 0.54]} c="#f7efe2" />
      </group>
      <mesh position={[DX + 2.4, T + 0.02, cz - 0.9]} rotation={[-Math.PI / 2, 0, 0.2]} receiveShadow><planeGeometry args={[1, 2]} /><meshStandardMaterial color="#2fd18f" /></mesh>
      <mesh position={[DX + 2.4, T + 0.03, cz - 0.9]} rotation={[-Math.PI / 2, 0, 0.2]}><planeGeometry args={[1, 0.3]} /><meshStandardMaterial color="#fff" /></mesh>
      {/* surfboard rack */}
      <group position={[DX + DW / 2 - 0.5, T, cz - 1.2]}>
        <B p={[0, 0.5, -0.35]} s={[0.1, 1, 0.1]} c={dark} /><B p={[0, 0.5, 0.35]} s={[0.1, 1, 0.1]} c={dark} /><B p={[0, 0.9, 0]} s={[0.12, 0.08, 0.8]} c={dark} />
        <group position={[0.15, 1.2, 0]} rotation={[0, 0, -0.18]}>
          <mesh scale={[0.05, 1.15, 0.32]} castShadow><sphereGeometry args={[1, 16, 10]} /><meshStandardMaterial color="#ffb000" /></mesh>
          <mesh scale={[0.055, 1.1, 0.06]}><sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#ff6b8b" /></mesh>
        </group>
      </group>
      {/* string lights between two poles on the inland corners */}
      {[-1, 1].map((k) => <B key={k} p={[DX + k * (DW / 2 - 0.2), T + 1.4, cz - DD / 2 + 0.2]} s={[0.1, 2.8, 0.1]} c={dark} />)}
      {Array.from({ length: 11 }, (_, k) => {
        const u = k / 10, x = DX - DW / 2 + 0.2 + u * (DW - 0.4), y = T + 2.7 - Math.sin(u * Math.PI) * 0.55;
        return <mesh key={k} position={[x, y, cz - DD / 2 + 0.2]}><sphereGeometry args={[0.09, 8, 6]} /><meshBasicMaterial color="#ffd27a" toneMapped={false} /></mesh>;
      })}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[DW / 2, (T - 0.1 + 1) / 2, DD / 2]} position={[DX, (T - 0.1 - 1) / 2, cz]} />
        <CuboidCollider args={[2.1, 0.5, 1.3]} position={[DX - 1.2, T + 0.5, cz + 0.7]} />
      </RigidBody>
    </group>
  );
}

export default function Beach() {
  const y = heightAt(BX, BZ);
  return (
    <>
      <Palms />
      <Track />
      <group position={[BX, y, BZ]} rotation-y={BEACH_YAW}><Deck y0={y} /></group>
    </>
  );
}
