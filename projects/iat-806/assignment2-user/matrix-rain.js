// MatrixRain: columns of tiny numbers and signs that fall down, like the old movie, but in white and gray.
// It is only drawn where there is a body, so your body is filled with falling code.
// Every number is a little picture of 3 x 5 pixels. The head of a column is white and the tail fades out.
//
//   MatrixRain.setup()
//   MatrixRain.update(dt, density)         density 0 to 1: how many columns fall, and how fast
//   MatrixRain.draw(isInside)              isInside(x, y) says if the spot x, y (canvas pixels) may show rain
const MatrixRain = {
  // the numbers and signs: 5 rows of 3 pixels, 1 is a lit pixel
  GLYPHS: [
    "111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001",
    "111100111001111", "111100111101111", "111001010010010", "111101111101111", "111101111001111",
    "010101111101101", "000010111010000", "000111000111000", "001001010100100", "001010100010001",
    "100111100100100", "101101101001110", "111001010100111",
  ],
  GW: 4, // a glyph is 3 pixels wide and 1 pixel of space
  GH: 6, // 5 pixels tall and 1 pixel of space
  columns: [],
  cols: 0,
  rows: 0,

  setup() {
    this.cols = Math.floor(PixelScreen.COLS / this.GW);
    this.rows = Math.floor(PixelScreen.ROWS / this.GH);
    // two streams in every column, so the code is thick
    for (let n = 0; n < this.cols * 2; n++) {
      this.columns.push({
        c: n % this.cols,
        head: -Math.random() * this.rows * 2, // above the screen: it has not started yet
        speed: 6 + Math.random() * 12, // glyph rows per second
        length: 6 + Math.floor(Math.random() * 14),
        glyph: Array.from({ length: this.rows }, () => Math.floor(Math.random() * this.GLYPHS.length)),
      });
    }
  },

  update(dt, density) {
    for (let col of this.columns) {
      col.head += col.speed * (0.6 + density * 0.8) * dt;
      // the whole column has left the screen: start again above it, after a wait that is shorter when there is more density
      if (col.head - col.length > this.rows) {
        col.head = -Math.random() * (0.3 + (1 - density) * 5) * col.speed;
        col.speed = 6 + Math.random() * 12;
        col.length = 6 + Math.floor(Math.random() * 14);
      }
      // the signs keep changing
      for (let r = 0; r < this.rows; r++) {
        if (Math.random() < 0.02) col.glyph[r] = Math.floor(Math.random() * this.GLYPHS.length);
      }
      let h = Math.floor(col.head);
      if (h >= 0 && h < this.rows) col.glyph[h] = Math.floor(Math.random() * this.GLYPHS.length);
    }
  },

  draw(isInside) {
    const C = PixelScreen.CELL;
    for (let col of this.columns) {
      const c = col.c;
      for (let r = 0; r < this.rows; r++) {
        const d = col.head - r; // how far behind the head this glyph is
        if (d < 0 || d > col.length) continue;
        const bright = d < 1 ? 1 : Math.pow(1 - d / col.length, 0.9) * 0.75;
        if (bright < 0.05) continue;
        const bits = this.GLYPHS[col.glyph[r]];
        for (let i = 0; i < 15; i++) {
          if (bits[i] !== "1") continue;
          const px = (c * this.GW + (i % 3)) * C + C / 2;
          const py = (r * this.GH + Math.floor(i / 3)) * C + C / 2;
          if (isInside(px, py)) PixelScreen.plot(px, py, bright);
        }
      }
    }
  },
};
