import { carState, IDLE } from './carState';

// All audio is synthesized in WebAudio: V8 (AudioWorklet), starter, gear clunk, tire squeal, plus ambient music and wind.
// Browsers only allow audio after a user gesture, so startAudio() is called from the first key/tap.

let ctx: AudioContext | null = null;
let master: GainNode;
let muted = false;

function noiseBuffer(c: AudioContext, seconds = 2) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function burst(c: AudioContext, freq: number, q: number, gain: number, dur: number, type: BiquadFilterType = 'lowpass') {
  const src = c.createBufferSource(); src.buffer = noiseBuffer(c, dur);
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); const t = c.currentTime;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master); src.start(); src.stop(t + dur);
}

export async function startAudio() {
  if (ctx) return;
  ctx = new AudioContext();
  const c = ctx;
  master = c.createGain(); master.gain.value = muted ? 0 : 0.8;
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(c.destination);

  // --- V8: pulses → soft clip → throttle-opened lowpass + low "body" boost → master
  await c.audioWorklet.addModule('/engine-worklet.js');
  const v8 = new AudioWorkletNode(c, 'v8');
  const shaper = c.createWaveShaper();
  shaper.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(((i / 1023) * 2 - 1) * 1.3)); // gentle saturation: warm, not raspy
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
  const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 110; body.gain.value = 5; body.Q.value = 1;
  const eng = c.createGain(); eng.gain.value = 0.4;
  v8.connect(shaper).connect(lp).connect(body).connect(eng).connect(master);
  const rpmP = v8.parameters.get('rpm')!, thrP = v8.parameters.get('throttle')!;

  // --- engine start: starter whine + cranking, catch, flare, settle to idle
  const t0 = c.currentTime;
  rpmP.setValueAtTime(220, t0); rpmP.setValueAtTime(220, t0 + 0.75);
  rpmP.linearRampToValueAtTime(1900, t0 + 1.0); rpmP.linearRampToValueAtTime(IDLE, t0 + 1.8);
  thrP.setValueAtTime(0.25, t0); thrP.setValueAtTime(0.8, t0 + 0.78); thrP.linearRampToValueAtTime(0, t0 + 1.5);
  const starter = c.createOscillator(); starter.type = 'sawtooth'; starter.frequency.value = 160;
  const sg = c.createGain(); sg.gain.setValueAtTime(0.025, t0); sg.gain.linearRampToValueAtTime(0, t0 + 0.8);
  const sf = c.createBiquadFilter(); sf.frequency.value = 900;
  starter.connect(sf).connect(sg).connect(master); starter.start(t0); starter.stop(t0 + 0.85);
  const liveAt = t0 + 1.8;

  // --- tire squeal: band-passed noise + a wavering tone, gain follows braking/slip
  const sq = c.createBufferSource(); sq.buffer = noiseBuffer(c); sq.loop = true;
  const sqf = c.createBiquadFilter(); sqf.type = 'bandpass'; sqf.frequency.value = 2300; sqf.Q.value = 6;
  const tone = c.createOscillator(); tone.type = 'triangle'; tone.frequency.value = 1150;
  const vib = c.createOscillator(); vib.frequency.value = 13; const vibG = c.createGain(); vibG.gain.value = 60;
  vib.connect(vibG).connect(tone.frequency);
  const tf = c.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 1300; tf.Q.value = 3;
  const tg = c.createGain(); tg.gain.value = 0.05;
  const squeal = c.createGain(); squeal.gain.value = 0;
  sq.connect(sqf).connect(squeal); tone.connect(tf).connect(tg).connect(squeal); squeal.connect(master);
  sq.start(); tone.start(); vib.start();

  music(c, master);
  wind(c, master);

  // --- per-frame: follow telemetry
  let shifts = carState.shifts;
  const tick = () => {
    if (!ctx) return;
    const now = c.currentTime;
    if (now > liveAt) {
      rpmP.setTargetAtTime(carState.rpm, now, 0.03);
      thrP.setTargetAtTime(carState.throttle, now, 0.04);
    }
    lp.frequency.setTargetAtTime(280 + carState.throttle * 1100 + carState.rpm * 0.12, now, 0.08); // muffled: low rumble, no fizz
    eng.gain.setTargetAtTime((0.6 + carState.throttle * 0.4) * 0.4, now, 0.08);
    const s = Math.max(carState.braking * 0.8, carState.slip, carState.spin);
    squeal.gain.setTargetAtTime(s * 0.1, now, 0.08);
    if (carState.shifts !== shifts) {
      shifts = carState.shifts;
      burst(c, 300, 1, 0.18, 0.07);                                // gearbox clunk
      if (carState.shiftUp && carState.gear > 1) burst(c, 600, 2, 0.12, 0.12, 'bandpass'); // exhaust bark
    }
    requestAnimationFrame(tick);
  };
  tick();
}

// Adventure loop, 96 BPM in D minor: Dm → B♭ → F → C. Taiko-style drums and a driving string ostinato,
// brassy chord swells, and a heroic flute melody that enters on the second half of every 16-bar cycle.
const BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4;
const CHORDS = [[50, 57, 62, 65], [46, 53, 58, 62], [48, 53, 57, 60], [48, 52, 55, 60]], ROOTS = [38, 34, 41, 36];
// melody: [midi, start beat, length in beats] per bar; two phrases of 4 bars
const TUNE: [number, number, number][][] = [
  [[74, 0, 1], [69, 1, 0.5], [74, 1.5, 0.5], [76, 2, 1], [77, 3, 1]],
  [[77, 0, 1.5], [76, 1.5, 0.5], [74, 2, 1], [70, 3, 1]],
  [[72, 0, 1], [77, 1, 1], [81, 2, 1.5], [79, 3.5, 0.5]],
  [[76, 0, 2], [72, 2, 2]],
  [[81, 0, 1.5], [79, 1.5, 0.5], [77, 2, 1], [76, 3, 1]],
  [[74, 0, 1], [77, 1, 1], [82, 2, 2]],
  [[81, 0, 1], [79, 1, 0.5], [77, 1.5, 0.5], [72, 2, 2]],
  [[76, 0, 1], [79, 1, 1], [74, 2, 2]],
];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const MUSIC = 0.6;
let bus: GainNode | null = null;
function music(c: AudioContext, out: AudioNode) {
  bus = c.createGain(); bus.gain.setValueAtTime(0, c.currentTime); bus.gain.linearRampToValueAtTime(MUSIC, c.currentTime + 4);
  const delay = c.createDelay(1); delay.delayTime.value = BEAT * 0.75;
  const fb = c.createGain(); fb.gain.value = 0.3; const wet = c.createGain(); wet.gain.value = 0.25;
  bus.connect(out); bus.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(out);
  const noise = noiseBuffer(c, 1);
  // one note: oscillator → (optional low-pass that opens over `open` s) → envelope → bus
  const voice = (type: OscillatorType, f: number, t: number, peak: number, a: number, hold: number, rel: number, o2: { detune?: number; lp?: [number, number, number]; vib?: number } = {}) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = o2.detune ?? 0;
    let node: AudioNode = o;
    if (o2.lp) { const f2 = c.createBiquadFilter(); f2.frequency.setValueAtTime(o2.lp[0], t); f2.frequency.linearRampToValueAtTime(o2.lp[1], t + o2.lp[2]); node = node.connect(f2); }
    if (o2.vib) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = 5.5; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(o2.vib, t + 0.35); l.connect(d).connect(o.frequency); l.start(t); l.stop(t + a + hold + rel + 0.05); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    node.connect(g).connect(bus!); o.start(t); o.stop(t + a + hold + rel + 0.05);
  };
  const drum = (t: number, f0: number, f1: number, peak: number, dur: number) => { // pitched-down sine thump
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus!); o.start(t); o.stop(t + dur + 0.02);
  };
  const hiss = (t: number, peak: number, dur: number, freq: number) => { // shaker / rim
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise; f.type = 'highpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus!); src.start(t); src.stop(t + dur + 0.02);
  };
  let next = c.currentTime + 0.3, bar = 0;
  const schedule = () => {
    while (next < c.currentTime + 2.5) {
      const k = bar % 4, ch = CHORDS[k], cycle = bar % 16, t = next;
      // brass: two detuned saws per chord note, the filter opening as the chord swells in
      ch.forEach((n) => [-6, 6].forEach((d) => voice('sawtooth', hz(n), t, 0.009, 0.5, BAR - 0.9, 0.6, { detune: d, lp: [350, 1500, 1.2] })));
      // low strings: driving eighths on root and fifth
      for (let i = 0; i < 8; i++) voice('sawtooth', hz(ROOTS[k] + 12 + (i % 4 === 3 ? 7 : 0)), t + i * BEAT / 2, 0.035, 0.01, BEAT * 0.22, 0.12, { lp: [700, 700, 1] });
      voice('sine', hz(ROOTS[k]), t, 0.14, 0.02, BAR * 0.6, 0.5); // sub bass
      // drums: big hits on 1 and 3, a pickup on the "and" of 4, shaker on the off-beats; lighter in the first 4 bars
      const full = cycle >= 4;
      drum(t, 120, 45, 0.5, 0.6); drum(t + BEAT * 2, 110, 45, full ? 0.4 : 0.25, 0.5);
      if (full) { drum(t + BEAT * 3.5, 180, 90, 0.22, 0.25); if (bar % 2) drum(t + BEAT * 3.75, 200, 100, 0.18, 0.2); }
      for (let i = 0; i < 4; i++) hiss(t + BEAT * (i + 0.5), full ? 0.05 : 0.03, 0.08, 6000);
      if (full) [1, 3].forEach((b2) => hiss(t + BEAT * b2, 0.09, 0.18, 1800));
      // melody on bars 8–15 of each cycle
      if (cycle >= 8) TUNE[cycle - 8].forEach(([m, st, len]) => voice('triangle', hz(m), t + st * BEAT, 0.075, 0.04, len * BEAT * 0.75, 0.25, { vib: 6 }));
      next += BAR; bar++;
    }
  };
  schedule(); setInterval(schedule, 600);
}

// wind: looping noise through a wandering band-pass, swelling in slow gusts
function wind(c: AudioContext, out: AudioNode) {
  const src = c.createBufferSource(); src.buffer = noiseBuffer(c, 4); src.loop = true;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
  const g = c.createGain(); g.gain.value = 0.045;
  const lfo = c.createOscillator(); lfo.frequency.value = 0.08; const depth = c.createGain(); depth.gain.value = 0.03;
  const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.05; const sweep = c.createGain(); sweep.gain.value = 220;
  lfo.connect(depth).connect(g.gain); lfo2.connect(sweep).connect(bp.frequency);
  src.connect(bp).connect(g).connect(out); src.start(); lfo.start(); lfo2.start();
}


// reward chime for finding a project: a quick rising major arpeggio with a soft bell tail
export function chime() {
  if (!ctx) return;
  const c = ctx, t0 = c.currentTime;
  [72, 76, 79, 84].forEach((m, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = t0 + i * 0.07;
    o.type = 'sine'; o.frequency.value = 440 * 2 ** ((m - 69) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(master); o.start(t); o.stop(t + 1);
  });
}

// end of the game: everything fades out over a few seconds, then the context sleeps (before leaving for /site)
export function fadeOutAudio(sec = 3) {
  if (!ctx) return;
  const c = ctx;
  master.gain.setTargetAtTime(0, c.currentTime, sec / 4);
  setTimeout(() => c.suspend(), sec * 1000);
}

export function toggleMute() {
  muted = !muted;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
  return muted;
}
