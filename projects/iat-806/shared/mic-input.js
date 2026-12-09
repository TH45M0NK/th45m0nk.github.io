// MicInput: the microphone, split into 8 bands of sound (low to high), for sketches that react to sound.
// The microphone is only listened to, never played back, so there is no echo, and nothing is recorded.
//
//   MicInput.toggle()   call from keyPressed(): turns the mic on or off (the browser asks the first time)
//   MicInput.update()   once per frame, in draw()
//   MicInput.level      0 to 1, how loud it is
//   MicInput.bass       0 to 1, the low sounds (voice, drums, bass)
//   MicInput.treble     0 to 1, the high sounds (claps, s-sounds, hi-hats)
//   MicInput.bands[0..7]   0 to 1 each, low to high
//   MicInput.beat       true for one frame when a sudden low sound starts (a clap, a drum, a word)
//   MicInput.on, MicInput.state ("", "asking" or "blocked"), MicInput.note()  a line of words for the screen
const MicInput = {
  BANDS: 8,
  on: false,
  state: "",
  bands: new Array(8).fill(0),
  level: 0,
  bass: 0,
  treble: 0,
  beat: false,

  analyser: null,
  data: null,
  floor: 0, // how loud the room is when it is quiet, so a noisy room does not count as sound
  slow: 0, // a slow average of the bass, to notice when it suddenly jumps
  cooldown: 0,

  async toggle() {
    if (this.on) {
      this.on = false;
      this.bands.fill(0);
      this.level = this.bass = this.treble = 0;
      this.beat = false;
      return;
    }
    if (this.analyser) {
      this.on = true;
      return;
    }
    this.state = "asking";
    try {
      let stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") await ctx.resume();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.5;
      ctx.createMediaStreamSource(stream).connect(this.analyser); // not connected to the speakers
      this.data = new Uint8Array(this.analyser.frequencyBinCount);
      this.on = true;
      this.state = "";
    } catch (err) {
      console.warn("The microphone is not available:", err);
      this.state = "blocked";
    }
  },

  update() {
    this.beat = false;
    if (!this.on || !this.analyser) return;
    this.analyser.getByteFrequencyData(this.data);
    let binHz = this.analyser.context.sampleRate / this.analyser.fftSize;
    let raw = [];
    let loudest = 0;
    // 8 bands from about 100 Hz to 5 kHz (the range of a voice), spaced like musical pitch
    for (let b = 0; b < this.BANDS; b++) {
      let lo = Math.max(1, Math.floor((100 * Math.pow(50, b / this.BANDS)) / binHz));
      let hi = Math.max(lo, Math.ceil((100 * Math.pow(50, (b + 1) / this.BANDS)) / binHz));
      let sum = 0;
      for (let i = lo; i <= hi; i++) sum += this.data[i];
      let level = sum / (hi - lo + 1) / 255;
      raw.push(level);
      if (level > loudest) loudest = level;
    }
    // the quiet level of the room: follows quiet quickly, rises very slowly
    this.floor += (loudest - this.floor) * (loudest < this.floor ? 0.2 : 0.002);
    for (let b = 0; b < this.BANDS; b++) {
      let v = Math.min(1, Math.max(0, raw[b] - this.floor * 1.2) * 2);
      this.bands[b] = Math.max(this.bands[b] * 0.85, v); // a quick rise, a slow fall
    }
    let mean = (from, to) => {
      let s = 0;
      for (let b = from; b < to; b++) s += this.bands[b];
      return s / (to - from);
    };
    this.level = mean(0, this.BANDS);
    this.bass = mean(0, 3);
    this.treble = mean(5, 8);

    // a beat: the bass is clearly above its own slow average, and it has been a moment since the last one
    this.cooldown = Math.max(0, this.cooldown - 1);
    if (this.cooldown === 0 && this.bass > this.slow * 1.4 + 0.08) {
      this.beat = true;
      this.cooldown = 10;
    }
    this.slow += (this.bass - this.slow) * 0.05;
  },

  // a line of words about the microphone, for the corner of the screen
  note(whenOn) {
    if (this.on) return whenOn || "mic on [M]";
    if (this.state === "asking") return "mic: waiting for your answer...";
    if (this.state === "blocked") return "mic blocked  -  allow it in the browser, then press [M]";
    return "press [M] for the mic";
  },
};
