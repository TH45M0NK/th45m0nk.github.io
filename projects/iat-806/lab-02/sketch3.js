let x = 512;
let size = 52; // the ball keeps one size now, like a real football
let circleX = 256;
let circleY = 300;
let speedx = 0; // the ball waits for your first push
let speedy = 0;
let radius = size / 2;

// football physics
let friction = 0.985; // the grass slows the ball a little every frame
let wallBounce = 0.78; // a bounce off the wall loses some energy
let postBounce = 0.7;

// giallorossi colors
let romaRed = "#8E1D2D";
let romaYellow = "#F0B515";

// darker shades for the background checkerboard
let darkRomaRed = "#220509";
let darkRomaYellow = "#2D2204";

// the goal, at the top of the pitch
let goalW = 150; // width of the goal mouth
let goalBackY = 20; // the back of the net, at the top of the pitch
let goalLineY = 86; // the goal line, between the two posts
let goalLift = [0, -17]; // the height of the goal, drawn from above: a short step up
let goalZoom = 0.07; // seen from above, the top of the goal is a bit closer to us, so a bit bigger
let postR = 5;
let goalL;
let goalR;

// score
let score = 0;
let scored = false; // a "flag": true while this goal is being celebrated, so it counts only once
let goalTimer = 0; // frames left until the kick-off
let netFlash = 0; // makes the net glow when someone scores
let curve = 0; // how much the ball is spinning sideways: it makes the ball's path curve
let swipeX = 0; // how the mouse was moving just before a click
let swipeY = 0;
let swipeTime = -1000; // when the mouse moved last (in milliseconds)

// the ball's rotation: 3x3 matrix, ball coordinates -> screen coordinates
// (x = right, y = down, z = toward the viewer). It starts as the identity.
let spin = [1, 0, 0, 0, 1, 0, 0, 0, 1];
let ballPoints = []; // the 12 corners of the ball: 2 logos and 10 black patches
let ballSeams = []; // the lines between the patches
let logoPoint; // a logo sits here and, on the other side of the ball, at the opposite point

// a variable for logo
let logo;
let song;
let isPlaying = false; // a "flag" to remember if the music is currently on or off

// loading the logo image and canvas

function setup() {
  const canvas = createCanvas(x, x);
  canvas.parent("sketch-holder");

  // draw images from their center point
  imageMode(CENTER);

  // the goal is in the middle of the top edge
  goalL = (width - goalW) / 2;
  goalR = (width + goalW) / 2;

  buildBall();

  // load the anthem

  song = createAudio("roma-roma-roma-lq.mp3");

  // loading the image asynchronously similar to turtle image - using callback
  loadImage(
    "as-roma-logo.png",
    (img) => {
      logo = img;
      console.log("forza roma!");
    },
    (err) => {
      // This runs if the file is missing or broken
      console.error("Failed to load image. Check the file name and location.");
    },
  );
}

function draw() {
  background(20);
  noStroke();
  let centerX = width / 2;
  let centerY = height / 2;

  // ----------------------------------------------------
  // giallorossi background flag - from lab 1
  // ----------------------------------------------------
  fill(darkRomaYellow);
  rect(0, 0, centerX, centerY);

  fill(darkRomaRed);
  rect(centerX, 0, centerX, centerY);

  fill(darkRomaRed);
  rect(0, centerY, centerX, centerY);

  fill(darkRomaYellow);
  rect(centerX, centerY, centerX, centerY);

  // ----------------------------------------------------
  // movements, football style
  // ----------------------------------------------------
  // someone is holding the mouse down on the ball: push it away like a foot
  if (mouseIsPressed && goalTimer === 0 && mouseInside()) {
    let d = dist(mouseX, mouseY, circleX, circleY);
    if (d > 0 && d < radius + 8) {
      speedx = speedx + ((circleX - mouseX) / d) * 0.8;
      speedy = speedy + ((circleY - mouseY) / d) * 0.8;
      limitSpeed(14);
    }
  }

  // the ball curves when it has sideways spin: its direction turns a little every frame
  let nowSpeed = sqrt(speedx * speedx + speedy * speedy);
  if (abs(curve) > 0.0003 && nowSpeed > 0.2) {
    let turnAngle = curve * constrain(nowSpeed / 6, 0, 1.5);
    let c = cos(turnAngle);
    let sn = sin(turnAngle);
    let newx = speedx * c - speedy * sn;
    let newy = speedx * sn + speedy * c;
    speedx = newx;
    speedy = newy;
  }
  curve = curve * 0.99;

  let beforeY = circleY;
  circleX = circleX + speedx;
  circleY = circleY + speedy;

  // the grass slows the ball down, and in the net it stops fast
  speedx = speedx * friction;
  speedy = speedy * friction;
  let inNet = circleX > goalL && circleX < goalR && circleY > goalBackY && circleY < goalLineY;
  if (inNet) {
    speedx = speedx * 0.93;
    speedy = speedy * 0.93;
  }
  // a ball that is almost still stops
  if (abs(speedx) < 0.03 && abs(speedy) < 0.03) {
    speedx = 0;
    speedy = 0;
    curve = 0;
  }

  // the walls of the pitch (the pitch goes all the way to the top of the sketch)
  if (circleX > width - radius) {
    circleX = width - radius;
    speedx = speedx * -wallBounce;
    curve = curve * 0.5;
  } else if (circleX < radius) {
    circleX = radius;
    speedx = speedx * -wallBounce;
    curve = curve * 0.5;
  }

  if (circleY > height - radius) {
    circleY = height - radius;
    speedy = speedy * -wallBounce;
    curve = curve * 0.5;
  } else if (circleY < radius) {
    circleY = radius;
    speedy = speedy * -wallBounce;
    curve = curve * 0.5;
  }

  inNet = circleX > goalL && circleX < goalR && circleY > goalBackY && circleY < goalLineY;
  if (inNet) {
    // inside the goal: the side nets and the back net hold the ball softly
    if (circleX < goalL + radius) {
      circleX = goalL + radius;
      speedx = abs(speedx) * 0.2;
    } else if (circleX > goalR - radius) {
      circleX = goalR - radius;
      speedx = -abs(speedx) * 0.2;
    }
    if (circleY < goalBackY + radius) {
      circleY = goalBackY + radius;
      speedy = abs(speedy) * 0.2;
    }
  } else {
    // outside the goal: its back and its sides are solid, the ball can go around it
    bounceOffWall(goalL, goalBackY, goalR, goalBackY);
    bounceOffWall(goalL, goalBackY, goalL, goalLineY);
    bounceOffWall(goalR, goalBackY, goalR, goalLineY);
  }

  // the goal posts are solid
  bounceOffWall(goalL, goalLineY, goalL, goalLineY, postR);
  bounceOffWall(goalR, goalLineY, goalR, goalLineY, postR);

  // GOAL! the ball crossed the line between the posts. It counts once.
  // The ball must cross the goal line through the mouth.
  if (!scored && beforeY >= goalLineY && circleY < goalLineY && circleX > goalL && circleX < goalR) {
    score = score + 1;
    scored = true;
    goalTimer = 100;
    netFlash = 100;
  }

  // a short celebration, then kick-off from the center spot
  if (goalTimer > 0) {
    goalTimer = goalTimer - 1;
    if (goalTimer === 0) {
      scored = false;
      circleX = centerX;
      circleY = centerY;
      speedx = 0;
      speedy = 0;
      curve = 0;
    }
  }
  if (netFlash > 0) netFlash = netFlash - 1;

  // the ball turns exactly as much as it rolls
  rollBall();

  // ----------------------------------------------------
  // changing color based on position
  // ----------------------------------------------------
  // We create two temporary variables to hold our color choices
  let ballColor;
  let borderColor;

  if (circleX < centerX) {
    if (circleY < centerY) {
      ballColor = romaRed; // Top-Left
      borderColor = romaYellow; // Reverse!
    } else {
      ballColor = romaYellow; // Bottom-Left
      borderColor = romaRed; // Reverse!
    }
  } else {
    if (circleY < centerY) {
      ballColor = romaYellow; // Top-Right
      borderColor = romaRed; // Reverse!
    } else {
      ballColor = romaRed; // Bottom-Right
      borderColor = romaYellow; // Reverse!
    }
  }

  // ----------------------------------------------------
  // draw the pitch, the goal and the ball (the AS Roma logo on two sides)
  // ----------------------------------------------------
  drawPitch(centerX, centerY);
  if (circleY < goalBackY) {
    // the ball is behind the goal, so the goal is in front of it
    drawBall(circleX, circleY, ballColor, borderColor);
    drawGoalBack();
    drawGoalFront();
  } else {
    drawGoalBack();
    drawBall(circleX, circleY, ballColor, borderColor);
    drawGoalFront();
  }

  // ----------------------------------------------------
  // the score counter
  // ----------------------------------------------------
  drawScore();
}

// ====================================================
// the ball
// ====================================================

// finds the 12 corners of a football and the lines between them
function buildBall() {
  let phi = (1 + sqrt(5)) / 2;
  let corners = [];
  for (let s1 of [-1, 1]) {
    for (let s2 of [-1, 1]) {
      corners.push(unit([0, s1, s2 * phi]));
      corners.push(unit([s1, s2 * phi, 0]));
      corners.push(unit([s2 * phi, 0, s1]));
    }
  }

  // one logo here, and the other one on the opposite side of the ball
  logoPoint = unit([0, 1, phi]);

  // turn the ball so the first logo faces us, standing straight up
  let a = logoPoint[1];
  let b = logoPoint[2];
  spin = [1, 0, 0, 0, b, -a, 0, a, b];

  // the corners around each corner, in order
  ballPoints = [];
  for (let i = 0; i < corners.length; i++) {
    let n = corners[i];
    let isLogo = abs(dot3(n, logoPoint)) > 0.99;

    // the 5 neighbors are the corners at about 63 degrees
    let near = [];
    for (let j = 0; j < corners.length; j++) {
      if (j !== i && dot3(n, corners[j]) > 0.4) near.push(j);
    }

    // sort them around n
    let helper = [0, 0, 0];
    let smallest = 0;
    for (let k = 1; k < 3; k++) if (abs(n[k]) < abs(n[smallest])) smallest = k;
    helper[smallest] = 1;
    let t1 = unit(cross3(n, helper));
    let t2 = cross3(n, t1);
    near.sort((p, q) => {
      let ap = atan2(dot3(corners[p], t2), dot3(corners[p], t1));
      let aq = atan2(dot3(corners[q], t2), dot3(corners[q], t1));
      return ap - aq;
    });

    // a black pentagon sits at each corner, its points are 1/3 of the way to each neighbor
    let pentagon = [];
    for (let j of near) {
      pentagon.push(unit(add3(scale3(n, 2 / 3), scale3(corners[j], 1 / 3))));
    }
    ballPoints.push({ n: n, pentagon: pentagon, isLogo: isLogo, near: near });
  }

  // the seams join one pentagon's point to its neighbor's point
  ballSeams = [];
  for (let i = 0; i < corners.length; i++) {
    for (let j of ballPoints[i].near) {
      if (j > i) {
        let from = unit(add3(scale3(corners[i], 2 / 3), scale3(corners[j], 1 / 3)));
        let to = unit(add3(scale3(corners[j], 2 / 3), scale3(corners[i], 1 / 3)));
        ballSeams.push([from, unit(add3(from, to)), to]);
      }
    }
  }
}

// the ball rolls without slipping, so it turns around the axis
// across its direction, by (distance / radius) every frame
function rollBall() {
  // sideways spin turns the ball flat on the screen (clockwise when curve is positive)
  if (abs(curve) > 0.0003) {
    let c = cos(curve * 3);
    let s = sin(curve * 3);
    let top = [c * spin[0] - s * spin[3], c * spin[1] - s * spin[4], c * spin[2] - s * spin[5]];
    let middle = [s * spin[0] + c * spin[3], s * spin[1] + c * spin[4], s * spin[2] + c * spin[5]];
    spin = [top[0], top[1], top[2], middle[0], middle[1], middle[2], spin[6], spin[7], spin[8]];
  }

  let speed = sqrt(speedx * speedx + speedy * speedy);
  if (speed < 0.0001) return;

  let angle = speed / radius;
  let ax = -speedy / speed;
  let ay = speedx / speed;
  let c = cos(angle);
  let s = sin(angle);
  let k = 1 - c;

  // the turn (Rodrigues), the axis is flat on the screen, so az = 0
  let turn = [
    c + k * ax * ax, k * ax * ay, s * ay,
    k * ax * ay, c + k * ay * ay, -s * ax,
    -s * ay, s * ax, c,
  ];

  // new spin = turn x spin
  let result = [];
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) {
      let sum = 0;
      for (let m = 0; m < 3; m++) sum = sum + turn[r * 3 + m] * spin[m * 3 + col];
      result.push(sum);
    }
  }
  spin = result;

  // keep the three rows at right angles, so the ball never gets squashed
  let r0 = unit([spin[0], spin[1], spin[2]]);
  let r1 = [spin[3], spin[4], spin[5]];
  r1 = unit(add3(r1, scale3(r0, -dot3(r1, r0))));
  let r2 = cross3(r0, r1);
  spin = [r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], r2[0], r2[1], r2[2]];
}

// a point on the ball -> where it is on the screen (x, y, and z toward us)
function viewOf(p) {
  return [
    spin[0] * p[0] + spin[1] * p[1] + spin[2] * p[2],
    spin[3] * p[0] + spin[4] * p[1] + spin[5] * p[2],
    spin[6] * p[0] + spin[7] * p[1] + spin[8] * p[2],
  ];
}

// a screen point of the ball. Points on the far side are put on the edge.
function edgePoint(cx, cy, v) {
  if (v[2] >= 0) return [cx + v[0] * radius, cy + v[1] * radius];
  let len = sqrt(v[0] * v[0] + v[1] * v[1]);
  if (len < 0.0001) return [cx, cy];
  return [cx + (v[0] / len) * radius, cy + (v[1] / len) * radius];
}

function drawBall(cx, cy, ballColor, borderColor) {
  // shadow on the grass
  noStroke();
  fill(0, 0, 0, 80);
  ellipse(cx + radius * 0.2, cy + radius * 0.35, size * 0.95, size * 0.85);

  // Layer 1: the base solid ball
  fill(ballColor);
  circle(cx, cy, size);

  // everything on the ball is drawn inside its outline
  push();
  drawingContext.beginPath();
  drawingContext.arc(cx, cy, radius, 0, TWO_PI);
  drawingContext.clip();

  // the seams
  noFill();
  stroke(20, 20, 20, 170);
  strokeWeight(max(1, radius * 0.07));
  for (let seam of ballSeams) {
    let a = viewOf(seam[0]);
    let m = viewOf(seam[1]);
    let b = viewOf(seam[2]);
    if (a[2] > 0 && m[2] > 0 && b[2] > 0) {
      beginShape();
      vertex(cx + a[0] * radius, cy + a[1] * radius);
      vertex(cx + m[0] * radius, cy + m[1] * radius);
      vertex(cx + b[0] * radius, cy + b[1] * radius);
      endShape();
    }
  }

  // Layer 2: the black patches
  noStroke();
  fill(20, 20, 20);
  for (let patch of ballPoints) {
    if (patch.isLogo) continue;
    let v = viewOf(patch.n);
    if (v[2] < -0.5) continue;
    beginShape();
    for (let corner of patch.pentagon) {
      let e = edgePoint(cx, cy, viewOf(corner));
      vertex(e[0], e[1]);
    }
    endShape(CLOSE);
  }

  // Layer 3: the AS Roma logo, on a round badge, on two sides of the ball
  drawLogoSide(cx, cy, borderColor, 1);
  drawLogoSide(cx, cy, borderColor, -1);

  // a little light from the top left and shade at the bottom right, to make it round
  let shade = drawingContext.createRadialGradient(
    cx - radius * 0.35,
    cy - radius * 0.4,
    radius * 0.1,
    cx,
    cy,
    radius,
  );
  shade.addColorStop(0, "rgba(255,255,255,0.38)");
  shade.addColorStop(0.5, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.5)");
  drawingContext.fillStyle = shade;
  drawingContext.fillRect(cx - radius, cy - radius, size, size);
  pop();

  // top stroke - the reverse color of the ball, as before
  noFill();
  stroke(borderColor);
  strokeWeight((3 * size) / 35);
  circle(cx, cy, size);
}

// side = 1 is the front logo, side = -1 is the one on the back
function drawLogoSide(cx, cy, badgeColor, side) {
  // the logo's own directions: n = out of the ball, u = right, v = down
  let n = scale3(logoPoint, side);
  let u = [side, 0, 0];
  let v = [0, logoPoint[2], -logoPoint[1]];
  let nv = viewOf(n);
  let alpha = 0.7;

  // the badge is a round patch on the ball
  if (nv[2] > -sin(alpha)) {
    fill(badgeColor);
    noStroke();
    beginShape();
    for (let step = 0; step < 28; step++) {
      let t = (step / 28) * TWO_PI;
      let p = add3(
        scale3(n, cos(alpha)),
        add3(scale3(u, sin(alpha) * cos(t)), scale3(v, sin(alpha) * sin(t))),
      );
      let e = edgePoint(cx, cy, viewOf(p));
      vertex(e[0], e[1]);
    }
    endShape(CLOSE);
  }

  // the logo is a flat picture, squeezed the way the ball is turned
  if (logo && nv[2] > 0.12) {
    let uv = viewOf(u);
    let vv = viewOf(v);
    push();
    applyMatrix(
      uv[0] * radius,
      uv[1] * radius,
      vv[0] * radius,
      vv[1] * radius,
      cx + nv[0] * radius,
      cy + nv[1] * radius,
    );
    image(logo, 0, 0, 0.95, 0.95);
    pop();
  }
}

// is the mouse over the sketch?
function mouseInside() {
  return mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height;
}

function limitSpeed(maxSpeed) {
  let speed = sqrt(speedx * speedx + speedy * speedy);
  if (speed > maxSpeed) {
    speedx = (speedx / speed) * maxSpeed;
    speedy = (speedy / speed) * maxSpeed;
  }
}

// the ball hits a wall (a line from x1,y1 to x2,y2) or a post (a line that is
// only a point, with its own thickness) and bounces away, like a football
function bounceOffWall(x1, y1, x2, y2, thick) {
  let t = thick || 0;
  // the closest point of the wall to the ball
  let wx = x2 - x1;
  let wy = y2 - y1;
  let len2 = wx * wx + wy * wy;
  let along = len2 === 0 ? 0 : constrain(((circleX - x1) * wx + (circleY - y1) * wy) / len2, 0, 1);
  let px = x1 + wx * along;
  let py = y1 + wy * along;

  let dx = circleX - px;
  let dy = circleY - py;
  let d = sqrt(dx * dx + dy * dy);
  let reach = radius + t;
  if (d > 0 && d < reach) {
    let nx = dx / d;
    let ny = dy / d;
    circleX = px + nx * reach;
    circleY = py + ny * reach;
    let into = speedx * nx + speedy * ny;
    if (into < 0) {
      speedx = speedx - (1 + postBounce) * into * nx;
      speedy = speedy - (1 + postBounce) * into * ny;
    }
  }
}

// ====================================================
// the pitch, the goal and the score
// ====================================================

function drawPitch(centerX, centerY) {
  noFill();
  stroke(255, 255, 255, 55);
  strokeWeight(2);
  line(0, centerY, width, centerY);
  circle(centerX, centerY, 120);
  // the penalty area and the goal area, around the goal
  rect(goalL - 60, -2, goalW + 120, goalLineY + 90);
  rect(goalL - 18, -2, goalW + 36, goalLineY + 26);
  noStroke();
  fill(255, 255, 255, 70);
  circle(centerX, centerY, 6);
}

// the goal is drawn from above, like an isometric box: the floor of the net
// is flat on the pitch and its height goes up (and a little to the right)

// a flat shape from 4 points, moved up by "lift" times the height of the goal
function goalQuad(p1, p2, p3, p4) {
  quad(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], p4[0], p4[1]);
}

function up(p, k) {
  // up = a step up the screen, and a bit wider (it is closer to the camera)
  let middle = (goalL + goalR) / 2;
  return [middle + (p[0] - middle) * (1 + goalZoom * k) + goalLift[0] * k, p[1] + goalLift[1] * k];
}

// the net lines inside a flat shape: from edge p1-p2 to edge p4-p3
function netLines(p1, p2, p3, p4, steps) {
  for (let i = 0; i <= steps; i++) {
    let k = i / steps;
    line(
      lerp(p1[0], p2[0], k), lerp(p1[1], p2[1], k),
      lerp(p4[0], p3[0], k), lerp(p4[1], p3[1], k),
    );
    line(
      lerp(p1[0], p4[0], k), lerp(p1[1], p4[1], k),
      lerp(p2[0], p3[0], k), lerp(p2[1], p3[1], k),
    );
  }
}

// the back of the goal: the floor, the back net and the side nets
function drawGoalBack() {
  let glow = map(netFlash, 0, 100, 0, 1);
  let A = [goalL, goalBackY];
  let B = [goalR, goalBackY];
  let C = [goalR, goalLineY];
  let D = [goalL, goalLineY];

  // shadow of the goal on the grass
  noStroke();
  fill(0, 0, 0, 70);
  goalQuad(A, B, [C[0] + 6, C[1] + 6], [D[0] + 6, D[1] + 6]);

  // floor of the net
  fill(255, 255, 255, 14 + 40 * glow);
  goalQuad(A, B, C, D);

  // back net and the two side nets (standing up from the floor)
  fill(255, 255, 255, 24 + 60 * glow);
  goalQuad(A, B, up(B, 1), up(A, 1));
  goalQuad(A, D, up(D, 1), up(A, 1));
  goalQuad(B, C, up(C, 1), up(B, 1));

  stroke(255, 255, 255, 70 + 150 * glow);
  strokeWeight(1);
  netLines(A, B, up(B, 1), up(A, 1), 10);
  netLines(A, D, up(D, 1), up(A, 1), 6);
  netLines(B, C, up(C, 1), up(B, 1), 6);

  // the frame at the back: the bars on the grass, the two back posts and the bars on top
  stroke(245);
  strokeWeight(3);
  strokeCap(SQUARE);
  line(A[0], A[1], B[0], B[1]);
  line(A[0], A[1], up(A, 1)[0], up(A, 1)[1]);
  line(B[0], B[1], up(B, 1)[0], up(B, 1)[1]);
  line(up(A, 1)[0], up(A, 1)[1], up(B, 1)[0], up(B, 1)[1]);
  line(A[0], A[1], D[0], D[1]);
  line(B[0], B[1], C[0], C[1]);
}

// the front of the goal: the two posts, the crossbar and the net on the roof.
// the ball can be seen through the roof net.
function drawGoalFront() {
  let glow = map(netFlash, 0, 100, 0, 1);
  let A = [goalL, goalBackY];
  let B = [goalR, goalBackY];
  let C = [goalR, goalLineY];
  let D = [goalL, goalLineY];

  // roof net
  noStroke();
  fill(255, 255, 255, 18 + 50 * glow);
  goalQuad(up(A, 1), up(B, 1), up(C, 1), up(D, 1));
  stroke(255, 255, 255, 60 + 150 * glow);
  strokeWeight(1);
  netLines(up(A, 1), up(B, 1), up(C, 1), up(D, 1), 10);

  // the side bars on top and the crossbar
  stroke(245);
  strokeWeight(3);
  strokeCap(SQUARE);
  line(up(A, 1)[0], up(A, 1)[1], up(D, 1)[0], up(D, 1)[1]);
  line(up(B, 1)[0], up(B, 1)[1], up(C, 1)[0], up(C, 1)[1]);
  strokeWeight(4);
  line(up(D, 1)[0], up(D, 1)[1], up(C, 1)[0], up(C, 1)[1]);

  // the two front posts, standing up from the grass
  line(D[0], D[1], up(D, 1)[0], up(D, 1)[1]);
  line(C[0], C[1], up(C, 1)[0], up(C, 1)[1]);

  // the feet of the posts
  noStroke();
  fill(0, 0, 0, 90);
  circle(goalL + 2, goalLineY + 3, postR * 2);
  circle(goalR + 2, goalLineY + 3, postR * 2);
  fill(245);
  circle(goalL, goalLineY, postR * 2);
  circle(goalR, goalLineY, postR * 2);
}

function drawScore() {
  // the score counter, top left
  textFont("Courier New");
  textStyle(BOLD);
  textAlign(LEFT, TOP);
  noStroke();
  fill(20, 20, 20, 190);
  rect(12, 12, 96, 54, 6);
  fill(romaYellow);
  textSize(13);
  text("GOALS", 22, 18);
  fill(255);
  textSize(30);
  text(score, 22, 32);

  // a big GOAL! after each goal
  if (goalTimer > 0) {
    let beat = 1 + 0.12 * sin(goalTimer * 0.3);
    textAlign(CENTER, CENTER);
    textSize(64 * beat);
    stroke(romaRed);
    strokeWeight(8);
    strokeJoin(ROUND); // round corners, no sharp spikes on the letters
    fill(romaYellow);
    text("GOAL!", width / 2, 190);
    noStroke();
  }
}

// ====================================================
// controls
// ====================================================

// the mouse movement is remembered, so a click knows which way the mouse was swiping
function mouseMoved() {
  swipeX = swipeX * 0.4 + movedX * 0.6;
  swipeY = swipeY * 0.4 + movedY * 0.6;
  swipeTime = millis();
}

function mousePressed() {
  // only clicks on the sketch count, not on the rest of the page
  if (!mouseInside() || goalTimer > 0) return;

  // a click is a push: the ball goes away from where you click.
  let dx = circleX - mouseX;
  let dy = circleY - mouseY;
  let d = sqrt(dx * dx + dy * dy);
  if (d < 0.5) {
    dx = random(-1, 1);
    dy = random(-1, 1);
    d = sqrt(dx * dx + dy * dy) || 1;
  }
  let awayx = dx / d;
  let awayy = dy / d;
  let dirx = awayx;
  let diry = awayy;
  let power = constrain(map(d, 0, 350, 11, 5), 5, 11); // the closer the click, the harder the push

  // Hitting the ball like a foot: you click on the edge of the ball
  // while the mouse is moving, like a swinging leg.
  // The ball goes partly the way the mouse was swiping, and because you hit it
  // off center it gets spin, so it curves like a real shot.
  let swipeSpeed = sqrt(swipeX * swipeX + swipeY * swipeY);
  let fresh = millis() - swipeTime < 150;
  curve = 0;
  if (d < radius * 1.4 && fresh && swipeSpeed > 2) {
    let sx = swipeX / swipeSpeed;
    let sy = swipeY / swipeSpeed;

    dirx = 0.6 * awayx + 0.4 * sx;
    diry = 0.6 * awayy + 0.4 * sy;

    // where you hit the ball (from its center) and which way the foot moves:
    // the turning force is positive when it turns the ball clockwise
    let hitx = (mouseX - circleX) / radius;
    let hity = (mouseY - circleY) / radius;
    let turning = hitx * sy - hity * sx;
    curve = constrain(turning, -1.2, 1.2) * constrain(swipeSpeed / 10, 0.4, 1.5) * 0.024;
    power = power * (1 + constrain(swipeSpeed, 0, 30) / 60);
  }

  // 35% of the direction is random, so the ball never goes exactly where you want
  let randomAngle = random(TWO_PI);
  let dirLen = sqrt(dirx * dirx + diry * diry) || 1; // the mixed direction made one unit long
  let pushx = 0.65 * (dirx / dirLen) + 0.35 * cos(randomAngle);
  let pushy = 0.65 * (diry / dirLen) + 0.35 * sin(randomAngle);
  let pushLen = sqrt(pushx * pushx + pushy * pushy) || 1;

  speedx = speedx + (pushx / pushLen) * power;
  speedy = speedy + (pushy / pushLen) * power;
  limitSpeed(14);
}

function keyPressed() {
  // space bar check
  if (key === " ") {
    if (isPlaying) {
      song.stop(); // .stop() halts the audio and rewinds it to 0:00
      isPlaying = false;
    } else {
      song.loop(); // .loop() hits play AND tells it to repeat forever
      isPlaying = true;
    }

    // Crucial: Browsers normally scroll down the page when you hit Spacebar.
    // Returning 'false' blocks the browser from scrolling, keeping your sketch in view!
    return false;
  }
}

// ====================================================
// small 3D helpers (vectors are lists of three numbers)
// ====================================================

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(a, k) {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function unit(a) {
  let len = sqrt(dot3(a, a));
  return [a[0] / len, a[1] / len, a[2] / len];
}
