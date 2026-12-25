let balls = [];
let bodySegmentation; //Define a variable to store the BodySegmentation model.
let segmentation;
let numBalls = 1000;
let video;
let options = {
  maskType: "person",
};

async function setup() {
  // a phone held upright has a tall camera picture, so the canvas is tall too
  const canvas = createCanvas(Phone.upright ? 480 : 640, Phone.upright ? 640 : 480);
  Phone.reloadOnTurn();
  canvas.parent("sketch-holder");
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  GpuDiscs.init(width, height, pixelDensity());
  video = createCapture(VIDEO);
  video.size(width, height);
  video.hide();

  bodySegmentation = await ml5.bodySegmentation("BodyPix", options);
  bodySegmentation.detectStart(video, gotResults);

  for (let i = 0; i < numBalls; i++) {
    let ball = createRandomBall();
    balls.push(ball);
  }
}

function draw() {
  background(10);

  // BodyMask reads the new camera mask (once per detection, not once per ball)
  BodyMask.update(segmentation ? segmentation.mask : null, width, height);

  if (segmentation) {
    // the camera is shown like a mirror
    BodyMask.drawMirrored(segmentation.mask, width, height);
    BodyMask.drawMirrored(video, width, height);
  }

  for (let ball of balls) {
    let howMuch = 1;
    let active = segmentation ? ball.isOnBody() : false;
    ball.respond(active);
    ball.update(howMuch);
  }
  GpuDiscs.flush(drawingContext); // paints every ball added above, in order
}

function mousePressed() {
  balls.forEach((ball) => {
    let active = ball.containsPoint(mouseX, mouseY);
    ball.respond(active);
    //if (ball.containsPoint(mouseX, mouseY)) {
    //  ball.highlight();
    // } else {
    //   ball.undoHighlight();
    //  }
  });
}

function gotResults(result) {
  segmentation = result;
}
