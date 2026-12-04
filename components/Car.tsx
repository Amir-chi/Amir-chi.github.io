'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF, useKeyboardControls } from '@react-three/drei';
import { CuboidCollider, RigidBody, useBeforePhysicsStep, useRapier, type RapierRigidBody } from '@react-three/rapier';
import type { DynamicRayCastVehicleController } from '@dimforge/rapier3d-compat';
import { game } from '@/lib/game';
import { SEA_DIR, START as START2, SUNSET_STOP, heightAt } from '@/lib/map';
import { roadY } from './Island';
import { toyCar } from '@/lib/carModel';
import { carState, GEARS, IDLE, REDLINE, UPSHIFT, DOWNSHIFT, rpmFor, torque } from '@/lib/carState';

const AXIS_X = new THREE.Vector3(), Q = new THREE.Quaternion();

// Model faces -Z (glTF export of a +Y-forward Blender car). Rapier forward axis = Z, so "forward" force is negative.
const WHEELS = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']; // 0,1 front (steer) · 2,3 rear (drive)
const RADIUS = 0.42;
const REST = 0.34;          // suspension rest length (raised ride height)
const LIFT = 0.12;          // connection point above wheel centre → body sits at design height at ~half travel
// Drive model scaled from a Hellcat Redeye (797 hp, ~2,000 kg): traction-limited off the line (~0.95 g on drag
// radials), then power-limited (P/m ≈ 300 W/kg), minus aero drag. Gives 0-100 km/h ≈ 3.5 s, ~195 km/h at the limiter.
const MASS = 100;
const TRACTION = 9.3;      // m/s² max launch acceleration
const POWER = 300;         // W/kg
const DRAG = 0.00024;      // ½ρCdA/m
const SHIFT_TIME = 0.15;   // s of power cut per upshift (quick automatic)
const PITCH = 22;          // squat/dive torque per m/s² of acceleration
const REVERSE = 400;
const BRAKE = 6;   // impulse per wheel per step; front-biased so it stops straight
const MAX_STEER = 0.55;
const START = new THREE.Vector3(START2[0], heightAt(START2[0], START2[1]) + 1, START2[1]);
const spawnY = (x: number, z: number) => Math.max(heightAt(x, z), roadY(x, z)) + 1.25;

const tmp = { v: new THREE.Vector3(), t: new THREE.Vector3(), look: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Quaternion() };
const CAM_BACK = 13, CAM_UP = 9.5; // chase camera: behind and above the car, turning lazily with it; mouse wheel zooms (game.zoom)
const CAM_DIST = Math.hypot(CAM_BACK, CAM_UP), CAM_ELEV = Math.atan2(CAM_UP, CAM_BACK); // drag orbits around these
const INTRO_OFFSET = new THREE.Vector3(-6.5, 2.4, 5), INTRO_LOOK = new THREE.Vector3(-1.3, 0.9, 0);
const withTouch = (k: typeof NO_KEYS) => { const t = game.touch; return { ...k, forward: k.forward || t.forward, back: k.back || t.back, left: k.left || t.left, right: k.right || t.right, brake: k.brake || t.brake }; };
const NO_KEYS = { forward: false, back: false, left: false, right: false, brake: false, reset: false };
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

// sunset cutscene: roll slowly to the water's edge, steering at it, then hold the brake
function autopilot() {
  const dx = SUNSET_STOP[0] - game.car.x, dz = SUNSET_STOP[1] - game.car.z, dist = Math.hypot(dx, dz);
  let a = Math.atan2(dx, dz) - (game.car.yaw + Math.PI); a = Math.atan2(Math.sin(a), Math.cos(a)); // car faces -Z: heading = yaw + π
  const go = dist > 1.2 && Math.abs(a) < 2.2;
  return { ...NO_KEYS, forward: go && carState.speed < 3.2, brake: !go || carState.speed > 4.5, left: go && a > 0.06, right: go && a < -0.06 };
}
const SUN_DAY = new THREE.Color('#ffcf9e'), SUN_DUSK = new THREE.Color('#ff6a3a');

const TAIL_OFF = new THREE.Color('#3a0306'), TAIL_ON = new THREE.Color('#ff3b3b');

export default function Car() {
  const { scene } = useGLTF('/models/car.glb');
  const { world } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const chassisRef = useRef<THREE.Group>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const vehicle = useRef<DynamicRayCastVehicleController | null>(null);
  const flipT = useRef(0);
  const steer = useRef(0);
  const shiftTimer = useRef(0);
  const lookAt = useRef(new THREE.Vector3());
  const camYaw = useRef(0);
  const brakeF = useRef(0);
  const { mesh: skidMesh, update: skids } = useSkids();
  const { mesh: smokeMesh, update: smoke } = useSmoke();
  const [, getKeys] = useKeyboardControls();
  useEffect(() => {
    const wheel = (e: WheelEvent) => { game.zoom = THREE.MathUtils.clamp(game.zoom * (1 + e.deltaY * 0.0012), 0.55, 1.8); };
    // free look: drag on the scene with the mouse (any button), or with a finger while the eye button is on
    let last: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).tagName !== 'CANVAS' || (e.pointerType === 'touch' && !game.lookMode)) return;
      last = { x: e.clientX, y: e.clientY, id: e.pointerId }; game.look.held = true;
    };
    const move = (e: PointerEvent) => {
      if (!last || e.pointerId !== last.id) return;
      const L = game.look, k = e.pointerType === 'touch' ? 0.009 : 0.006;
      L.yaw -= (e.clientX - last.x) * k;
      L.pitch = THREE.MathUtils.clamp(L.pitch + (e.clientY - last.y) * k, -0.5, 0.75);
      last = { x: e.clientX, y: e.clientY, id: e.pointerId }; L.idle = 0;
    };
    const up = (e: PointerEvent) => { if (last && e.pointerId === last.id) { last = null; game.look.held = false; } };
    const menu = (e: MouseEvent) => (e.target as HTMLElement).tagName === 'CANVAS' && e.preventDefault();
    addEventListener('wheel', wheel, { passive: true });
    addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('contextmenu', menu);
    return () => {
      removeEventListener('wheel', wheel); removeEventListener('contextmenu', menu);
      removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    };
  }, []);

  // split the glTF: wheels become separately animated objects, everything else is the chassis
  const { chassis, wheels, door, tail } = useMemo(() => {
    const { chassis, mats } = toyCar(scene);
    const wheels = WHEELS.map((n) => {
      const obj = chassis.getObjectByName(n)!;
      const pos = obj.position.clone();
      obj.removeFromParent();
      return { obj, pos };
    });
    return { chassis, wheels, door: chassis.getObjectByName('Door_L'), tail: [mats.Taillight, mats.TailDim].filter(Boolean) as THREE.MeshStandardMaterial[] };
  }, [scene]);

  useEffect(() => {
    const v = world.createVehicleController(body.current!);
    v.indexUpAxis = 1;
    v.setIndexForwardAxis = 2;
    wheels.forEach(({ pos }, i) => {
      v.addWheel({ x: pos.x, y: pos.y + LIFT, z: pos.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS);
      v.setWheelSuspensionStiffness(i, 28);
      v.setWheelSuspensionCompression(i, 4.2);
      v.setWheelSuspensionRelaxation(i, 2.6);
      v.setWheelMaxSuspensionTravel(i, 0.38);
      v.setWheelFrictionSlip(i, 3.6);
      v.setWheelSideFrictionStiffness(i, 1);
    });
    vehicle.current = v;
    return () => { world.removeVehicleController(v); vehicle.current = null; };
  }, [world, wheels]);

  useBeforePhysicsStep((w) => {
    const v = vehicle.current, b = body.current;
    if (!v || !b) return;
    const k = game.phase === 'drive' ? withTouch(getKeys() as unknown as typeof NO_KEYS) : game.phase === 'sunset' ? autopilot() : NO_KEYS; // no driving before boarding; the sunset drives itself
    if (game.phase === 'sunset') { // arriving hot: bleed speed off so it can't slide into the sea
      const lv = b.linvel(), h = Math.hypot(lv.x, lv.z);
      if (h > 5) b.setLinvel({ x: (lv.x / h) * Math.max(5, h * 0.9), y: lv.y, z: (lv.z / h) * Math.max(5, h * 0.9) }, true);
      // at (or past) the stop line: park — the handbrake alone won't hold it on the sloping sand
      const p = b.translation(), along = (p.x - SUNSET_STOP[0]) * SEA_DIR[0] + (p.z - SUNSET_STOP[1]) * SEA_DIR[1];
      if (along > -1.2) { b.setLinvel({ x: lv.x * 0.82, y: lv.y, z: lv.z * 0.82 }, true); const w = b.angvel(); b.setAngvel({ x: w.x, y: w.y * 0.8, z: w.z }, true); }
    }
    if (k.reset && !game.teleport) game.teleport = { x: START.x, z: START.z, yaw: 0 };
    if (game.teleport) {
      const { x, z, yaw } = game.teleport; game.teleport = null;
      b.setTranslation({ x, y: spawnY(x, z), z }, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    const speed = -v.currentVehicleSpeed(); // + = forward
    const dt = w.timestep;

    // stuck on its roof or side: put it back on its wheels where it lies
    const q = b.rotation();
    flipT.current = 1 - 2 * (q.x * q.x + q.z * q.z) < 0.3 ? flipT.current + dt : 0;
    if (flipT.current > 1.5) { const t = b.translation(); game.teleport = { x: t.x, z: t.z, yaw: game.car.yaw }; flipT.current = 0; }

    // automatic gearbox: pick gear from road speed, cut power briefly while shifting
    const cs = carState;
    const wantsReverse = k.back && speed < 1;
    if (wantsReverse && cs.gear !== 0) { cs.gear = 0; cs.shifts++; cs.shiftUp = false; }
    if (!wantsReverse && cs.gear === 0 && speed > -1) { cs.gear = 1; cs.shifts++; cs.shiftUp = true; }
    if (cs.gear > 0) {
      const rpm = rpmFor(speed, cs.gear);
      if (rpm > UPSHIFT && k.forward && cs.gear < GEARS.length && shiftTimer.current <= 0) {
        cs.gear++; cs.shifts++; cs.shiftUp = true; shiftTimer.current = SHIFT_TIME;
      } else if (rpm < DOWNSHIFT && cs.gear > 1) {
        cs.gear--; cs.shifts++; cs.shiftUp = false;
      }
    }
    shiftTimer.current -= dt;
    const wheelRpm = rpmFor(speed, cs.gear);
    const throttle = (k.forward && speed > -1) || wantsReverse ? 1 : 0;
    // free-revving when the clutch slips at a standstill, otherwise locked to the wheels
    const rpmTarget = Math.max(wheelRpm, throttle && Math.abs(speed) < 3 ? 2600 : IDLE);
    cs.rpm = THREE.MathUtils.damp(cs.rpm, Math.min(rpmTarget, REDLINE), shiftTimer.current > 0 ? 6 : 14, dt);
    cs.throttle = THREE.MathUtils.damp(cs.throttle, shiftTimer.current > 0 ? 0 : throttle, 20, dt);
    cs.speed = speed;

    // throttle / brake: pressing the opposite direction while moving brakes first
    let force = 0, brake = 0;
    const limiter = wheelRpm >= REDLINE;
    let accel = 0;
    if (k.forward && speed >= -1 && shiftTimer.current <= 0 && !limiter) {
      accel = Math.min(TRACTION, POWER / Math.max(speed, 1)) * (0.85 + 0.15 * torque(cs.rpm));
      force = -MASS * accel / 2;
    }
    if (k.forward && speed < -1) brake = BRAKE;
    if (k.back) speed > 1 ? (brake = BRAKE) : !limiter && (force = REVERSE);
    if (!k.forward && !k.back) brake = 1.2; // engine braking / rolling resistance: lifting off slows the car
    force += Math.sign(speed) * MASS * DRAG * speed * speed / 2; // aero drag
    [2, 3].forEach((i) => v.setWheelEngineForce(i, force));

    // launch: rear tyres break loose a little at full throttle from low speed
    cs.spin = THREE.MathUtils.damp(cs.spin, accel && speed < 12 ? (1 - speed / 12) * 0.8 : 0, 10, dt);

    // weight transfer: squat under power, dive under braking (torque about the car's own lateral axis)
    const rot = b.rotation(); Q.set(rot.x, rot.y, rot.z, rot.w);
    AXIS_X.set(1, 0, 0).applyQuaternion(Q);
    const pitch = accel - (brake >= BRAKE ? 9 : 0) * Math.sign(speed);
    AXIS_X.multiplyScalar(pitch * PITCH * dt);
    b.applyTorqueImpulse(AXIS_X, true);
    cs.braking = (brake === BRAKE || k.brake) && Math.abs(speed) > 3 ? Math.min(1, Math.abs(speed) / 12) : 0;
    cs.brakeLight = brake === BRAKE || k.brake || (k.back && Math.abs(speed) <= 1);
    let side = 0;
    for (let i = 0; i < 4; i++) side += Math.abs(v.wheelSideImpulse(i) ?? 0);
    cs.slip = THREE.MathUtils.damp(cs.slip, Math.min(1, Math.max(0, side - 6) / 10), 8, dt);
    [0, 1, 2, 3].forEach((i) => v.setWheelBrake(i, i < 2 ? brake : brake * 0.6)); // front-biased: brakes in a straight line

    // handbrake: lock + loosen the rear for a controllable slide
    [2, 3].forEach((i) => {
      if (k.brake) v.setWheelBrake(i, 4);
      v.setWheelFrictionSlip(i, k.brake ? 1.2 : 3.8 - cs.spin * 0.6);
    });

    // eased steering, less lock at speed
    const input = (k.left ? 1 : 0) - (k.right ? 1 : 0);
    const target = input * MAX_STEER / (1 + Math.abs(speed) / 14);
    steer.current = THREE.MathUtils.damp(steer.current, target, input ? 6 : 9, dt); // turn in gently, recentre faster
    // stability assist: without steering input, bleed off yaw so the car straightens instead of spinning out
    if (!input && !k.brake) { const av = b.angvel(); b.setAngvel({ x: av.x, y: av.y * (1 - Math.min(1, 4 * dt)), z: av.z }, true); }
    [0, 1].forEach((i) => v.setWheelSteering(i, steer.current));

    v.updateVehicle(dt, undefined, undefined, (c) => c.parent()?.isFixed() ?? true); // wheels ride fixed ground only: loose cubes get shoved, not climbed
  });

  useFrame((state, dt) => {
    const v = vehicle.current, c = chassisRef.current;
    if (!v || !c) return;

    // wheel visuals follow suspension, steering and spin
    wheels.forEach(({ obj, pos }, i) => {
      const len = v.wheelSuspensionLength(i) ?? REST;
      obj.position.set(pos.x, pos.y + LIFT - len, pos.z);
      tmp.q.setFromAxisAngle(Y, v.wheelSteering(i) ?? 0);
      tmp.s.setFromAxisAngle(X, v.wheelRotation(i) ?? 0);
      obj.quaternion.copy(tmp.q).multiply(tmp.s);
    });

    // body life: engine rumble at idle (stronger when revving), slight lean into corners
    const t = state.clock.elapsedTime, idle = 1 - Math.min(Math.abs(carState.speed) / 4, 1), rev = (carState.rpm - IDLE) / (REDLINE - IDLE);
    chassis.position.y = (Math.sin(t * 31) * 0.006 + Math.sin(t * 2.2) * 0.008) * (idle + rev * 0.6);
    chassis.rotation.z = THREE.MathUtils.damp(chassis.rotation.z, Math.sin(t * 17) * 0.004 * idle - steer.current * Math.min(Math.abs(carState.speed) / 20, 1) * 0.06, 8, dt);
    chassis.rotation.x = Math.sin(t * 23 + 1) * 0.003 * idle;
    skids(v, dt);
    smoke(chassis, dt);

    // brake lights: the whole red lens lights up while braking
    brakeF.current = THREE.MathUtils.damp(brakeF.current, carState.brakeLight ? 1 : game.dusk * 0.35, 18, dt); // tail lamps glow at dusk
    tail.forEach((m) => {
      m.color.lerpColors(TAIL_OFF, TAIL_ON, brakeF.current); m.emissive.copy(TAIL_ON);
      m.emissiveIntensity = 0.05 + brakeF.current * 3;
    });

    if (door) door.rotation.y = THREE.MathUtils.damp(door.rotation.y, game.doorOpen ? -1.1 : 0, 5, dt); // driver door swings out on its front hinge

    // camera: fixed isometric angle, eased follow with a little look-ahead (uses the interpolated transform)
    c.getWorldPosition(tmp.t);
    const lin = body.current!.linvel();
    tmp.v.set(lin.x, 0, lin.z).multiplyScalar(0.3).clampLength(0, 12);
    const intro = game.phase === 'intro';
    game.car.x = tmp.t.x; game.car.z = tmp.t.z;
    c.getWorldDirection(tmp.v); game.car.yaw = Math.atan2(tmp.v.x, tmp.v.z);
    tmp.look.copy(tmp.t).add(intro ? INTRO_LOOK : tmp.v);
    lookAt.current.lerp(tmp.look, 1 - Math.exp(-5 * dt));
    // sense of speed: camera pulls back and widens its field of view as the car goes faster
    const fast = Math.min(Math.abs(carState.speed) / 54, 1);
    // heading the camera trails: the car's back direction, followed slowly (and not at all when nearly stopped or reversing)
    if (Math.abs(carState.speed) > 2 && carState.speed > -1) {
      let d = game.car.yaw - camYaw.current; d = Math.atan2(Math.sin(d), Math.cos(d));
      camYaw.current += d * (1 - Math.exp(-1.6 * dt));
    }
    if (game.teleport || intro) camYaw.current = game.car.yaw;
    const k = game.zoom * (1 + fast * 0.25), L = game.look;
    // free-look offset eases back behind the car a couple of seconds after letting go, once it's driving (eye mode keeps it)
    L.idle += dt;
    if (!L.held && !game.lookMode && L.idle > 2 && Math.abs(carState.speed) > 3) {
      const f = 1 - Math.exp(-1.2 * dt);
      L.yaw = Math.atan2(Math.sin(L.yaw), Math.cos(L.yaw)) * (1 - f); L.pitch *= 1 - f;
    }
    const yaw = camYaw.current + L.yaw, elev = CAM_ELEV + L.pitch;
    if (game.phase === 'sunset') {
      // cinematic: low three-quarter rear view, the car framed against the sea and the setting sun; drifts round slowly
      const f = Math.atan2(SEA_DIR[0], SEA_DIR[1]), a = f + Math.PI - 0.75 + game.dusk * 0.35;
      const dist = 14 - game.dusk * 3.5, up = 5.5 - game.dusk * 3.1; // glides in from high and wide to a low hero shot
      tmp.v.set(tmp.t.x + Math.sin(a) * dist, tmp.t.y + up, tmp.t.z + Math.cos(a) * dist);
      state.camera.position.lerp(tmp.v, 1 - Math.exp(-1.1 * dt));
      lookAt.current.lerp(tmp.look.set(tmp.t.x + Math.sin(f) * 30, tmp.t.y + 1.6, tmp.t.z + Math.cos(f) * 30), 1 - Math.exp(-1.5 * dt));
      state.camera.lookAt(lookAt.current);
    } else if (intro) tmp.v.copy(INTRO_OFFSET).add(lookAt.current);
    else tmp.v.set(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev)).multiplyScalar(CAM_DIST * k).add(lookAt.current);
    if (game.phase !== 'sunset') {
      state.camera.position.lerp(tmp.v, 1 - Math.exp(-(intro ? 6 : 4) * dt));
      state.camera.lookAt(lookAt.current);
    }
    const cam = state.camera as THREE.PerspectiveCamera;
    cam.fov = THREE.MathUtils.damp(cam.fov, 40 + fast * 10, 3, dt);
    cam.updateProjectionMatrix();

    // shadow-casting sun travels with the car so the shadow map stays sharp
    if (sun.current) {
      const k = game.dusk; // at dusk the light swings round to come from the setting sun over the sea: long shadows towards the camera
      sun.current.position.copy(tmp.t).add({ x: -18 * (1 - k) + SEA_DIR[0] * 34 * k, y: 30 - k * 24, z: 12 * (1 - k) + SEA_DIR[1] * 34 * k } as THREE.Vector3);
      sun.current.intensity = 2.6 - game.dusk * 1.0; sun.current.color.lerpColors(SUN_DAY, SUN_DUSK, game.dusk);
      sun.current.target.position.copy(tmp.t);
      sun.current.target.updateMatrixWorld();
    }
  });

  return (
    <>
      <directionalLight
        ref={sun}
        intensity={2.6}
        color="#ffcf9e"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-camera-far={80}
      />
      <RigidBody ref={body} colliders={false} position={START} canSleep={false} ccd angularDamping={0.6} linearDamping={0.05}>
        <CuboidCollider args={[0.95, 0.3, 2.3]} position={[0, 0.68, 0]} mass={100} friction={0.4} />
        <group ref={chassisRef}>
          <primitive object={chassis} />
          {wheels.map(({ obj }, i) => <primitive key={i} object={obj} />)}
        </group>
      </RigidBody>
      <primitive object={skidMesh} />
      <primitive object={smokeMesh} />
    </>
  );
}

useGLTF.preload('/models/car.glb');

// Skid marks: dark quads stamped under the tyres while braking hard or sliding; each fades out after a few seconds.
const SKIDS = 900, SKID_LIFE = 5;
function useSkids() {
  return useMemo(() => {
    const born = new Float32Array(SKIDS).fill(-99), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geo.setAttribute('born', new THREE.InstancedBufferAttribute(born, 1));
    const time = { value: 0 };
    const mat = new THREE.MeshBasicMaterial({ color: '#2a1d1a', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uNow = time;
      sh.vertexShader = 'attribute float born; uniform float uNow; varying float vA;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vA = clamp(1.0 - (uNow - born) / ${SKID_LIFE.toFixed(1)}, 0.0, 1.0);`);
      sh.fragmentShader = 'varying float vA;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= vA * 0.55;');
    };
    const mesh = new THREE.InstancedMesh(geo, mat, SKIDS); mesh.frustumCulled = false; mesh.renderOrder = 2;
    const o = new THREE.Object3D(), last: (THREE.Vector3 | null)[] = [null, null, null, null], p = new THREE.Vector3();
    let next = 0;
    const update = (v: DynamicRayCastVehicleController, dt: number) => {
      time.value += dt;
      const hard = carState.braking > 0.3 || carState.slip > 0.35 || carState.spin > 0.4;
      for (let i = 0; i < 4; i++) {
        const c = v.wheelContactPoint(i);
        const marks = hard && v.wheelIsInContact(i) && c && (i >= 2 || carState.braking > 0.3);
        if (!marks) { last[i] = null; continue; }
        p.set(c.x, c.y + 0.1, c.z); // above the road ribbon (it sits a few cm over the physics ground)
        const l = last[i];
        if (!l) { last[i] = p.clone(); continue; }
        const d = p.distanceTo(l);
        if (d < 0.25) continue;
        if (d < 3) {
          o.position.copy(p).add(l).multiplyScalar(0.5); o.lookAt(l.x, o.position.y, l.z); o.scale.set(0.32, 1, d + 0.05); o.updateMatrix();
          mesh.setMatrixAt(next, o.matrix); born[next] = time.value; next = (next + 1) % SKIDS;
          mesh.instanceMatrix.needsUpdate = true; geo.attributes.born.needsUpdate = true;
        }
        l.copy(p);
      }
    };
    return { mesh, update };
  }, []);
}

// Exhaust smoke: soft puffs leave both tailpipes, drift back and up with the wind, swell, then shrink away.
// Steady at idle, thicker while revving, barely any once the car is moving.
const PUFFS = 90, PUFF_LIFE = 1.8;
function useSmoke() {
  return useMemo(() => {
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#efe9e1', roughness: 1, flatShading: true, transparent: true, opacity: 0.55, depthWrite: false }), PUFFS);
    mesh.frustumCulled = false;
    const puffs = Array.from({ length: PUFFS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), age: PUFF_LIFE, s: 1 }));
    const o = new THREE.Object3D(), pipe = new THREE.Vector3(), back = new THREE.Vector3();
    let next = 0, acc = 0, pipes: THREE.Object3D[] = [];
    const update = (chassis: THREE.Object3D, dt: number) => {
      // both tailpipes: the glTF loader strips the dot, so 'Exhaust.001' arrives as 'Exhaust001'
      if (!pipes.length) chassis.traverse((o) => { if (/^Exhaust\.?\d*$/.test(o.name)) pipes.push(o); });
      const moving = Math.min(Math.abs(carState.speed) / 6, 1);
      acc += dt * (game.phase === 'intro' ? 3.5 : game.phase === 'sunset' ? 0 : (4.5 + carState.throttle * 10) * (1 - moving * 0.85)); // engine off for the sunset shot
      back.set(0, 0, 1).applyQuaternion(chassis.getWorldQuaternion(tmp.q)); // model faces -Z: +Z is out of the tailpipes
      while (acc >= 1 && pipes.length) {
        acc -= 1;
        const pf = puffs[next]; next = (next + 1) % PUFFS;
        pipes[next % pipes.length].getWorldPosition(pipe); // alternate between the pipes
        pf.p.copy(pipe).addScaledVector(back, 0.15);
        pf.v.copy(back).multiplyScalar(0.7 + carState.throttle * 1.5 + Math.random() * 0.3).add({ x: (Math.random() - 0.5) * 0.3, y: 0.7 + Math.random() * 0.4, z: (Math.random() - 0.5) * 0.3 } as THREE.Vector3);
        pf.age = 0; pf.s = 0.45 + Math.random() * 0.35 + carState.throttle * 0.3;
      }
      puffs.forEach((pf, i) => {
        pf.age += dt;
        const t = pf.age / PUFF_LIFE;
        if (t >= 1) { o.scale.setScalar(0); }
        else {
          pf.v.multiplyScalar(1 - dt * 1.2); pf.v.y += dt * 0.25; pf.v.x += 0.35 * dt * 0.85; pf.v.z += 0.35 * dt * 0.5; // slows, rises, drifts with the wind
          pf.p.addScaledVector(pf.v, dt);
          o.position.copy(pf.p); o.rotation.set(i, i * 2, 0);
          o.scale.setScalar(pf.s * (0.08 + 0.3 * Math.sin(Math.min(t * 1.4, 1) * Math.PI * 0.5)) * (1 - t * t));
        }
        o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    return { mesh, update };
  }, []);
}
