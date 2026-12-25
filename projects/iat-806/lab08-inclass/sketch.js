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

// the emoji, each drawn ONCE as a picture and kept on the graphics card (its number, or -1)
// 😋 calm, 😜 and 🤪 when you move, 😮 and 🤯 when there is sound
const EMOJIS = ["😋", "😜", "🤪", "😮", "🤯"];
let emojiSprites = {};
let emojiSprite = -1; // the calm one, 😋

// the microphone: [M] turns it on. Its sound is split into 8 bands, low on the left, high on the right.
const MIC_BANDS = 8;
let micOn = false;
let micAnalyser = null;
let micData = null;
let micFloor = 0; // the level of the room when it is quiet, so a noisy room does not count as sound
let micBands = new Array(MIC_BANDS).fill(0); // 0 to 1 for each band, with the room's noise taken away
let micState = ""; // "", "asking", or "blocked"

async function setup() {
  // a phone held upright has a tall camera picture, so the canvas is tall too
  const canvas = createCanvas(Phone.upright ? 600 : 800, Phone.upright ? 800 : 600);
  canvas.parent("sketch-holder");
  Phone.reloadOnTurn();
  Phone.button("btn-mic", toggleMic);
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  GpuDiscs.init(width, height, pixelDensity());
  for (let e of EMOJIS) {
    let emojiPicture = createGraphics(128, 128);
    emojiPicture.textSize(100);
    emojiPicture.textAlign(CENTER, CENTER);
    emojiPicture.text(e, 64, 64);
    emojiSprites[e] = GpuDiscs.addSprite(emojiPicture);
    emojiPicture.remove();
  }
  emojiSprite = emojiSprites["😋"];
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
  // how much moves in front of the camera, and how loud each band of sound is
  MotionField.update(video ? video.elt : null);
  readMic();

  for (let ball of balls) {
    let onBody = segmentation && ball.isOnBody();

    let active = ball.contains(mouseX, mouseY) || onBody;

    ball.respond(active);

    ball.update(1);
  }
  GpuDiscs.flush(drawingContext); // paints every ball and emoji added above, in order

  // a small note about the microphone
  noStroke();
  fill(255, 210);
  textSize(Phone.touch ? 24 : 14); // the canvas is shown small on a phone
  textAlign(LEFT, BOTTOM);
  text(
    micOn
      ? Phone.touch
        ? "mic on: low left, high right"
        : "mic on [M]  -  make a sound: low on the left, high on the right"
      : micState === "asking"
        ? "mic: waiting for your answer..."
        : micState === "blocked"
          ? Phone.touch
            ? "mic blocked: allow it in the browser"
            : "mic blocked  -  allow it in the browser, then press [M]"
          : Phone.touch
            ? "tap the mic button to use sound"
            : "press [M] for the mic",
    12,
    height - 12,
  );
}

function keyPressed() {
  if (key === "m" || key === "M") toggleMic();
}

// the words on the button follow the microphone
function showMicButton() {
  let button = document.getElementById("btn-mic");
  if (button) button.textContent = micOn ? "mic: on" : "mic: off";
}

// [M] turns the microphone on and off. The browser asks for permission the first time.
async function toggleMic() {
  if (micOn) {
    micOn = false;
    micBands.fill(0);
    showMicButton();
    return;
  }
  if (micAnalyser) {
    micOn = true;
    showMicButton();
    return;
  }
  micState = "asking";
  try {
    // made before waiting for the permission, while the tap still counts (phones ask for that)
    let ctx = new (window.AudioContext || window.webkitAudioContext)();
    let stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (ctx.state === "suspended") await ctx.resume();
    micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 1024;
    micAnalyser.smoothingTimeConstant = 0.5;
    ctx.createMediaStreamSource(stream).connect(micAnalyser); // not connected to the speakers: no echo
    micData = new Uint8Array(micAnalyser.frequencyBinCount);
    micOn = true;
    micState = "";
    showMicButton();
  } catch (err) {
    console.warn("The microphone is not available:", err);
    micState = "blocked";
  }
}

// reads the 8 bands, about 100 Hz to 5 kHz (the range of a voice), spaced like musical pitch
function readMic() {
  if (!micOn || !micAnalyser) return;
  micAnalyser.getByteFrequencyData(micData);
  let binHz = micAnalyser.context.sampleRate / micAnalyser.fftSize;
  let loudest = 0;
  let levels = [];
  for (let b = 0; b < MIC_BANDS; b++) {
    let lo = Math.max(1, Math.floor((100 * Math.pow(50, b / MIC_BANDS)) / binHz));
    let hi = Math.max(lo, Math.ceil((100 * Math.pow(50, (b + 1) / MIC_BANDS)) / binHz));
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += micData[i];
    let level = sum / (hi - lo + 1) / 255;
    levels.push(level);
    if (level > loudest) loudest = level;
  }
  // the quiet level of the room: follows quiet quickly, rises very slowly
  micFloor += (loudest - micFloor) * (loudest < micFloor ? 0.2 : 0.002);
  for (let b = 0; b < MIC_BANDS; b++) {
    let v = Math.max(0, levels[b] - micFloor * 1.2) * 2;
    micBands[b] = Math.max(micBands[b] * 0.85, Math.min(1, v));
  }
}

function createRandomBall() {
  let ballX = random(0, width);
  let ballY = random(0, height);
  let ballC = color(140, 0, 140 + random(-100, 100), 50);
  let ballR = 5;
  let randomNumber = Math.random();
  if (randomNumber < 0.2) {
    return new BubblyBall(ballX, ballY, ballC, ballR);
  } else if (randomNumber < 0.5) {
    return new flirtyBall(ballX, ballY, ballC, ballR);
  } else {
    return new Ball(ballX, ballY, ballC, ballR);
  }
}

function gotResults(result) {
  segmentation = result;
}
