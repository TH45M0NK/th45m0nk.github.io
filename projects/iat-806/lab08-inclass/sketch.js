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

// the 😋 emoji, drawn ONCE as a picture and kept on the graphics card (its number, or -1)
let emojiSprite = -1;

async function setup() {
  const canvas = createCanvas(800, 600);
  canvas.parent("sketch-holder");
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  GpuDiscs.init(width, height, pixelDensity());
  let emojiPicture = createGraphics(128, 128);
  emojiPicture.textSize(100);
  emojiPicture.textAlign(CENTER, CENTER);
  emojiPicture.text("😋", 64, 64);
  emojiSprite = GpuDiscs.addSprite(emojiPicture);
  emojiPicture.remove();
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

  for (let ball of balls) {
    let onBody = segmentation && ball.isOnBody();

    let active = ball.contains(mouseX, mouseY) || onBody;

    ball.respond(active);

    ball.update(1);
  }
  GpuDiscs.flush(drawingContext); // paints every ball and emoji added above, in order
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
