// audio.js
// Every sound in this game is made by the browser while you play. There are no audio files.
// Two ingredients: tones (oscillators: square, triangle, sawtooth) and noise (filtered static).
// A sword slash is mostly noise that sweeps up in pitch. Thunder is noise with a long fade.
// Browsers only allow sound after a click, so Sfx.init() is called from the start button.

const Sfx = {
  ctx: null,
  master: null,
  noise: null,
  muted: false,
  musicOn: false,
  step: 0,
  nextTime: 0,
  timer: null,

  init() {
    Phone.playSound(); // iPhone: not muted by the ring/silent switch
    if (this.ctx) return this.resume();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.resume();
    // a phone stops the sound after a call, a locked screen or another app: the next tap brings it back
    for (const type of ["pointerup", "click", "keydown"]) window.addEventListener(type, () => this.resume());
    document.addEventListener("visibilitychange", () => document.hidden || this.resume());

    // everything goes through one volume knob and a gentle limiter
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -8; // only the loudest peaks are pressed down
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    this.master.connect(limiter);
    limiter.connect(this.ctx.destination);

    // one second of random static, reused for every noise sound
    const length = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  },

  resume() {
    // an iPhone also has the state "interrupted", so anything that is not running is woken
    if (this.ctx && this.ctx.state !== "running") this.ctx.resume();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  },

  // ---------------------------------------------------------------
  // the two building blocks
  // ---------------------------------------------------------------

  // a tone that can slide from one pitch to another. delay is in seconds from now.
  tone(freq, length, type, volume, slideTo, delay) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + length + 0.05);
  },

  // a burst of static through a filter. the filter pitch can sweep from "from" to "to".
  hiss(length, filterType, from, to, volume, delay) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = filterType === "bandpass" ? 1.6 : 0.7;
    filter.frequency.setValueAtTime(from, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + length);
    // a filter removes most of the static, so each kind gets a boost to sound as loud as it should
    const boost = filterType === "bandpass" ? 3.2 : filterType === "highpass" ? 1.4 : Math.min(from, to || from) < 400 ? 4.5 : 2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.min(volume * boost, 1), t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.05);
  },

  // ---------------------------------------------------------------
  // the sounds of the game
  // ---------------------------------------------------------------

  // the three sword strokes. each one rises in pitch; the third is longer with a low thud
  slash(n) {
    if (n === 0) {
      this.hiss(0.16, "bandpass", 1400, 5200, 0.55);
      this.tone(2100, 0.09, "square", 0.05, 3400);
    } else if (n === 1) {
      this.hiss(0.16, "bandpass", 5200, 1600, 0.55);
      this.tone(3000, 0.09, "square", 0.05, 1900);
    } else {
      this.hiss(0.3, "bandpass", 900, 6500, 0.7);
      this.tone(160, 0.22, "triangle", 0.35, 55);
      this.tone(2600, 0.35, "triangle", 0.08, 3900, 0.04);
    }
  },

  // the dull knock when a stroke lands
  hit() {
    this.hiss(0.09, "lowpass", 2200, 300, 0.5);
    this.tone(240, 0.12, "square", 0.12, 70);
  },

  // a bright metal ping
  ping() {
    this.tone(1760, 0.3, "triangle", 0.07, 1760);
    this.tone(2637, 0.2, "triangle", 0.04, 2637, 0.02);
  },

  // the whine that grows while the special charges up
  charge() {
    this.tone(180, 0.55, "sawtooth", 0.1, 1400);
    this.hiss(0.55, "highpass", 600, 5000, 0.12);
  },

  // lightning: a sharp crack first, then a long low rumble
  thunder() {
    this.hiss(0.1, "highpass", 1800, 1800, 0.9);
    this.tone(1800, 0.12, "sawtooth", 0.18, 120);
    this.hiss(1.5, "lowpass", 260, 60, 1.0, 0.04);
    this.tone(62, 1.2, "sawtooth", 0.3, 34, 0.04);
  },

  // a small electric crackle on each bolt
  zap() {
    for (let i = 0; i < 4; i++) {
      this.tone(600 + Math.random() * 1800, 0.05, "square", 0.06, 200, i * 0.04);
    }
  },

  // a rival wobbling around dizzy
  dizzy() {
    for (let i = 0; i < 4; i++) this.tone(i % 2 ? 392 : 523, 0.09, "triangle", 0.07, null, i * 0.09);
  },

  // a rival falling over
  flop() {
    this.tone(330, 0.35, "square", 0.08, 70);
  },

  // a rival waking up with a start
  alert() {
    this.tone(880, 0.07, "square", 0.07);
    this.tone(1175, 0.1, "square", 0.07, null, 0.07);
  },

  // a puff of smoke when someone hides
  poof() {
    this.hiss(0.22, "lowpass", 1800, 200, 0.4);
  },

  // the friend drops in: a fall, a landing thump and a happy rising jingle
  arrive() {
    this.tone(900, 0.35, "triangle", 0.08, 200);
    this.hiss(0.15, "lowpass", 600, 80, 0.7, 0.34);
    this.tone(90, 0.2, "triangle", 0.4, 40, 0.34);
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.12, "square", 0.07, null, 0.5 + i * 0.07));
  },

  // the friend punches
  punch() {
    this.hiss(0.1, "lowpass", 1500, 200, 0.7);
    this.tone(130, 0.14, "square", 0.25, 45);
  },

  // the friend leaves: the jingle goes down
  goodbye() {
    [784, 659, 523, 392].forEach((f, i) => this.tone(f, 0.16, "triangle", 0.09, null, i * 0.11));
  },

  // a little bounce note for the dancing rivals
  boing() {
    this.tone(330, 0.12, "triangle", 0.06, 520);
  },

  // ---------------------------------------------------------------
  // the music: a slow, spooky loop (A minor), written as notes
  // ---------------------------------------------------------------

  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 60);
  },

  stopMusic() {
    this.musicOn = false;
    clearInterval(this.timer);
  },

  // plans the next little bit of music slightly ahead of time, so it never stutters
  schedule() {
    if (!this.ctx) return;
    const stepLength = 0.2; // seconds per step (eighth note)
    // note numbers: A2=45 ... frequency = 440 * 2^((n-69)/12)
    const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
    // 4 chords, 8 steps each: Am, F, Dm, E
    const bass = [45, 41, 38, 40];
    const chords = [
      [57, 60, 64, 60],
      [53, 57, 60, 57],
      [50, 53, 57, 53],
      [52, 56, 59, 56],
    ];
    while (this.nextTime < this.ctx.currentTime + 0.25) {
      const i = this.step % 32;
      const bar = Math.floor(i / 8);
      const inBar = i % 8;
      const delay = this.nextTime - this.ctx.currentTime;
      if (inBar % 4 === 0) this.tone(hz(bass[bar]), 0.5, "triangle", 0.16, null, delay);
      if (inBar % 2 === 0) this.tone(hz(chords[bar][(inBar / 2) | 0]), 0.16, "square", 0.035, null, delay);
      // a thin high melody that only appears in the second half
      if (i >= 16 && inBar === 5) this.tone(hz(chords[bar][2] + 12), 0.3, "triangle", 0.045, null, delay);
      this.nextTime += stepLength;
      this.step++;
    }
  },
};
