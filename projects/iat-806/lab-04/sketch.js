let frames = []; // first dance animation
let frames2 = []; // second dance animation
let numFrames = 8;
const SECOND_DANCE_FOLDER = null;

let numcol = 8;
let numrows = 4;
let gridMultiplier = 1;
let minMultiplier = 0.5;
let maxMultiplier = 4;

let speed = [];
let colorOffset = [];

// the mouse leaves a trace of the background color: every cell the mouse passes over keeps
// the color it had at that moment (it stops cycling), then fades back into the moving colors
let held = []; // per cell: which palette color it keeps, and how much of it is left (1 to 0)
let mouseOver = false; // is the mouse on the sketch?
const HOLD_SECONDS = 1.2; // how long the color stays fully the same
const FADE_SECONDS = 2.2; // how long it then takes to melt back

const colorPalette = ["#9c4a4a", "#c9a227", "#e8e2d0", "#3a3530"];

let newTouch = false; // true on the first frame of a new finger

const SCALE_BOOST = 1.2; // bump this to tweak overall animation size

async function setup() {
  fitGrid();
  const canvas = createCanvas(numcol * 100, numrows * 100);
  // "pointer" events cover both the mouse and a finger
  canvas.elt.addEventListener("pointerenter", () => (mouseOver = true));
  canvas.elt.addEventListener("pointerdown", (event) => {
    mouseOver = true;
    if (event.pointerType === "touch") newTouch = true;
  });
  canvas.elt.addEventListener("pointerleave", () => (mouseOver = false));
  canvas.elt.addEventListener("pointercancel", () => (mouseOver = false));
  Phone.button("btn-more", () => changeGrid(2));
  Phone.button("btn-fewer", () => changeGrid(0.5));

  for (let i = 1; i <= numFrames; i++) {
    let fileName = "dance_frames/dancer" + i + ".png";
    try {
      let img = await loadImage(fileName);
      frames.push(img);
    } catch (err) {
      console.error("FAILED to load:", fileName, err);
    }
  }

  for (let i = 1; SECOND_DANCE_FOLDER && i <= numFrames; i++) {
    let fileName = SECOND_DANCE_FOLDER + "/dancer" + i + ".png";
    try {
      let img = await loadImage(fileName);
      frames2.push(img);
    } catch (err) {
      console.error("FAILED to load:", fileName, err);
    }
  }

  console.log("Animation 1 frames loaded:", frames.length);
  console.log("Animation 2 frames loaded:", frames2.length);

  regenerateGrid();
}

function regenerateGrid() {
  let cols = numcol * gridMultiplier;
  let rows = numrows * gridMultiplier;

  speed = [];
  colorOffset = [];
  held = [];
  for (let i = 0; i < cols; i++) {
    speed[i] = [];
    colorOffset[i] = [];
    held[i] = [];
    for (let j = 0; j < rows; j++) {
      held[i][j] = null;
      speed[i][j] = random(8, 20);
      colorOffset[i][j] = floor(random(colorPalette.length));
    }
  }
}

function draw() {
  background(120);

  let hasFrames1 = frames.length > 0;
  let hasFrames2 = frames2.length > 0;

  if (!hasFrames1 && !hasFrames2) {
    fill(255, 100, 100);
    textAlign(CENTER, CENTER);
    text(
      "No animation frames loaded — check the console",
      width / 2,
      height / 2,
    );
    return;
  }

  let cols = numcol * gridMultiplier;
  let rows = numrows * gridMultiplier;
  let colWidth = width / cols;
  let rowHeight = height / rows;

  if (speed.length !== cols || (speed[0] && speed[0].length !== rows)) {
    regenerateGrid();
  }

  let mouseCol = constrain(floor(mouseX / colWidth), 0, cols - 1);
  let mouseRow = constrain(floor(mouseY / rowHeight), 0, rows - 1);

  // time since the last frame, in seconds (capped)
  let dt = min(deltaTime, 50) / 1000;

  // every cell the mouse passes over (along the whole path) keeps the color it shows right now
  // a new touch starts its own trace: no line from where the last finger left
  let fromX = newTouch ? mouseX : pmouseX;
  let fromY = newTouch ? mouseY : pmouseY;
  newTouch = false;
  let moved = dist(fromX, fromY, mouseX, mouseY);
  if (mouseOver) {
    let steps = max(1, ceil(moved / 4));
    for (let n = 1; n <= steps; n++) {
      let ci = floor(lerp(fromX, mouseX, n / steps) / colWidth);
      let cj = floor(lerp(fromY, mouseY, n / steps) / rowHeight);
      if (ci < 0 || ci >= cols || cj < 0 || cj >= rows) continue;
      if (held[ci][cj] && held[ci][cj].age < 0.15) {
        held[ci][cj].age = 0; // still under the mouse: keep it, same color
      } else {
        held[ci][cj] = { c: cellColorIndex(ci, cj, mouseCol, mouseRow), age: 0 };
      }
    }
  }

  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      let dist = max(abs(i - mouseCol), abs(j - mouseRow));

      let rateMultiplier;
      if (dist === 0) rateMultiplier = 4;
      else if (dist === 1) rateMultiplier = 2;
      else if (dist === 2) rateMultiplier = 1;
      else rateMultiplier = 0.5;

      let effectiveSpeed = speed[i][j] / rateMultiplier;

      let colorIndex = getFrameindex(
        effectiveSpeed,
        colorPalette.length,
        colorOffset[i][j],
      );
      fill(colorPalette[colorIndex]);
      rect(i * colWidth, j * rowHeight, colWidth, rowHeight);

      // the trace: the cell keeps its old color for a moment, then melts back into the live one
      let h = held[i][j];
      if (h) {
        if (!(mouseOver && i === mouseCol && j === mouseRow)) h.age += dt;
        let left = h.age < HOLD_SECONDS ? 1 : 1 - (h.age - HOLD_SECONDS) / FADE_SECONDS;
        if (left <= 0) {
          held[i][j] = null;
        } else {
          drawingContext.globalAlpha = left;
          fill(colorPalette[h.c]);
          rect(i * colWidth, j * rowHeight, colWidth, rowHeight);
          drawingContext.globalAlpha = 1;
        }
      }

      let cellX = i * colWidth;
      let cellY = j * rowHeight;

      if (hasFrames1 && hasFrames2) {
        // Both loaded: side by side, each centered in its own half
        let halfWidth = colWidth / 2;
        animate(frames, effectiveSpeed, cellX, cellY, halfWidth, rowHeight);
        animate(
          frames2,
          effectiveSpeed,
          cellX + halfWidth,
          cellY,
          halfWidth,
          rowHeight,
        );
      } else if (hasFrames1) {
        // Only animation 1 loaded: use the whole cell, not just half
        animate(frames, effectiveSpeed, cellX, cellY, colWidth, rowHeight);
      } else {
        animate(frames2, effectiveSpeed, cellX, cellY, colWidth, rowHeight);
      }
    }
  }
}

// the palette color a cell is showing right now
function cellColorIndex(i, j, mouseCol, mouseRow) {
  let dist = max(abs(i - mouseCol), abs(j - mouseRow));
  let rateMultiplier;
  if (dist === 0) rateMultiplier = 4;
  else if (dist === 1) rateMultiplier = 2;
  else if (dist === 2) rateMultiplier = 1;
  else rateMultiplier = 0.5;
  return getFrameindex(speed[i][j] / rateMultiplier, colorPalette.length, colorOffset[i][j]);
}

function animate(frameSet, frameSpeed, boxX, boxY, boxW, boxH) {
  if (frameSet.length === 0) return;
  let index = getFrameindex(frameSpeed, frameSet.length, 0);
  let img = frameSet[index];

  let scale = min(boxW / img.width, boxH / img.height) * SCALE_BOOST;
  let drawW = img.width * scale;
  let drawH = img.height * scale;

  // Centered on the box's center point, even if the boosted scale
  // makes the image larger than the box itself
  let drawX = boxX + (boxW - drawW) / 2;
  let drawY = boxY + (boxH - drawH) / 2;

  image(img, drawX, drawY, drawW, drawH);
}

function getFrameindex(frameSpeed, totalFrames, offset = 0) {
  if (totalFrames === 0) return 0;
  let slowFrame = Math.floor(frameCount / frameSpeed);
  return (slowFrame + offset) % totalFrames;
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
    return false;
  }
}
