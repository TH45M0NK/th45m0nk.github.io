// an array to put all the balls in.
let balls = [];
// numBalls is written in camelCase.
// you could also write in camel_case
// this is the number of balls that you want to create.
let numBalls = 3000;
// no color variables, no position variables, they are all defined within the class.

let bodySegmentation;
let video;
let segmentation;

let options = {
  maskType: "person",
};

// the emojis, drawn ONCE as little pictures. drawing a picture is way faster than drawing text.
let emojiPictures = {};
// the same pictures, stored on the graphics card (a number for each emoji)
let emojiSprites = {};

// face mode: press [F] and the emoji follow the features of your face
let faceMesh = null; // loaded the first time [F] is pressed, so the page starts as fast as before
let faceMode = false;
let faceLoading = false;
let faceShape = null; // the latest face, already turned into screen positions (see gotFaces)
let faceSeenFrame = -1000; // the last frame a face was seen
let faceFollowing = false; // true while the emoji are on your face
let mouthRatio = 0.15; // mouth height / mouth width, smoothed
let mouthOpen = false;
const FACE_PARTS = ["leftEye", "rightEye", "lips", "leftEyebrow", "rightEyebrow", "faceOval"];

// the colors of the balls: anything between these three
// #004D26 (dark green), #00A4B2 (cyan) and #005999 (blue)
let ballColors;

async function setup() {
  // a phone held upright has a tall camera picture, so the canvas is tall too
  const canvas = createCanvas(Phone.upright ? 600 : 800, Phone.upright ? 800 : 600);
  canvas.parent("sketch-holder");
  Phone.reloadOnTurn();
  Phone.button("btn-face", toggleFaceMode);
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  GpuDiscs.init(width, height, pixelDensity());

  emojiPictures["🤢"] = makeEmojiPicture("🤢");
  emojiPictures["🤮"] = makeEmojiPicture("🤮");
  for (let emoji in emojiPictures) emojiSprites[emoji] = GpuDiscs.addSprite(emojiPictures[emoji]);

  ballColors = [color("#004D26"), color("#00A4B2"), color("#005999")];

  for (let i = 0; i < numBalls; i++) {
    balls.push(createRandomBall());
  }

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

  // are the emoji following a face right now? (a face seen in the last half second)
  faceFollowing = faceMode && faceShape !== null && frameCount - faceSeenFrame < 30;

  for (let ball of balls) {
    let onBody = segmentation && ball.isOnBody();

    let active = ball.contains(mouseX, mouseY) || onBody;

    ball.respond(active);

    ball.update(1);
  }
  GpuDiscs.flush(drawingContext); // paints every ball and emoji added above, in order

  // a small note while face mode is on
  if (faceMode) {
    noStroke();
    fill(255, 210);
    textSize(Phone.touch ? 24 : 14); // the canvas is shown small on a phone
    textAlign(LEFT, BOTTOM);
    let label = Phone.touch ? "face mode" : "face mode [F]";
    text(
      faceLoading
        ? "loading the face model..."
        : faceFollowing
          ? label + "  -  open your mouth"
          : label + "  -  show me your face",
      12,
      height - 12,
    );
  }
}

function keyPressed() {
  if (key === "f" || key === "F") toggleFaceMode();
}

// [F] turns face mode on and off. The face model is only loaded (and only runs) while it is on.
async function toggleFaceMode() {
  faceMode = !faceMode;
  let button = document.getElementById("btn-face");
  if (button) button.textContent = faceMode ? "face mode: on" : "face mode: off";
  if (!faceMode) {
    if (faceMesh) faceMesh.detectStop();
    faceShape = null;
    return;
  }
  if (!faceMesh && !faceLoading) {
    faceLoading = true;
    try {
      faceMesh = await ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, flipped: false });
    } catch (err) {
      console.error("The face model FAILED to load:", err);
      faceMode = false;
      if (button) button.textContent = "face mode: off";
    }
    faceLoading = false;
  }
  if (faceMode && faceMesh && video) faceMesh.detectStart(video, gotFaces);
}

// the face model gives positions in the camera picture, not mirrored.
// Here they become screen positions, mirrored like the rest of the camera work.
function gotFaces(faces) {
  let f = faces && faces[0];
  if (!f || !f.lips || !f.leftEye || !f.rightEye) return;
  let sx = width / (video.elt.videoWidth || width);
  let sy = height / (video.elt.videoHeight || height);

  let shape = { features: {}, size: 0 };
  for (let part of FACE_PARTS) {
    if (!f[part]) continue;
    shape.features[part] = f[part].keypoints.map((p) => ({ x: width - p.x * sx, y: p.y * sy }));
  }
  let outline = f.faceOval || f.box;
  shape.size = outline ? outline.width * sx : 200;

  // an open mouth is taller compared to its width
  mouthRatio = lerp(mouthRatio, f.lips.height / f.lips.width, 0.4);
  if (mouthRatio > 0.34) mouthOpen = true;
  else if (mouthRatio < 0.26) mouthOpen = false;

  faceShape = shape;
  faceSeenFrame = frameCount;
}

function createRandomBall() {
  let ballX = random(0, width);
  let ballY = random(0, height);
  let ballC = randomBallColor();
  let ballR = 5;
  let randomNumber = Math.random();
  if (randomNumber < 0.2) {
    return new BubblyBall(ballX, ballY, ballC, ballR);
  } else if (randomNumber < 0.3) {
    // fewer emojis than before (10% instead of 30%), but bigger.
    return new flirtyBall(ballX, ballY, ballC, ballR);
  } else {
    return new Ball(ballX, ballY, ballC, ballR);
  }
}

function gotResults(result) {
  segmentation = result;
}

// draws an emoji on a small transparent picture, one time.
function makeEmojiPicture(emoji) {
  let pic = createGraphics(64, 64);
  pic.textSize(52);
  pic.textAlign(CENTER, CENTER);
  pic.text(emoji, 32, 36);
  return pic;
}

// picks a color somewhere between the three ballColors (not only those three).
function randomBallColor() {
  let t = random(0, 2); // 0 to 1 = green to cyan, 1 to 2 = cyan to blue
  let c;
  if (t < 1) {
    c = lerpColor(ballColors[0], ballColors[1], t);
  } else {
    c = lerpColor(ballColors[1], ballColors[2], t - 1);
  }
  // a little see-through, like before
  c.setAlpha(110);
  return c;
}
