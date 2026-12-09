// body-mask.js
// ------------------------------------------------------------
// One place that turns the ml5 body mask into "is this spot on the body?" answers.
// Every camera project uses it, so they all track the same way.
//
// What it adds on top of the raw mask:
//   1. MIRROR. The camera sees you from the front, so your right hand is on the left of the
//      picture. isBody() flips x, so when you move your right hand the balls on the RIGHT of the
//      screen react, like a mirror. (Draw the camera picture with drawMirrored() to match.)
//   2. LESS FLICKER. The mask jumps a little from one detection to the next, especially at the
//      edges and in the folds of your clothes. Each spot is averaged over the last few detections
//      and only changes when it has been clearly different (two limits, not one).
//   3. NO PINHOLES, NO SPECKS. A spot is body when most of the spots around it are body.
//
// How to use it:
//   in draw():        BodyMask.update(segmentation ? segmentation.mask : null, width, height);
//   for any x, y:     BodyMask.isBody(x, y)         (canvas coordinates, mirrored)
//   to show the camera like a mirror:  BodyMask.drawMirrored(video, width, height);
// ------------------------------------------------------------
const BodyMask = {
  cell: 4, // the mask is looked at in squares of 4 x 4 canvas pixels
  smoothing: 0.5, // how much of every new detection is mixed in (1 = no smoothing at all)
  turnOn: 0.6, // a spot becomes body when its average goes above this
  turnOff: 0.4, // and stops being body when it goes below this

  ready: false, // true once a mask has arrived
  detections: 0, // how many masks have been processed
  lastMask: null,

  // call every frame. mask = segmentation.mask (or null before the first result).
  update(mask, canvasW, canvasH) {
    if (!mask) return;
    if (mask === this.lastMask) return; // the same detection as last frame: nothing new to read
    this.lastMask = mask;

    mask.loadPixels();
    const px = mask.pixels;
    if (!px || px.length === 0) return;
    // a mask on a sharp (high density) screen has more pixels than width x height
    const d = Math.sqrt(px.length / (mask.width * mask.height * 4)) || 1;
    const rowW = Math.round(mask.width * d);

    const c = this.cell;
    const gw = Math.ceil(canvasW / c);
    const gh = Math.ceil(canvasH / c);
    if (!this.avg || this.gw !== gw || this.gh !== gh) {
      this.gw = gw;
      this.gh = gh;
      this.canvasW = canvasW;
      this.canvasH = canvasH;
      this.avg = new Float32Array(gw * gh); // the running average of every spot
      this.hold = new Uint8Array(gw * gh); // body or not, with the two limits
      this.out = new Uint8Array(gw * gh); // the same, cleaned up. this is what isBody() reads
      this.first = true;
    }

    // how many mask pixels are in one grid square, and where the 4 sample points are
    const sx = (mask.width * d) / canvasW;
    const sy = (mask.height * d) / canvasH;
    const k = this.smoothing;
    const avg = this.avg;
    const hold = this.hold;
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        // 2 x 2 sample points inside the square
        let hits = 0;
        for (let oy = 0; oy < 2; oy++) {
          const my = Math.min(mask.height * d - 1, Math.floor((gy * c + (oy + 0.5) * (c / 2)) * sy));
          for (let ox = 0; ox < 2; ox++) {
            const mx = Math.min(rowW - 1, Math.floor((gx * c + (ox + 0.5) * (c / 2)) * sx));
            // a see-through pixel (alpha under 128) is a pixel of your body
            if (px[(my * rowW + mx) * 4 + 3] < 128) hits++;
          }
        }
        const v = hits / 4;
        const i = gy * gw + gx;
        avg[i] = this.first ? v : avg[i] + (v - avg[i]) * k;
        if (avg[i] > this.turnOn) hold[i] = 1;
        else if (avg[i] < this.turnOff) hold[i] = 0;
        else if (this.first) hold[i] = v >= 0.5 ? 1 : 0;
      }
    }
    this.first = false;

    // clean up: a spot is body when 5 or more of the 9 spots around it (and itself) are body
    const out = this.out;
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let n = 0;
        for (let oy = -1; oy <= 1; oy++) {
          const yy = Math.min(gh - 1, Math.max(0, gy + oy));
          for (let ox = -1; ox <= 1; ox++) {
            const xx = Math.min(gw - 1, Math.max(0, gx + ox));
            n += hold[yy * gw + xx];
          }
        }
        out[gy * gw + gx] = n >= 5 ? 1 : 0;
      }
    }
    this.ready = true;
    this.detections++;
  },

  // is the spot x, y (canvas pixels, as you see it on the screen) on your body?
  // x is flipped, like a mirror.
  isBody(x, y) {
    if (!this.ready) return false;
    const mx = this.canvasW - 1 - x; // the mirror
    const gx = Math.min(this.gw - 1, Math.max(0, Math.floor(mx / this.cell)));
    const gy = Math.min(this.gh - 1, Math.max(0, Math.floor(y / this.cell)));
    return this.out[gy * this.gw + gx] === 1;
  },

  // is the grid square gx, gy (as you see it on the screen) body? for projects that need the outline
  isBodyCell(gx, gy) {
    if (!this.ready || gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) return false;
    return this.out[gy * this.gw + (this.gw - 1 - gx)] === 1;
  },

  // draws a camera picture (or the mask picture) flipped, like a mirror
  drawMirrored(img, w, h) {
    push();
    translate(w, 0);
    scale(-1, 1);
    image(img, 0, 0, w, h);
    pop();
  },

  // forget everything (when the camera restarts)
  reset() {
    this.ready = false;
    this.avg = null;
    this.lastMask = null;
    this.detections = 0;
  },
};
