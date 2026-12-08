// mantra-worklet.js
// the voices of the mantra. everything is added up from pure sine waves (the overtones of each voice), and the
// loudness of each overtone follows the shape of a mouth. it runs on the browser's audio thread.
// output 0 is the dry voice, output 1 goes to the hall.

const TABLE = new Float32Array(65536);
for (let i = 0; i < 65536; i++) TABLE[i] = Math.sin((i / 65536) * Math.PI * 2);
const STEP = 1024; // samples between two looks at the live values. in between everything glides
const TAU = Math.PI * 2;

// a mouth shape: [center Hz, width Hz, strength] three times
const MM = [[230, 70, 1], [900, 120, 0.02], [2200, 200, 0.004]];
const OO = [[330, 60, 1], [700, 80, 0.16], [2300, 150, 0.013]];
const OH = [[430, 60, 1], [800, 80, 0.32], [2500, 150, 0.025]];
const AH = [[620, 80, 1], [1050, 100, 0.4], [2500, 150, 0.05]];
const blend = (a, b, t) => a.map((f, i) => f.map((v, j) => v + (b[i][j] - v) * t));
const vowel = (t) => (t < 0.5 ? blend(OO, OH, t * 2) : blend(OH, AH, t * 2 - 1));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// layer: 0 ground, 1 hum, 2 choir, 3 overtone. note: which tone of the chord. mul: octave
const VOICES = [
  { layer: 0, note: 0, mul: 1, detune: 1, pan: -0.15 },
  { layer: 0, note: 0, mul: 1, detune: 1.0012, pan: 0.15 },
  { layer: 1, note: 0, mul: 2, detune: 1, pan: -0.4 },
  { layer: 1, note: 0, mul: 2, detune: 0.9988, pan: 0.4 },
  { layer: 1, note: 0, mul: 2, detune: 1.001, pan: 0 },
];
[[1, 2, 0.1], [2, 1, 0.45], [1, 1, 0.75]].forEach(([note, mul, phase]) => {
  for (let s = -1; s <= 1; s++) VOICES.push({ layer: 2, note, mul, detune: 1 + 0.0014 * s, pan: 0.8 * s, phase });
});
VOICES.push({ layer: 3, note: 0, mul: 1, detune: 1, pan: 0.1 });
const BREATH = [16, 12, 20, 32]; // seconds
const BREATH_LOW = [0.45, 0.25, 0, 0]; // how much is left at the end of a breath
const BREATH_START = [0.25, 0.1, 0, 0];
const TILT = [0.9, 1, 1.2, 0];
const SEND = [0.3, 0.4, 0.6, 0.65];

class Mantra extends AudioWorkletProcessor {
  constructor() {
    super();
    this.want = null;
    this.now = null;
    this.t = 0;
    this.left = 0;
    this.walk = 8;
    this.breath = BREATH_START.slice();
    this.voices = VOICES.map((v, i) => ({
      ...v, seed: i * 1.7, ph: Math.random(), inc: 0, dinc: 0,
      off: Float32Array.from({ length: 200 }, () => Math.random() * 65536),
      a: new Float32Array(200), da: new Float32Array(200), n: 0,
      g: [0, 0, 0, 0], dg: [0, 0, 0, 0], // dry left, dry right, hall left, hall right
    }));
    this.port.onmessage = (e) => (this.want = e.data);
  }

  // look at the live values and decide where everything glides to
  plan() {
    const dt = STEP / sampleRate;
    const w = this.want;
    if (!this.now) this.now = { ...w, chord: w.chord.slice() };
    const n = this.now;
    const k = 1 - Math.exp(-dt / Math.max(0.3, w.smooth));
    for (const key of Object.keys(w)) if (typeof w[key] === "number") n[key] += (w[key] - n[key]) * k;
    for (let i = 0; i < 3; i++) n.chord[i] *= Math.pow(w.chord[i] / n.chord[i], k * 0.7);
    this.t += dt;
    const t = this.t;

    // the overtone walks between the last steps of the E layer's number, one step every 9 seconds
    const steps = [0, -1, -2, -1, 0, -3, -2, -1];
    const goal = Math.max(2, Math.round(w.e8) + steps[Math.floor(t / 9) % steps.length]);
    this.walk += (goal - this.walk) * (1 - Math.exp(-dt / 1.6));

    const level = [n.ground, n.hum * (0.8 + 0.5 * n.motion), n.choir * (0.6 + 0.7 * n.open), n.overtone];
    const air = level.map((l, i) => {
      this.breath[i] = (this.breath[i] + dt / (BREATH[i] * n.breath)) % 1;
      return l;
    });
    const mouths = [vowel(clamp(0.45 + 0.35 * Math.sin(n.turn) * n.reaction, 0, 1)), blend(MM, OO, clamp(n.motion, 0, 1) * 0.6), vowel(clamp(n.open, 0, 1)), MM];

    for (const v of this.voices) {
      const L = v.layer;
      const drift = 1 + 0.0012 * Math.sin(t * 0.37 + v.seed) + 0.0008 * Math.sin(t * 4.6 + v.seed) * (0.5 + 0.5 * Math.sin(t * 0.21 + v.seed));
      const f0 = n.root * n.chord[v.note] * v.mul * v.detune * drift;
      v.dinc = (f0 / 2 / sampleRate - v.inc) / STEP; // counted in halves, so the octave below fits in
      if (!v.inc) { v.inc = f0 / 2 / sampleRate; v.dinc = 0; }
      const top = Math.min(199, Math.floor((Math.min(4000, n.high * 3) / f0) * 2));
      const target = new Float32Array(200);
      let power = 1e-9;
      for (let m = 1; m <= top; m++) {
        if (m % 2 && L !== 0) continue;
        const hz = (f0 * m) / 2;
        let e = 0.01 + 1.1 / (1 + ((hz - 105) / 55) ** 2); // the chest
        for (const [c, b, s] of mouths[L]) e += (0.55 * s) / (1 + ((hz - c) / b) ** 2);
        if (L === 3) e = 1 / (1 + ((hz - this.walk * n.root) / 26) ** 4);
        e *= Math.pow(m / 2, -TILT[L]) * (m % 2 ? n.throat : 1) * (1 + 0.1 * Math.sin(t * 0.5 + m * 2.1 + v.seed));
        power += e * e * 0.5;
        target[m] = e / (1 + (hz / n.high) ** 4); // the high tone limit comes after the balance, so it really makes it darker
      }
      const norm = 1 / Math.sqrt(power);
      v.n = Math.max(v.n, top);
      for (let m = 1; m <= v.n; m++) v.da[m] = (target[m] * norm - v.a[m]) / STEP;
      v.keep = top;

      const b = (this.breath[L] + (v.phase || 0)) % 1;
      const swell = BREATH_LOW[L] + (1 - BREATH_LOW[L]) * Math.pow(0.5 - 0.5 * Math.cos(TAU * b), 0.8);
      const count = L === 0 ? 2 : L === 1 ? 3 : L === 2 ? 9 : 1;
      const g = (air[L] * swell * 0.13) / Math.sqrt(count);
      const pan = clamp(v.pan + 0.25 * Math.sin(n.turn + v.seed) * Math.min(1, n.reaction) * (L ? 1 : 0.3), -1, 1);
      const wet = clamp(SEND[L] * 2 * n.hall, 0, 1);
      const l = Math.cos(((pan + 1) * Math.PI) / 4) * g;
      const r = Math.sin(((pan + 1) * Math.PI) / 4) * g;
      [l * (1 - wet), r * (1 - wet), l * wet, r * wet].forEach((x, i) => (v.dg[i] = (x - v.g[i]) / STEP));
    }
    this.left = STEP;
  }

  process(inputs, outputs) {
    if (!this.want) return true;
    if (this.left <= 0) this.plan();
    const [dl, dr] = outputs[0];
    const [wl, wr] = outputs[1];
    const N = dl.length;
    for (const v of this.voices) {
      const { a, da, off, g, dg, n } = v;
      for (let i = 0; i < N; i++) {
        v.inc += v.dinc;
        v.ph += v.inc;
        if (v.ph >= 1) v.ph -= 1;
        const p = v.ph * 65536;
        let s = 0;
        for (let m = v.layer ? 2 : 1; m <= n; m += v.layer ? 2 : 1) {
          a[m] += da[m];
          s += a[m] * TABLE[(p * m + off[m]) & 65535];
        }
        for (let j = 0; j < 4; j++) g[j] += dg[j];
        dl[i] += s * g[0];
        dr[i] += s * g[1];
        wl[i] += s * g[2];
        wr[i] += s * g[3];
      }
    }
    this.left -= N;
    if (this.left <= 0) for (const v of this.voices) v.n = v.keep;
    return true;
  }
}
registerProcessor("mantra", Mantra);
