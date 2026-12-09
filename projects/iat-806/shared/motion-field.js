// MotionField: how much is moving in front of the camera, spot by spot.
// It compares each camera picture with the one before it (at a small size, so it is cheap),
// so it also sees an arm move inside your body, not only the edge of it.
//
//   MotionField.update(video.elt)            once per frame, in draw()
//   MotionField.at(x, y, canvasW, canvasH)   0 = still, 1 = moving fast (the camera is mirrored here)
const MotionField = {
  cols: 80,
  rows: 60,
  threshold: 14, // a change smaller than this (out of 255) is camera noise
  ready: false,
  field: null,
  prev: null,
  ctx: null,

  update(source) {
    if (!source) return;
    if (source.readyState !== undefined && source.readyState < 2) return; // video has no picture yet
    if (!this.ctx) {
      let c = document.createElement("canvas");
      c.width = this.cols;
      c.height = this.rows;
      this.ctx = c.getContext("2d", { willReadFrequently: true });
      this.field = new Float32Array(this.cols * this.rows);
      this.prev = new Float32Array(this.cols * this.rows);
    }
    let data;
    try {
      this.ctx.drawImage(source, 0, 0, this.cols, this.rows);
      data = this.ctx.getImageData(0, 0, this.cols, this.rows).data;
    } catch (err) {
      return; // the picture can't be read: no motion, everything else keeps working
    }
    let n = this.cols * this.rows;
    for (let i = 0; i < n; i++) {
      let lum = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
      let m = this.ready ? (Math.abs(lum - this.prev[i]) - this.threshold) / 40 : 0;
      m = m < 0 ? 0 : m > 1 ? 1 : m;
      // a quick rise, and a slow fall: a wave of the hand leaves a trail
      let f = this.field[i] * 0.85;
      this.field[i] = m > f ? m : f;
      this.prev[i] = lum;
    }
    this.ready = true;
  },

  // the camera picture is not mirrored, the screen is: flip x here
  at(x, y, w, h) {
    if (!this.ready) return 0;
    let gx = Math.floor(((w - 1 - x) / w) * this.cols);
    let gy = Math.floor((y / h) * this.rows);
    if (gx < 0 || gx >= this.cols || gy < 0 || gy >= this.rows) return 0;
    return this.field[gy * this.cols + gx];
  },
};
