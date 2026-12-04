import { useSyncExternalStore } from 'react';
import { MORE, PROJECTS } from './content';
import { BEACH, ROAD, SUNSET_RING, SUNSET_STOP, ZONES, heightAt } from './map';

// Story state shared by scene + HUD.
// phase: intro (player card over the parked car) → drive → sunset (cutscene at the beach after the tour, then /site).
export type Phase = 'intro' | 'drive' | 'sunset';
export const game = {
  phase: 'intro' as Phase,
  doorOpen: false,
  open: null as string | null,      // project panel currently shown
  visited: new Set<string>(),
  discovered: new Set<string>(),   // zones seen up close (shown on the minimap)
  car: { x: 0, z: 6, yaw: 0 },     // written by Car every frame (minimap, booth triggers)
  teleport: null as null | { x: number; z: number; yaw: number }, // Car consumes this on its next physics step
  zoom: 1,                         // camera distance factor (mouse wheel)
  look: { yaw: 0, pitch: 0, held: false, idle: 0 }, // free-look offset around the car (mouse drag / eye mode on touch)
  touch: { forward: false, back: false, left: false, right: false, brake: false }, // on-screen joystick + brake (phones)
  lookMode: false,                 // touch: eye button on → one-finger drag turns the camera
  goBeach: false,                  // tour finished: guide the player to the palm beach
  dusk: 0,                         // 0 day → 1 sunset (cutscene)
  rev: 0,
};

const subs = new Set<() => void>();
const emit = () => { game.rev++; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => (subs.add(f), () => { subs.delete(f); });

export const SUNSET_SEC = 12; // cutscene length: Sunset animates the sky over it, Overlay times the text and the fade

export const setPhase = (p: Phase) => { if (game.phase !== p) { game.phase = p; emit(); } };
export const openProject = (id: string) => { game.open = id; game.visited.add(id); emit(); };
// after the last zone: show the 'More on GitHub' bonus card once, then send the player to the beach for the sunset
export const closeProject = () => {
  if (!game.open) return;
  const was = game.open; game.open = null;
  if (was === MORE.id) game.goBeach = true;
  else if (PROJECTS.every((p) => game.visited.has(p.id)) && !game.visited.has(MORE.id)) { game.open = MORE.id; game.visited.add(MORE.id); }
  emit();
};
export const visit = (id: string) => { game.visited.add(id); emit(); };
export const discover = (id: string) => { game.discovered.add(id); emit(); };

export const usePhase = () => useSyncExternalStore(subscribe, () => game.phase, () => game.phase);
export const useGame = () => { useSyncExternalStore(subscribe, () => game.rev, () => game.rev); return game; };

// dev-only handle for automated screenshots / console poking
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') Object.assign(window, { __game: { game, openProject, closeProject, visit, setPhase, heightAt }, __zones: ZONES, __road: ROAD, __beach: BEACH, __sunsetRing: SUNSET_RING, __sunsetStop: SUNSET_STOP });
