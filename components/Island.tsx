'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BallCollider, CuboidCollider, HeightfieldCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { BEACH, FLAT_H, GRID, HEIGHTS, RAMPS, RIVER_W, ROAD, ROAD_W, SIZE, START, fbm, heightAt, insideIsland, riverDist, roadDist, roadH, type V2 } from '@/lib/map';
import { game } from '@/lib/game';
import { SUN_U, TIME } from './Nature';

// Ground, water, road, bridges, rocks, ramps, crates and the AMIRCHI letters.
const N1 = GRID + 1;
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const lin = (hex: string) => new THREE.Color(hex);

// road surface height: follows the ground, but stays level across the river (that's the bridge deck)
// the channel (banks included) ends at riverDist ≈ w + 5 ≤ 10.8 m (+ margin for the coarse distance grid), where the ground is back at road height
const onBridge = (x: number, z: number) => riverDist(x, z) < RIVER_W * 1.35;
const DECK = 0.02; // deck top sits flush with the road surface
export const roadY = (x: number, z: number) => (onBridge(x, z) ? roadH(x, z) - 0.15 : heightAt(x, z) + 0.06);

function Terrain() {
  const { geo, heights } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, GRID, GRID).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const grassA = lin('#6f9e45'), grassB = lin('#98b955'), dry = lin('#b9ad62'), sand = lin('#ecd29c'), wet = lin('#b89a6c'), rock = lin('#9c8f7c');
    for (let k = 0; k < pos.count; k++) {
      const h = HEIGHTS[k], x = pos.getX(k), z = pos.getZ(k);
      pos.setY(k, h);
      c.copy(grassA).lerp(grassB, fbm(x / 14, z / 14)).lerp(dry, Math.max(0, fbm(x / 40 + 3, z / 40) - 0.5) * 1.4);
      if (h > 4.2) c.lerp(rock, Math.min(1, (h - 4.2) / 1.5));
      c.lerp(sand, 1 - THREE.MathUtils.smoothstep(h, 0.25, 0.75));
      if (h < 0) c.lerp(wet, Math.min(1, -h));
      col.set([c.r, c.g, c.b], k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    // Rapier heightfield: column-major, rows along z, columns along x
    const heights = new Array<number>(N1 * N1);
    for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) heights[j + i * N1] = HEIGHTS[j * N1 + i];
    return { geo, heights };
  }, []);
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <HeightfieldCollider args={[GRID, GRID, heights, { x: SIZE, y: 1, z: SIZE }]} friction={1} />
        <CuboidCollider args={[2000, 0.5, 2000]} position={[0, -4.5, 0]} />
      </RigidBody>
      <mesh geometry={geo} receiveShadow><meshStandardMaterial vertexColors roughness={1} /></mesh>
    </>
  );
}

// water at y = 0 everywhere; reads the height map to shade shallow → deep and draw animated surf at the shoreline
function Water() {
  const mat = useMemo(() => {
    const data = new Uint8Array(N1 * N1 * 4);
    HEIGHTS.forEach((h, k) => { data[k * 4] = Math.max(0, Math.min(255, ((h + 4) / 10) * 255)); data[k * 4 + 3] = 255; });
    const hmap = new THREE.DataTexture(data, N1, N1);
    hmap.magFilter = hmap.minFilter = THREE.LinearFilter; hmap.needsUpdate = true;
    return new THREE.ShaderMaterial({
      fog: true, transparent: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), hmap: { value: hmap }, uTime: TIME, ...SUN_U },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform sampler2D hmap; uniform float uTime; uniform vec3 uSunPos, uSunCol; uniform float uSunAmt; varying vec3 vW;
        void main() {
          vec2 uv = (vW.xz + ${(SIZE / 2).toFixed(1)}) / ${SIZE.toFixed(1)};
          float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          float h = mix(-4.0, texture2D(hmap, uv).r * 10.0 - 4.0, inside);
          float depth = max(-h, 0.0); float s0 = 0.0;
          float w1 = sin(vW.x * 0.45 + uTime * 1.3) * sin(vW.z * 0.38 - uTime * 1.1);
          float w2 = sin((vW.x + vW.z) * 1.1 - uTime * 2.2) * 0.5;
          vec3 col = mix(vec3(0.35, 0.86, 0.82), vec3(0.05, 0.36, 0.56), smoothstep(0.0, 2.6, depth + w1 * 0.08));
          col += vec3(0.10, 0.12, 0.12) * smoothstep(0.75, 1.2, w1 + w2);
          float surf = smoothstep(0.42, 0.0, depth + (w1 + w2) * 0.06);
          float ring = smoothstep(0.08, 0.0, abs(fract(depth * 1.6 - uTime * 0.35) - 0.5) - 0.38) * smoothstep(1.0, 0.2, depth);
          if (uSunAmt > 0.0) { // sunset: the sea mirrors the sky and the sun lays a glittering path towards the viewer
            vec3 v = normalize(cameraPosition - vW), sd = normalize(uSunPos - vW);
            vec2 g = vec2(cos(vW.x * 2.3 + uTime * 2.1) + cos(vW.x * 5.1 - vW.z * 1.7 + uTime * 3.4) * 0.6,
                          cos(vW.z * 2.9 - uTime * 1.8) + cos(vW.z * 6.3 + vW.x * 2.2 - uTime * 2.9) * 0.6);
            // waves tilt a lot towards/away from the sun and little sideways: a long, narrow path of light
            vec2 fw = normalize(sd.xz + 1e-5), sw = vec2(-fw.y, fw.x);
            vec2 tilt = fw * (g.y * 0.34 + w1 * 0.05) + sw * g.x * 0.06;
            vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
            float s = max(dot(reflect(-v, n), sd), 0.0); s0 = s; float fres = pow(1.0 - max(v.y, 0.0), 3.0);
            vec3 dusk = mix(col * vec3(0.55, 0.42, 0.62), uSunCol * 0.8, fres * 0.45);   // deep violet sea mirroring a warm horizon
            col = mix(col, dusk, uSunAmt * 0.85);
            col += uSunCol * uSunAmt * (pow(s, 40.0) * 0.45 + pow(s, 400.0) * 3.5);
          }
          col = mix(col, vec3(1.0), clamp(surf * 0.9 + ring * 0.35, 0.0, 1.0));
          gl_FragColor = vec4(col, mix(0.72, 0.95, smoothstep(0.0, 1.5, depth)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          gl_FragColor.rgb += uSunCol * uSunAmt * pow(s0, 400.0) * 1.8; // glints cut through the haze
        }`,
    });
  }, []);
  return (
    <mesh rotation-x={-Math.PI / 2} material={mat} renderOrder={1}>
      <planeGeometry args={[1800, 1800]} />
    </mesh>
  );
}

// flat strip following the road, draped on the terrain
function Road() {
  const { road, edges, planks } = useMemo(() => {
    const strip = (w: number, lift: number) => {
      const n = ROAD.length, pos: number[] = [], idx: number[] = [];
      ROAD.forEach(([x, z], i) => {
        const a = ROAD[(i - 1 + n) % n], b = ROAD[(i + 1) % n];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * w / 2, nz = ((b[0] - a[0]) / l) * w / 2;
        pos.push(x + nx, roadY(x + nx, z + nz) + lift, z + nz, x - nx, roadY(x - nx, z - nz) + lift, z - nz);
        const j = (i + 1) % n;
        if (onBridge(x, z) || onBridge(ROAD[j][0], ROAD[j][1])) return; // the plank deck is the surface there: no road strip poking through
        idx.push(2 * i, 2 * j, 2 * i + 1, 2 * i + 1, 2 * j, 2 * j + 1);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const planks = ROAD.map((p, i) => ({ p, i })).filter(({ p }) => onBridge(p[0], p[1]));
    return { road: strip(ROAD_W, 0), edges: strip(ROAD_W + 1.4, -0.03), planks };
  }, []);
  return (
    <>
      <mesh geometry={edges} receiveShadow><meshStandardMaterial color="#8f6a4a" roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={road} receiveShadow><meshStandardMaterial color="#c49a68" roughness={1} side={THREE.DoubleSide} /></mesh>
      <RigidBody type="fixed" colliders={false}>
        {planks.map(({ p: [x, z], i }) => {
          const [nx, nz] = ROAD[(i + 1) % ROAD.length], y = roadH(x, z) + DECK;
          const yaw = Math.atan2(nx - x, nz - z), o = ROAD_W / 2 + 0.5;
          return <group key={i}>
            <CuboidCollider args={[ROAD_W / 2 + 0.3, 0.1, 0.45]} position={[x, y - 0.08, z]} rotation={[0, yaw, 0]} />
            {[-1, 1].map((s) => <CuboidCollider key={s} args={[0.12, 0.7, 0.5]} position={[x + Math.cos(yaw) * s * o, y + 0.7, z - Math.sin(yaw) * s * o]} rotation={[0, yaw, 0]} />)}
          </group>;
        })}
      </RigidBody>
      {planks.map(({ p: [x, z], i }) => {
        const [nx, nz] = ROAD[(i + 1) % ROAD.length], y = roadH(x, z) + DECK;
        return (
          <group key={i} position={[x, y, z]} rotation-y={Math.atan2(nx - x, nz - z)}>
            <mesh castShadow receiveShadow><boxGeometry args={[ROAD_W + 0.8, 0.16, 0.7]} /><meshStandardMaterial color={i % 2 ? '#8a5a3c' : '#9e6b48'} /></mesh>
            {i % 3 === 0 && [-1, 1].map((s) => (
              <group key={s} position={[s * (ROAD_W / 2 + 0.5), 0, 0]}>
                <mesh position-y={0.55} castShadow><boxGeometry args={[0.2, 1.1, 0.2]} /><meshStandardMaterial color="#6e4630" /></mesh>
                <mesh position-y={-1.4}><boxGeometry args={[0.3, 2.8, 0.3]} /><meshStandardMaterial color="#5a3a28" /></mesh>
              </group>
            ))}
          </group>
        );
      })}
      {/* rails along the bridge sides */}
      {planks.length > 0 && [-1, 1].map((s) => planks.map(({ p: [x, z], i }) => {
        const [nx, nz] = ROAD[(i + 1) % ROAD.length], yaw = Math.atan2(nx - x, nz - z), y = roadH(x, z) + DECK + 1.1;
        return <mesh key={`${s}${i}`} position={[x + Math.cos(yaw) * s * (ROAD_W / 2 + 0.5), y, z - Math.sin(yaw) * s * (ROAD_W / 2 + 0.5)]} rotation-y={yaw}>
          <boxGeometry args={[0.14, 0.14, 0.75]} /><meshStandardMaterial color="#6e4630" /></mesh>;
      }))}
      {/* start plaza */}
      <mesh rotation-x={-Math.PI / 2} position={[START[0], FLAT_H[0] + 0.07, START[1] - 3]} receiveShadow>
        <circleGeometry args={[12, 64]} /><meshStandardMaterial color="#e2d2b0" roughness={0.95} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[START[0], FLAT_H[0] + 0.075, START[1] - 3]} receiveShadow>
        <ringGeometry args={[9.6, 10.2, 64]} /><meshStandardMaterial color="#c49a68" />
      </mesh>
    </>
  );
}

// Stone: a lumpy sphere chipped by random planes (flat facets), flat-bottomed, grey with a moss tint on top.
// Vertices are displaced by position (not index) so the shared corners of the faceted mesh stay welded.
export function rockGeo(seed: number) {
  let r = seed * 9301 + 49297; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(rnd() * 2 - 1, rnd() * 1.4 - 0.2, rnd() * 2 - 1).normalize(), d: 0.62 + rnd() * 0.25 }));
  const stone = new THREE.Color('#8f8b86'), light = new THREE.Color('#b9b4ac'), dark = new THREE.Color('#6b6763'), moss = new THREE.Color('#7f9a4a'), c = new THREE.Color();
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 - seed) * Math.sin(v.z * 3.3 + seed * 2);
    v.multiplyScalar(1 + n * 0.12);
    for (const { n: cn, d } of cuts) { const t = v.dot(cn); if (t > d) v.addScaledVector(cn, d - t); } // chip a flat facet
    v.y = Math.max(v.y, -0.35);                                                                   // sits flat on the ground
    p.setXYZ(i, v.x, v.y, v.z);
    const h = (v.y + 0.35) / 1.35, sp = Math.sin(v.x * 7 + v.z * 5 + seed) * 0.5 + 0.5;
    c.copy(dark).lerp(stone, Math.min(1, h * 1.6)).lerp(light, Math.max(0, h - 0.55) * 1.4 * sp);
    if (v.y > 0.45) c.lerp(moss, Math.min(0.55, (v.y - 0.45) * 1.6) * (1 - sp * 0.6));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
export const ROCK_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });

// boulder clusters on open ground: one big stone with a few small ones around it (instanced, 4 shapes)
function Rocks() {
  const { meshes, rocks } = useMemo(() => {
    const rocks: { x: number; z: number; s: number; k: number }[] = [];
    for (let k = 0, n = 0; n < 34 && k < 20000; k++) {
      const x = (rand() * 2 - 1) * 120, z = (rand() * 2 - 1) * 120;
      if (!(heightAt(x, z) > 0.3 && roadDist(x, z) > ROAD_W / 2 + 4 && Math.hypot(x - START[0], z - START[1]) > 22 && Math.hypot(x - BEACH[0], z - BEACH[1]) > 16 && insideIsland(x, z, 4))) continue;
      n++;
      const big = 0.9 + rand() * 1.1;
      rocks.push({ x, z, s: big, k: Math.floor(rand() * 4) });
      for (let j = 0, m = 1 + Math.floor(rand() * 3); j < m; j++) {
        const a = rand() * 6.28, d = big * (1.1 + rand() * 0.8);
        rocks.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, s: 0.25 + rand() * 0.4, k: Math.floor(rand() * 4) });
      }
    }
    const o = new THREE.Object3D();
    const meshes = [0, 1, 2, 3].map((k) => {
      const list = rocks.filter((r) => r.k === k);
      const mesh = new THREE.InstancedMesh(rockGeo(k + 1), ROCK_MAT, list.length);
      list.forEach((r, i) => {
        o.position.set(r.x, heightAt(r.x, r.z) + r.s * 0.2, r.z); o.rotation.set(0, rand() * 6.28, 0);
        o.scale.set(r.s * (1.1 + rand() * 0.4), r.s * (0.7 + rand() * 0.35), r.s * (0.9 + rand() * 0.3)); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
    return { meshes, rocks: rocks.filter((r) => r.s > 0.6) };
  }, []);
  return (
    <>
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
      <RigidBody type="fixed" colliders={false}>
        {rocks.map((r, i) => <BallCollider key={i} args={[r.s * 0.95]} position={[r.x, heightAt(r.x, r.z) + r.s * 0.2, r.z]} />)}
      </RigidBody>
    </>
  );
}

function Ramps() {
  return (
    <>
      {RAMPS.map(([x, z, yaw], i) => {
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, yaw, 0, 'YXZ')));
        return (
          <RigidBody key={i} type="fixed" colliders="cuboid" position={[x, heightAt(x, z) + 0.55, z]} rotation={[e.x, e.y, e.z]}>
            <mesh castShadow receiveShadow><boxGeometry args={[4.6, 0.5, 8]} /><meshStandardMaterial color="#ff7a3d" /></mesh>
          </RigidBody>
        );
      })}
    </>
  );
}

// ---- AMIRCHI: one chunky block letter per rigid body, standing across the road, facing the camera --------
// Each letter is drawn from thick rounded strokes (lines + arcs) in a 1-unit-tall box, extruded with a bevel and
// merged into one solid piece: chunky sans letters, one rigid body each.
type Stroke = [number, number, number, number] | { c: [number, number]; r: number; a0: number; a1: number };
const GLYPHS: Record<string, { w: number; s: Stroke[] }> = {
  A: { w: 0.84, s: [[0.07, 0, 0.42, 1], [0.42, 1, 0.77, 0], [0.22, 0.34, 0.62, 0.34]] },
  M: { w: 0.9, s: [[0.08, 0, 0.08, 1], [0.08, 1, 0.45, 0.42], [0.45, 0.42, 0.82, 1], [0.82, 1, 0.82, 0]] },
  I: { w: 0.24, s: [[0.12, 0, 0.12, 1]] },
  R: { w: 0.72, s: [[0.1, 0, 0.1, 1], [0.1, 1, 0.38, 1], [0.1, 0.48, 0.38, 0.48], { c: [0.38, 0.74], r: 0.26, a0: -Math.PI / 2, a1: Math.PI / 2 }, [0.34, 0.48, 0.66, 0]] },
  C: { w: 0.8, s: [{ c: [0.46, 0.5], r: 0.38, a0: 0.75, a1: Math.PI * 2 - 0.75 }] },
  H: { w: 0.8, s: [[0.1, 0, 0.1, 1], [0.7, 0, 0.7, 1], [0.1, 0.5, 0.7, 0.5]] },
};
export const NAME_YAW = 0; // faces +Z: straight at the chase camera behind the car at the start
const CAP = 3.2, STROKE = 0.24, DEPTH = 0.9, NAME = 'AMIRCHI', NAME_AT: V2 = [0, -6];

function strokeShape(st: Stroke) {
  const h = STROKE / 2, sh = new THREE.Shape();
  if (Array.isArray(st)) {
    const [x0, y0, x1, y1] = st, a = Math.atan2(y1 - y0, x1 - x0);
    sh.absarc(x1, y1, h, a - Math.PI / 2, a + Math.PI / 2, false);   // round cap at the end…
    sh.absarc(x0, y0, h, a + Math.PI / 2, a + Math.PI * 1.5, false); // …and at the start
  } else {
    const { c: [cx, cy], r, a0, a1 } = st;
    sh.absarc(cx, cy, r + h, a0, a1, false);
    sh.absarc(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, h, a1, a1 + Math.PI, false);
    sh.absarc(cx, cy, r - h, a1, a0, true);
    sh.absarc(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, h, a0 + Math.PI, a0 + Math.PI * 2, false);
  }
  return sh;
}

function letterGeo(ch: string) {
  const { w, s } = GLYPHS[ch];
  const parts = s.map((st) => new THREE.ExtrudeGeometry(strokeShape(st), { depth: DEPTH / CAP, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2, curveSegments: 10 }));
  const geo = mergeGeometries(parts)!.translate(-w / 2, STROKE / 2, -DEPTH / CAP / 2).scale(CAP, CAP, CAP);
  geo.computeVertexNormals();
  return { geo, w: (w + STROKE) * CAP };
}

function Letters() {
  const letters = useMemo(() => {
    const gs = [...NAME].map(letterGeo), gap = 0.35, total = gs.reduce((s, g) => s + g.w, 0) + gap * (gs.length - 1);
    let u = -total / 2;
    const dir = [Math.cos(NAME_YAW), -Math.sin(NAME_YAW)];
    return gs.map((g, i) => {
      const c = u + g.w / 2; u += g.w + gap;
      return { ...g, x: NAME_AT[0] + dir[0] * c, z: NAME_AT[1] + dir[1] * c, color: i % 2 ? '#f7efe2' : '#ff7a3d' };
    });
  }, []);
  const bodies = useRef<(RapierRigidBody | null)[]>([]), live = useRef(false);
  // frozen until the car comes close, so they stand perfectly still for the intro
  useFrame(() => {
    if (live.current || Math.hypot(game.car.x - NAME_AT[0], game.car.z - NAME_AT[1]) > 11) return;
    live.current = true; bodies.current.forEach((b) => b?.setBodyType(0, true));
  });
  const y = FLAT_H[0] + 0.08;
  return (
    <>
      {letters.map((l, i) => (
        <RigidBody key={i} ref={(b) => { bodies.current[i] = b; }} type="fixed" colliders="hull" mass={6} position={[l.x, y, l.z]} rotation={[0, NAME_YAW, 0]}>
          <mesh geometry={l.geo} castShadow receiveShadow><meshStandardMaterial color={l.color} roughness={0.55} /></mesh>
        </RigidBody>
      ))}
    </>
  );
}

// knock-over crate piles along the way
const PILES: V2[] = [[12, -22], [48, -2], [-18, 60], [-54, -24], [36, 44]];
function Crates() {
  return (
    <>
      {PILES.flatMap(([x, z], p) => Array.from({ length: 10 }, (_, i) => (
        <RigidBody key={`${p}-${i}`} position={[x + (i % 4) * 0.62 - 0.9, heightAt(x, z) + 0.32 + Math.floor(i / 4) * 0.6, z]} mass={3}>
          <mesh castShadow receiveShadow><boxGeometry args={[0.6, 0.6, 0.6]} /><meshStandardMaterial color={i % 2 ? '#f0e1c2' : '#ff7a3d'} /></mesh>
        </RigidBody>
      )))}
    </>
  );
}

export default function Island() {
  // drove into the sea: back to the start
  useFrame(() => {
    if (game.phase === 'drive' && !insideIsland(game.car.x, game.car.z, -12) && !game.teleport)
      game.teleport = { x: START[0], z: START[1], yaw: 0 };
  });
  return (<><Terrain /><Water /><Road /><Rocks /><Ramps /><Letters /><Crates /></>);
}
