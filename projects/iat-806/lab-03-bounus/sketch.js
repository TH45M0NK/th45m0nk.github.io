// Set to false once everything works to hide the on-canvas warnings
const DEBUG = true;

const FRAME_COUNT = 8;

// a finger is bigger than a mouse arrow: on a touch screen the buttons can be hit a little outside their box
const TOUCH_PAD = window.matchMedia("(pointer: coarse)").matches ? 8 : 0;

// ---- menu look - UI (edit these to tweak the menus) ----
const MENU_FONT = "'Press Start 2P', monospace";
const MENU_TEXT_SIZE = 22; // one size for every menu label
const BTN_W = 256; // black rectangle width
const BTN_H = 32; // black rectangle height

// y = vertical centre of each button on the 384 x 512 canvas
const MAIN_BUTTONS = [
  { label: "disparity", y: 200 },
  { label: "graveyard", y: 300 },
];

// order matters: button 1 -> character 1, button 2 -> character 2, and so on
const CHAR_BUTTONS = [
  { label: "kolah-ghermezi", y: 150 },
  { label: "pesar-khaleh", y: 250 },
  { label: "sarvenaz", y: 350 },
  { label: "all out crazy", y: 450 },
];

// ---- playback controls (edit these to move or resize them) ----
const SKIP_SECONDS = 15; // how far the back and forward buttons jump

// every button is a rectangle: x, y = its centre, w, h = its size (canvas is 384 x 512)
const BAR_Y = 448; // top of the black control bar at the bottom
const BTN_BACK = { x: 108, y: 490, w: 76, h: 32 };
const BTN_PLAY = { x: 192, y: 490, w: 76, h: 32 }; // play and pause are one button
const BTN_FORWARD = { x: 276, y: 490, w: 76, h: 32 };
const BTN_MENU = { x: 192, y: 22, w: 76, h: 28 }; // top, in the middle
const ARROW_LEFT = { x: 22, y: 256, w: 36, h: 64 }; // switch the character
const ARROW_RIGHT = { x: 362, y: 256, w: 36, h: 64 };

let bgImage = null;
const DISPARITY_FILE = "files/disparity.mp4";
const GRAVEYARD_FILE = "files/graveyard.mp4";

let disparityVid;
let graveyardVid;

// arrays to hold the 8-frame image sequences
let kolahFrames = [];
let pesarFrames = [];
let sarvenazFrames = [];

// image loading bookkeeping - A.I assisted
let pendingImages = 0;
let loadedImages = 0;
let failedImages = [];

// state and selection variables
let currentState = "MAIN_MENU";
let selectedVideo = null; // will store either disparityVid or graveyardVid
let selectedCharacter = null; // will store 1, 2, 3, or 4
let paused = false; // true while the video and the character are paused
let preparingSkip = false; // true while the video is being loaded so that it can skip
let skipWanted = 0; // seconds to jump when it is ready (the buttons clicked meanwhile)
let seekableVideos = []; // videos we already made skippable

// Animation logic variables
let animFrame = 0; // Keeps track of the current frame (0 to 7.99)
let animSpeed = 0.075; // Adjust this to make the animation faster or slower
let charLoopCount = 0; // Counts how many times a character has fully animated
let sequenceIndex = 1; // Tracks which character is active for Option 4 (1, 2, or 3)

// there is deliberately NO preload() here.
// arrive. Loading with callbacks in setup() works in both p5 1.x and 2.x.

function setup() {
  let cnv = createCanvas(384, 512);
  cnv.parent("sketch-holder");
  // a "click" is a mouse click or a finger tap, and phones allow video and sound to start from it
  cnv.elt.addEventListener("click", handleClick);

  loadAllImages();

  disparityVid = createVideo(DISPARITY_FILE);
  graveyardVid = createVideo(GRAVEYARD_FILE);

  disparityVid.hide();
  graveyardVid.hide();
  // without this an iPhone opens the video full screen by itself
  disparityVid.elt.setAttribute("playsinline", "");
  graveyardVid.elt.setAttribute("playsinline", "");

  textAlign(CENTER, CENTER);
}

// Loads one image and reports success or failure (with the exact path) in the console
function loadImg(path, onLoaded) {
  pendingImages++;
  loadImage(
    path,
    (img) => {
      onLoaded(img);
      loadedImages++;
      imageSettled();
    },
    () => {
      failedImages.push(path);
      console.error("Could not load image: " + path);
      imageSettled();
    },
  );
}

function imageSettled() {
  pendingImages--;
  if (pendingImages === 0) {
    console.log(
      "Images finished: " +
        loadedImages +
        " loaded, " +
        failedImages.length +
        " failed",
    );
    if (failedImages.length > 0) {
      console.log(
        "Check spelling, capital letters, and folder names for:\n" +
          failedImages.join("\n"),
      );
    }
  }
}

function loadAllImages() {
  loadImg("files/menu.png", (img) => {
    bgImage = img;
  });

  for (let i = 1; i <= FRAME_COUNT; i++) {
    loadImg(
      "files/characters/kolah-ghermezi/kolah-ghermezi-" + i + ".png",
      (img) => {
        kolahFrames[i - 1] = img;
      },
    );
    loadImg(
      "files/characters/pesar-khaleh/pesar-khaleh-" + i + ".png",
      (img) => {
        pesarFrames[i - 1] = img;
      },
    );
    loadImg("files/characters/sarvenaz/sarvenaz-" + i + ".png", (img) => {
      sarvenazFrames[i - 1] = img;
    });
  }
}

// Small red/white note in the corner so you can see loading problems on the canvas
function drawDebugNote() {
  if (!DEBUG) return;

  let msg = null;
  if (pendingImages > 0) {
    msg = "Loading images... (" + pendingImages + " left)";
  } else if (failedImages.length > 0) {
    msg = failedImages.length + " image(s) failed - press F12 for the console";
  }
  if (!msg) return;

  push();
  textFont("monospace");
  textSize(10);
  textAlign(LEFT, BOTTOM);
  noStroke();
  fill(255, 80, 80);
  text(msg, 6, height - 6);
  pop();
}

function draw() {
  if (currentState === "MAIN_MENU") {
    drawMainMenu();
  } else if (currentState === "CHAR_MENU") {
    drawCharMenu();
  } else if (currentState === "PLAYING") {
    drawPlaying();
  }
  drawDebugNote();
}

// ---- Menu helpers (shared by both menus) ----

// menu.png behind the menu, or dark blue if the image didn't load
function drawMenuBackground() {
  if (bgImage) {
    image(bgImage, 0, 0, width, height);
  } else {
    background(20, 20, 40);
  }
}

// True when the mouse is inside a button's black rectangle (used for hover and clicks)
function isOverButton(btn) {
  return abs(mouseX - width / 2) < BTN_W / 2 && abs(mouseY - btn.y) < BTN_H / 2;
}

// Black rectangle with the label on top; the label turns yellow on hover
function drawButton(btn) {
  push();
  rectMode(CENTER);
  noStroke();
  fill(0);
  rect(width / 2, btn.y, BTN_W, BTN_H);

  textFont(MENU_FONT);
  textSize(MENU_TEXT_SIZE);
  textAlign(CENTER, CENTER);
  if (isOverButton(btn)) {
    fill(255, 255, 0);
  } else {
    fill(255);
  }
  text(btn.label, width / 2, btn.y);
  pop();
}

// Black panel holding the heading text (one string per line)
function drawHeading(lines, centreY) {
  const lineH = MENU_TEXT_SIZE + 10;
  const panelH = lines.length * lineH + 20;

  push();
  rectMode(CENTER);
  noStroke();
  fill(0);
  rect(width / 2, centreY, BTN_W, panelH);

  textFont(MENU_FONT);
  textSize(MENU_TEXT_SIZE);
  textAlign(CENTER, CENTER);
  fill(255);
  for (let i = 0; i < lines.length; i++) {
    text(lines[i], width / 2, centreY - panelH / 2 + 10 + lineH * (i + 0.5));
  }
  pop();
}

function drawMainMenu() {
  drawMenuBackground();
  MAIN_BUTTONS.forEach((btn) => drawButton(btn));
}

function drawCharMenu() {
  drawMenuBackground();
  drawHeading(["character", "selection:"], 60);
  CHAR_BUTTONS.forEach((btn) => drawButton(btn));
}

function drawPlaying() {
  // 1. Draw the background video first
  if (selectedVideo && selectedVideo.width > 0) {
    image(selectedVideo, 0, 0, width, height);
  } else {
    background(0);
    fill(255);
    textFont("monospace");
    textSize(14);
    text("Loading video...", width / 2, height / 2);
  }

  // 2. Figure out which character array to use right now
  let framesToDraw = null;

  if (selectedCharacter === 1) framesToDraw = kolahFrames;
  else if (selectedCharacter === 2) framesToDraw = pesarFrames;
  else if (selectedCharacter === 3) framesToDraw = sarvenazFrames;
  else if (selectedCharacter === 4) {
    // For Option 4, sequenceIndex determines who is currently active
    if (sequenceIndex === 1) framesToDraw = kolahFrames;
    else if (sequenceIndex === 2) framesToDraw = pesarFrames;
    else if (sequenceIndex === 3) framesToDraw = sarvenazFrames;
  }

  // 3. Draw the current character frame on top of the video
  let currentIntegerFrame = Math.floor(animFrame);

  if (framesToDraw && framesToDraw[currentIntegerFrame]) {
    // Stretches the frame to the canvas bounds; transparent PNGs let the video show through.
    image(framesToDraw[currentIntegerFrame], 0, 0, width, height);
  }

  // 4. Advance the animation (it waits while paused)
  if (!paused) animFrame += animSpeed;

  // When a full 8-frame animation loop finishes:
  if (animFrame >= FRAME_COUNT) {
    animFrame = 0; // Reset to frame 1

    // If we are on Option 4, count loops and switch characters
    if (selectedCharacter === 4) {
      charLoopCount++;
      if (charLoopCount >= 2) {
        charLoopCount = 0; // Reset loop counter
        sequenceIndex++; // Move to next character
        if (sequenceIndex > 3) sequenceIndex = 1; // Wrap back to the first character
      }
    }
  }

  // 5. The playback controls go on top of everything
  drawPlaybackControls();
}

// ---- Playback controls ----

// True when the mouse is inside a rectangle button (x, y = centre)
function isOverRect(btn) {
  return abs(mouseX - btn.x) < btn.w / 2 + TOUCH_PAD / 2 && abs(mouseY - btn.y) < btn.h / 2 + TOUCH_PAD;
}

// white, or yellow when the mouse is over the button (same as the menus)
function buttonColor(btn) {
  if (isOverRect(btn)) fill(255, 255, 0);
  else fill(255);
}

// a black box for a button
function drawBox(btn) {
  rectMode(CENTER);
  noStroke();
  fill(0, 0, 0, 220);
  rect(btn.x, btn.y, btn.w, btn.h);
}

// mm:ss (or --:-- while the video is still loading and the time is not known yet)
function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return "--:--";
  let total = floor(seconds);
  return floor(total / 60) + ":" + nf(total % 60, 2);
}

function drawPlaybackControls() {
  push();

  // the bar at the bottom
  rectMode(CORNER);
  noStroke();
  fill(0, 0, 0, 200);
  rect(0, BAR_Y, width, height - BAR_Y);

  // how far the video is
  let duration = selectedVideo ? selectedVideo.duration() : 0;
  let now = selectedVideo ? selectedVideo.time() : 0;
  if (duration > 0 && now >= 0) {
    fill(255, 255, 0);
    rect(0, BAR_Y, width * constrain(now / duration, 0, 1), 4);
  }
  textFont(MENU_FONT);
  textSize(8);
  textAlign(CENTER, CENTER);
  fill(255);
  if (preparingSkip) text("loading the video...", width / 2, BAR_Y + 18);
  else text(formatTime(now) + " / " + formatTime(duration), width / 2, BAR_Y + 18);

  // back 15 seconds: two arrows pointing left, and the number
  drawBox(BTN_BACK);
  buttonColor(BTN_BACK);
  triangle(BTN_BACK.x - 8, BTN_BACK.y, BTN_BACK.x - 1, BTN_BACK.y - 7, BTN_BACK.x - 1, BTN_BACK.y + 7);
  triangle(BTN_BACK.x - 17, BTN_BACK.y, BTN_BACK.x - 10, BTN_BACK.y - 7, BTN_BACK.x - 10, BTN_BACK.y + 7);
  textSize(10);
  text(SKIP_SECONDS, BTN_BACK.x + 16, BTN_BACK.y + 1);

  // play and pause: it shows what a click will do
  drawBox(BTN_PLAY);
  buttonColor(BTN_PLAY);
  if (paused) {
    triangle(BTN_PLAY.x - 7, BTN_PLAY.y - 9, BTN_PLAY.x - 7, BTN_PLAY.y + 9, BTN_PLAY.x + 9, BTN_PLAY.y);
  } else {
    rectMode(CENTER);
    rect(BTN_PLAY.x - 6, BTN_PLAY.y, 6, 18);
    rect(BTN_PLAY.x + 6, BTN_PLAY.y, 6, 18);
  }

  // forward 15 seconds
  drawBox(BTN_FORWARD);
  buttonColor(BTN_FORWARD);
  textSize(10);
  text(SKIP_SECONDS, BTN_FORWARD.x - 16, BTN_FORWARD.y + 1);
  triangle(BTN_FORWARD.x + 1, BTN_FORWARD.y - 7, BTN_FORWARD.x + 1, BTN_FORWARD.y + 7, BTN_FORWARD.x + 8, BTN_FORWARD.y);
  triangle(BTN_FORWARD.x + 10, BTN_FORWARD.y - 7, BTN_FORWARD.x + 10, BTN_FORWARD.y + 7, BTN_FORWARD.x + 17, BTN_FORWARD.y);

  // back to the menu
  drawBox(BTN_MENU);
  buttonColor(BTN_MENU);
  textSize(10);
  text("menu", BTN_MENU.x, BTN_MENU.y + 1);

  // the two arrows on the sides: switch the character by hand
  drawBox(ARROW_LEFT);
  buttonColor(ARROW_LEFT);
  triangle(ARROW_LEFT.x - 7, ARROW_LEFT.y, ARROW_LEFT.x + 7, ARROW_LEFT.y - 14, ARROW_LEFT.x + 7, ARROW_LEFT.y + 14);
  drawBox(ARROW_RIGHT);
  buttonColor(ARROW_RIGHT);
  triangle(ARROW_RIGHT.x + 7, ARROW_RIGHT.y, ARROW_RIGHT.x - 7, ARROW_RIGHT.y - 14, ARROW_RIGHT.x - 7, ARROW_RIGHT.y + 14);

  pop();

  // a hand over anything that can be clicked
  let overAny = [BTN_BACK, BTN_PLAY, BTN_FORWARD, BTN_MENU, ARROW_LEFT, ARROW_RIGHT].some(isOverRect);
  cursor(overAny ? HAND : ARROW);
}

// pause or play the video and the character together
function togglePause() {
  paused = !paused;
  if (paused) selectedVideo.pause();
  else selectedVideo.loop();
}

// can the browser jump to any time of this video?
// Some servers (a plain local server, for example) do not allow jumping inside
// a video file. Then the browser says only the start can be reached.
function canJump(video) {
  let ranges = video.elt.seekable;
  let duration = video.duration();
  return ranges.length > 0 && ranges.end(ranges.length - 1) >= duration - 1;
}

// jump in the video by some seconds (the video loops, so it wraps around)
function skipVideo(seconds) {
  let duration = selectedVideo.duration();
  if (!(duration > 0)) return;

  if (canJump(selectedVideo) || seekableVideos.includes(selectedVideo)) {
    let t = (selectedVideo.time() + seconds) % duration;
    if (t < 0) t += duration;
    selectedVideo.time(t);
  } else {
    // the server does not allow jumping: load the whole video into the memory once
    // (it takes a few seconds), then jumping works everywhere
    skipWanted += seconds;
    makeVideoJumpable(selectedVideo);
  }
}

function makeVideoJumpable(video) {
  if (preparingSkip) return;
  preparingSkip = true;
  let file = video === disparityVid ? DISPARITY_FILE : GRAVEYARD_FILE;

  fetch(file)
    .then((response) => response.blob())
    .then((blob) => {
      let wasPaused = paused;
      let position = video.time();
      video.elt.src = URL.createObjectURL(blob);
      video.elt.addEventListener(
        "loadedmetadata",
        () => {
          let duration = video.duration();
          let t = (position + skipWanted) % duration;
          if (t < 0) t += duration;
          video.time(t);
          // (if you went back to the menu meanwhile, it stays stopped)
          if (!wasPaused && currentState === "PLAYING" && selectedVideo === video) video.elt.play();
          seekableVideos.push(video);
          skipWanted = 0;
          preparingSkip = false;
        },
        { once: true },
      );
      video.elt.load();
    })
    .catch((error) => {
      console.error("Could not load the video for jumping: " + error);
      skipWanted = 0;
      preparingSkip = false;
    });
}

// next character (direction = 1) or the one before (direction = -1)
function switchCharacter(direction) {
  if (selectedCharacter === 4) {
    // "all out crazy" goes on, from the character you chose
    sequenceIndex = ((sequenceIndex - 1 + direction + 3) % 3) + 1;
    charLoopCount = 0;
  } else {
    selectedCharacter = ((selectedCharacter - 1 + direction + 3) % 3) + 1;
  }
  animFrame = 0;
}

// stop the video and go back to the first menu
function backToMenu() {
  currentState = "MAIN_MENU";
  selectedVideo.pause();
  selectedVideo.time(0);
  selectedVideo = null;
  selectedCharacter = null;
  paused = false;
  cursor(ARROW);
}

function handleClick() {
  if (currentState === "MAIN_MENU") {
    // Select Video
    if (isOverButton(MAIN_BUTTONS[0])) {
      selectedVideo = disparityVid;
      currentState = "CHAR_MENU";
    } else if (isOverButton(MAIN_BUTTONS[1])) {
      selectedVideo = graveyardVid;
      currentState = "CHAR_MENU";
    }
  } else if (currentState === "CHAR_MENU") {
    // Select Character: button 1 -> 1, button 2 -> 2, button 3 -> 3, "all out crazy" -> 4
    for (let i = 0; i < CHAR_BUTTONS.length; i++) {
      if (isOverButton(CHAR_BUTTONS[i])) {
        selectedCharacter = i + 1;
        startGame();
        break;
      }
    }
  } else if (currentState === "PLAYING") {
    // the playback controls
    if (isOverRect(BTN_PLAY)) togglePause();
    else if (isOverRect(BTN_BACK)) skipVideo(-SKIP_SECONDS);
    else if (isOverRect(BTN_FORWARD)) skipVideo(SKIP_SECONDS);
    else if (isOverRect(ARROW_LEFT)) switchCharacter(-1);
    else if (isOverRect(ARROW_RIGHT)) switchCharacter(1);
    else if (isOverRect(BTN_MENU)) backToMenu();
  }
}

// keys do the same: space = pause / play, left and right arrows = switch the character
function keyPressed() {
  if (currentState !== "PLAYING") return;

  if (key === " ") {
    togglePause();
    return false; // keeps the page from scrolling
  } else if (key === "ArrowLeft") {
    switchCharacter(-1);
    return false;
  } else if (key === "ArrowRight") {
    switchCharacter(1);
    return false;
  }
}

// Helper function to reset animations and play the video
function startGame() {
  animFrame = 0;
  charLoopCount = 0;
  sequenceIndex = 1;
  paused = false;
  currentState = "PLAYING";
  selectedVideo.loop();
}
