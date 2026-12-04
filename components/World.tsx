'use client';
import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, KeyboardControls, Lightformer } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import Car from './Car';
import Island from './Island';
import Beach from './Beach';
import Nature, { HORIZON } from './Nature';
import Zones from './Zones';
import Sunset from './Sunset';

export const KEYS = [
  { name: 'forward', keys: ['ArrowUp', 'KeyW'] },
  { name: 'back', keys: ['ArrowDown', 'KeyS'] },
  { name: 'left', keys: ['ArrowLeft', 'KeyA'] },
  { name: 'right', keys: ['ArrowRight', 'KeyD'] },
  { name: 'brake', keys: ['Space'] },
  { name: 'reset', keys: ['KeyR'] },
];

const SKY = HORIZON;

export default function World() {
  return (
    <KeyboardControls map={KEYS}>
      <Canvas shadows="percentage" dpr={[1, 1.5]} camera={{ fov: 38, near: 0.5, far: 900, position: [12, 12, 14] }} onCreated={(s) => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __three: s }); }}>
        <color attach="background" args={[SKY]} />
        <fog attach="fog" args={[SKY, 90, 260]} />
        <Environment resolution={256}>
          <Lightformer intensity={2.5} color="#ffb27a" position={[0, 6, -12]} scale={[20, 6, 1]} />
          <Lightformer intensity={1.2} color="#ff8c6b" position={[-12, 3, 4]} rotation-y={Math.PI / 2} scale={[16, 4, 1]} />
          <Lightformer intensity={0.8} color="#7c6cff" position={[12, 4, 4]} rotation-y={-Math.PI / 2} scale={[16, 4, 1]} />
        </Environment>
        <Suspense fallback={null}>
          <Physics timeStep={1 / 60}>
            <Car />
            <Nature />
            <Island />
            <Beach />
            <Zones />
            <Sunset />
          </Physics>
        </Suspense>
      </Canvas>
    </KeyboardControls>
  );
}
