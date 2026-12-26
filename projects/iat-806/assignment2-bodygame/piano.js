// piano notes for the nodes.
// the screen is a piano keyboard: the far left is the lowest key (A0) and the far right is the
// highest key (C8), the 88 keys of a standard piano. every node plays the key it stands on.

const PianoNotes = {
  LOW: 21, // MIDI number of A0, the lowest piano key
  HIGH: 108, // MIDI number of C8, the highest piano key
  names: ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"],
  ctx: null,
  out: null, // everything goes through here (a gentle limiter, then the speakers)
  muted: false,
  keyTime: {}, // when each key last played, so one key never repeats faster than once a second
  played: [], // the last notes that played (just for checking)
  nextSlot: 0, // notes that start together are spread out a little, so they ring as a chord, not a thud

  // which piano key is at this x position? (a whole number from LOW to HIGH)
  keyAt(x, w) {
    return this.LOW + constrain(floor((x / w) * (this.HIGH - this.LOW + 1)), 0, this.HIGH - this.LOW);
  },
  name(midi) {
    return this.names[midi % 12] + (floor(midi / 12) - 1);
  },
  frequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12); // A4 (key 69) is 440 Hz
  },

  // browsers only allow sound after a click or a key press, so this is called from those.
  start() {
    Phone.playSound(); // iPhone: not muted by the ring/silent switch
    if (!this.ctx) {
      let AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      let limiter = this.ctx.createDynamicsCompressor();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(limiter);
      limiter.connect(this.ctx.destination);
    }
    if (this.ctx.state !== "running") this.ctx.resume();
  },
  ready() {
    return this.ctx && this.ctx.state === "running";
  },
  toggleMute() {
    this.muted = !this.muted;
  },

  // one piano-like note: a few sine partials that start fast and ring out slowly
  play(midi, volume = 1) {
    if (!this.ready() || this.muted) return false;
    let t0 = this.ctx.currentTime;
    if (t0 - (this.keyTime[midi] || -9) < 1) return false;
    let now = max(t0, this.nextSlot);
    if (now - t0 > 0.35) return false; // too many at once: skip this one
    this.nextSlot = now + 0.045;
    this.keyTime[midi] = t0;

    let f = this.frequency(midi);
    let ring = constrain(3.6 - (midi - 21) * 0.03, 0.8, 3.4); // low keys ring longer
    let master = this.ctx.createGain();
    let tone = this.ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = constrain(f * 7, 800, 9000);
    let peak = 0.22 * volume * (midi < 40 ? 1.3 : 1); // the lowest keys are heard less
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(peak, now + 0.006);
    master.gain.exponentialRampToValueAtTime(0.0001, now + ring);
    tone.connect(master);
    master.connect(this.out);

    let partials = [1, 0.5, 0.26, 0.14, 0.07];
    partials.forEach((amp, k) => {
      let o = this.ctx.createOscillator();
      let g = this.ctx.createGain();
      o.type = "sine";
      o.frequency.value = f * (k + 1);
      g.gain.value = amp;
      o.connect(g);
      g.connect(tone);
      o.start(now);
      o.stop(now + ring + 0.05);
    });

    this.played.push(midi);
    if (this.played.length > 20) this.played.shift();
    return true;
  },
};
