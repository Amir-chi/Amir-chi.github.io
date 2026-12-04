'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { BEACH, LIGHTHOUSE, RAMPS, RIVER_W, ROAD_W, START, ZONES, fbm, heightAt, pathDist, riverDist, roadDist } from '@/lib/map';
import { game } from '@/lib/game';

// Living scenery: wind-blown grass and flowers, swaying trees, bushes, drifting leaves, sky dome and clouds.
// Wind is one shared time uniform; every swaying material bends its vertices in world space by height above a pivot.
export const TIME = { value: 0 };
export const WIND_DIR = new THREE.Vector2(0.85, 0.5);

export function windy<M extends THREE.Material>(m: M, amp: number, pivotY: number, upNormals = false) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = TIME;
    // thin double-sided cards (grass): keep the up-facing normal on back faces too, or half the blades render dark
    if (upNormals) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 wp = modelMatrix * mvPosition;
      float bend = max(0.0, position.y - ${pivotY.toFixed(2)});
      float gust = sin(uTime * 0.35 + wp.x * 0.02) * 0.5 + 0.5;
      float wv = sin(uTime * 1.7 + wp.x * 0.13 + wp.z * 0.09) * 0.55 + sin(uTime * 3.3 + wp.x * 0.41 - wp.z * 0.27) * 0.2 + 0.45 * gust;
      mvPosition.xz += vec2(${WIND_DIR.x}, ${WIND_DIR.y}) * wv * bend * bend * ${amp.toFixed(3)};
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}

const TILE = 35, GRASS_FAR = 110;
const rand = (() => { let s = 11; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const lin = (hex: string) => new THREE.Color(hex);

// where scenery may go: on dry land, off the road, away from booths, the start plaza and the ramps
const clearOf = (x: number, z: number, roadPad: number, zonePad: number) =>
  heightAt(x, z) > 0.45 && roadDist(x, z) > ROAD_W / 2 + roadPad &&
  ZONES.every((zn) => Math.hypot(x - zn.x, z - zn.z) > zonePad) &&
  Math.hypot(x - START[0], z - START[1] + 3) > zonePad + 2 && Math.hypot(x - BEACH[0], z - BEACH[1]) > zonePad + 8 && pathDist(x, z) > 1.8 + roadPad && Math.hypot(x - LIGHTHOUSE[0], z - LIGHTHOUSE[1]) > zonePad && RAMPS.every(([rx, rz]) => Math.hypot(x - rx, z - rz) > 7);
const scatter = (n: number, tries: number, ok: (x: number, z: number) => boolean) => {
  const out: [number, number][] = [];
  for (let k = 0; out.length < n && k < tries; k++) {
    const x = (rand() * 2 - 1) * 125, z = (rand() * 2 - 1) * 125;
    if (ok(x, z)) out.push([x, z]);
  }
  return out;
};

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: { x: number; y: number; z: number; s: number; sy?: number; r: number; c?: THREE.Color }[], shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, items.length), o = new THREE.Object3D();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.r, 0); o.scale.set(it.s, it.sy ?? it.s, it.s); o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    if (it.c) m.setColorAt(i, it.c);
  });
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

// ---- grass + flowers -----------------------------------------------------------------------------
function Grass() {
  const meshes = useMemo(() => {
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0, 0.09, 0, 0, -0.055, 0.5, 0, 0.055, 0.5, 0, 0, 1, 0], 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(Array(15).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const base = lin('#5f8f3c'), mid = lin('#86b04f'), tip = lin('#d6e68f');
    blade.setAttribute('color', new THREE.Float32BufferAttribute([...base.toArray(), ...base.toArray(), ...mid.toArray(), ...mid.toArray(), ...tip.toArray()], 3));
    blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);

    const blades: Parameters<typeof instanced>[2] = [], flowers: Parameters<typeof instanced>[2] = [];
    const tint = new THREE.Color();
    const clumps = scatter(3600, 60000, (x, z) => clearOf(x, z, 0.4, 6.5) && riverDist(x, z) > RIVER_W / 2);
    const petals = ['#ffffff', '#ffd84d', '#ff8fb1', '#b48cff', '#ff7a3d'].map(lin);
    clumps.forEach(([cx, cz], ci) => {
      const lush = fbm(cx / 18, cz / 18);
      const n = 16 + Math.floor(lush * 40);
      for (let b = 0; b < n; b++) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * 2.1, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (roadDist(x, z) < ROAD_W / 2 + 0.2) continue;
        const h = 0.22 + rand() * 0.3 + lush * 0.28;
        tint.setHSL(0.21 + rand() * 0.05, 0.4 + rand() * 0.15, 0.5 + rand() * 0.12);
        blades.push({ x, y: heightAt(x, z) - 0.02, z, s: 1 + rand() * 0.7, sy: h, r: rand() * 6.283, c: tint.clone().multiplyScalar(1.7) });
      }
      if (ci % 3 === 0) for (let f = 0; f < 4; f++) {
        const x = cx + (rand() - 0.5) * 2.6, z = cz + (rand() - 0.5) * 2.6;
        flowers.push({ x, y: heightAt(x, z) + 0.26 + rand() * 0.16, z, s: 0.6 + rand() * 0.5, r: rand() * 6.283, c: petals[(ci + f) % petals.length] });
      }
    });
    // split into 35 m tiles: each tile is frustum-culled on its own, and far tiles (hidden by fog anyway) are skipped
    const grassMat = windy(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.32, 0, true);
    const flowerMat = new THREE.MeshLambertMaterial({ emissive: '#331a00', emissiveIntensity: 0.15 });
    const head = new THREE.OctahedronGeometry(0.11, 0);
    const tiles = new Map<string, { g: Item[]; f: Item[] }>();
    const tileOf = (it: Item) => { const k = `${Math.floor(it.x / TILE)},${Math.floor(it.z / TILE)}`; if (!tiles.has(k)) tiles.set(k, { g: [], f: [] }); return tiles.get(k)!; };
    blades.forEach((b) => tileOf(b).g.push(b)); flowers.forEach((f) => tileOf(f).f.push(f));
    return [...tiles.entries()].flatMap(([k, t]) => {
      const [i, j] = k.split(',').map(Number), cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
      return [t.g.length && instanced(blade, grassMat, t.g, false), t.f.length && instanced(head, flowerMat, t.f, false)]
        .filter(Boolean).map((m) => Object.assign(m as THREE.InstancedMesh, { userData: { cx, cz } }));
    });
  }, []);
  useFrame(() => meshes.forEach((m) => { m.visible = Math.hypot(m.userData.cx - game.car.x, m.userData.cz - game.car.z) < GRASS_FAR; }));
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

// ---- trees + bushes ------------------------------------------------------------------------------
function blob(parts: [number, number, number, number][]) {
  return mergeGeometries(parts.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.92 + rand() * 0.16), p.getY(i) * (0.88 + rand() * 0.2), p.getZ(i) * (0.92 + rand() * 0.16));
    return g.translate(x, y, z);
  }))!;
}

type Item = Parameters<typeof instanced>[2][number];
function Trees() {
  const { meshes, trunks } = useMemo(() => {
    const spots = scatter(420, 60000, (x, z) => {
      if (!clearOf(x, z, 3, 15) || riverDist(x, z) < RIVER_W / 2 + 2.5) return false;
      const forest = fbm(x / 32 + 40, z / 32);
      return rand() < (forest > 0.5 ? 0.85 : 0.08);
    });
    const leafy: Item[] = [], piney: Item[] = [], leafT: Item[] = [], pineT: Item[] = [];
    const leafCols = ['#5f9a3c', '#77ad45', '#4f8a3a', '#8ab84e', '#d0903a', '#b9c94f'].map(lin), pineCols = ['#2f6b45', '#3d7a4a', '#2a5e3f'].map(lin);
    spots.forEach(([x, z], i) => {
      const s = 0.75 + rand() * 0.6, y = heightAt(x, z) - 0.1, r = rand() * 6.283;
      if (fbm(x / 50, z / 50 + 7) > 0.45) { piney.push({ x, y, z, s, r, c: pineCols[i % 3] }); pineT.push({ x, y, z, s, r }); }
      else { leafy.push({ x, y, z, s, r, c: leafCols[Math.floor(rand() * (i % 9 === 0 ? 6 : 4))] }); leafT.push({ x, y, z, s, r }); }
    });
    const crownLeaf = blob([[0, 3.3, 0, 1.55], [1.0, 2.9, 0.35, 1.1], [-0.9, 3.0, -0.45, 1.15], [0.15, 4.15, -0.2, 1.05], [-0.3, 3.6, 0.9, 0.95]]);
    const crownPine = mergeGeometries([0, 1, 2, 3].map((k) => new THREE.ConeGeometry(1.9 - k * 0.42, 2.1, 8).translate(0, 2.2 + k * 1.15, 0)))!;
    const trunkG = new THREE.CylinderGeometry(0.17, 0.32, 3, 7).translate(0, 1.5, 0);
    const bark = new THREE.MeshStandardMaterial({ color: '#6e4630', roughness: 1 });
    const meshes = [
      instanced(trunkG, bark, [...leafT, ...pineT]),
      instanced(crownLeaf, windy(new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), 0.035, 1.8), leafy),
      instanced(crownPine, windy(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), 0.02, 1.5), piney),
    ];
    // bushes along the roadside and at forest edges
    const bushes = scatter(650, 30000, (x, z) => clearOf(x, z, 1.6, 9) && roadDist(x, z) < ROAD_W / 2 + 9 && riverDist(x, z) > RIVER_W / 2 + 1)
      .map(([x, z], i): Item => ({ x, y: heightAt(x, z) - 0.15, z, s: 0.5 + rand() * 0.7, r: rand() * 6.283, c: leafCols[i % 4].clone().multiplyScalar(0.9) }));
    meshes.push(instanced(blob([[0, 0.55, 0, 0.75], [0.6, 0.4, 0.2, 0.55], [-0.5, 0.45, -0.2, 0.6]]), windy(new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), 0.08, 0.2), bushes));
    return { meshes, trunks: [...leafT, ...pineT] };
  }, []);
  return (
    <>
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
      <RigidBody type="fixed" colliders={false}>
        {trunks.map((t, i) => <CylinderCollider key={i} args={[1.5 * t.s, 0.32 * t.s]} position={[t.x, t.y + 1.5 * t.s, t.z]} />)}
      </RigidBody>
    </>
  );
}

// ---- leaves on the wind around the car -----------------------------------------------------------
const LEAVES = 260, BOX = 46;
function Leaves() {
  const mesh = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.16, 0.1);
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), LEAVES);
    const cols = ['#e0a03c', '#c8662f', '#9cbf4e', '#f2d36b'].map(lin);
    for (let i = 0; i < LEAVES; i++) m.setColorAt(i, cols[i % 4]);
    return m;
  }, []);
  const state = useMemo(() => Array.from({ length: LEAVES }, () => ({
    x: (rand() - 0.5) * BOX, y: rand() * 8, z: (rand() - 0.5) * BOX, sp: 2 + rand() * 3, ph: rand() * 6.283, spin: rand() * 4,
  })), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const t = TIME.value;
    state.forEach((l, i) => {
      l.x += WIND_DIR.x * l.sp * dt; l.z += WIND_DIR.y * l.sp * dt; l.y += Math.sin(t * 1.3 + l.ph) * dt * 0.8 - dt * 0.15;
      // keep each leaf inside a box that travels with the car
      const rx = l.x - game.car.x, rz = l.z - game.car.z;
      if (rx > BOX / 2) l.x -= BOX; if (rx < -BOX / 2) l.x += BOX; if (rz > BOX / 2) l.z -= BOX; if (rz < -BOX / 2) l.z += BOX;
      const ground = heightAt(l.x, l.z);
      if (l.y < ground + 0.3) l.y = ground + 3 + rand() * 6;
      o.position.set(l.x, l.y, l.z); o.rotation.set(t * l.spin + l.ph, t * 0.7 + l.ph, Math.sin(t * 2 + l.ph)); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

// ---- sky dome + clouds ---------------------------------------------------------------------------
export const HORIZON = '#ffd8b4';
// shared so the sunset cutscene can recolour the dome
// the setting sun, shared by Sunset (writes) and the water shader (glitter path); amt 0 = no reflection
export const SUN_U = { uSunPos: { value: new THREE.Vector3(0, -100, 0) }, uSunCol: { value: new THREE.Color('#ffb060') }, uSunAmt: { value: 0 } };
export const SKY_U = { top: { value: lin('#6f9fe0') }, mid: { value: lin('#b9d3f0') }, horizon: { value: lin(HORIZON) },
  sunDir: { value: new THREE.Vector3(0, -1, 0) }, sunGlow: { value: new THREE.Color('#ffb060') }, sunDisc: { value: new THREE.Color('#fff0c0') }, sunAmt: { value: 0 } };
function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: SKY_U,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, horizon, sunDir, sunGlow, sunDisc; uniform float sunAmt; varying vec3 vP;
      void main(){ vec3 v = normalize(vP); float h = max(v.y, 0.0); vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h));
      if (sunAmt > 0.0) { // the setting sun lives in the sky itself, so the horizon line hides it as it sets
        float d = max(dot(v, sunDir), 0.0);
        float az = max(dot(normalize(v.xz + 1e-5), normalize(sunDir.xz + 1e-5)), 0.0);
        vec3 glow = sunGlow * (pow(d, 1500.0) * 0.5 + pow(d, 120.0) * 0.45 + pow(d, 10.0) * 0.28   // corona → halo → wide warmth
                  + exp(-h * 14.0) * pow(az, 6.0) * 0.45);                                      // a bright band hugging the horizon
        c += glow * sunAmt;
        float disc = smoothstep(0.99915, 0.99930, d) * step(0.0, v.y);                          // ~2.3° disc, cut by the sea horizon
        c = mix(c, mix(sunDisc, sunGlow, smoothstep(0.012, 0.0, v.y) * 0.6), disc * sunAmt);  // reddens as it touches the sea
      }
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }`,
  }), []);
  const clouds = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    g: blob([[0, 0, 0, 3.2], [3.2, -0.6, 0.6, 2.4], [-3, -0.5, -0.4, 2.6], [1, 1.2, -0.5, 2.2]]),
    x: (rand() - 0.5) * 260, y: 38 + rand() * 18, z: (rand() - 0.5) * 260, s: 1 + rand() * 1.2, i,
  })), []);
  const cg = useRef<THREE.Group>(null);
  useFrame((_, dt) => cg.current!.children.forEach((c) => {
    c.position.x += WIND_DIR.x * dt * 1.2; c.position.z += WIND_DIR.y * dt * 1.2;
    if (c.position.x > 150) c.position.x -= 300; if (c.position.z > 150) c.position.z -= 300;
  }));
  return (
    <>
      <mesh material={mat} scale={900} renderOrder={-1}><sphereGeometry args={[1, 32, 16]} /></mesh>
      <group ref={cg}>
        {clouds.map((c) => (
          <mesh key={c.i} geometry={c.g} position={[c.x, c.y, c.z]} scale={[c.s * 1.6, c.s * 0.7, c.s]}>
            <meshLambertMaterial color="#ffffff" emissive="#ffe6d0" emissiveIntensity={0.35} flatShading />
          </mesh>
        ))}
      </group>
    </>
  );
}

export default function Nature() {
  useFrame((_, dt) => { TIME.value += dt; });
  return (<><Sky /><Grass /><Trees /><Leaves /></>);
}
