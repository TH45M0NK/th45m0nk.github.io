// PixelScreen: the whole picture is a screen of big pixels, like the Final Project Exhibition.
// Everything is drawn onto a small grid (200 x 150 pixels, one pixel is 4 x 4 on the canvas).
// The grid has two layers:
//   live   what is drawn in this frame (the rain, the lines, the balls). it is cleared every frame.
//   trail  the feedback loop. every frame it is copied a little bigger, a little turned and a little
//          fainter, so whatever was drawn on it grows outward and fades away.
// Then the screen adds the CRT look: a dot in every pixel, dark gaps, a tracking band that rolls
// down, noise, and glitches (rows that slide sideways).
//
//   PixelScreen.begin(dt, cx, cy)   once per frame, first. cx, cy is the middle of the feedback (canvas pixels)
//   PixelScreen.plot / line / block draw on the live layer. value is 0 (dark) to 1 (white)
//   PixelScreen.line(..., true)     the last number true: also draws it on the trail layer
//   PixelScreen.glitch(power)       make the screen glitch. 0.5 is small, 1 is big
//   PixelScreen.end(now)            once per frame, last. it paints the screen on the canvas
const PixelScreen = {
  COLS: 200,
  ROWS: 150,
  CELL: 4,

  live: null,
  trail: null,
  scratch: null,
  canvas: null, // the screen, drawn at the real size of the canvas (800 x 600)
  ctx: null,
  img: null,
  buf: null,

  // the feedback loop. play with these!
  GROW: 1.03, // how much bigger the trail gets in 1/60 of a second
  TURN: 0.004, // how much it turns (radians) in 1/60 of a second
  FADE: 0.9, // how much of it is left after 1/60 of a second (1 = it never fades)
  cx: 100,
  cy: 75,
  dt: 1 / 60,

  // the glitch
  bandRow: 0,
  glitchUntil: 0,
  glitchPower: 0,
  nextGlitch: 1500,
  rowShift: null, // how many pixels each row slides sideways

  // the colors of a lit pixel: gray steps from dark to white (this screen has no colors on purpose)
  LEVELS: 64,
  fillLUT: null,
  dotLUT: null,
  gapLUT: null,

  setup() {
    const n = this.COLS * this.ROWS;
    this.live = new Float32Array(n);
    this.trail = new Float32Array(n);
    this.scratch = new Float32Array(n);
    this.rowShift = new Int8Array(this.ROWS);
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.COLS * this.CELL;
    this.canvas.height = this.ROWS * this.CELL;
    this.ctx = this.canvas.getContext("2d");
    this.img = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    this.buf = new Uint32Array(this.img.data.buffer);
    const pack = (g) => (255 << 24) | (g << 16) | (g << 8) | g; // gray g as a pixel of the buffer
    this.fillLUT = [];
    this.dotLUT = [];
    this.gapLUT = [];
    for (let i = 0; i < this.LEVELS; i++) {
      const g = 24 + (i / (this.LEVELS - 1)) * 231; // 24 (almost dark) to 255 (white)
      this.fillLUT.push(pack(Math.round(g)));
      this.dotLUT.push(pack(Math.round(Math.min(255, g + 28)))); // the CRT dot in the middle: a bit brighter
      this.gapLUT.push(pack(Math.round(g * 0.45))); // the thin gap between pixels: darker
    }
  },

  // ---------------------------------------------------------------
  // drawing on the grid (all positions are canvas pixels)
  // ---------------------------------------------------------------
  plot(x, y, value, layer) {
    const gx = Math.floor(x / this.CELL);
    const gy = Math.floor(y / this.CELL);
    if (gx < 0 || gy < 0 || gx >= this.COLS || gy >= this.ROWS) return;
    const grid = layer || this.live;
    const i = gy * this.COLS + gx;
    if (value > grid[i]) grid[i] = value;
  },

  // a square of grid pixels, centered on x, y. size is in grid pixels.
  block(x, y, size, value) {
    const gx = Math.floor(x / this.CELL) - Math.floor(size / 2);
    const gy = Math.floor(y / this.CELL) - Math.floor(size / 2);
    for (let j = 0; j < size; j++) {
      for (let k = 0; k < size; k++) {
        const px = gx + k;
        const py = gy + j;
        if (px < 0 || py < 0 || px >= this.COLS || py >= this.ROWS) continue;
        const i = py * this.COLS + px;
        if (value > this.live[i]) this.live[i] = value;
      }
    }
  },

  // a line of pixels. moving: little lights run along the line (like data), speed in pixels per second.
  line(x0, y0, x1, y1, value, onTrail, moving, now) {
    const ax = x0 / this.CELL;
    const ay = y0 / this.CELL;
    const bx = x1 / this.CELL;
    const by = y1 / this.CELL;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const gx = Math.floor(ax + (bx - ax) * t);
      const gy = Math.floor(ay + (by - ay) * t);
      if (gx < 0 || gy < 0 || gx >= this.COLS || gy >= this.ROWS) continue;
      let v = value;
      if (moving) v = value * (((s - (now || 0) * 0.02) % 6 + 6) % 6 < 3 ? 1 : 0.45); // dashes that travel
      const i = gy * this.COLS + gx;
      if (v > this.live[i]) this.live[i] = v;
      if (onTrail && value > this.trail[i]) this.trail[i] = value;
    }
  },

  // ---------------------------------------------------------------
  // each frame
  // ---------------------------------------------------------------
  begin(dt, cx, cy) {
    this.dt = Math.min(dt, 0.1);
    this.cx = cx / this.CELL;
    this.cy = cy / this.CELL;
    this.live.fill(0);
    this.feedback();
  },

  // the feedback loop: each pixel of the new trail looks at the old trail, a little closer to the middle
  // and a little turned back. so the old picture is bigger and turned. then it is made fainter.
  feedback() {
    const f = this.dt * 60;
    const grow = Math.pow(this.GROW, f);
    const turn = this.TURN * f;
    const fade = Math.pow(this.FADE, f);
    const cos = Math.cos(turn) / grow;
    const sin = Math.sin(turn) / grow;
    const W = this.COLS;
    const H = this.ROWS;
    const old = this.trail;
    const out = this.scratch;
    for (let y = 0; y < H; y++) {
      const dy = y - this.cy;
      for (let x = 0; x < W; x++) {
        const dx = x - this.cx;
        const sx = Math.round(this.cx + dx * cos - dy * sin);
        const sy = Math.round(this.cy + dx * sin + dy * cos);
        let v = sx < 0 || sy < 0 || sx >= W || sy >= H ? 0 : old[sy * W + sx] * fade;
        out[y * W + x] = v < 0.06 ? 0 : v;
      }
    }
    this.scratch = old;
    this.trail = out;
  },

  glitch(power) {
    this.glitchUntil = performance.now() + 120 + 260 * power;
    this.glitchPower = Math.max(this.glitchPower, power);
    this.rowShift.fill(0);
    // several stripes of rows that slide sideways. a bigger glitch has more and wider stripes.
    const stripes = 2 + Math.round(power * 6);
    for (let s = 0; s < stripes; s++) {
      const y0 = Math.floor(Math.random() * this.ROWS);
      const h = 1 + Math.floor(Math.random() * (3 + power * 14));
      const slide = Math.round((Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * (6 + power * 22)));
      for (let y = y0; y < Math.min(this.ROWS, y0 + h); y++) this.rowShift[y] = slide;
    }
  },

  // ---------------------------------------------------------------
  // painting the screen
  // ---------------------------------------------------------------
  end(now) {
    const W = this.canvas.width;
    const C = this.CELL;
    const L = this.LEVELS - 1;

    // the glitch comes by itself every few seconds
    if (now > this.nextGlitch) {
      this.glitch(0.25 + Math.random() * 0.6);
      this.nextGlitch = now + 1800 + Math.random() * 3500;
    }
    const glitching = now < this.glitchUntil;
    if (!glitching) {
      this.glitchPower = 0;
      this.rowShift.fill(0);
    } else if (Math.random() < 0.5) {
      // while it glitches, the stripes jump around
      for (let y = 0; y < this.ROWS; y++) if (this.rowShift[y] !== 0 && Math.random() < 0.3) this.rowShift[y] = -this.rowShift[y];
    }
    // the tracking band rolls down the screen and wobbles the rows it passes
    this.bandRow = (this.bandRow + this.dt * 9) % (this.ROWS + 12);

    for (let y = 0; y < this.ROWS; y++) {
      const inBand = Math.abs(y - this.bandRow) < 2.5;
      const shift = this.rowShift[y] + (inBand ? (Math.random() < 0.5 ? 1 : -1) * 2 : 0);
      const rowFill = y % 2 === 0 ? 0xff101010 : 0xff000000; // dark rows, like the exhibition
      for (let x = 0; x < this.COLS; x++) {
        const sx = x + shift < 0 ? 0 : x + shift >= this.COLS ? this.COLS - 1 : x + shift;
        const j = y * this.COLS + sx;
        let v = this.live[j] > this.trail[j] ? this.live[j] : this.trail[j];
        // in a big glitch some blocks are turned inside out
        if (glitching && this.glitchPower > 0.6 && this.rowShift[y] !== 0 && ((sx >> 3) + y) % 5 === 0) v = 1 - v;
        const lit = v >= 0.03;
        const li = lit ? Math.min(L, Math.floor(v * L)) : 0;
        const fill = lit ? this.fillLUT[li] : inBand ? 0xff1a1a1a : rowFill;
        const dot = lit ? this.dotLUT[li] : 0xff222222;
        const gap = lit ? this.gapLUT[li] : fill;
        let o = y * C * W + x * C;
        for (let a = 0; a < C; a++, o += W) {
          for (let b = 0; b < C; b++) {
            this.buf[o + b] = a === 1 && b === 1 ? dot : a === C - 1 || b === C - 1 ? gap : fill;
          }
        }
      }
    }
    // analog noise: a few random pixels flicker (more of them while it glitches)
    const sparks = glitching ? 700 : 140;
    for (let i = 0; i < sparks; i++) {
      const x = Math.floor(Math.random() * this.COLS);
      const y = Math.floor(Math.random() * this.ROWS);
      if (this.live[y * this.COLS + x] > 0.03 || this.trail[y * this.COLS + x] > 0.03) continue;
      const g = glitching && Math.random() < 0.3 ? 0xff555555 : 0xff2c2c2c;
      for (let a = 0; a < C; a++) for (let b = 0; b < C; b++) this.buf[(y * C + a) * W + x * C + b] = g;
    }
    this.ctx.putImageData(this.img, 0, 0);
    // onto the p5 canvas (drawImage also works when the screen has a pixel density of 2)
    drawingContext.drawImage(this.canvas, 0, 0, width, height);
  },
};
