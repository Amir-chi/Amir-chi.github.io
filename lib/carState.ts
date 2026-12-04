// Live car telemetry shared by physics (writer), HUD and audio (readers). Mutated in place, no React state.
export const carState = {
  speed: 0,      // m/s, + forward
  rpm: 800,
  gear: 1,       // 0 = reverse, 1..5
  throttle: 0,   // 0..1
  braking: 0,    // 0..1, how hard the brakes/handbrake bite at speed
  brakeLight: false,
  slip: 0,       // 0..1, sideways tire slip
  spin: 0,       // 0..1, rear wheelspin on launch
  shifts: 0,     // increments on every gear change (audio listens for it)
  shiftUp: true,
};

// 5-speed automatic, spaced like the Redeye's gearing squeezed into 5 ratios.
// top = road speed (m/s) at redline in that gear: 59 / 94 / 130 / 162 / 195 km/h.
export const GEARS = [{ top: 16.5 }, { top: 26 }, { top: 36 }, { top: 45 }, { top: 54 }];
export const IDLE = 800, REDLINE = 6800;
export const UPSHIFT = 6300, DOWNSHIFT = 2600;

export const rpmFor = (speed: number, gear: number) =>
  IDLE + (Math.abs(speed) / (gear === 0 ? 5 : GEARS[gear - 1].top)) * (REDLINE - IDLE);

// fat mid-range like a supercharged V8, tapering near redline
export const torque = (rpm: number) => 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, (rpm - IDLE) / (REDLINE - IDLE)));
