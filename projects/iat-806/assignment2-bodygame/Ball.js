// this is how we define a class
// attributes
// methods
// this is a blueprint for creating stuff.
// We can create new balls using this.

// in this game every ball is a little piece of dust.
// when dust is on your body it lights up,
// and some of it is picked to be a NODE, a corner of your geometry.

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
    this.highlightColor = color(120, 220, 230, 150);

    // true when the ball is on your body (or under the mouse)
    this.active = false;
    // true when the ball was picked to be a corner of the geometry
    this.isNode = false;
    // the piano key (a MIDI number, 21 to 108) this ball plays while it is a node
    this.note = null;
    this.flash = 0; // 1 when the note has just played, then fades to 0
    this.justWoke = false;
    this.lastPlayed = -99999; // when this ball last played its note (ms)
    // every ball has its own spot in the noise, so they don't all breathe together
    this.noiseSeed = random(1000);
  }

  // the ball became a node: pick the piano key from where it stands and play it
  wake() {
    this.note = PianoNotes.keyAt(this.x, width);
    // a ball that flickers on and off at the edge of your body does not play over and over
    if (millis() - this.lastPlayed > 1500) {
      this.justWoke = true;
      this.flash = 1;
      this.lastPlayed = millis();
      PianoNotes.play(this.note);
    }
  }

  update(byHowMuch) {
    // nodes stay almost still, so the shape is easy to read
    this.move(this.isNode ? 0.2 : byHowMuch);
    this.show();
  }

  move(byHowMuch) {
    this.x = constrain(this.x + random(-byHowMuch, byHowMuch), 0, width - 1);
    this.y = constrain(this.y + random(-byHowMuch, byHowMuch), 0, height - 1);
  }

  changeSize(byHowMuch) {
    // noise() is smooth randomness, so the size slowly breathes
    let n = noise(this.noiseSeed + frameCount * byHowMuch); // 0 to 1
    this.r = this.baseR * (1 + (n - 0.5) * 0.6);
  }

  contains(px, py, reach) {
    if (dist(this.x, this.y, px, py) < reach) {
      return true;
    } else {
      return false;
    }
  }

  respond(active) {
    this.active = active;
    if (active) this.highlight();
    else this.deHighlight();
  }

  highlight() {
    this.fillColor = this.highlightColor;
  }

  deHighlight() {
    this.fillColor = this.origColor;
  }

  // is this ball on your body? BodyMask (../shared/body-mask.js) answers: it reads the camera mask
  // like a mirror, with less flicker. call BodyMask.update() once per frame in draw() first.
  isOnBody() {
    return BodyMask.isBody(this.x, this.y);
  }

  show() {
    noStroke();
    if (this.isNode) {
      // a node: a bright dot with a soft glow around it
      // the glow swells when its note plays, and the note's name sits next to it
      this.flash = max(0, this.flash - deltaTime / 600);
      fill(240, 219, 25, 50 + this.flash * 90);
      circle(this.x, this.y, 36 + this.flash * 40);
      fill(240, 219, 25);
      circle(this.x, this.y, 12);
      if (this.note !== null) {
        fill(253, 253, 251, 150 + this.flash * 100);
        textFont("VT323");
        textSize(16);
        textAlign(LEFT, CENTER);
        text(PianoNotes.name(this.note), this.x + 12, this.y - 12);
      }
    } else {
      fill(this.fillColor);
      circle(this.x, this.y, this.r * 2);
    }
  }
}

class BubblyBall extends Ball {
  respond(active) {
    // do the thing that original ball does.
    super.respond(active);
    // we can do new things here...
    // update it.
    this.changeSize(0.02);
  }
}
