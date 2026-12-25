p5.disableFriendlyErrors = true; // skip p5's per-call argument validation — big win at this scale

let balls = [];
let numberOfBalls = 9000;

// Attraction point: starts at the center
let attractX, attractY;
let attractionRadius = 200;
let moveStep = 5;

// Remember the point's last position so we can tell when it actually moved
let prevAttractX = null;
let prevAttractY = null;

// A second focus point follows the mouse while it is on the sketch.
// The key point (WASD) is warm yellow, the mouse point is icy blue.
let mouseOver = false;
let mouseFocusOn = false; // the mouse point is only there while the mouse is over the sketch
let mouseFocusX = 0;
let mouseFocusY = 0;
let prevMouseFocusX = null;
let prevMouseFocusY = null;
let prevMouseFocusOn = false;

let keys = {
  w: false,
  a: false,
  s: false,
  d: false,
};

// Physical key codes -> our movement flags.
// event.code is the physical key, so it's the same on press and release,
// regardless of Shift, Caps Lock, or what other keys are held.
const keyMap = { KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d" };

window.addEventListener("keydown", (event) => {
  if (event.repeat) return; // ignore the OS auto-repeat while a key is held
  let k = keyMap[event.code];
  if (k) keys[k] = true;
});

window.addEventListener("keyup", (event) => {
  let k = keyMap[event.code];
  if (k) keys[k] = false;
});

// If the window loses focus, the browser never sends the keyup — reset everything
window.addEventListener("blur", () => {
  keys.w = keys.a = keys.s = keys.d = false;
});

// --- Audio-reactive additions ---
let song;
let amp;
let ripples = [];

let avgLevel = 0; // running average of the volume
let beatThreshold = 1.4; // how far above average counts as a beat (lower = more ripples)
let minLevel = 0.05; // ignore near-silence
let beatCooldown = 15; // minimum frames between ripples
let lastBeatFrame = -100;
// --- end audio-reactive additions ---

// the fingers on the sketch (touch screens)
let yellowFinger = null;
let icyFinger = null;

// where a pointer is, in sketch pixels (the canvas is shown smaller on a phone)
function spotOf(element, e) {
  let box = element.getBoundingClientRect();
  return { x: ((e.clientX - box.left) * width) / box.width, y: ((e.clientY - box.top) * height) / box.height };
}

async function setup() {
  const canvas = createCanvas(512, 512);
  // the mouse gives the icy point by moving over the sketch
  canvas.elt.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "touch") mouseOver = true;
  });
  canvas.elt.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "touch") mouseOver = false;
  });
  // on a touch screen the first finger steers the yellow point, and a second finger is the icy one
  canvas.elt.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    if (yellowFinger === null) yellowFinger = { id: e.pointerId, ...spotOf(canvas.elt, e) };
    else if (icyFinger === null) icyFinger = { id: e.pointerId, ...spotOf(canvas.elt, e) };
  });
  canvas.elt.addEventListener("pointermove", (e) => {
    for (let finger of [yellowFinger, icyFinger]) {
      if (finger && finger.id === e.pointerId) Object.assign(finger, spotOf(canvas.elt, e));
    }
  });
  for (let type of ["pointerup", "pointercancel"]) {
    canvas.elt.addEventListener(type, (e) => {
      if (yellowFinger && yellowFinger.id === e.pointerId) yellowFinger = null;
      if (icyFinger && icyFinger.id === e.pointerId) icyFinger = null;
    });
  }
  background(16);
  noStroke();
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  GpuDiscs.init(width, height, pixelDensity());

  attractX = width / 2;
  attractY = height / 2;

  for (let i = 0; i < numberOfBalls; i++) {
    let ballX = random(width);
    let ballY = random(height);
    let BallColor = color(245, 215, random(255));
    let BallR = random(1, 4);
    let ball = new Ball(ballX, ballY, BallColor, BallR);
    balls.push(ball);
  }

  // --- Audio-reactive additions ---
  // p5 2.x: load inside async setup() with await (preload() no longer exists)
  try {
    song = await loadSound("Pink Floyd - Any Colour You Like.mp3");
    console.log("Song loaded OK");

    amp = new p5.Amplitude();
    amp.setInput(song);
  } catch (err) {
    console.error("Song FAILED to load:", err);
  }
  // --- end audio-reactive additions ---
}

function draw() {
  background(16);

  if (keys.a) attractX -= moveStep;
  if (keys.d) attractX += moveStep;
  if (keys.w) attractY -= moveStep;
  if (keys.s) attractY += moveStep;

  if (yellowFinger) {
    attractX = yellowFinger.x;
    attractY = yellowFinger.y;
  }

  attractX = constrain(attractX, 0, width);
  attractY = constrain(attractY, 0, height);

  // the second focus point follows the mouse, or the second finger
  mouseFocusOn = mouseOver || icyFinger !== null;
  if (mouseFocusOn) {
    mouseFocusX = constrain(icyFinger ? icyFinger.x : mouseX, 0, width);
    mouseFocusY = constrain(icyFinger ? icyFinger.y : mouseY, 0, height);
  }

  // Only redo the distance/speed/color math when a point actually moved
  let attractMoved =
    attractX !== prevAttractX ||
    attractY !== prevAttractY ||
    mouseFocusOn !== prevMouseFocusOn ||
    (mouseFocusOn && (mouseFocusX !== prevMouseFocusX || mouseFocusY !== prevMouseFocusY));
  if (attractMoved) {
    for (let ball of balls) {
      ball.updateAttraction();
    }
    prevAttractX = attractX;
    prevAttractY = attractY;
    prevMouseFocusOn = mouseFocusOn;
    prevMouseFocusX = mouseFocusX;
    prevMouseFocusY = mouseFocusY;
  }

  for (let ball of balls) {
    ball.change(random(1, 4));
  }
  GpuDiscs.flush(drawingContext); // paints every ball added above, before the ripple rings go on top

  // --- Audio-reactive additions ---
  detectBeat();

  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].update();
    ripples[i].show();
    if (ripples[i].isDone()) {
      ripples.splice(i, 1);
    }
  }
  // --- end audio-reactive additions ---

  // Optional: watch actual fps in the console, basically free to leave on
  if (frameCount % 30 === 0) console.log(Math.round(frameRate()) + " fps");
}

// function keyPressed() {
//   let k = key.toLowerCase();
//   if (k === "w") keys.w = true;
//   if (k === "a") keys.a = true;
//   if (k === "s") keys.s = true;
//   if (k === "d") keys.d = true;
// }

// function keyReleased() {
//   let k = key.toLowerCase();
//   if (k === "w") keys.w = false;
//   if (k === "a") keys.a = false;
//   if (k === "s") keys.s = false;
//   if (k === "d") keys.d = false;
// }

// --- Audio-reactive additions ---
function mousePressed() {
  if (!song) return; // song hasn't loaded (or failed) — don't crash

  // Browsers block audio until the user interacts with the page,
  // so the first click starts the music; later clicks toggle play/pause
  if (song.isPlaying()) {
    song.pause();
  } else {
    if (typeof userStartAudio === "function") userStartAudio();
    song.play();
  }
}

function detectBeat() {
  if (!amp || !song || !song.isPlaying()) return;

  let level = amp.getLevel();

  // A beat is a sudden jump above the recent average
  if (
    level > minLevel &&
    level > avgLevel * beatThreshold &&
    frameCount - lastBeatFrame > beatCooldown
  ) {
    ripples.push(new Ripple(attractX, attractY));
    if (mouseFocusOn) ripples.push(new Ripple(mouseFocusX, mouseFocusY, [150, 225, 255]));
    lastBeatFrame = frameCount;
  }

  // Slowly-updating running average
  avgLevel = avgLevel * 0.95 + level * 0.05;
}

class Ripple {
  constructor(x, y, tint) {
    this.x = x;
    this.y = y;
    this.radius = 0;
    this.alpha = 255;
    this.tint = tint || [255, 255, 255]; // white for the key point, icy blue for the mouse point
  }

  update() {
    this.radius += 6; // expansion speed
    this.alpha -= 4; // fade speed
  }

  isDone() {
    return this.alpha <= 0;
  }

  show() {
    push();
    noFill();
    stroke(this.tint[0], this.tint[1], this.tint[2], this.alpha);
    strokeWeight(2);
    circle(this.x, this.y, this.radius * 2);
    pop();
  }
}
// --- end audio-reactive additions ---

class Ball {
  constructor(x, y, c, r) {
    this.baseX = x;
    this.baseY = y;
    this.x = x;
    this.y = y;
    this.color = c;
    this.r = r;

    // Cached, attraction-dependent values — computed by updateAttraction()
    this.speedMultiplier = 1;
    this.targetX = x;
    this.targetY = y;
    this.cr = 255;
    this.cg = 221;
    this.cb = 0;
  }

  // Recomputes everything that depends on the focus points' positions.
  // Only called when a point has actually moved.
  // Each point pulls with a weight from 1 (right on it) to 0 (outside its radius).
  // The nearer point decides how strongly the ball is pulled and how fast it jitters;
  // when both reach the ball, it is pulled toward the two of them, in proportion.
  updateAttraction() {
    let dx = attractX - this.baseX;
    let dy = attractY - this.baseY;
    let d = Math.sqrt(dx * dx + dy * dy);
    let w1 = 1 - d / attractionRadius;
    if (w1 < 0) w1 = 0;

    let dx2 = 0;
    let dy2 = 0;
    let w2 = 0;
    if (mouseFocusOn) {
      dx2 = mouseFocusX - this.baseX;
      dy2 = mouseFocusY - this.baseY;
      let d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
      w2 = 1 - d2 / attractionRadius;
      if (w2 < 0) w2 = 0;
    }

    let strongest = w1 > w2 ? w1 : w2;
    let t = 1 - strongest; // 0 right on a point, 1 far from both

    this.speedMultiplier = 8 - 7.5 * t; // same as map(t, 0, 1, 8, 0.5)

    if (strongest > 0) {
      let pull = strongest * 0.8;
      let total = w1 + w2;
      this.targetX = this.baseX + ((dx * w1 + dx2 * w2) / total) * pull;
      this.targetY = this.baseY + ((dy * w1 + dy2 * w2) / total) * pull;
    } else {
      this.targetX = this.baseX;
      this.targetY = this.baseY;
    }

    // Color: far from both = white. Near the key point it goes warm yellow (as before),
    // near the mouse point it goes icy blue.
    let m1 = w1;
    let m2 = w2;
    if (w1 + w2 > 1) {
      m1 = w1 / (w1 + w2);
      m2 = w2 / (w1 + w2);
    }
    this.cr = 255 + (150 - 255) * m2;
    this.cg = 255 + (221 - 255) * m1 + (225 - 255) * m2;
    this.cb = 255 + (0 - 255) * m1;
  }

  change(byHowMuch) {
    this.changeSize(byHowMuch);
    this.move(byHowMuch * this.speedMultiplier);
    this.show();
  }

  changeSize(byHowMuch) {
    this.r += random(-byHowMuch, byHowMuch);
    if (this.r < 0.75) this.r = 0.75;
    else if (this.r > 2.75) this.r = 2.75;
  }

  move(jitterAmount) {
    // Same as lerp(this.x, this.targetX, 0.1)
    this.x += (this.targetX - this.x) * 0.1;
    this.y += (this.targetY - this.y) * 0.1;

    this.x += random(-jitterAmount, jitterAmount);
    this.y += random(-jitterAmount, jitterAmount);
  }

  show() {
    if (GpuDiscs.ready) {
      GpuDiscs.disc(this.x, this.y, this.r, this.cr, this.cg, this.cb, 255, 0);
      return;
    }
    fill(this.cr, this.cg, this.cb);
    circle(this.x, this.y, this.r);
  }
}
