'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { toyCar } from '@/lib/carModel';

// Background of /site: a top-down asphalt road snaking down the page, and the game's Challenger driving it with the scroll.
// World ↔ page mapping: 1 px = S world units, world +z = down the page, so the road scrolls exactly with the content.
// Each <section data-sector> owns a side of the road; between sections the road S-bends across at a chequered line.
const ROAD_W = 7, SIDE = 25, BEND = 22; // BEND: half-length of the S-bend between sectors (world units)
type Layout = { S: number; W: number; H: number; side: number; bounds: number[]; sides: number[]; total: number; mobile: boolean };

function measure(): Layout {
  const W = innerWidth, mobile = W < 820, worldW = mobile ? 34 : 70, S = worldW / W;
  const secs = [...document.querySelectorAll<HTMLElement>('[data-sector]')];
  const tops = secs.map((s) => (s.getBoundingClientRect().top + scrollY) * S);
  const total = (document.documentElement.scrollHeight + innerHeight) * S;
  return { S, W, H: innerHeight, side: mobile ? 0 : SIDE, bounds: tops.slice(1), sides: secs.map((_, i) => (i % 2 ? 1 : -1)), total, mobile };
}
// road centreline x at depth z: hold this sector's side, S-bend across around each boundary
const roadX = (L: Layout, z: number) => {
  if (L.mobile) return Math.sin(z / 9) * 2.5;
  let x = L.sides[0] * L.side;
  L.bounds.forEach((b, i) => { x += (L.sides[i + 1] - L.sides[i]) * L.side * THREE.MathUtils.smoothstep(z, b - BEND, b + BEND); });
  return x;
};

function Road({ L }: { L: Layout }) {
  const geo = useMemo(() => {
    const ribbon = (w: number, off = 0) => {
      const pos: number[] = [], idx: number[] = [];
      for (let z = -20, i = 0; z < L.total + 20; z += 0.5, i++) {
        const x = roadX(L, z), dx = roadX(L, z + 0.5) - x, l = Math.hypot(dx, 0.5), nx = 0.5 / l, nz = -dx / l;
        const cx = x + nx * off, cz = z + nz * off;
        pos.push(cx - nx * w / 2, 0, cz - nz * w / 2, cx + nx * w / 2, 0, cz + nz * w / 2);
        if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    return { asphalt: ribbon(ROAD_W), left: ribbon(0.18, -ROAD_W / 2 + 0.4), right: ribbon(0.18, ROAD_W / 2 - 0.4), shoulder: ribbon(ROAD_W + 2.4) };
  }, [L]);
  // centre dashes, red/white kerbs through the bends, chequered line at every sector boundary
  const { dashes, kerbs, checks } = useMemo(() => {
    const o = new THREE.Object3D(), d: THREE.Matrix4[] = [], k: { m: THREE.Matrix4; red: boolean }[] = [], c: THREE.Matrix4[] = [];
    const yaw = (z: number) => Math.atan2(roadX(L, z + 0.5) - roadX(L, z - 0.5), 1);
    const step = (z: number, len: number) => len * Math.cos(yaw(z)); // advance z by an arc length of len
    for (let z = 0; z < L.total; z += step(z, 3.2)) { o.position.set(roadX(L, z), 0.02, z); o.rotation.set(0, yaw(z), 0); o.updateMatrix(); d.push(o.matrix.clone()); }
    L.bounds.forEach((b) => {
      for (let z = b - BEND, n = 0; z < b + BEND; z += step(z, 1), n++) for (const s of [-1, 1]) {
        const a = yaw(z); o.position.set(roadX(L, z) + Math.cos(a) * s * (ROAD_W / 2 + 0.35), 0.03, z - Math.sin(a) * s * (ROAD_W / 2 + 0.35)); o.rotation.set(0, a, 0); o.updateMatrix();
        k.push({ m: o.matrix.clone(), red: n % 2 === 0 });
      }
      const x = roadX(L, b), a = yaw(b), u = ROAD_W / 8;
      for (let r = 0; r < 2; r++) for (let q = 0; q < 8; q++) if ((q + r) % 2 === 0) {
        const across = -ROAD_W / 2 + (q + 0.5) * u, along = (r - 0.5) * u;
        o.position.set(x + Math.cos(a) * across + Math.sin(a) * along, 0.04, b - Math.sin(a) * across + Math.cos(a) * along); o.rotation.set(0, a, 0); o.updateMatrix(); c.push(o.matrix.clone());
      }
    });
    const mk = (geo: THREE.BufferGeometry, color: string, ms: THREE.Matrix4[]) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), Math.max(1, ms.length));
      ms.forEach((x, i) => m.setMatrixAt(i, x)); m.count = ms.length; m.frustumCulled = false; return m;
    };
    return {
      dashes: mk(new THREE.BoxGeometry(0.25, 0.02, 1.6), '#ffb000', d),
      kerbs: [mk(new THREE.BoxGeometry(0.7, 0.04, 1), '#e8322f', k.filter((x) => x.red).map((x) => x.m)), mk(new THREE.BoxGeometry(0.7, 0.04, 1), '#f4f1ea', k.filter((x) => !x.red).map((x) => x.m))],
      checks: mk(new THREE.BoxGeometry(ROAD_W / 8, 0.02, ROAD_W / 8), '#f4f1ea', c),
    };
  }, [L]);
  return (
    <group>
      <mesh geometry={geo.shoulder} position-y={-0.02}><meshStandardMaterial color="#2c2633" roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={geo.asphalt}><meshStandardMaterial color="#1b181f" roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={geo.left} position-y={0.01}><meshStandardMaterial color="#f4f1ea" side={THREE.DoubleSide} /></mesh>
      <mesh geometry={geo.right} position-y={0.01}><meshStandardMaterial color="#f4f1ea" side={THREE.DoubleSide} /></mesh>
      <primitive object={dashes} /><primitive object={kerbs[0]} /><primitive object={kerbs[1]} /><primitive object={checks} />
    </group>
  );
}

// pooled fading quads/puffs for skids and tyre smoke
function usePool(n: number, geo: THREE.BufferGeometry, color: string, opacity: number) {
  return useMemo(() => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), n);
    mesh.frustumCulled = false;
    const items = Array.from({ length: n }, () => ({ p: new THREE.Vector3(), r: 0, s: 1, age: 99, life: 1, grow: 0 }));
    const o = new THREE.Object3D(); let next = 0;
    const add = (x: number, y: number, z: number, r: number, life: number, grow: number) => { const it = items[next]; next = (next + 1) % n; it.p.set(x, y, z); it.r = r; it.age = 0; it.life = life; it.grow = grow; };
    const tick = (dt: number) => {
      items.forEach((it, i) => {
        it.age += dt; const k = it.age / it.life, alive = k < 1;
        o.position.copy(it.p); o.rotation.set(0, it.r, 0);
        o.scale.setScalar(alive ? (it.grow ? 0.4 + k * it.grow : 1 - k * k) : 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    return { mesh, add, tick };
  }, [n, geo, color, opacity]);
}

const TAIL_OFF = new THREE.Color('#3a0306'), TAIL_ON = new THREE.Color('#ff3b3b');
function Driver({ L, still }: { L: Layout; still: boolean }) {
  const { scene } = useGLTF('/models/car.glb');
  const { camera } = useThree();
  const { chassis, wheels, tail } = useMemo(() => {
    const { chassis, mats } = toyCar(scene);
    const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].map((n) => chassis.getObjectByName(n)!);
    return { chassis, wheels, tail: [mats.Taillight, mats.TailDim].filter(Boolean) };
  }, [scene]);
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null);
  const st = useRef({ z: -1, v: 0, yaw: Math.PI, spin: 0, steer: 0, brake: 0 });
  const skids = usePool(240, useMemo(() => new THREE.PlaneGeometry(0.32, 0.7).rotateX(-Math.PI / 2), []), '#000000', 0.45);
  const smoke = usePool(60, useMemo(() => new THREE.IcosahedronGeometry(0.5, 0), []), '#d8d2e0', 0.35);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05), s = st.current;
    const camZ = (scrollY + L.H / 2) * L.S;
    camera.position.set(0, 60, camZ); camera.lookAt(0, 0, camZ); // looking straight down, +z = down the page (camera.up is -z)
    const target = still ? (L.H / 2) * L.S : camZ;
    if (s.z < 0) s.z = target;
    if (dt < 1e-4) return; // a zero-length frame would put NaN into v
    const prevV = s.v, step = THREE.MathUtils.damp(s.z, target, 3.2, dt) - s.z, nz = still ? target : s.z + THREE.MathUtils.clamp(step, -90 * dt, 90 * dt); // top speed: 90 units/s
    s.v = (nz - s.z) / dt; s.z = nz;
    const accel = (s.v - prevV) / dt;
    const x = roadX(L, s.z), dx = roadX(L, s.z + 0.5) - roadX(L, s.z - 0.5);
    const yaw = Math.atan2(-dx, -1); // model faces -Z; it always points down the page (+z), reversing when scrolling up
    const yawRate = (yaw - s.yaw) / dt; s.yaw = yaw;
    s.steer = THREE.MathUtils.damp(s.steer, THREE.MathUtils.clamp(yawRate / Math.max(Math.abs(s.v), 2) * 4 * Math.sign(s.v || 1), -0.5, 0.5), 8, dt);
    s.spin += (s.v * dt) / 0.42;
    root.current!.position.set(x, 0, s.z); root.current!.rotation.y = yaw;
    body.current!.rotation.z = THREE.MathUtils.damp(body.current!.rotation.z, THREE.MathUtils.clamp(-yawRate * Math.abs(s.v) * 0.004, -0.07, 0.07), 6, dt); // lean out of the bend (capped: fast scrolls must never roll it)
    body.current!.rotation.x = THREE.MathUtils.damp(body.current!.rotation.x, THREE.MathUtils.clamp(-accel * 0.0015, -0.05, 0.05), 6, dt); // squat / dive
    wheels.forEach((w, i) => { w.rotation.order = 'YXZ'; w.rotation.set(-s.spin, i < 2 ? s.steer : 0, 0); }); // spin, then steer
    // brake lamps: reversing (scrolling up) or slowing hard
    s.brake = THREE.MathUtils.damp(s.brake, s.v < -0.5 || accel < -25 ? 1 : 0, 14, dt);
    tail.forEach((m) => { m.color.lerpColors(TAIL_OFF, TAIL_ON, s.brake); m.emissive.copy(TAIL_ON); m.emissiveIntensity = 0.05 + s.brake * 3; });
    // fast scrolling leaves short skid marks and a puff of tyre smoke from the rear wheels
    const fast = Math.abs(s.v) > 38 || Math.abs(accel) > 140;
    if (fast && !still) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      for (const side of [-1, 1]) {
        const lx = side * 0.86, lz = 1.36; // rear wheels (model space, rear = +z)
        const wx = x + lx * c + lz * sn, wz = s.z - lx * sn + lz * c;
        skids.add(wx, 0.05, wz, yaw, 1.6, 0);
        if (Math.random() < 0.35) smoke.add(wx, 0.4, wz, Math.random() * 6, 0.9, 2.2);
      }
    }
    skids.tick(dt); smoke.tick(dt);
  });
  return (
    <>
      <group ref={root} scale={1}>
        <mesh rotation-x={-Math.PI / 2} position-y={0.03}><planeGeometry args={[2.6, 5.6]} /><meshBasicMaterial color="#000" transparent opacity={0.35} depthWrite={false} /></mesh>
        <group ref={body}><primitive object={chassis} /></group>
      </group>
      <primitive object={skids.mesh} /><primitive object={smoke.mesh} />
    </>
  );
}

// R3F's orthographic frustum is in CSS pixels; zoom = 1/S makes one pixel = S world units
function Frustum({ L }: { L: Layout }) {
  const { camera } = useThree();
  useEffect(() => { camera.zoom = 1 / L.S; camera.up.set(0, 0, -1); camera.updateProjectionMatrix(); }, [camera, L]);
  return null;
}

export default function RoadCar() {
  const [L, setL] = useState<Layout | null>(null);
  const [still, setStill] = useState(false);
  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)'); setStill(q.matches);
    const on = () => setL(measure());
    on();
    const ro = new ResizeObserver(on); ro.observe(document.body);
    return () => ro.disconnect();
  }, []);
  if (!L) return null;
  return (
    <div className="rs-canvas" aria-hidden>
      <Canvas orthographic dpr={[1, 1.5]} gl={{ alpha: true }} camera={{ position: [0, 60, 0], near: 1, far: 200 }}>
        <Frustum L={L} />
        <ambientLight intensity={0.9} />
        <hemisphereLight args={['#fff1e0', '#2a2030', 0.8]} />
        <directionalLight position={[-12, 40, -8]} intensity={2.2} color="#ffd9b0" />
        <Road L={L} />
        <Driver L={L} still={still} />
      </Canvas>
    </div>
  );
}
