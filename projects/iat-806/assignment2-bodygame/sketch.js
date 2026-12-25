// an array to put all the balls in.
let balls = [];
// numBalls is written in camelCase.
// you could also write in camel_case
// this is the number of balls that you want to create.
let numBalls = 1500;
// no color variables, no position variables, they are all defined within the class.

let bodySegmentation;
let video;
let segmentation;

let options = {
  maskType: "person",
};

// ---------------------------------------------------------------
// the game. play with these numbers to change how it feels!
// ---------------------------------------------------------------

// how far apart the nodes are (in pixels). a smaller number gives you more nodes.
let spacing = 60;
// the most nodes we can have
let maxNodes = 60;
// the size of the mouse brush. hold the mouse down to make nodes without a camera.
let brush = 90;

let nodes = []; // the balls that are corners right now
let pulses = []; // the little lights that run along the lines when a node plays its note
let score = 0; // the most nodes you have made at the same time

async function setup() {
  // a phone held upright has a tall camera picture, so the canvas is tall too
  const canvas = createCanvas(Phone.upright ? 600 : 800, Phone.upright ? 800 : 600);
  canvas.parent("sketch-holder");
  Phone.reloadOnTurn();
  // phones only allow sound to start when a finger lifts
  canvas.elt.addEventListener("pointerup", () => PianoNotes.start());
  Phone.button("btn-sound", () => {
    PianoNotes.start();
    toggleSound();
  });
  Phone.button("btn-restart", () => (score = 0));

  for (let i = 0; i < numBalls; i++) {
    balls.push(createRandomBall());
  }

  // loading the model takes a few seconds, so we tell the player first.
  background(32);
  drawMessage("loading... allow the camera when it asks");

  bodySegmentation = await ml5.bodySegmentation("SelfieSegmentation", options);

  // Create the video
  video = createCapture(VIDEO);
  video.size(width, height);
  video.hide();

  bodySegmentation.detectStart(video, gotResults);
}

function draw() {
  background(32);
  // to see the camera video.
  //image(video, 0, 0);

  // BodyMask reads the new camera mask (once per detection, not once per ball)
  BodyMask.update(segmentation ? segmentation.mask : null, width, height);

  for (let ball of balls) {
    let onBody = segmentation && ball.isOnBody();
    let onMouse = mouseIsPressed && ball.contains(mouseX, mouseY, brush);

    ball.respond(onBody || onMouse);
  }

  // the balls on your body are picked to be nodes.
  pickNodes();
  drawWeb();

  for (let ball of balls) {
    ball.update(1);
  }

  // the score is the most nodes you have made at the same time
  score = max(score, nodes.length);
  drawHud();
}

function createRandomBall() {
  let ballX = random(0, width);
  let ballY = random(0, height);
  let ballC = color(120, 160, 200, 40);
  let ballR = 2;
  let randomNumber = Math.random();
  if (randomNumber < 0.3) {
    return new BubblyBall(ballX, ballY, ballC, ballR);
  } else {
    return new Ball(ballX, ballY, ballC, ballR);
  }
}

function gotResults(result) {
  segmentation = result;
}

// ---------------------------------------------------------------
// nodes: the corners of your geometry
// ---------------------------------------------------------------

// a ball on your body becomes a node if it is far enough from all the other nodes.
function pickNodes() {
  nodes = [];
  // the balls that were nodes go first, so the nodes don't jump around.
  let order = balls.filter((b) => b.isNode).concat(balls.filter((b) => !b.isNode));
  for (let ball of order) {
    let isFarEnough = ball.active && nodes.every((n) => dist(ball.x, ball.y, n.x, n.y) >= spacing);
    let wasNode = ball.isNode;
    ball.isNode = isFarEnough && nodes.length < maxNodes;
    if (ball.isNode) {
      nodes.push(ball);
      // a new node: it takes the piano key it stands on, and plays it
      if (!wasNode) ball.wake();
    } else if (wasNode) {
      ball.note = null;
    }
  }
}

// every node is joined to its 3 closest nodes. the lines make a shape.
// every node has a piano note (see piano.js). when a node lights up on your body its note plays,
// and a little light runs out along its lines.
function drawWeb() {
  let edges = [];
  for (let n of nodes) {
    let others = nodes.filter((o) => o !== n);
    others.sort((a, b) => dist(n.x, n.y, a.x, a.y) - dist(n.x, n.y, b.x, b.y));
    for (let o of others.slice(0, 3)) edges.push([n, o]);
  }

  stroke(253, 253, 251, 110);
  strokeWeight(1);
  for (let e of edges) line(e[0].x, e[0].y, e[1].x, e[1].y);

  // a node that just woke up sends a light along each of its lines
  for (let e of edges) {
    if (e[0].justWoke) pulses.push({ from: e[0], to: e[1], t: 0 });
  }
  for (let n of nodes) n.justWoke = false;

  // the lights run from one node to the other in about half a second, then go out
  noStroke();
  fill(240, 219, 25);
  for (let p of pulses) {
    p.t += deltaTime / 500;
    if (p.t < 1 && p.from.isNode && p.to.isNode) {
      circle(lerp(p.from.x, p.to.x, p.t), lerp(p.from.y, p.to.y, p.t), 8 * (1 - p.t) + 3);
    }
  }
  pulses = pulses.filter((p) => p.t < 1 && p.from.isNode && p.to.isNode);
  if (pulses.length > 80) pulses.splice(0, pulses.length - 80);
}

// ---------------------------------------------------------------
// the words and numbers on the screen
// ---------------------------------------------------------------

function drawHud() {
  noStroke();
  fill(253, 253, 251);
  textFont("VT323");
  textSize(30);
  textAlign(LEFT, TOP);
  text("SCORE " + nf(score, 3), 16, 10);
  textAlign(RIGHT, TOP);
  text(nodes.length + " NODES", width - 16, 10);

  // a hint
  textSize(Phone.touch ? 25 : 20); // the canvas is shown small on a phone
  fill(253, 253, 251, 190);
  textAlign(CENTER, TOP);
  if (!segmentation && !mouseIsPressed) {
    text("step in front of the camera (or hold " + (Phone.touch ? "a finger" : "the mouse") + " down)", width / 2, 46);
  } else {
    text("step closer or open your arms to make more nodes", width / 2, 46);
  }
  textAlign(LEFT, BOTTOM);
  fill(253, 253, 251, 170);
  if (!PianoNotes.ready()) text((Phone.touch ? "tap" : "click") + " once to turn the piano sound on", 16, height - 10);
  else if (PianoNotes.muted) text(Phone.touch ? "sound off" : "sound off [S]", 16, height - 10);
  else text(Phone.touch ? "each node is a piano key: left low, right high" : "every node is a piano key: left is low, right is high  -  [S] sound off", 16, height - 10);
}

// one line of words in the middle of the screen
function drawMessage(words) {
  noStroke();
  fill(253, 253, 251);
  textFont("VT323");
  textSize(30);
  textAlign(CENTER, CENTER);
  text(words, width / 2, height / 2);
}

// [S], or the sound button on a touch screen
function toggleSound() {
  PianoNotes.toggleMute();
  let button = document.getElementById("btn-sound");
  if (button) button.textContent = PianoNotes.muted ? "sound: off" : "sound: on";
}

// browsers only start sound after a click or a key press
function mousePressed() {
  PianoNotes.start();
}

function keyPressed() {
  PianoNotes.start();
  // r starts again
  if (key === "r") score = 0;
  // s turns the sound on and off
  if (key === "s" || key === "S") toggleSound();
}
