'use client';
import dynamic from 'next/dynamic';

const World = dynamic(() => import('@/components/World'), { ssr: false });
const Hud = dynamic(() => import('@/components/Hud'), { ssr: false });
const Overlay = dynamic(() => import('@/components/Overlay'), { ssr: false });

export default function Home() {
  return (
    <main style={{ height: '100vh' }}>
      <World />
      <Hud />
      <Overlay />
      <div className="hud">WASD / arrows · Space handbrake · Drag look · Scroll zoom · M mute · R reset</div>
    </main>
  );
}
