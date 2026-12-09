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
    // how much this ball can grow and shrink: between 25% and 35% of its size
    this.sizeRange = random(1, 2);
    // every ball gets its own spot in the noise, so they don't all breathe together
    this.noiseSeed = random(1000);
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
    // random() jumps to a new size every frame = flickering.
    // noise() is smooth randomness, so the size slowly breathes instead.
    // byHowMuch is the speed now (small = slow).
    let n = noise(this.noiseSeed + frameCount * byHowMuch); // 0 to 1
    // from (1 - half the range) to (1 + half the range), e.g. 0.85 to 1.15
    this.r = this.baseR * (1 + (n - 0.5) * this.sizeRange);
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

  // is this ball on your body? BodyMask (../shared/body-mask.js) answers: it reads the camera mask
  // like a mirror, with less flicker. call BodyMask.update() once per frame in draw() first.
  isOnBody() {
    return BodyMask.isBody(this.x, this.y);
  }

  show() {
    if (GpuDiscs.ready) {
      // the graphics card draws it (all balls together, see sketch.js). no outline.
      let c = this.rgba;
      GpuDiscs.disc(this.x, this.y, this.r * 2, c[0], c[1], c[2], c[3], 0);
      return;
    }
    fill(this.fillColor);
    noStroke();
    circle(this.x, this.y, this.r * 2);
  }
}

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
    this.changeSize(0.01);
  }
}

class flirtyBall extends Ball {
  constructor(x, y, fillColor, r) {
    super(x, y, fillColor, r);
    this.emojiText = "🤢";
    this.sizeMultiplier = random(1, 2);
    // face mode: which part of the face this emoji follows, and which point of it
    let pick = random();
    this.facePart = pick < 0.3 ? "lips" : pick < 0.5 ? "leftEye" : pick < 0.7 ? "rightEye" : pick < 0.8 ? "leftEyebrow" : pick < 0.9 ? "rightEyebrow" : "faceOval";
    this.faceIndex = floor(random(1000));
    this.facePhase = random(TWO_PI);
    // where it lives, so it can go back after the face is gone
    this.homeX = x;
    this.homeY = y;
    this.away = false;
    // how high the emoji is in the air (0 = on the ground, negative = up)
    this.jumpY = 0;
    // jump speed. negative goes up, positive comes down.
    this.vy = 0;
    this.wasActive = false;
  }

  // face mode: fly onto your face and stay on one feature of it
  followFace(points) {
    let p = points[this.faceIndex % points.length];
    this.x += (p.x - this.x) * 0.22;
    this.y += (p.y - this.y) * 0.22;
    this.away = true;
    this.wasActive = true;
    // as big as the face allows, and as sick as your mouth is open
    this.sizeMultiplier = max(2, (faceShape.size * 0.1) / this.r);
    this.emojiText = mouthOpen ? "🤮" : "🤢";
    this.jumpY = mouthOpen ? -abs(sin(frameCount * 0.2 + this.facePhase)) * 5 : 0;
  }

  // the face is gone: ease back to where it came from
  goHome() {
    this.x += (this.homeX - this.x) * 0.08;
    this.y += (this.homeY - this.y) * 0.08;
    if (dist(this.x, this.y, this.homeX, this.homeY) < 3) this.away = false;
  }

  respond(active) {
    if (faceFollowing && faceShape.features[this.facePart]) {
      this.followFace(faceShape.features[this.facePart]);
      return;
    }
    if (this.away) this.goHome();
    if (active) {
      // bigger emojis, so we need fewer of them (and the code runs faster)
      this.sizeMultiplier = 7;
      // emojis breathe too, so they're not all the same size
      this.changeSize(0.02);
      // it just appeared? JUMP!
      if (!this.wasActive) this.vy = -random(3, 6);
      this.bounce();
    } else {
      this.sizeMultiplier = random(0.75, 1.5);
      this.jumpY = 0;
    }
    this.wasActive = active;
  }

  bounce() {
    this.vy += 0.5; // gravity
    this.jumpY += this.vy;
    // hit the ground: jump again, and switch 🤢 <-> 🤮
    if (this.jumpY > 0) {
      this.jumpY = 0;
      this.vy = -random(4, 7);
      if (this.emojiText === "🤢") {
        this.emojiText = "🤮";
      } else {
        this.emojiText = "🤢";
      }
    }
  }

  show() {
    // when it's tiny you can't see the emoji anyway, so just draw a dot.
    if (!this.wasActive) {
      super.show();
      return;
    }
    // drawing the emoji as text is SLOW (the font draws it again every time),
    // so we use the pictures we made once in setup() (see emojiPictures in sketch.js)
    let s = this.r * this.sizeMultiplier;
    if (GpuDiscs.ready && emojiSprites[this.emojiText] >= 0) {
      // same picture, drawn by the graphics card in the same order as the circles
      GpuDiscs.sprite(emojiSprites[this.emojiText], this.x, this.y + this.jumpY, s, s, 1);
      return;
    }
    imageMode(CENTER);
    image(emojiPictures[this.emojiText], this.x, this.y + this.jumpY, s, s);
  }
}
