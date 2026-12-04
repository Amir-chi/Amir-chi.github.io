// Cross-plane V8 synthesizer. Each combustion event excites a short decaying "exhaust pulse".
// Uneven firing intervals and per-cylinder strength (as on a real cross-plane crank) give the muscle-car lope.
const AMP = [1, 0.8, 0.96, 0.76, 1, 0.86, 0.82, 0.93];
const GAP = [1, 1.06, 0.95, 1.07, 0.97, 1.04, 0.93, 0.98]; // firing interval multipliers, avg ≈ 1

class V8 extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, minValue: 0, maxValue: 9000 },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1 },
    ];
  }

  constructor() {
    super();
    this.pos = 0; this.next = 1; this.cyl = 0;
    this.env = 0; this.t = 0; this.crank = 0; this.lp = 0;
  }

  process(_in, outputs, p) {
    const out = outputs[0][0];
    const sr = sampleRate;
    for (let i = 0; i < out.length; i++) {
      const rpm = p.rpm.length > 1 ? p.rpm[i] : p.rpm[0];
      const thr = p.throttle.length > 1 ? p.throttle[i] : p.throttle[0];
      this.pos += (rpm / 60) * 4 / sr; // a V8 fires 4 times per crank revolution
      if (this.pos >= this.next) {
        this.pos -= this.next;
        this.cyl = (this.cyl + 1) & 7;
        this.next = GAP[this.cyl];
        let a = AMP[this.cyl] * (0.3 + 0.7 * thr) * (0.9 + 0.2 * Math.random());
        if (thr < 0.05 && rpm > 2600 && Math.random() < 0.05) a *= 2.6; // overrun crackle
        this.env = Math.max(this.env, a);
        this.t = 0;
      }
      const tau = 0.0045 + 0.005 * (1 - thr) + 0.004 * Math.max(0, 1 - rpm / 3000);
      this.env *= Math.exp(-1 / (tau * sr));
      this.t += 1 / sr;
      this.crank += (rpm / 60) * 2 * Math.PI / sr;
      const noise = Math.random() * 2 - 1;
      this.lp += (noise - this.lp) * 0.25; // darken the noise a little
      const pulse = this.env * (0.75 * Math.sin(2 * Math.PI * 92 * this.t) + 0.55 * this.lp);
      out[i] = pulse + 0.05 * Math.sin(this.crank * 2) * (0.4 + thr); // 2nd-order crank hum
    }
    return true;
  }
}

registerProcessor('v8', V8);
