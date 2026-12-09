let frames = [];
let numFrames = 8;
let numcol = 8;
let numrows = 4;
let gridMultiplier = 1;
let minMultiplier = 1;
let maxMultiplier = 8; // safety cap so the grid can't explode in cell count

let colors = [];
let speed = [];

// blossoms that get no attention fade into the background and fall out of their cell
let idle = []; // seconds a cell has gone without the mouse near it
let patience = []; // how long each cell waits before it starts to fall (different for every cell)
let fall = []; // 0 = in its place, 1 = fallen away and faded
let mouseOver = false; // is the mouse on the sketch?
let mouseSeen = false; // the blossoms only start to fall after the mouse has visited once
const FALL_SECONDS = 2.5; // how long the fall takes
const REVIVE_SECONDS = 0.4; // how fast a blossom comes back when the mouse returns

async function setup() {
  const canvas = createCanvas(800, 400);
  canvas.elt.addEventListener("mouseenter", () => {
    mouseOver = true;
    mouseSeen = true;
  });
  canvas.elt.addEventListener("mouseleave", () => {
    mouseOver = false;
  });
  canvas.elt.addEventListener("touchstart", () => {
    mouseOver = true;
    mouseSeen = true;
  });

  for (let i = 0; i < numFrames; i++) {
    let fileName = "blossoms/Blossoms" + i + ".jpg";
    frames.push(await loadImage(fileName));
  }

  regenerateGrid();
}

// (Re)builds colors/speed arrays to match the current effective grid size.
// Called whenever gridMultiplier changes, and safe to call any time
// numcol/numrows themselves get edited too.
function regenerateGrid() {
  let cols = numcol * gridMultiplier;
  let rows = numrows * gridMultiplier;

  colors = [];
  speed = [];
  idle = [];
  patience = [];
  fall = [];
  for (let i = 0; i < cols; i++) {
    colors[i] = [];
    speed[i] = [];
    idle[i] = [];
    patience[i] = [];
    fall[i] = [];
    for (let j = 0; j < rows; j++) {
      colors[i][j] = [random(0, 255), 150, 200];
      speed[i][j] = random(8, 20);
      idle[i][j] = 0;
      patience[i][j] = 0;
      fall[i][j] = 0;
    }
  }
  // every cell waits a different time before it falls, so they never drop all at once
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      patience[i][j] = random(3, 9);
    }
  }
}

function draw() {
  background(120);

  let cols = numcol * gridMultiplier;
  let rows = numrows * gridMultiplier;
  let colWidth = width / cols;
  let rowHeight = height / rows;

  // Defensive: if the grid size ever changes without regenerateGrid()
  // being called, rebuild instead of indexing into missing cells.
  if (colors.length !== cols || (colors[0] && colors[0].length !== rows) || fall.length !== cols) {
    regenerateGrid();
  }

  // time since the last frame, in seconds (capped, so a slow frame does not make a jump)
  let dt = min(deltaTime, 50) / 1000;

  // Which cell is the mouse currently over?
  let mouseCol = constrain(floor(mouseX / colWidth), 0, cols - 1);
  let mouseRow = constrain(floor(mouseY / rowHeight), 0, rows - 1);

  let fallen = []; // the blossoms that are falling, drawn last so they slide over the cells below

  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      // Grid distance (in cells) from this cell to the mouse's cell
      let dist = max(abs(i - mouseCol), abs(j - mouseRow));

      // attention: the mouse is on the sketch and close to this cell
      let attended = mouseOver && dist <= 2;
      if (attended) {
        idle[i][j] = 0;
        fall[i][j] = max(0, fall[i][j] - dt / REVIVE_SECONDS);
      } else if (mouseSeen) {
        idle[i][j] += dt;
        if (idle[i][j] > patience[i][j]) {
          fall[i][j] = min(1, fall[i][j] + dt / FALL_SECONDS);
        }
      }

      // 0 to 1, slow at the start and at the end
      let f = fall[i][j] * fall[i][j] * (3 - 2 * fall[i][j]);

      // the cell itself turns into the background color as its blossom leaves
      let k = f > 0.001 ? 1 : 0; // the empty cell is plain background from the first moment
      fill(
        lerp(colors[i][j][0], 120, k),
        lerp(colors[i][j][1], 120, k),
        lerp(colors[i][j][2], 120, k),
      );
      rect(i * colWidth, j * rowHeight, colWidth, rowHeight);

      // Playback-rate multiplier based on that distance: center 4x,
      // then 2x, 1x, 0.5x for each ring out
      let rateMultiplier;
      if (dist === 0) rateMultiplier = 4;
      else if (dist === 1) rateMultiplier = 2;
      else if (dist === 2) rateMultiplier = 1;
      else rateMultiplier = 0.5;

      // Lower "speed" value plays faster (frameCount / speed), so a
      // higher rate means dividing the base speed, not multiplying it
      let effectiveSpeed = speed[i][j] / rateMultiplier;

      if (f > 0.001) {
        fallen.push([effectiveSpeed, i, j, f]);
      } else {
        animate(
          frames,
          effectiveSpeed,
          i * colWidth,
          j * rowHeight,
          colWidth,
          rowHeight,
        );
      }
    }
  }

  // the falling blossoms: they sink down out of their cell, sway a little, and fade into the background
  for (let t of fallen) {
    let f = t[3];
    let sway = sin(f * 5 + t[1] * 1.7 + t[2] * 0.9) * colWidth * 0.14 * f;
    drawingContext.globalAlpha = 1 - f;
    animate(
      frames,
      t[0],
      t[1] * colWidth + sway,
      t[2] * rowHeight + f * rowHeight * 1.1,
      colWidth,
      rowHeight,
    );
  }
  drawingContext.globalAlpha = 1;
}

function animate(frames, frameSpeed, xpos, ypos, cellWidth, cellHeight) {
  let index = getFrameindex(frameSpeed);
  let currentFrame = frames[index];
  image(currentFrame, xpos, ypos, cellWidth, cellHeight);
}

function getFrameindex(frameSpeed) {
  let slowFrame = Math.floor(frameCount / frameSpeed);
  let index = slowFrame % frames.length;
  return index;
}

function keyPressed() {
  if (key === " ") {
    if (keyIsDown(SHIFT)) {
      gridMultiplier = constrain(
        gridMultiplier / 2,
        minMultiplier,
        maxMultiplier,
      );
    } else {
      gridMultiplier = constrain(
        gridMultiplier * 2,
        minMultiplier,
        maxMultiplier,
      );
    }
    regenerateGrid();
    return false; // stop the browser from scrolling the page on Space
  }
}
