'use client';
import { useEffect, useRef, useState } from 'react';
import { carState, REDLINE } from '@/lib/carState';
import { startAudio, toggleMute } from '@/lib/audio';
import { useProgress } from '@react-three/drei';
import { game, setPhase, usePhase } from '@/lib/game';
import { ABOUT, DRIVER_NO, PROJECTS } from '@/lib/content';

// Gauge cluster + audio bootstrap. Reads telemetry every frame and writes the DOM directly (no re-renders).
export default function Hud() {
  const gear = useRef<HTMLSpanElement>(null), kmh = useRef<HTMLSpanElement>(null), bar = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(false);
  const [look, setLook] = useState(false);
  const phase = usePhase();
  const { progress, active } = useProgress();
  const loaded = progress >= 100 && !active, ready = useRef(false);
  ready.current = loaded;

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      gear.current!.textContent = carState.gear === 0 ? 'R' : String(carState.gear);
      kmh.current!.textContent = String(Math.round(Math.abs(carState.speed) * 3.6));
      const r = carState.rpm / REDLINE;
      bar.current!.style.transform = `scaleX(${r})`;
      bar.current!.style.background = r > 0.9 ? '#ff3b3b' : '#ff7a3d';
      raf = requestAnimationFrame(loop);
    };
    loop();
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') setMuted(toggleMute());
      else if (game.phase === 'intro' && e.code === 'Enter' && ready.current) setPhase('drive');
    };
    addEventListener('keydown', down);
    return () => { cancelAnimationFrame(raf); removeEventListener('keydown', down); };
  }, []);

  // engine + music start with the drive (the click/key counts as the gesture browsers need for audio)
  useEffect(() => { if (phase === 'drive') startAudio(); }, [phase]);

  return (
    <>
      <div className="gauge">
        <span ref={gear} className="gear">1</span>
        <div className="readout">
          <span><span ref={kmh}>0</span> km/h</span>
          <div className="rpm"><div ref={bar} /></div>
        </div>
        <button onClick={() => setMuted(toggleMute())} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? '🔇' : '🔊'}</button>
        <button className="eye" aria-pressed={look} aria-label={look ? 'Stop looking around' : 'Look around'} title="Drag to look around"
          onClick={() => { game.lookMode = !look; if (look) { game.look.yaw = 0; game.look.pitch = 0; } setLook(!look); }}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
        </button>
      </div>
      {phase === 'drive' && <Stick />}
      {phase === 'intro' && <PlayerCard progress={progress} loaded={loaded} />}
    </>
  );
}

// Phones: a thumb joystick (up/down = gas/reverse, sideways = steer) and a hold-to-brake button. Shown only on touch screens (CSS).
function Stick() {
  const knob = useRef<HTMLDivElement>(null);
  const set = (x: number, y: number) => {
    const r = Math.hypot(x, y), m = Math.min(1, 46 / (r || 1)); x *= m; y *= m;
    knob.current!.style.transform = `translate(${x}px, ${y}px)`;
    Object.assign(game.touch, { forward: y < -14, back: y > 22, left: x < -14, right: x > 14 });
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect();
    set(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
  };
  const brake = (on: boolean) => () => { game.touch.brake = on; };
  useEffect(() => () => { Object.assign(game.touch, { forward: false, back: false, left: false, right: false, brake: false }); }, []);
  return (
    <>
      <div className="stick" aria-hidden onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move}
        onPointerUp={() => set(0, 0)} onPointerCancel={() => set(0, 0)}><div ref={knob} /></div>
      <button className="brake-btn" aria-label="Handbrake" onPointerDown={brake(true)} onPointerUp={brake(false)} onPointerCancel={brake(false)} onPointerLeave={brake(false)}>BRAKE</button>
    </>
  );
}

// Intro: a match-day "player walkout" card over the parked car, doubling as the loading screen.
function PlayerCard({ progress, loaded }: { progress: number; loaded: boolean }) {
  const [first, last] = ABOUT.name.split(' ');
  const stats = [[String(PROJECTS.length), 'Projects on the island'], [String(ABOUT.teaching.length), 'Terms as TA'], ['2×', 'Runner-up finishes'], ['C++', 'Main weapon']];
  return (
    <div className="card-intro" role="dialog" aria-labelledby="card-name">
      <div className="card-stripes" aria-hidden />
      <div className="card">
        <div className="card-photo">
          <img src="/me.jpg" alt={ABOUT.name} />
          <span className="card-num" aria-hidden>{DRIVER_NO}</span>
        </div>
        <div className="card-info">
          <p className="card-kicker">Now driving · AmirChi Island</p>
          <h1 id="card-name"><span>{first}</span>{last}</h1>
          <p className="card-role">{ABOUT.role}</p>
          <ul className="card-stats">{stats.map(([v, l]) => <li key={l}><strong>{v}</strong><span>{l}</span></li>)}</ul>
          <div className="card-go">
            {loaded
              ? <button className="primary" onClick={() => setPhase('drive')} autoFocus>Start the drive</button>
              : <div className="card-load" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                  <div style={{ transform: `scaleX(${progress / 100})` }} /><span>Building the island… {Math.round(progress)}%</span>
                </div>}
            <a className="card-skip" href="/site">In a hurry? Skip to the résumé →</a>
            <p className="card-hint">Find all {PROJECTS.length} project zones · WASD / arrows to drive · drag to look around · scroll to zoom</p>
          </div>
        </div>
      </div>
    </div>
  );
}
