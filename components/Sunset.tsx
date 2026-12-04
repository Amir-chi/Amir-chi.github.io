'use client';
import { useMemo, useRef } from 'react';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { SUNSET_SEC, game, setPhase } from '@/lib/game';
import { SEA_DIR, SUNSET_RING, SUNSET_STOP, heightAt } from '@/lib/map';
import { SKY_U, SUN_U } from './Nature';


// End of the tour: an arrow over the car and a glowing ring on the beach pull the player to the water;
// driving into the ring starts the sunset (Car takes over the wheel, Overlay fades to black and opens /site).
// Day → golden → dusk palettes for sky dome, background/fog and the hemisphere light.
const C = (h: string) => new THREE.Color(h);
const PAL = {
  top: [C('#6f9fe0'), C('#8a7ab8'), C('#3b2f6b')],
  mid: [C('#b9d3f0'), C('#f0a08a'), C('#c4567a')],
  horizon: [C('#ffd8b4'), C('#ffc070'), C('#ff8a50')],
  fog: [C('#ffd8b4'), C('#ffb880'), C('#e07a6a')],
  sky: [C('#dceaff'), C('#ffd0a8'), C('#d8a0b8')],
  ground: [C('#7a6a4a'), C('#7a5a4a'), C('#5a3a40')],
};
const SUN_CORE = [C('#fff6d0'), C('#ffe27a'), C('#ffb347')], SUN_GLOW = [C('#ffd890'), C('#ff9440'), C('#ff5a28')];
const ramp = (out: THREE.Color, [a, b, c]: THREE.Color[], t: number) => (t < 0.5 ? out.copy(a).lerp(b, t * 2) : out.copy(b).lerp(c, t * 2 - 1));

// ── sunset set dressing (built once, around the parking spot, out over the sea) ─────────────────────
const SIDE = [SEA_DIR[1], -SEA_DIR[0]];
const at = (along: number, side: number, y: number) => new THREE.Vector3(SUNSET_STOP[0] + SEA_DIR[0] * along + SIDE[0] * side, y, SUNSET_STOP[1] + SEA_DIR[1] * along + SIDE[1] * side);
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

// low-poly cloud banks: puffs merged per bank, shaded bottom (lit by the sun) → top (sky) by a 0..1 'h' attribute
const CLOUD_U = { uBot: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uA: { value: 0 } };
const CLOUD_BOT = [C('#ffffff'), C('#ffd08a'), C('#ffa060')], CLOUD_TOP = [C('#e8eef8'), C('#e39ab0'), C('#b0608a')];
function cloudBanks() {
  // long thin streaks (stratus) stacked over the horizon, a couple of wisps higher up
  const banks = [[330, -120, 16, 1.4], [360, 60, 22, 1.8], [300, 200, 13, 1.1], [400, -20, 34, 2.2], [380, -260, 28, 1.6], [420, 240, 46, 2], [350, 0, 60, 1.5], [440, -180, 70, 2.4]];
  return banks.map(([along, side, y, s]) => {
    const puffs = Array.from({ length: 9 }, (_, i) => {
      const g = new THREE.IcosahedronGeometry(1, 1);
      g.scale((16 + rnd() * 14) * s, (0.9 + rnd() * 0.9) * s, (6 + rnd() * 5) * s);
      g.translate((i - 4) * 13 * s + rnd() * 8, (rnd() - 0.5) * 1.6 * s, rnd() * 10 - 5);
      return g;
    });
    const g = mergeGeometries(puffs)!; g.computeBoundingBox();
    const { min, max } = g.boundingBox!, p = g.attributes.position;
    g.setAttribute('h', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => (p.getY(i) - min.y) / (max.y - min.y)), 1));
    return { g, pos: at(along, side, y), yaw: Math.atan2(SIDE[0], SIDE[1]) };
  });
}
const cloudMat = new THREE.ShaderMaterial({
  uniforms: CLOUD_U, transparent: true, depthWrite: false, fog: false,
  vertexShader: 'attribute float h; varying float vh; void main() { vh = h; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 uBot, uTop; uniform float uA; varying float vh; void main() { gl_FragColor = vec4(mix(uBot, uTop, smoothstep(0.15, 0.85, vh)), uA); }',
});

function starGeo() {
  const v: number[] = [];
  for (let i = 0; i < 500; i++) { const a = rnd() * Math.PI * 2, e = 0.12 + Math.asin(rnd()) * 0.9; v.push(Math.cos(a) * Math.cos(e) * 600, Math.sin(e) * 600, Math.sin(a) * Math.cos(e) * 600); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
}

const ARROW = (() => {
  const s = new THREE.Shape([[0, 1.5], [1.15, 0.25], [0.45, 0.25], [0.45, -1.1], [-0.45, -1.1], [-0.45, 0.25], [-1.15, 0.25]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -0.14); return g;
})();

export default function Sunset() {
  const { scene } = useThree();
  const clouds = useMemo(cloudBanks, []), stars = useMemo(starGeo, []), starMat = useRef<THREE.PointsMaterial>(null), starsRef = useRef<THREE.Points>(null);
  const birds = useRef<THREE.Group>(null);
  const hemi = useRef<THREE.HemisphereLight>(null), ring = useRef<THREE.Group>(null), arrow = useRef<THREE.Group>(null);
  const t = useRef(0);
  const ringY = useMemo(() => heightAt(SUNSET_RING[0], SUNSET_RING[1]) + 0.15, []);
  useFrame(({ clock }, dt) => {
    const guide = game.goBeach && game.phase === 'drive';
    const d = Math.hypot(game.car.x - SUNSET_RING[0], game.car.z - SUNSET_RING[1]);
    if (guide && d < 5) setPhase('sunset');
    if (game.phase === 'sunset') t.current += dt;
    game.dusk = THREE.MathUtils.smoothstep(t.current, 0.5, SUNSET_SEC - 1.5);
    const k = game.dusk;
    ramp(SKY_U.top.value, PAL.top, k); ramp(SKY_U.mid.value, PAL.mid, k); ramp(SKY_U.horizon.value, PAL.horizon, k);
    if (scene.background instanceof THREE.Color) ramp(scene.background, PAL.horizon, k);
    if (scene.fog) ramp(scene.fog.color, PAL.fog, k);
    ramp(hemi.current!.color, PAL.sky, k); ramp(hemi.current!.groundColor, PAL.ground, k);
    hemi.current!.intensity = 1.15 - k * 0.7; // the land falls into silhouette against the sky
    // the sun itself: a big disc out over the sea, sinking to the horizon
    const on = game.phase === 'sunset';
    // sun elevation 10° → just touching the sea (its lower half gone behind the horizon at the very end)
    const e = THREE.MathUtils.degToRad(10 * Math.pow(1 - k, 1.4) - 0.6 * k), ce = Math.cos(e);
    SKY_U.sunDir.value.set(SEA_DIR[0] * ce, Math.sin(e), SEA_DIR[1] * ce);
    ramp(SKY_U.sunDisc.value, SUN_CORE, k); ramp(SKY_U.sunGlow.value, SUN_GLOW, k);
    SKY_U.sunAmt.value = on ? Math.min(1, t.current / 1.2) : 0;
    SUN_U.uSunPos.value.set(game.car.x, 0, game.car.z).addScaledVector(SKY_U.sunDir.value, 800); ramp(SUN_U.uSunCol.value, SUN_GLOW, k);
    SUN_U.uSunAmt.value = on ? Math.min(1, t.current / 2) : 0;
    ramp(CLOUD_U.uBot.value, CLOUD_BOT, k); ramp(CLOUD_U.uTop.value, CLOUD_TOP, k);
    CLOUD_U.uA.value = on ? Math.min(0.95, t.current / 1.2) : 0;
    starsRef.current!.visible = on; starsRef.current!.position.set(game.car.x, 0, game.car.z);
    starMat.current!.opacity = THREE.MathUtils.smoothstep(k, 0.55, 1) * 0.9;
    // a small flock gliding across the sun
    const b = birds.current!; b.visible = on;
    if (on) {
      const u = t.current * 7 - 40; b.position.copy(at(130, u, 24 + Math.sin(t.current * 0.6) * 2)); b.rotation.y = Math.atan2(SIDE[0], SIDE[1]);
      b.children.forEach((w, i) => { const f = Math.sin(clock.elapsedTime * 7 + i * 1.7) * 0.5; w.children[0].rotation.z = f; w.children[1].rotation.z = -f; });
    }
    // guide: pulsing ring at the beach + a chevron floating over the car, pointing at it
    ring.current!.visible = guide;
    arrow.current!.visible = guide && d > 14;
    if (guide) {
      const p = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
      ring.current!.scale.set(p, 1, p);
      // floats a few metres ahead of the car on the way to the beach, nudging forward like a sat-nav arrow
      const yaw = Math.atan2(SUNSET_RING[0] - game.car.x, SUNSET_RING[1] - game.car.z), ahead = 4.5 + Math.sin(clock.elapsedTime * 3) * 0.5;
      const ax = game.car.x + Math.sin(yaw) * ahead, az = game.car.z + Math.cos(yaw) * ahead;
      arrow.current!.position.set(ax, Math.max(heightAt(ax, az), heightAt(game.car.x, game.car.z)) + 2.2 + Math.sin(clock.elapsedTime * 2.5) * 0.15, az);
      arrow.current!.rotation.y = yaw;
    }
  });
  return (
    <>
      {clouds.map((c, i) => <mesh key={i} geometry={c.g} material={cloudMat} position={c.pos} rotation-y={c.yaw} renderOrder={-1} visible />)}
      <points ref={starsRef} geometry={stars} visible={false} renderOrder={-2}><pointsMaterial ref={starMat} color="#fff6e8" size={1.6} sizeAttenuation={false} transparent opacity={0} fog={false} depthWrite={false} /></points>
      <group ref={birds} visible={false}>
        {[[0, 0, 0], [-3.2, 1.1, 1.5], [-6, 0.4, -1], [3, 1.6, -2], [-9, 1.8, 0.5]].map(([x, y, z], i) => (
          <group key={i} position={[x, y, z]} scale={0.9 + (i % 3) * 0.15}>
            {[1, -1].map((s) => <mesh key={s} position-x={s * 0.45}><boxGeometry args={[0.9, 0.06, 0.25]} /><meshBasicMaterial color="#2a1a2a" fog={false} /></mesh>)}
          </group>
        ))}
      </group>
      <hemisphereLight ref={hemi} args={['#dceaff', '#7a6a4a', 1.15]} />
      <group ref={ring} position={[SUNSET_RING[0], ringY, SUNSET_RING[1]]} visible={false}>
        <mesh rotation-x={-Math.PI / 2}><ringGeometry args={[3.6, 4.4, 48]} /><meshBasicMaterial color="#ff7a3d" toneMapped={false} transparent opacity={0.9} /></mesh>
        <mesh position-y={1.5}><cylinderGeometry args={[4, 4, 3, 48, 1, true]} /><meshBasicMaterial color="#ffb000" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      </group>
      <group ref={arrow} visible={false}>
        {/* flat 3D arrow pointing along +Z (towards the beach after the yaw), with a dark rim so it reads on any ground */}
        <mesh geometry={ARROW} rotation-x={Math.PI / 2} scale={1.12} position-y={-0.04}><meshBasicMaterial color="#3a1a08" toneMapped={false} /></mesh>
        <mesh geometry={ARROW} rotation-x={Math.PI / 2}><meshBasicMaterial color="#ff7a3d" toneMapped={false} /></mesh>
      </group>
    </>
  );
}
