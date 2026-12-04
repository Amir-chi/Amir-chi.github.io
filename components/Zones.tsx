'use client';
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { PROJECTS, type Project } from '@/lib/content';
import { FLAT_H, LIGHTHOUSE, ROAD_W, ZONES, heightAt } from '@/lib/map';
import { ROCK_MAT, rockGeo, roadY } from './Island';
const CAVE_ROCKS = [5, 6, 7, 8].map(rockGeo);
import { closeProject, discover, game, openProject, useGame } from '@/lib/game';
import { chime } from '@/lib/audio';

// Each project is a zone: a display booth facing the road, themed props around it, and a glowing pad on the road.
// Driving through the pad opens the project panel (the car keeps moving); driving away closes it.
// Zone-local frame: booth at the origin, +Z points at the road (which runs roughly along local X at z = padDist).
const OPEN_AT = 6, CLOSE_AT = 16, DISCOVER_AT = 34;
const VISITED = '#2fd18f', INK = '#1d1424';
const near = (x: number, z: number, r: number) => Math.hypot(game.car.x - x, game.car.z - z) < r;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// booth screen: project photo on the right, title block on the left (text drawn first, photo added once loaded)
function screenTexture(p: Project, i: number) {
  const draw = (g: CanvasRenderingContext2D, img?: HTMLImageElement) => {
    g.fillStyle = INK; g.fillRect(0, 0, 1024, 576);
    const tw = img ? 400 : 880;
    if (img) {
      const x0 = 500, w = 1024 - x0, k = Math.max(w / img.width, 576 / img.height);
      g.drawImage(img, x0 + (w - img.width * k) / 2, 0, img.width * k, img.height * k);
      const fade = g.createLinearGradient(x0, 0, x0 + 120, 0); fade.addColorStop(0, INK); fade.addColorStop(1, INK + '00');
      g.fillStyle = fade; g.fillRect(x0, 0, 160, 576);
      g.fillStyle = INK; g.fillRect(0, 0, x0, 576);
    }
    g.fillStyle = p.color; g.fillRect(0, 0, 28, 576);
    g.font = '700 54px system-ui, sans-serif'; g.fillText(String(i + 1).padStart(2, '0'), 80, 120);
    g.font = '800 96px system-ui, sans-serif'; g.fillStyle = '#fff'; g.fillText(p.title, 80, 250, tw);
    g.font = '400 40px system-ui, sans-serif'; g.fillStyle = '#ffffffcc'; g.fillText(p.tagline, 80, 320, tw);
    g.font = '500 30px system-ui, sans-serif'; g.fillStyle = '#ffffff88'; g.fillText(p.tech.slice(0, 3).join('  ·  '), 80, 480, tw);
  };
  const tex = canvasTex(1024, 576, (g) => draw(g));
  const src = p.images[0]?.src;
  if (src) {
    const img = new Image();
    img.onload = () => { draw((tex.image as HTMLCanvasElement).getContext('2d')!, img); tex.needsUpdate = true; };
    img.src = src;
  }
  return tex;
}

const Box = ({ p, s, c, e }: { p: [number, number, number]; s: [number, number, number]; c: string; e?: number }) => (
  <mesh position={p} castShadow receiveShadow>
    <boxGeometry args={s} /><meshStandardMaterial color={c} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0} />
  </mesh>
);
// static structure: every mesh inside gets a convex collider
const Solid = ({ children }: { children: ReactNode }) => <RigidBody type="fixed" colliders="hull">{children}</RigidBody>;

function Booth({ p, i, accent }: { p: Project; i: number; accent: string }) {
  const tex = useMemo(() => screenTexture(p, i), [p, i]);
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[3.6, 2.6, 0.3]} position={[0, 2.6, -1]} />
        <CuboidCollider args={[1.8, 0.5, 0.6]} position={[0, 0.5, 1.4]} />
      </RigidBody>
      <mesh position={[0, 0.15, 0]} receiveShadow castShadow><cylinderGeometry args={[4.6, 4.8, 0.3, 40]} /><meshStandardMaterial color="#f0dcc0" /></mesh>
      <Box p={[0, 3.2, -1]} s={[7.2, 4.3, 0.3]} c={INK} />
      <mesh position={[0, 3.2, -0.84]}><planeGeometry args={[6.8, 3.83]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      {[-2.8, 2.8].map((x) => <Box key={x} p={[x, 0.7, -1]} s={[0.3, 1, 0.3]} c={INK} />)}
      <Box p={[0, 5.55, -0.4]} s={[7.8, 0.3, 1.8]} c={accent} />
      <Box p={[0, 0.55, 1.4]} s={[3.6, 0.8, 1.2]} c={accent} />
      <Box p={[0, 0.98, 1.4]} s={[3.8, 0.08, 1.4]} c="#f7efe2" />
      <Box p={[3.9, 4.5, -1]} s={[0.16, 9, 0.16]} c={INK} />
      <mesh position={[3.9, 9.2, -1]}><sphereGeometry args={[0.45, 20, 14]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
    </>
  );
}

// ---- themed props, one per project --------------------------------------------------------------

// Satellite dish: concrete footing, tapered pedestal, a turntable with a yoke (turns = azimuth),
// and on the yoke axle a solid parabolic reflector with a rim, back frame, counterweight and a feed held by four struts.
const F = 1.45, R = 2.1; // focal length and rim radius: profile y = r² / 4F
const DISH_GEO = (() => {
  const front = Array.from({ length: 13 }, (_, k) => { const r = (k / 12) * R; return new THREE.Vector2(r, (r * r) / (4 * F)); });
  const back = front.slice().reverse().map((v) => new THREE.Vector2(v.x * 0.98, v.y - 0.1)); // closed profile: a shell with thickness
  return new THREE.LatheGeometry([...front, ...back, new THREE.Vector2(0, -0.1)], 40);
})();
const RIM_Y = (R * R) / (4 * F);
const STRUTS = [0, 1, 2, 3].map((k) => {
  const a = (k / 4) * Math.PI * 2 + Math.PI / 4, from = new THREE.Vector3(Math.cos(a) * R * 0.92, RIM_Y * 0.85, Math.sin(a) * R * 0.92), to = new THREE.Vector3(0, F - 0.15, 0);
  const d = to.clone().sub(from);
  return { pos: from.clone().add(to).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
});
const WHITE = '#f4f1ea', STEEL = '#b9b4c4', DARK = '#4a4458';
function Dish({ x, z, s, phase }: { x: number; z: number; s: number; phase: number }) {
  const head = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null), led = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    head.current!.rotation.y = t * 0.35 + Math.sin(t * 0.4) * 0.6;    // sweeps round, speeding up and slowing down
    tilt.current!.rotation.x = 0.75 + Math.sin(t * 0.7) * 0.3;         // and nods up and down
    led.current!.color.set(Math.sin(t * 4) > 0.6 ? '#ff3b3b' : '#4a0d10');
  });
  const M = ({ c, r = 0.6, m = 0 }: { c: string; r?: number; m?: number }) => <meshStandardMaterial color={c} roughness={r} metalness={m} />;
  return (
    <group position={[x, 0, z]} scale={s}>
      <Solid>
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow><boxGeometry args={[2.4, 0.4, 2.4]} /><M c="#d8d2c6" r={1} /></mesh>
        <mesh position={[0, 2.1, 0]} castShadow><cylinderGeometry args={[0.32, 0.5, 3.4, 16]} /><M c={WHITE} /></mesh>
      </Solid>
      <mesh position={[0, 0.48, 0]}><cylinderGeometry args={[0.62, 0.62, 0.16, 16]} /><M c={STEEL} m={0.4} /></mesh>
      <group ref={head} position={[0, 3.8, 0]}>
        {/* turntable + yoke */}
        <mesh castShadow><cylinderGeometry args={[0.55, 0.55, 0.3, 20]} /><M c={STEEL} m={0.4} /></mesh>
        <mesh position={[0, 0.3, 0]} castShadow><boxGeometry args={[1.5, 0.3, 0.7]} /><M c={WHITE} /></mesh>
        {[-1, 1].map((k) => <mesh key={k} position={[k * 0.68, 0.95, 0]} castShadow><boxGeometry args={[0.16, 1.3, 0.55]} /><M c={WHITE} /></mesh>)}
        <group ref={tilt} position={[0, 1.45, 0]}>
          {/* axle through the yoke arms */}
          <mesh rotation-z={Math.PI / 2}><cylinderGeometry args={[0.13, 0.13, 1.6, 12]} /><M c={DARK} m={0.5} /></mesh>
          {/* counterweight behind the axle */}
          <mesh position={[0, -0.55, 0]} castShadow><boxGeometry args={[0.6, 0.5, 0.5]} /><M c={DARK} /></mesh>
          <group position={[0, 0.25, 0]}>
            {/* back hub ties the reflector to the axle */}
            <mesh position={[0, -0.05, 0]} castShadow><cylinderGeometry args={[0.45, 0.3, 0.35, 16]} /><M c={STEEL} m={0.3} /></mesh>
            <mesh geometry={DISH_GEO} position={[0, 0.2, 0]} castShadow receiveShadow><meshStandardMaterial color={WHITE} roughness={0.45} side={THREE.DoubleSide} /></mesh>
            <mesh position={[0, 0.2 + RIM_Y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[R, 0.06, 8, 48]} /><M c={STEEL} m={0.3} /></mesh>
            <group position={[0, 0.2, 0]}>
              {STRUTS.map((st, k) => <mesh key={k} position={st.pos} quaternion={st.q}><cylinderGeometry args={[0.035, 0.035, st.len, 6]} /><M c={DARK} /></mesh>)}
              {/* feed horn + receiver at the focus */}
              <mesh position={[0, F - 0.05, 0]} castShadow><cylinderGeometry args={[0.12, 0.2, 0.35, 12]} /><M c="#7b8cff" /></mesh>
              <mesh position={[0, F + 0.2, 0]} castShadow><boxGeometry args={[0.3, 0.2, 0.3]} /><M c={DARK} /></mesh>
              <mesh position={[0, F + 0.36, 0]}><sphereGeometry args={[0.07, 10, 8]} /><meshBasicMaterial ref={led} toneMapped={false} /></mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function Radar() {
  return (
    <>
      <Dish x={-9} z={-4} s={1.15} phase={0} />
      <Dish x={-15} z={-1} s={0.85} phase={2.1} />
      <Dish x={9} z={-4} s={1} phase={4.3} />
      <Dish x={14.5} z={-0.5} s={0.75} phase={1.2} />
    </>
  );
}

const PLATE_TXT = '۱۲ ب ۳۴۵', PLATE_CODE = '۶۷';
function drawPlate(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.lineWidth = 6; g.strokeStyle = INK; g.strokeRect(x, y, w, h);
  g.fillStyle = '#1b4fa8'; g.fillRect(x + 4, y + 4, w * 0.1, h - 8);
  g.fillStyle = INK; g.font = `800 ${h * 0.62}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(PLATE_TXT, x + w * 0.15, y + h * 0.54); g.fillRect(x + w * 0.78, y + 4, 4, h - 8); g.fillText(PLATE_CODE, x + w * 0.81, y + h * 0.56);
}
function drawAnpr(c: HTMLCanvasElement, mode: number, t: number) {
  const g = c.getContext('2d')!, W = 1024, H = 512;
  g.fillStyle = '#0f0b17'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = mode === 2 ? '#2fd18f' : mode === 1 ? '#ffb000' : '#ffffff66'; g.beginPath(); g.arc(46, 52, 12, 0, 7); g.fill();
  g.font = '700 34px system-ui, sans-serif'; g.fillStyle = '#fff'; g.fillText('PLATE READER · LIVE', 72, 64);
  g.font = '500 26px system-ui, sans-serif'; g.fillStyle = '#ffffff88'; g.textAlign = 'right'; g.fillText('YOLOv8 + OCR', W - 40, 64); g.textAlign = 'left';
  if (mode === 0) {
    g.font = '600 52px system-ui, sans-serif'; g.fillStyle = '#ffffffaa'; g.fillText('Drive up to the camera →', 60, 280);
    g.font = '400 30px system-ui, sans-serif'; g.fillStyle = '#ffffff66'; g.fillText('It will detect your car and read its plate', 60, 340);
  } else if (mode === 1) {
    // viewfinder with a sweeping scan line and a hunting detection box
    g.strokeStyle = '#ffb000'; g.lineWidth = 4; g.strokeRect(60, 110, 600, 340);
    const y = 110 + ((t * 300) % 340); g.fillStyle = '#ffb00055'; g.fillRect(60, y, 600, 6);
    const bx = 220 + Math.sin(t * 3) * 60, by = 300 + Math.cos(t * 2.3) * 30;
    g.setLineDash([12, 10]); g.strokeRect(bx, by, 260, 70); g.setLineDash([]);
    g.font = '700 44px system-ui, sans-serif'; g.fillStyle = '#ffb000'; g.fillText('Detecting…', 700, 250);
    g.font = '400 28px system-ui, sans-serif'; g.fillStyle = '#ffffff88'; g.fillText('vehicle in frame', 700, 300);
  } else {
    g.strokeStyle = '#2fd18f'; g.lineWidth = 4; g.strokeRect(60, 110, 600, 340);
    drawPlate(g, 130, 230, 460, 100);
    g.lineWidth = 6; g.strokeStyle = '#2fd18f'; g.strokeRect(118, 218, 484, 124);
    g.font = '700 26px system-ui, sans-serif'; g.fillStyle = '#2fd18f'; g.fillText('plate 0.97', 118, 206);
    g.font = '800 56px system-ui, sans-serif'; g.fillStyle = '#fff'; g.fillText(PLATE_TXT + ' ' + PLATE_CODE, 700, 220);
    g.font = '600 32px system-ui, sans-serif'; g.fillStyle = '#2fd18f'; g.fillText('✓ Read · 98.7%', 700, 280);
    g.fillStyle = '#ffffffaa'; g.font = '400 28px system-ui, sans-serif'; g.fillText('Barrier: OPEN', 700, 330); g.fillText('on-device · 38 ms', 700, 372);
  }
}

function Plate({ padDist }: { padDist: number }) {
  const arm = useRef<THREE.Group>(null), zone = useRef<THREE.Group>(null);
  // live ANPR screen: idle → scanning as the car approaches → plate read, barrier up
  const screen = useMemo(() => canvasTex(1024, 512, () => {}), []);
  const st = useRef({ last: -1, read: 0 }), wp = new THREE.Vector3(), lp = new THREE.Vector3();
  const cam = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null), led = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }, dt) => {
    zone.current!.getWorldPosition(wp);
    const d = Math.hypot(game.car.x - wp.x, game.car.z - wp.z), t = clock.elapsedTime;
    const mode = d < 11 ? 2 : d < 30 ? 1 : 0;
    if (mode === 2) st.current.read = t; // stays "read" for a while after passing
    const shown = mode === 2 || t - st.current.read < 4 ? 2 : mode;
    arm.current!.rotation.x = THREE.MathUtils.damp(arm.current!.rotation.x, shown === 2 ? -1.3 : 0, 4, dt);
    // camera head: sweeps the road while idle, locks on and follows the car when it's close
    const c = cam.current!;
    lp.set(game.car.x, wp.y + 0.8, game.car.z); c.parent!.worldToLocal(lp); lp.sub(c.position);
    const track = d < 40;
    const yaw = track ? Math.atan2(lp.x, lp.z) : Math.PI * 0.5 + Math.sin(t * 0.6) * 0.9;
    const pitch = track ? Math.atan2(-lp.y, Math.hypot(lp.x, lp.z)) : 0.35;
    let dy = yaw - c.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.rotation.y += dy * (1 - Math.exp(-(track ? 6 : 2) * dt));
    tilt.current!.rotation.x = THREE.MathUtils.damp(tilt.current!.rotation.x, pitch, 4, dt);
    led.current!.color.set(track && Math.sin(t * 8) > 0 ? '#ff3040' : '#4a1018');
    if (d > 60 || t - st.current.last < 0.1) return;
    st.current.last = t;
    drawAnpr(screen.image as HTMLCanvasElement, shown, t); screen.needsUpdate = true;
  });
  const bz = padDist - ROAD_W / 2 - 1;
  return (
    <group>
      <group ref={zone} position={[-9, 0, padDist]} />
      <Solid>
        <Box p={[-9, 1.4, bz - 0.6]} s={[2.6, 2.8, 2.2]} c="#f7efe2" />
      </Solid>
      <Box p={[-9, 2.9, bz - 0.6]} s={[3, 0.2, 2.6]} c="#ffb000" />
      <Box p={[-7.4, 0.6, bz]} s={[0.4, 1.2, 0.4]} c={INK} />
      <group ref={arm} position={[-7.4, 1.1, bz]}>
        <Box p={[0, 0, ROAD_W / 2 + 0.6]} s={[0.2, 0.2, ROAD_W + 1.2]} c="#ff6074" />
      </group>
      <Box p={[-11, 2.5, padDist + ROAD_W / 2 + 1.5]} s={[0.15, 5, 0.15]} c={INK} />
      <group ref={cam} position={[-11, 5, padDist + ROAD_W / 2 + 1.5]}>
        <group ref={tilt}>
          <Box p={[0, 0, 0.1]} s={[0.55, 0.45, 1]} c="#c9c3d6" />
          <Box p={[0, 0.27, 0.15]} s={[0.7, 0.06, 1.2]} c={INK} />
          <mesh position={[0, 0, 0.62]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.17, 0.2, 0.08, 16]} /><meshStandardMaterial color="#1b2a3a" roughness={0.2} /></mesh>
          <mesh position={[0.2, 0.14, 0.61]}><sphereGeometry args={[0.05, 8, 6]} /><meshBasicMaterial ref={led} color="#ff3040" toneMapped={false} /></mesh>
        </group>
      </group>
      {/* scanner screen beside the road, angled toward oncoming cars */}
      <group position={[7.5, 0, bz - 1.5]} rotation-y={-0.35}>
        <Solid>{[-2.6, 2.6].map((x) => <Box key={x} p={[x, 1.6, -0.1]} s={[0.22, 3.2, 0.22]} c={INK} />)}</Solid>
        <Box p={[0, 3.8, -0.12]} s={[6.1, 3.2, 0.2]} c={INK} />
        <mesh position={[0, 3.8, 0.0]}><planeGeometry args={[5.8, 2.9]} /><meshBasicMaterial map={screen} toneMapped={false} /></mesh>
        <Box p={[0, 5.55, -0.1]} s={[6.3, 0.3, 0.5]} c="#ffb000" />
      </group>
    </group>
  );
}

function SmartHome() {
  const glow = useRef<THREE.MeshStandardMaterial>(null), zone = useRef<THREE.Group>(null);
  const wp = new THREE.Vector3();
  useFrame((_, dt) => {
    zone.current!.getWorldPosition(wp);
    glow.current!.emissiveIntensity = THREE.MathUtils.damp(glow.current!.emissiveIntensity, near(wp.x, wp.z, 22) ? 2.2 : 0, 3, dt);
  });
  return (
    <group ref={zone} position={[-9, 0, -3]}>
      <Solid>
        <Box p={[0, 1.7, 0]} s={[6, 3.4, 5]} c="#f7efe2" />
        <mesh position={[0, 4.4, 0]} rotation-y={Math.PI / 4} castShadow><coneGeometry args={[4.6, 2.2, 4]} /><meshStandardMaterial color="#c0503a" flatShading /></mesh>
      </Solid>
      {[-1.6, 1.6].map((x) => (
        <mesh key={x} position={[x, 2, 2.52]}><planeGeometry args={[1.2, 1.1]} /><meshStandardMaterial ref={x < 0 ? glow : undefined} color="#ffd36b" emissive="#ffb000" emissiveIntensity={0} /></mesh>
      ))}
      <Box p={[0, 1.1, 2.52]} s={[1, 2.2, 0.05]} c="#8a5a3c" />
      <Box p={[2.4, 5.3, -1]} s={[0.6, 1.4, 0.6]} c="#8a5a3c" />
      <Box p={[-4.5, 0.6, 2]} s={[0.15, 1.2, 0.15]} c={INK} />
      <mesh position={[-4.5, 1.35, 2]}><sphereGeometry args={[0.28, 12, 8]} /><meshStandardMaterial color="#7be0ff" emissive="#7be0ff" emissiveIntensity={1.5} /></mesh>
    </group>
  );
}

function Kiosk() {
  return (
    <>
      <Solid>
        <Box p={[-9, 3, -6]} s={[10, 6, 4]} c="#e8e2d6" />
        <Box p={[9, 2.2, -6]} s={[8, 4.4, 4]} c="#d6cfc2" />
        <Box p={[6, 1.3, 1]} s={[1.2, 2.6, 0.8]} c="#163e58" />
      </Solid>
      {[-12, -9, -6].map((x) => <Box key={x} p={[x, 3, -3.98]} s={[1.6, 3.6, 0.05]} c="#3d8bb8" e={0.4} />)}
      {[7, 11].map((x) => <Box key={x} p={[x, 2.2, -3.98]} s={[2, 2.2, 0.05]} c="#3d8bb8" e={0.4} />)}
      <Box p={[6, 1.7, 1.41]} s={[0.9, 1, 0.02]} c="#7bc4ff" e={1.2} />
      <Box p={[-9, 6.4, -6]} s={[3, 0.8, 0.2]} c="#215d7b" />
    </>
  );
}

// Dungeon: the zone IS the cave. A big rocky mountain behind, a stone portal facing the road,
// the project's screen hung as a sign over the mouth, torches either side.
function mountainGeo() {
  const g = new THREE.ConeGeometry(15, 17, 18, 8), p = g.attributes.position, col: number[] = [];
  const rock = new THREE.Color('#857a6d'), dark = new THREE.Color('#62584f'), moss = new THREE.Color('#6f9e45'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), h = (y + 8.5) / 17;
    const k = 1 + 0.22 * Math.sin(a * 5 + h * 4) + 0.12 * Math.sin(a * 11 - h * 9) * (h < 0.98 ? 1 : 0);
    p.setXYZ(i, x * k, y + Math.sin(a * 7) * 0.8 * (1 - h), z * k * 0.8);
    c.copy(rock).lerp(dark, (Math.sin(a * 9 + h * 13) * 0.5 + 0.5) * 0.6).lerp(moss, Math.max(0, 0.35 - h) * 2.4);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.translate(0, 8.5 - 1.2, 0); g.computeVertexNormals();
  return g;
}

// Dungeon's sign: two weathered planks with carved, gilded lettering and crossed swords
function dungeonSign(p: Project) {
  return canvasTex(1024, 512, (g) => {
    for (let k = 0; k < 2; k++) { // two planks, grain lines, dark edges
      const y = k * 256, grd = g.createLinearGradient(0, y, 0, y + 256);
      grd.addColorStop(0, '#6b4528'); grd.addColorStop(0.5, '#7d5230'); grd.addColorStop(1, '#5a3820');
      g.fillStyle = grd; g.fillRect(0, y, 1024, 256);
      g.strokeStyle = '#4a2e1a55'; g.lineWidth = 3;
      for (let l = 0; l < 9; l++) { g.beginPath(); g.moveTo(0, y + 20 + l * 27); g.bezierCurveTo(300, y + 10 + l * 29, 700, y + 34 + l * 25, 1024, y + 22 + l * 27); g.stroke(); }
      g.fillStyle = '#2e1c10'; g.fillRect(0, y + 250, 1024, 8);
    }
    g.strokeStyle = '#2e1c10'; g.lineWidth = 16; g.strokeRect(8, 8, 1008, 496);
    [[60, 60], [964, 60], [60, 452], [964, 452]].forEach(([x, y]) => { g.fillStyle = '#3a3a40'; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill(); g.fillStyle = '#8a8a90'; g.beginPath(); g.arc(x - 4, y - 4, 5, 0, 7); g.fill(); });
    // crossed swords
    const sword = (a: number) => {
      g.save(); g.translate(512, 128); g.rotate(a);
      g.fillStyle = '#d8dde4'; g.beginPath(); g.moveTo(-7, -80); g.lineTo(0, -98); g.lineTo(7, -80); g.lineTo(7, 40); g.lineTo(-7, 40); g.fill();
      g.fillStyle = '#e0a630'; g.fillRect(-30, 40, 60, 10); g.fillStyle = '#4a2e1a'; g.fillRect(-6, 50, 12, 34); g.fillStyle = '#e0a630'; g.beginPath(); g.arc(0, 90, 9, 0, 7); g.fill();
      g.restore();
    };
    sword(-0.7); sword(0.7);
    // carved title: dark inset, then gold face
    g.textAlign = 'center'; g.font = '700 150px "Palatino Linotype", "Book Antiqua", Georgia, serif';
    g.fillStyle = '#2a170b'; g.fillText(p.title.toUpperCase(), 516, 386);
    const gold = g.createLinearGradient(0, 260, 0, 390); gold.addColorStop(0, '#ffe39a'); gold.addColorStop(0.55, '#e0a630'); gold.addColorStop(1, '#9a6a18');
    g.fillStyle = gold; g.fillText(p.title.toUpperCase(), 512, 380);
    g.font = 'italic 600 44px "Palatino Linotype", Georgia, serif'; g.fillStyle = '#f0d9b0'; g.fillText(p.tagline, 512, 460);
  });
}

function Cave({ p, i, accent }: { p: Project; i: number; accent: string }) {
  const fire = useRef<THREE.Group>(null), sign = useRef<THREE.Group>(null);
  useFrame(({ clock }) => sign.current && (sign.current.rotation.x = Math.sin(clock.elapsedTime * 1.3) * 0.04));
  useFrame(({ clock }) => fire.current!.children.forEach((f, k) => f.scale.setScalar(0.85 + 0.3 * Math.sin(clock.elapsedTime * 11 + k * 2) * Math.sin(clock.elapsedTime * 7 + k))));
  const { mountain, stones, tex } = useMemo(() => {
    // portal: an arch of chunky stone blocks
    const stones: { p: [number, number, number]; r: number; s: number }[] = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (k / 10);
      stones.push({ p: [Math.cos(a) * 3.4, Math.sin(a) * 3.9, 0], r: a - Math.PI / 2, s: 0.95 + (k % 3) * 0.12 });
    }
    return { mountain: mountainGeo(), stones, tex: dungeonSign(p) };
  }, [p]);
  return (
    <group position={[0, 0, -2]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[9, 6, 6]} position={[0, 6, -9]} />
        {[-3.6, 3.6].map((x) => <CuboidCollider key={x} args={[1, 2.5, 1]} position={[x, 2.5, 0.2]} />)}
      </RigidBody>
      <mesh geometry={mountain} position={[0, 0, -11]} castShadow receiveShadow><meshStandardMaterial vertexColors flatShading roughness={1} /></mesh>
      {/* portal arch */}
      {stones.map((st, k) => (
        <mesh key={k} position={st.p} rotation-z={st.r} scale={st.s} castShadow>
          <boxGeometry args={[1.3, 1.2, 1.6]} /><meshStandardMaterial color={k % 2 ? '#9a8f80' : '#8a7f72'} flatShading />
        </mesh>
      ))}
      {[-3.4, 3.4].map((x) => <mesh key={x} position={[x, 0.2, 0]} castShadow><boxGeometry args={[1.6, 0.8, 1.8]} /><meshStandardMaterial color="#7d7266" flatShading /></mesh>)}
      {/* the dark mouth and the tunnel going into the mountain */}
      {/* the mouth sits inside the arch (stones span z ±0.8), in front of the mountain's base, so the hill never shows through */}
      <mesh position={[0, -0.05, 0.6]}><circleGeometry args={[3.3, 28, 0, Math.PI]} /><meshBasicMaterial color="#07040b" /></mesh>
      <mesh position={[0, 0.01, -1.6]} rotation-x={-Math.PI / 2}><planeGeometry args={[6.4, 4.4]} /><meshBasicMaterial color="#0d0810" /></mesh>
      <mesh position={[0, 0, -4.5]} rotation-x={Math.PI / 2}><cylinderGeometry args={[3.2, 3.2, 8.4, 20, 1, true, -Math.PI / 2, Math.PI]} /><meshBasicMaterial color="#030206" side={THREE.DoubleSide} /></mesh>
      {/* sign hanging from the arch on two iron chains, swinging a little */}
      {[-4.4, 4.4].map((x) => <Box key={x} p={[x, 3.8, 1.1]} s={[0.34, 7.6, 0.34]} c="#5a3a28" />)}
      <Box p={[0, 7.55, 1.1]} s={[9.6, 0.36, 0.42]} c="#5a3a28" />
      <group ref={sign} position={[0, 6.3, 1.1]}>
        {[-2.2, 2.2].map((x) => Array.from({ length: 4 }, (_, k) => (
          <mesh key={`${x}${k}`} position={[x, 0.15 + k * 0.32, 0]} rotation-y={k % 2 ? Math.PI / 2 : 0}><torusGeometry args={[0.11, 0.035, 6, 10]} /><meshStandardMaterial color="#3a3a40" metalness={0.6} roughness={0.5} /></mesh>
        )))}
        <group position-y={-1.05}>
          <mesh castShadow><boxGeometry args={[5.4, 2.7, 0.22]} /><meshStandardMaterial color="#4a2e1a" roughness={0.9} /></mesh>
          <mesh position-z={0.115}><planeGeometry args={[5.4, 2.7]} /><meshStandardMaterial map={tex} roughness={0.85} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.18} /></mesh>
          <mesh position={[0, -1.42, 0.05]}><boxGeometry args={[5.4, 0.1, 0.24]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.8} /></mesh>
        </group>
      </group>
      {[-3.4, 3.4].map((x) => <Box key={x} p={[x, 2.4, 1.6]} s={[0.2, 2.4, 0.2]} c="#4a3d41" />)}
      <group ref={fire}>
        {[-3.4, 3.4].map((x) => (
          <mesh key={x} position={[x, 3.95, 1.6]}><coneGeometry args={[0.3, 0.9, 6]} /><meshBasicMaterial color="#ffb000" toneMapped={false} /></mesh>
        ))}
      </group>
      <pointLight position={[0, 2.5, 2.5]} color="#ff9a3c" intensity={22} distance={14} />
      {/* scattered boulders at the foot */}
      {[[-7, 0.6, 1, 1.3], [6.5, 0.5, 2, 1], [-5.5, 0.4, 3.5, 0.7], [8.5, 0.9, -1, 1.6]].map(([x, y, z, s], k) => (
        <mesh key={k} geometry={CAVE_ROCKS[k % 4]} material={ROCK_MAT} position={[x, y - s * 0.3, z]} scale={[s * 1.3, s, s * 1.1]} castShadow receiveShadow />
      ))}
    </group>
  );
}

function Lighthouse() {
  const beam = useRef<THREE.Group>(null);
  useFrame((_, dt) => { beam.current!.rotation.y += dt * 0.9; });
  return (
    <group position={[-6, 0, -9]}>
      <Solid>
        <mesh position={[0, 1.2, 0]} castShadow receiveShadow><cylinderGeometry args={[5, 7, 2.4, 10]} /><meshStandardMaterial color="#8aa84f" flatShading /></mesh>
        {[0, 1, 2, 3, 4].map((k) => (
          <mesh key={k} position={[0, 3.3 + k * 1.6, 0]} castShadow><cylinderGeometry args={[1.25 - k * 0.12, 1.37 - k * 0.12, 1.6, 14]} /><meshStandardMaterial color={k % 2 ? '#f7efe2' : '#c0503a'} /></mesh>
        ))}
      </Solid>
      <mesh position={[0, 11.6, 0]}><cylinderGeometry args={[0.9, 0.9, 1.2, 12]} /><meshBasicMaterial color="#fff3b0" toneMapped={false} /></mesh>
      <mesh position={[0, 12.6, 0]} castShadow><coneGeometry args={[1.2, 1, 12]} /><meshStandardMaterial color={INK} /></mesh>
      <group ref={beam} position={[0, 11.6, 0]}>
        <mesh position={[0, 0, 7]} rotation-x={Math.PI / 2}><coneGeometry args={[1.8, 14, 16, 1, true]} /><meshBasicMaterial color="#fff3b0" transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} /></mesh>
      </group>
    </group>
  );
}

function Theme({ id, padDist }: { id: string; padDist: number }) {
  switch (id) {
    case 'radar': return <Radar />;
    case 'plate': return <Plate padDist={padDist} />;
    case 'smarthome': return <SmartHome />;
    case 'kiosk': return <Kiosk />;
    case 'dungeon': return null; // the cave is the booth
    default: return null;
  }
}

// flat ring/disc laid in world xz and draped onto the road surface, so it never sinks into a slope
const drape = (g: THREE.BufferGeometry, x: number, z: number, lift: number) => {
  g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) p.setY(k, roadY(p.getX(k), p.getZ(k)) + lift);
  return g;
};
// vertical glow: opaque at the ground, fading out upwards
const beamMat = (color: string) => new THREE.ShaderMaterial({
  uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: 0.4 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying float v; void main() { v = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 uC; uniform float uA; varying float v; void main() { gl_FragColor = vec4(uC, pow(1.0 - v, 2.0) * uA); }',
});

// the trigger zone on the road in front of each project: a glowing ring + soft fill on the road, and a beam of light
function Pad({ x, z, color, i }: { x: number; z: number; color: string; i: number }) {
  const { ring, fill, beam, y } = useMemo(() => ({
    ring: drape(new THREE.RingGeometry(OPEN_AT - 1.3, OPEN_AT - 0.6, 64, 1), x, z, 0.08),
    fill: drape(new THREE.CircleGeometry(OPEN_AT - 1.3, 48), x, z, 0.06),
    beam: beamMat(color), y: roadY(x, z),
  }), [x, z, color]);
  const m = useRef<THREE.MeshBasicMaterial>(null), f = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const s = Math.sin(clock.elapsedTime * 3 + i);
    m.current!.opacity = 0.75 + 0.25 * s; f.current!.opacity = 0.14 + 0.06 * s; beam.uniforms.uA.value = 0.32 + 0.12 * s;
  });
  return (
    <>
      <mesh geometry={ring} renderOrder={2}><meshBasicMaterial ref={m} color={color} transparent toneMapped={false} depthWrite={false} polygonOffset polygonOffsetFactor={-2} /></mesh>
      <mesh geometry={fill} renderOrder={2}><meshBasicMaterial ref={f} color={color} transparent toneMapped={false} depthWrite={false} polygonOffset polygonOffsetFactor={-1} /></mesh>
      <mesh position={[x, y + 2, z]} material={beam} renderOrder={3}><cylinderGeometry args={[OPEN_AT - 0.95, OPEN_AT - 0.95, 4, 48, 1, true]} /></mesh>
    </>
  );
}

export default function Zones() {
  const g = useGame();
  const armed = useRef(ZONES.map(() => true));
  const { mesh: confetti, burst } = useConfetti();
  useFrame(() => {
    if (game.phase !== 'drive') return;
    ZONES.forEach((zn, i) => {
      if (!game.discovered.has(zn.id) && near(zn.x, zn.z, DISCOVER_AT)) discover(zn.id);
      const d = Math.hypot(game.car.x - zn.pad[0], game.car.z - zn.pad[1]);
      if (d < OPEN_AT && armed.current[i]) {
        armed.current[i] = false;
        if (!game.visited.has(zn.id)) { chime(); burst(zn.pad[0], roadY(zn.pad[0], zn.pad[1]), zn.pad[1], PROJECTS[i].color); } // first find: reward
        openProject(zn.id);
      }
      else if (d > CLOSE_AT && !armed.current[i]) { armed.current[i] = true; if (game.open === zn.id) closeProject(); }
    });
  });
  return (
    <>
      <primitive object={confetti} />
      {/* landmark on the old 'more' hill */}
      <group position={[LIGHTHOUSE[0] + 6, heightAt(LIGHTHOUSE[0], LIGHTHOUSE[1]) - 1, LIGHTHOUSE[1] + 9]}><Lighthouse /></group>
      {ZONES.map((zn, i) => {
        const p = PROJECTS[i], accent = g.visited.has(p.id) ? VISITED : p.color;
        return (
          <group key={zn.id}>
            <group position={[zn.x, FLAT_H[i + 1], zn.z]} rotation-y={zn.yaw}>
              {zn.id === 'dungeon' ? <Cave p={p} i={i} accent={accent} /> : zn.id !== 'radar' && <Booth p={p} i={i} accent={accent} />}
              <Theme id={zn.id} padDist={zn.padDist} />
            </group>
            <Pad x={zn.pad[0]} z={zn.pad[1]} color={accent} i={i} />
          </group>
        );
      })}
    </>
  );
}

// confetti burst over a pad the first time its project is found (pooled, gravity + spin, shrinks out)
const BITS = 160;
function useConfetti() {
  const api = useMemo(() => {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), BITS);
    mesh.frustumCulled = false;
    const bits = Array.from({ length: BITS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), age: 9 }));
    const o = new THREE.Object3D(), c = new THREE.Color(), pal = ['#ffb000', '#ff7a3d', '#2fd18f', '#7b8cff', '#ff6b8b', '#ffffff'];
    const burst = (x: number, y: number, z: number, color: string) => bits.forEach((b, i) => {
      const a = Math.random() * 6.283, s = 2 + Math.random() * 4;
      b.p.set(x, y + 0.5, z); b.v.set(Math.cos(a) * s * 0.5, 6 + Math.random() * 5, Math.sin(a) * s * 0.5);
      b.r.set(Math.random() * 9, Math.random() * 9, Math.random() * 9); b.age = 0;
      mesh.setColorAt(i, c.set(i % 3 === 0 ? color : pal[i % pal.length]));
      mesh.instanceColor!.needsUpdate = true;
    });
    for (let i = 0; i < BITS; i++) { o.scale.setScalar(0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set('#fff')); }
    const tick = (dt: number) => {
      let live = false;
      bits.forEach((b, i) => {
        if (b.age > 2.6) return;
        live = true; b.age += dt;
        b.v.y -= 9 * dt; b.v.multiplyScalar(1 - dt * 1.4); b.p.addScaledVector(b.v, dt);
        o.position.copy(b.p); o.rotation.set(b.r.x * b.age, b.r.y * b.age, b.r.z * b.age);
        o.scale.setScalar(b.age > 2.6 ? 0 : Math.min(1, (2.6 - b.age) * 2)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      });
      if (live) mesh.instanceMatrix.needsUpdate = true;
    };
    return { mesh, burst, tick };
  }, []);
  useFrame((_, dt) => api.tick(Math.min(dt, 0.05)));
  return api;
}
