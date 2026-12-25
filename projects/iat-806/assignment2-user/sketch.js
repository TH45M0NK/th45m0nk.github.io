// an array to put all the balls in.
// the balls are the corners of the geometry.
let balls = [];

let bodySegmentation;
let video;
let segmentation;

let options = {
  maskType: "person",
};

// the outline of the body: how far the edge of the mask is from your middle, in 64 directions.
let numRays = 64;
let radii = [];
let centerX = 0;
let centerY = 0;

// how jagged the outline is. 0 is a circle, a bigger number is more arms, elbows, shoulders...
// it moves slowly, so the geometry doesn't flicker.
let jagged = 0;
// the jagged numbers where the geometry is the simplest and the most complex. play with them!
let simpleAt = 1;
let complexAt = 6;

let complexity = 0; // jagged, but between 0 and 1
let minBalls = 3;
let maxBalls = 24;

// the geometries, from the simplest. upTo is the most balls it can have.
let levels = [
  { name: "Triangle", upTo: 3, points: 30 },
  { name: "Tetrahedron", upTo: 4, points: 60 },
  { name: "Hexagon", upTo: 8, points: 100 },
  { name: "Metatron's Cube", upTo: 16, points: 400 },
  { name: "E8-inspired", upTo: 24, points: 1000 },
];
let found = []; // the geometries you already got points for
let score = 0;

// the reset button
let buttonX = 708;
let buttonY = 18;
let buttonW = 72;
let buttonH = 28;
// the save button (it is also the S key): freezes your geometry into a poster and saves it as a picture
let saveX = 624;
let saveRequested = false;
let flashFrames = 0; // the white flash when the poster is taken

async function setup() {
  // a phone held upright has a tall camera picture, so the canvas and its pixel screen are tall too
  if (Phone.upright) {
    PixelScreen.COLS = 150;
    PixelScreen.ROWS = 200;
    PixelScreen.cx = 75;
    PixelScreen.cy = 100;
  }
  const canvas = createCanvas(PixelScreen.COLS * PixelScreen.CELL, PixelScreen.ROWS * PixelScreen.CELL);
  canvas.parent("sketch-holder");
  Phone.reloadOnTurn();
  Phone.button("btn-save", requestPoster);
  Phone.button("btn-reset", resetGame);

  // the picture is a screen of big pixels (see pixel-screen.js), and the body is filled with falling code (matrix-rain.js)
  PixelScreen.setup();
  MatrixRain.setup();

  bodySegmentation = await ml5.bodySegmentation("SelfieSegmentation", options);

  // Create the video
  video = createCapture(VIDEO);
  video.size(width, height);
  video.hide();

  bodySegmentation.detectStart(video, gotResults);
}

function draw() {
  background(0);
  // to see the camera video.
  //image(video, 0, 0);

  // BodyMask reads the new camera mask (mirrored, with less flicker)
  BodyMask.update(segmentation ? segmentation.mask : null, width, height);

  let dt = deltaTime / 1000;
  let somebody = segmentation && measureOutline();

  // the screen starts a new frame. the feedback loop grows out from the middle of your body.
  PixelScreen.begin(dt, somebody ? centerX : width / 2, somebody ? centerY : height / 2);

  if (somebody) {
    updateBalls();
    // the more complex your outline, the more code falls inside your body
    MatrixRain.update(dt, 0.25 + complexity * 0.75);
    MatrixRain.draw(isBody);
    drawOutline(dt);
    drawLinks();
    for (let ball of balls) {
      ball.update();
    }
    giveScore();
  } else {
    // nobody there, so no geometry
    balls = [];
  }

  // paints the screen: the pixels, the feedback, the glitch
  PixelScreen.end(millis());

  showWords();

  // the poster is taken here: the picture with the words, but before the buttons and the flash
  if (saveRequested) {
    saveRequested = false;
    savePoster();
  }

  showButton();
  showFlash();
}

function gotResults(result) {
  segmentation = result;
}

// a pixel that is not see-through (alpha 128 or more) is the background,
// so a see-through pixel is your body.
function isBody(x, y) {
  // BodyMask flips x like a mirror, and smooths the flicker (see ../shared/body-mask.js)
  return BodyMask.isBody(x, y);
}

// look at the mask and find out how jagged the outline is.
// gives back false if there is nobody on the screen.
function measureOutline() {
  // the middle of your body is the average of all the body pixels (we look at every 8th pixel)
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      if (isBody(x, y)) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }
  if (count < 30) return false;
  centerX = sumX / count;
  centerY = sumY / count;

  // from the middle, walk outward in every direction until we leave the body.
  let rough = [];
  for (let i = 0; i < numRays; i++) {
    let angle = (TWO_PI * i) / numRays;
    let r = 0;
    while (
      r < width &&
      isBody(centerX + cos(angle) * r, centerY + sin(angle) * r)
    ) {
      r += 4;
    }
    rough[i] = r;
  }

  // the edge of the mask shakes a little, so each distance is averaged with its two neighbours
  for (let i = 0; i < numRays; i++) {
    radii[i] =
      (rough[(i + numRays - 1) % numRays] +
        rough[i] +
        rough[(i + 1) % numRays]) /
      3;
  }

  // add up how much the distance changes from one ray to the next.
  // a circle never changes. an arm goes out and comes back, so it adds a lot.
  // we divide by the average distance, so it doesn't matter how close you are to the camera.
  let change = 0;
  let average = 0;
  for (let i = 0; i < numRays; i++) {
    change += abs(radii[i] - radii[(i + 1) % numRays]);
    average += radii[i];
  }
  average = max(average / numRays, 1);
  jagged = lerp(jagged, change / average, 0.05);

  complexity = constrain(map(jagged, simpleAt, complexAt, 0, 1), 0, 1);
  return true;
}

// more complexity means more balls, and the balls sit on your outline.
function updateBalls() {
  let numBalls = round(map(complexity, 0, 1, minBalls, maxBalls));

  // new balls are born in your middle and slide out. extra balls are removed.
  while (balls.length < numBalls)
    balls.push(new Ball(centerX, centerY, color(255), 8));
  while (balls.length > numBalls) balls.pop();

  for (let i = 0; i < balls.length; i++) {
    let ray = floor((i * numRays) / balls.length);
    let angle = (TWO_PI * ray) / numRays;
    // a little bit inside the outline, so the ball is really on the body
    let r = max(radii[ray] - 8, 0);
    balls[i].goTo(centerX + cos(angle) * r, centerY + sin(angle) * r);
  }
}

// the outline of your body, made of pixels.
// a few times a second it is also drawn on the trail, and the feedback loop (pixel-screen.js)
// makes that copy grow, turn and fade away, so the outline leaves echoes.
let echoTimer = 0;
function drawOutline(dt) {
  echoTimer += dt;
  let echo = echoTimer > 0.07;
  if (echo) echoTimer = 0;
  for (let i = 0; i < numRays; i++) {
    let j = (i + 1) % numRays;
    let a = (TWO_PI * i) / numRays;
    let b = (TWO_PI * j) / numRays;
    PixelScreen.line(
      centerX + cos(a) * radii[i],
      centerY + sin(a) * radii[i],
      centerX + cos(b) * radii[j],
      centerY + sin(b) * radii[j],
      1,
      echo,
    );
  }
}

// every ball is joined to the balls next to it. when it is complex, it is also joined to the ones further away.
// a link only stays if all of it is inside your body. if it goes outside, we skip it.
function drawLinks() {
  // the lines are made of pixels, and little lights run along them, like data in a wire.
  let reach = 1 + floor(complexity * (balls.length / 2 - 1));
  for (let i = 0; i < balls.length; i++) {
    for (let step = 1; step <= reach; step++) {
      let other = balls[(i + step) % balls.length];
      if (isInside(balls[i], other)) {
        PixelScreen.line(balls[i].x, balls[i].y, other.x, other.y, 0.7, false, true, millis());
      }
    }
  }
}

// walk along the link from one ball to the other. if we touch the background, it is not inside.
function isInside(a, b) {
  let steps = ceil(dist(a.x, a.y, b.x, b.y) / 8);
  for (let i = 0; i <= steps; i++) {
    if (!isBody(lerp(a.x, b.x, i / steps), lerp(a.y, b.y, i / steps)))
      return false;
  }
  return true;
}

// the geometry that has this number of balls
function currentLevel() {
  return levels.find((l) => balls.length <= l.upTo);
}

// the first time you get to a geometry you get its points
function giveScore() {
  let level = currentLevel();
  if (!found.includes(level)) {
    found.push(level);
    score += level.points;
    // a new geometry: the screen glitches. the more complex the geometry, the bigger the glitch.
    PixelScreen.glitch(min(1, 0.45 + levels.indexOf(level) * 0.15));
  }
}

function showWords() {
  noStroke();
  fill(255);
  textFont("VT323");
  textSize(Phone.touch ? 32 : 24); // the canvas is shown small on a phone
  textAlign(LEFT, TOP);
  text("SCORE " + nf(score, 5), 20, 14);
  let second = Phone.touch ? 46 : 38; // the second line
  if (balls.length > 0) {
    text(currentLevel().name.toUpperCase() + "  " + balls.length, 20, second);
  } else {
    text("STEP IN FRONT OF THE CAMERA", 20, second);
  }
  // to set simpleAt and complexAt, uncomment this and look at the number
  //text("JAGGED " + nf(jagged, 1, 2), 20, 62);
}

function showButton() {
  if (Phone.touch) return; // a finger gets the bigger buttons under the sketch
  stroke(255, 180);
  strokeWeight(1);
  fill(0, 200);
  rect(buttonX, buttonY, buttonW, buttonH, 14);
  rect(saveX, buttonY, buttonW, buttonH, 14);
  noStroke();
  fill(255);
  textFont("VT323");
  textSize(18);
  textAlign(CENTER, CENTER);
  text("RESET", buttonX + buttonW / 2, buttonY + buttonH / 2);
  text("SAVE [S]", saveX + buttonW / 2, buttonY + buttonH / 2);
}

// ---------------------------------------------------------------
// the poster: your geometry frozen, with its name and your score
// ---------------------------------------------------------------

// the save button and the S key ask for a poster. we make it in draw(), when the picture is finished.
function requestPoster() {
  if (balls.length === 0) return; // there is nothing to freeze when nobody is there
  saveRequested = true;
}

function savePoster() {
  let bar = 64; // the strip with the words under the picture
  let poster = document.createElement("canvas");
  poster.width = width;
  poster.height = height + bar;
  let c = poster.getContext("2d");
  c.fillStyle = "#000";
  c.fillRect(0, 0, poster.width, poster.height);
  // the picture of the sketch (drawImage also works when the canvas has a pixel density of 2)
  c.drawImage(drawingContext.canvas, 0, 0, width, height);
  c.strokeStyle = "rgba(255, 255, 255, 0.5)";
  c.lineWidth = 2;
  c.strokeRect(1, 1, width - 2, height - 2);

  let d = new Date();
  let two = (n) => String(n).padStart(2, "0");
  c.fillStyle = "#fff";
  c.font = "26px VT323, monospace";
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillText("GEOMETRY WEAVER", 20, height + 28);
  c.fillStyle = "rgba(255, 255, 255, 0.7)";
  c.font = "22px VT323, monospace";
  c.fillText(currentLevel().name.toUpperCase() + "  " + balls.length + " CORNERS  \u00B7  SCORE " + nf(score, 5), 20, height + 52);
  c.textAlign = "right";
  // on a tall (narrow) poster the date goes up beside the title, so the two lines do not collide
  let dateLine = width < 700 ? height + 28 : height + 52;
  c.fillText(d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + "  " + two(d.getHours()) + ":" + two(d.getMinutes()), width - 20, dateLine);

  poster.toBlob((blob) => {
    if (!blob) return;
    let link = document.createElement("a");
    link.download = "my-geometry-" + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + "-" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + ".png";
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }, "image/png");

  // the screen answers with a flash and a big glitch, so you see that the picture was taken
  flashFrames = 8;
  PixelScreen.glitch(1);
}

function showFlash() {
  if (flashFrames <= 0) return;
  noStroke();
  fill(255, (flashFrames / 8) * 200);
  rect(0, 0, width, height);
  flashFrames--;
}

function keyPressed() {
  if (key === "s" || key === "S") requestPoster();
}

function resetGame() {
  score = 0;
  found = [];
  jagged = 0;
}

function mousePressed() {
  if (Phone.touch) return;
  if (
    mouseX > buttonX &&
    mouseX < buttonX + buttonW &&
    mouseY > buttonY &&
    mouseY < buttonY + buttonH
  ) {
    resetGame();
  }
  if (
    mouseX > saveX &&
    mouseX < saveX + buttonW &&
    mouseY > buttonY &&
    mouseY < buttonY + buttonH
  ) {
    requestPoster();
  }
}
