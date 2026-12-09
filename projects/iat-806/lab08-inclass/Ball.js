// this is how we define a class
// attributes
// methods
// this is a blueprint for creating stuff.
// We can create new balls using this.

class Ball {
  // this function is called when an instance of Ball is created.
  // x ix x position
  // y is y position
  // c is color
  // r is radius
  // this is the function that is called when you create a new ball or a new instance of this Class.
  constructor(x, y, fillColor, r) {
    this.x = x;
    this.y = y;

    this.baseR = r;
    this.r = r;
    this.origColor = fillColor;
    this.fillColor = fillColor;
    this.highlightColor = color(100, 100, 100, 50);
    // the same colors as plain numbers (red, green, blue, alpha), for the graphics card
    this.origRGBA = rgbaOf(fillColor);
    this.highlightRGBA = rgbaOf(this.highlightColor);
    this.rgba = this.origRGBA;
  }

  update(byHowMuch) {
    this.move(byHowMuch);
    this.show();
  }

  move(byHowMuch) {
    this.x += random(-byHowMuch, byHowMuch);
    this.y += random(-byHowMuch, byHowMuch);
  }

  changeSize(byHowMuch) {
    this.r = constrain(this.r + random(-byHowMuch, byHowMuch), 2, 30);
  }

  contains(px, py) {
    if (dist(this.x, this.y, px, py) < this.r) {
      return true;
    } else {
      return false;
    }
  }

  respond(active) {
    if (active) this.highlight();
    else this.deHighlight();
  }

  highlight() {
    this.fillColor = this.highlightColor;
    this.rgba = this.highlightRGBA;
  }

  deHighlight() {
    this.fillColor = this.origColor;
    this.rgba = this.origRGBA;
  }

  isOnBody(mask) {
    // mask.get() asks the image for ONE pixel and is slow when you do it 3000 times a frame.
    // so in draw() we call mask.loadPixels() once, and here we just read the list.
    // every pixel is 4 numbers in a row: r, g, b, a
    let px = Math.floor(this.x);
    let py = Math.floor(this.y);
    // outside the picture get() gave a transparent pixel, so it counted as body. same here.
    if (px < 0 || py < 0 || px >= mask.width || py >= mask.height) return true;
    // a mask drawn on a sharp (high density) screen has more pixels than its width x height. get() knew that.
    let d = Math.sqrt(mask.pixels.length / (mask.width * mask.height * 4)) || 1;
    return mask.pixels[(Math.floor(py * d) * Math.round(mask.width * d) + Math.floor(px * d)) * 4 + 3] < 128; // transparent = body
  }

  show() {
    if (GpuDiscs.ready) {
      // the graphics card draws it (all balls together, see sketch.js). no outline.
      let c = this.rgba;
      GpuDiscs.disc(this.x, this.y, this.r * 2, c[0], c[1], c[2], c[3], 0);
      // text() never sets its own color, it uses the last fill. so the emojis need to know it too
      lastFillAlpha = c[3] / 255;
      return;
    }
    fill(this.fillColor);
    noStroke();
    circle(this.x, this.y, this.r * 2);
  }
}

// the see-through-ness of the last ball that was drawn (0 to 1)
let lastFillAlpha = 1;

// a p5 color as plain numbers: [red, green, blue, alpha]
function rgbaOf(c) {
  return [red(c), green(c), blue(c), alpha(c)];
}

class BubblyBall extends Ball {
  respond(active) {
    // do the thing that original ball does.
    super.respond(active);
    // we can do new things here...
    // update it.
    this.changeSize(6);
  }
}

class flirtyBall extends Ball {
  constructor(x, y, fillColor, r) {
    super(x, y, fillColor, r);
    this.emojiText = "😋";
    this.sizeMultiplier = 1;
  }

  respond(active) {
    if (active) {
      this.sizeMultiplier = 4;
    } else {
      this.sizeMultiplier = 0.1;
    }
  }
  show() {
    if (GpuDiscs.ready && emojiSprite >= 0) {
      // the emoji picture was made with text size 100 on a 128 wide picture, so 1.28 x the text size
      let s = this.r * this.sizeMultiplier * 1.28;
      GpuDiscs.sprite(emojiSprite, this.x, this.y, s, s, lastFillAlpha);
      return;
    }
    textSize(this.r * this.sizeMultiplier);
    textAlign(CENTER, CENTER);
    text(this.emojiText, this.x, this.y);
  }
}
