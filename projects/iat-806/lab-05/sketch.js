let balls = [];
let numberOfBalls = 7500;

function setup() {
  createCanvas(512, 512);
  background(16);
  // the graphics card draws all the balls in one go (see ../shared/gpu-discs.js)
  // the balls here are tiny (1 to 6 pixels), and the 2D canvas draws their outline a little lighter
  // than an exact ring. 0.92 / 0.99 is measured, so the picture keeps the same brightness.
  let d = pixelDensity();
  GpuDiscs.init(width, height, d, { ringScale: d <= 1 ? 0.92 : d >= 2 ? 0.99 : 0.92 + (d - 1) * 0.07 });
  for (let i = 0; i < numberOfBalls; i++) {
    let ballX = random(width);
    let ballY = random(height);
    let BallColor = color(245, 215, random(255));
    let BallR = random(1, 4);
    let ball = new Ball(ballX, ballY, BallColor, BallR);
    balls.push(ball);
  }
}

// balls.forEach(function(ball) {
//  ball.move();
//  ball.show();
// });

function draw() {
  //   background(16);
  for (let ball of balls) {
    ball.change(random(1, 4));
  }
  GpuDiscs.flush(drawingContext); // paints every ball added above, in order
}

class Ball {
  constructor(x, y, c, r) {
    this.x = x;
    this.y = y;
    this.color = c;
    this.r = r;
    // the same color as numbers, so it can be handed to the graphics card
    this.cr = red(c);
    this.cg = green(c);
    this.cb = blue(c);
  }
  change(byHowMuch) {
    this.changeSize(byHowMuch);
    this.move(byHowMuch);
    this.show();
  }

  changeSize(byHowMuch) {
    this.r += random(-byHowMuch, byHowMuch);
    this.r = constrain(this.r, 1, 6);
  }

  move(byHowMuch) {
    // this.x = this.x + random(-5, 5);
    this.x += random(-byHowMuch, byHowMuch);
    this.y += random(-byHowMuch, byHowMuch);
  }
  // methods. Function that are defined to a class.
  show() {
    if (GpuDiscs.ready) {
      // 1 = the thin black outline p5 draws around every circle by default
      GpuDiscs.disc(this.x, this.y, this.r, this.cr, this.cg, this.cb, 255, 1);
      return;
    }
    fill(this.color);
    circle(this.x, this.y, this.r);
  }
}
