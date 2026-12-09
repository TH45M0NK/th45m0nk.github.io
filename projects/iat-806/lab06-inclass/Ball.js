class Ball {
  constructor(x, y, c, r, maxR = 16) {
    // it's like the instance saying, MY X is 400. In Python the keyword is self.x.
    this.x = x;
    this.y = y;
    this.originalcolor = c;
    this.color = c;
    // ALSO this is a diameter, not radius.
    // This is our mistake... we should have looked at the documentation.
    this.r = r;
    this.maxR = maxR;
    this.highlightColor = color(255, 0, 0);
    // the same colors as plain numbers (red, green, blue, alpha), for the graphics card
    this.originalRGBA = rgbaOf(c);
    this.highlightRGBA = rgbaOf(this.highlightColor);
    this.rgba = this.originalRGBA;
    // TODO: if one of your methods needs a new attribute, create it here.
  }

  update(byHowMuch) {
    this.changeSize(byHowMuch);
    this.move(byHowMuch);
    this.show();
  }

  respond(active) {
    if (active) {
      this.highlight();
    } else {
      this.undoHighlight();
    }
  }

  highlight() {
    this.color = this.highlightColor;
    this.rgba = this.highlightRGBA;
  }

  undoHighlight() {
    this.color = this.originalcolor;
    this.rgba = this.originalRGBA;
  }

  isOnBody(mask) {
    // mask.get() asks the image for ONE pixel and is slow when you do it 1000 times a frame.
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

  containsPoint(pointx, pointy) {
    let distance = dist(this.x, this.y, pointx, pointy);
    return distance < this.r;
    //if (distance < this.r) {
    //return true;
    //} else {
    //  return false;
    //}
  }

  move(byHowMuch) {
    // this.x = this.x + random(-5,5)
    this.x += random(-byHowMuch, byHowMuch);
    this.y += random(-byHowMuch, byHowMuch);
  }

  changeSize(byHowMuch) {
    // we fix the size like this:
    // the constrain is saying that it shouldn't grow larger than a certain amount.
    this.r = constrain(this.r + random(-byHowMuch, byHowMuch), 2, this.maxR);
  }

  show() {
    if (GpuDiscs.ready) {
      // the graphics card draws it (all balls together, see sketch.js).
      // the last 1 is the thin black outline p5 draws around every circle by default.
      let c = this.rgba;
      GpuDiscs.disc(this.x, this.y, this.r * 2, c[0], c[1], c[2], c[3], 1);
      return;
    }
    fill(this.color);
    circle(this.x, this.y, this.r * 2);
  }
}

// a p5 color as plain numbers: [red, green, blue, alpha]
function rgbaOf(c) {
  return [red(c), green(c), blue(c), alpha(c)];
}

function createRandomBall() {
  let ballX = random(0, width);
  let ballY = random(0, height);
  let ballC = color(20, 130, 200 + random(-100, 100), 120);
  let ballR = 16;
  let ball = new Ball(ballX, ballY, ballC, ballR);
  return ball;
}
