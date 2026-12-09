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

// the mouse traces the background color: it leaves drops of the color that is under it,
// and they keep that color while the background moves on, then fade away
let stamps = []; // each one: x, y, which palette color, and how much life it has left
let mouseOver = false; // is the mouse on the sketch?
const TRACE_SECONDS = 2.4;
const MAX_STAMPS = 600;

const colorPalette = ["#9c4a4a", "#c9a227", "#e8e2d0", "#3a3530"];

const SCALE_BOOST = 1.2; // bump this to tweak overall animation size

async function setup() {
  const canvas = createCanvas(800, 400);
  canvas.elt.addEventListener("mouseenter", () => (mouseOver = true));
  canvas.elt.addEventListener("mouseleave", () => (mouseOver = false));
  canvas.elt.addEventListener("touchstart", () => (mouseOver = true));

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
  stamps = [];
  for (let i = 0; i < cols; i++) {
    speed[i] = [];
    colorOffset[i] = [];
    for (let j = 0; j < rows; j++) {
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

  // the mouse drops a little of the color that is under it, along its whole path
  let moved = dist(pmouseX, pmouseY, mouseX, mouseY);
  if (mouseOver && moved > 0.5) {
    let steps = max(1, ceil(moved / 5));
    for (let n = 1; n <= steps; n++) {
      let tx = lerp(pmouseX, mouseX, n / steps);
      let ty = lerp(pmouseY, mouseY, n / steps);
      let ci = floor(tx / colWidth);
      let cj = floor(ty / rowHeight);
      if (ci >= 0 && ci < cols && cj >= 0 && cj < rows) {
        stamps.push({ x: tx, y: ty, c: cellColorIndex(ci, cj, mouseCol, mouseRow), life: 1 });
      }
    }
    if (stamps.length > MAX_STAMPS) stamps.splice(0, stamps.length - MAX_STAMPS);
  }

  // they fade, and each waits for the cell it is in
  let drops = {};
  for (let st of stamps) st.life -= dt / TRACE_SECONDS;
  stamps = stamps.filter((st) => st.life > 0);
  for (let st of stamps) {
    let key = floor(st.x / colWidth) * rows + floor(st.y / rowHeight);
    if (!drops[key]) drops[key] = [];
    drops[key].push(st);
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

      // the drops of color the mouse left in this cell, kept inside the cell
      if (drops[i * rows + j]) {
        drawDrops(drops[i * rows + j], i * colWidth, j * rowHeight, colWidth, rowHeight);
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

// round drops of color, clipped to their cell so the grid stays a grid
function drawDrops(list, cellX, cellY, cellW, cellH) {
  let r = min(cellW, cellH) * 0.34;
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(cellX, cellY, cellW, cellH);
  drawingContext.clip();
  noStroke();
  for (let st of list) {
    drawingContext.globalAlpha = constrain(st.life * 1.2, 0, 1) * 0.95;
    fill(colorPalette[st.c]);
    circle(st.x, st.y, r * 2 * (0.6 + 0.4 * st.life));
  }
  drawingContext.restore();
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
    return false;
  }
}
