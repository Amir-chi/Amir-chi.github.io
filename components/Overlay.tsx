'use client';
import { useEffect, useRef, useState } from 'react';
import { MORE, PROJECTS } from '@/lib/content';
import { BEACH, COAST, LAKES, RIVER, RIVER_W, ROAD, ROAD_W, ZONES, type V2 } from '@/lib/map';
import { SUNSET_SEC, closeProject, game, useGame } from '@/lib/game';
import { fadeOutAudio } from '@/lib/audio';

// HTML layer over the scene once driving: progress, minimap, project panel, sunset fade.

const N = PROJECTS.length;
const found = (v: Set<string>) => PROJECTS.filter((p) => v.has(p.id)).length;

// top-right map: island, river, road, zones (a "?" until discovered, green once seen), live car arrow
const R = 125;
const poly = (pts: V2[]) => pts.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(' ');
function Minimap() {
  const car = useRef<SVGGElement>(null);
  const { visited, discovered } = useGame();
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const { yaw } = game.car, d = Math.hypot(game.car.x, game.car.z), k = Math.min(1, (R - 8) / Math.max(d, 1e-3));
      car.current?.setAttribute('transform', `translate(${game.car.x * k} ${game.car.z * k}) rotate(${(-yaw * 180) / Math.PI})`);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <svg className="minimap" viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} aria-label={`Island map: ${found(visited)} of ${N} projects found`}>
      <circle r={R - 1} className="mm-bg" />
      <polygon points={poly(COAST)} className="mm-island" />
      <polyline points={poly(RIVER)} className="mm-water" strokeWidth={RIVER_W} />
      {LAKES.map(([x, z, r]) => <circle key={x} cx={x} cy={z} r={r} className="mm-lake" />)}
      <polygon points={poly(ROAD)} className="mm-road" strokeWidth={ROAD_W} />
      {ZONES.map((zn, i) => discovered.has(zn.id) || visited.has(zn.id)
        ? <rect key={zn.id} x={zn.x - 6} y={zn.z - 6} width={12} height={12} transform={`rotate(45 ${zn.x} ${zn.z})`}
            fill={visited.has(zn.id) ? '#2fd18f' : PROJECTS[i].color} stroke="#1d1424" strokeWidth={2} />
        : <text key={zn.id} x={zn.x} y={zn.z + 6} className="mm-unknown">?</text>)}
      {/* palm beach: the end-of-tour spot */}
      <g transform={`translate(${BEACH[0]} ${BEACH[1]})`} className={`mm-beach${game.goBeach ? ' pulse' : ''}`}>
        <circle r={8} /><text y={6}>!</text>
      </g>
      <g ref={car}><path d="M0 -9 L7 8 L0 4.5 L-7 8 Z" className="mm-car" /></g>
    </svg>
  );
}

function Panel({ id }: { id: string }) {
  const i = PROJECTS.findIndex((p) => p.id === id), p = i < 0 ? MORE : PROJECTS[i];
  const [shot, setShot] = useState(0);
  useEffect(() => setShot(0), [id]);
  const img = p.images[shot];
  return (
    <div className="panel" role="dialog" aria-labelledby="panel-title" style={{ ['--accent' as string]: p.color }}>
      {img && (
        <figure className="panel-media">
          <img src={img.src} alt={img.alt} />
          {p.images.length > 1 && (
            <div className="panel-dots" role="group" aria-label="Screenshots">
              {p.images.map((m, k) => (
                <button key={m.src} aria-label={`Show screenshot ${k + 1}`} aria-pressed={k === shot} onClick={() => setShot(k)} />
              ))}
            </div>
          )}
        </figure>
      )}
      <div className="panel-body">
        <div className="panel-num">{i < 0 ? 'Bonus · you finished the tour' : `${String(i + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}`}</div>
        <h2 id="panel-title">{p.title}{p.status && <span className="badge">{p.status}</span>}</h2>
        <p className="panel-tag">{p.tagline}</p>
        <p>{p.description}</p>
        <ul className="panel-hl">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        <ul className="chips">{p.tech.map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="panel-actions">
          {p.links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noreferrer">{l.label} ↗</a>)}
          <button className="primary" onClick={closeProject}>Close</button>
        </div>
      </div>
    </div>
  );
}

// sunset cutscene layer: letterbox bars, one line of text, then black → /site. Skippable (button, Esc, Enter).
function SunsetFade() {
  const [stage, setStage] = useState(0); // 0 bars · 1 text · 2 black
  useEffect(() => {
    let left = false;
    const go = (fast = false) => {
      if (left) return; left = true; setStage(2); fadeOutAudio(fast ? 0.8 : 2);
      setTimeout(() => location.assign('/site'), fast ? 900 : 1600); // full load: drops the game's GPU/physics memory
    };
    const t1 = setTimeout(() => setStage(1), (SUNSET_SEC - 4) * 1000), t2 = setTimeout(() => go(), SUNSET_SEC * 1000);
    const key = (e: KeyboardEvent) => (e.code === 'Escape' || e.code === 'Enter') && go(true);
    addEventListener('keydown', key);
    return () => { clearTimeout(t1); clearTimeout(t2); removeEventListener('keydown', key); };
  }, []);
  return (
    <div className="sunset" data-stage={stage}>
      <div className="bars" aria-hidden />
      <div className="sunset-vignette" aria-hidden />
      <p className="sunset-line">Thanks for the drive.<small>Amirreza Chami</small></p>
      <div className="sunset-black" aria-hidden />
      <button className="sunset-skip" onClick={() => dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))}>Skip ›</button>
    </div>
  );
}

export default function Overlay() {
  const g = useGame();
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (game.open && e.code === 'Escape') closeProject(); };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);
  if (g.phase === 'intro') return null;
  return (
    <>
      <div className="progress" hidden={g.phase === 'sunset'}>
        <strong>{found(g.visited)} / {N}</strong> projects found
        {g.visited.size === 0 && !g.open && <span>Smash through the letters, then follow the dirt road — drive over the glowing rings</span>}
        {g.goBeach && g.phase === 'drive' && !g.open && <span className="go-beach">The sun is setting — follow the arrow to the palm beach <b>!</b></span>}
      </div>
      {g.phase !== 'sunset' && <Minimap />}
      {g.open && <Panel id={g.open} />}
      {g.phase === 'sunset' && <SunsetFade />}
    </>
  );
}

