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
  fitGrid();
  const canvas = createCanvas(numcol * 100, numrows * 100);
  // "pointer" events cover both the mouse and a finger
  let lookAway = 0;
  const look = () => {
    clearTimeout(lookAway);
    mouseOver = true;
    mouseSeen = true;
  };
  canvas.elt.addEventListener("pointerenter", look);
  canvas.elt.addEventListener("pointerdown", look);
  canvas.elt.addEventListener("pointerleave", (event) => {
    // a finger lifts after a tap: keep looking there a moment longer, so the blossoms can come back
    if (event.pointerType === "touch") lookAway = setTimeout(() => (mouseOver = false), 1500);
    else mouseOver = false;
  });
  canvas.elt.addEventListener("pointercancel", () => (mouseOver = false));
  Phone.button("btn-more", () => changeGrid(2));
  Phone.button("btn-fewer", () => changeGrid(0.5));

  for (let i = 0; i < numFrames; i++) {
    let fileName = "blossoms/Blossoms" + i + ".jpg";
    let img = await loadImage(fileName);
    whiten(img);
    frames.push(img);
  }

  regenerateGrid();
}

// the blossom pictures are jpg, so they are not transparent: they sit on a white square.
// push every almost-white pixel to pure white. then a "multiply" blend turns the white into
// nothing, and only the blossom itself is left to fall.
function whiten(img) {
  img.loadPixels();
  for (let p = 0; p < img.pixels.length; p += 4) {
    if (img.pixels[p] > 236 && img.pixels[p + 1] > 236 && img.pixels[p + 2] > 236) {
      img.pixels[p] = img.pixels[p + 1] = img.pixels[p + 2] = 255;
    }
  }
  img.updatePixels();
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
  background(255);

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

      // the background is plain white: an empty cell is just white, never grey
      noStroke();
      fill(255);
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

  // the falling blossoms. only the picture falls (no card, no square): it is drawn with a
  // multiply blend, so its white vanishes and the petals drop, sway, turn and fade
  drawingContext.globalCompositeOperation = "multiply";
  for (let t of fallen) {
    let f = t[3]; // 0..1 eased
    let raw = fall[t[1]][t[2]]; // 0..1 straight, for gravity
    let sway = sin(raw * 6 + t[1] * 1.7 + t[2] * 0.9) * colWidth * 0.22 * raw;
    let turn = sin(raw * 4 + t[1] + t[2] * 2.3) * 0.5 * raw;
    let dropY = raw * raw * rowHeight * 2.6;
    drawingContext.globalAlpha = 1 - constrain((raw - 0.45) / 0.55, 0, 1);
    push();
    translate(t[1] * colWidth + colWidth / 2 + sway, t[2] * rowHeight + rowHeight / 2 + dropY);
    rotate(turn);
    animate(frames, t[0], -colWidth / 2, -rowHeight / 2, colWidth, rowHeight);
    pop();
  }
  drawingContext.globalAlpha = 1;
  drawingContext.globalCompositeOperation = "source-over";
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

// double or halve the grid: the space bar, or the buttons on a touch screen
function changeGrid(factor) {
  gridMultiplier = constrain(gridMultiplier * factor, minMultiplier, maxMultiplier);
  regenerateGrid();
}

// on a phone held upright the grid is tall (4 x 6), so the cells are big enough for a finger
function fitGrid() {
  numcol = Phone.upright ? 4 : 8;
  numrows = Phone.upright ? 6 : 4;
}

// turning the phone gives the grid its new shape
window.matchMedia("(orientation: portrait)").addEventListener("change", () => {
  if (!Phone.touch) return;
  Phone.upright = window.matchMedia("(orientation: portrait)").matches;
  fitGrid();
  resizeCanvas(numcol * 100, numrows * 100);
  regenerateGrid();
});

function keyPressed() {
  if (key === " ") {
    changeGrid(keyIsDown(SHIFT) ? 0.5 : 2);
    return false; // stop the browser from scrolling the page on Space
  }
}
