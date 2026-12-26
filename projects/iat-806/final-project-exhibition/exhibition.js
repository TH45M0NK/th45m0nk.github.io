// exhibition.js
// the Final Project Exhibition screen: a dark VHS arcade screen made of big pixels.
// the camera picture is never shown. it is turned into a small grid of "is somebody here?" numbers,
// and those numbers light up pixels in the colors of the website.
//
// how the file is organised:
//   1. settings you can play with
//   2. the colors (read from style.css, so they always match the site)
//   3. the camera and the "is somebody here?" detector
//   4. the heat (how the pixels glow and fade)
//   5. drawing the screen
//   6. the buttons

(() => {
  // ---------------------------------------------------------------
  // 1. settings
  // ---------------------------------------------------------------
  const COLS = 256; // pixels across (small and fine). the rows follow the shape of the window
  const DET_COLS = 96; // the camera grid (fixed, so the window changing shape never makes it forget)
  const MODEL_TIMEOUT_MS = 15000; // if the body model has not loaded by then, we keep the motion detector
  const CROWDED = 0.5; // if more than this part of the picture is "different"...
  const CROWDED_SECONDS = 3.5; // ...for this long, learn the empty room again
  const CELL = 4; // size of one pixel on the canvas (the canvas is scaled to the window)
  const DETECT_FPS = 15; // how often we look at the camera
  const CALIBRATE_FRAMES = 20; // frames used to learn the empty room
  const THRESHOLD = 70; // how different a pixel must be from the empty room (0 to 765)
  const START_GLOW = 0.25; // a new body starts at 25% of the site colors...
  const GLOW_RADIUS = 3; // how far the soft edge of the glow reaches (in pixels, used twice)
  const DWELL_SECONDS = 6; // ...and glows up to full strength after this long standing still
  const FADE_SECONDS = 1.2; // how fast the glow fades after you leave
  const BRUSH = 10; // the mouse brush size in pixels (when there is no camera)

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = document.getElementById("stage");
  const screenbox = document.getElementById("screenbox"); // the screen itself (on a phone the rest is under it)
  // phones, and tablets held upright. the same words are in exhibition.css
  const stacked = window.matchMedia("(pointer: coarse) and (orientation: portrait), (pointer: coarse) and (max-height: 34rem)");
  const canvas = document.getElementById("screen");
  const ctx = canvas.getContext("2d", { alpha: false });
  const statusEl = document.getElementById("status");
  const startBtn = document.getElementById("start");
  const camBtn = document.getElementById("camera-toggle");
  const fullBtn = document.getElementById("fullscreen");
  const learnBtn = document.getElementById("learn"); // the [L] key, for touch screens
  const touchScreen = window.matchMedia("(pointer: coarse)").matches;
  const fpsEl = document.getElementById("fps");
  const world = { open: false, sound: true }; // the geometry world (see the buttons, part 6)

  // ---------------------------------------------------------------
  // 2. colors, read from the website
  // ---------------------------------------------------------------
  function readColor(name, fallback) {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    let m = raw.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = raw.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return fallback;
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  const BASE = [16, 16, 16]; // #101010
  const BLACK = [0, 0, 0]; // #000000
  const ACCENT = readColor("--accent", [240, 219, 25]);
  const HOVER = readColor("--hover", [255, 170, 0]);
  const INK = readColor("--ink", [253, 253, 251]);

  // the heat ramp: the core is the website orange, around it yellow, and further out it fades into the
  // dark background. 0.2 on the ramp is 25% of the site yellow (the first glow of a new body).
  const STOPS = [
    [0.0, BASE],
    [0.2, mix(BASE, ACCENT, 0.25)],
    [0.55, ACCENT],
    [1.0, HOVER],
  ];
  const LUT_SIZE = 128;
  const pack = (c) => (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]; // little-endian RGBA for the pixel buffer
  const LUT = []; // lit pixel colors
  const LUT_DOT = []; // the same, a little brighter, for the CRT dot in the middle of each pixel
  const LUT_GAP = []; // the same, darker, for the thin gap between lit pixels
  for (let i = 0; i < LUT_SIZE; i++) {
    const h = i / (LUT_SIZE - 1);
    let k = 1;
    while (k < STOPS.length - 1 && STOPS[k][0] < h) k++;
    const [h0, c0] = STOPS[k - 1];
    const [h1, c1] = STOPS[k];
    const c = mix(c0, c1, (h - h0) / (h1 - h0));
    LUT.push(pack(c));
    LUT_DOT.push(pack(mix(c, INK, 0.2)));
    LUT_GAP.push(pack(mix(c, BLACK, 0.55)));
  }

  // ---------------------------------------------------------------
  // the grid. it is rebuilt when the window changes shape
  // ---------------------------------------------------------------
  let rows = 54;
  let presence = new Float32Array(COLS * rows); // 0..1, smoothed "somebody is here"
  let heat = new Float32Array(COLS * rows); // 0..1, what we draw
  let dwell = new Float32Array(COLS * rows); // 0..1, how long somebody stayed here
  let field = new Float32Array(COLS * rows); // presence with a soft edge, so the glow fades out
  let dwellField = new Float32Array(COLS * rows); // dwell with a soft edge
  let shown = new Float32Array(COLS * rows); // 0..1, the number that picks the color of each pixel
  let blurTmp = new Float32Array(COLS * rows);
  let cellU = new Float32Array(COLS * rows); // where each screen pixel looks in the camera picture (0..1)
  let cellV = new Float32Array(COLS * rows);
  let videoAspect = 4 / 3;

  // each screen pixel looks at one place in the camera picture. the picture is cut to the shape of the
  // window (like object-fit: cover) and flipped like a mirror. u and v are the mirrored position, 0 to 1.
  function buildMap() {
    const A = COLS / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < COLS; x++) {
        let u = (x + 0.5) / COLS;
        let v = (y + 0.5) / rows;
        if (A > videoAspect) v = 0.5 + (v - 0.5) * (videoAspect / A);
        else u = 0.5 + (u - 0.5) * (A / videoAspect);
        cellU[y * COLS + x] = u;
        cellV[y * COLS + x] = v;
      }
    }
  }

  function buildGrid() {
    const w = screenbox.clientWidth || 960;
    const h = screenbox.clientHeight || 540;
    rows = Math.max(12, Math.round((COLS * h) / w));
    presence = new Float32Array(COLS * rows);
    heat = new Float32Array(COLS * rows);
    dwell = new Float32Array(COLS * rows);
    field = new Float32Array(COLS * rows);
    dwellField = new Float32Array(COLS * rows);
    shown = new Float32Array(COLS * rows);
    blurTmp = new Float32Array(COLS * rows);
    cellU = new Float32Array(COLS * rows);
    cellV = new Float32Array(COLS * rows);
    canvas.width = COLS * CELL;
    canvas.height = rows * CELL;
    buildMap();
  }

  // ---------------------------------------------------------------
  // 3. the camera and the "is somebody here?" detector
  // ---------------------------------------------------------------
  // There are two ways to know where your body is.
  //   a) the body model (ml5 SelfieSegmentation, the same one as the BodyGame). It gives a mask of the
  //      person. It is big, so it loads in the background. When it is ready the screen switches to it.
  //   b) the motion detector. It learns what the empty room looks like and marks every pixel that is
  //      different. It starts at once and is the fallback when the model cannot load.
  // The camera grid is fixed (DET_COLS x detRows), so the window changing shape never resets it.
  let detRows = DET_COLS * 0.75;
  const detector = {
    bg: null, // the empty room, 3 numbers per pixel
    frames: 0,
    prev: null, // last foreground mask, used to ignore the body when we measure the light
    crowded: 0, // seconds that "too much of the picture" was foreground
    reset() {
      this.bg = new Float32Array(DET_COLS * detRows * 3);
      this.frames = 0;
      this.prev = new Uint8Array(DET_COLS * detRows);
      this.crowded = 0;
    },
    get calibrating() {
      return this.frames < CALIBRATE_FRAMES;
    },
    // data: RGBA of the camera grid. gives back a 0/1 mask (or null while it is still learning)
    process(data, dt) {
      const n = DET_COLS * detRows;
      const bg = this.bg;
      if (this.calibrating) {
        for (let i = 0; i < n; i++) {
          for (let c = 0; c < 3; c++) bg[i * 3 + c] += (data[i * 4 + c] - bg[i * 3 + c]) / (this.frames + 1);
        }
        this.frames++;
        return null;
      }
      // cameras change their exposure when somebody walks in. we measure how much brighter or darker the
      // empty parts got, and correct for it, so the whole screen does not light up.
      let a = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        if (this.prev[i]) continue;
        a += data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
        b += bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2];
      }
      const gain = b > 0 ? Math.min(1.4, Math.max(0.7, a / b)) : 1;

      const raw = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const d =
          Math.abs(data[i * 4] - bg[i * 3] * gain) +
          Math.abs(data[i * 4 + 1] - bg[i * 3 + 1] * gain) +
          Math.abs(data[i * 4 + 2] - bg[i * 3 + 2] * gain);
        raw[i] = d > THRESHOLD ? 1 : 0;
      }

      // clean up: a pixel stays only if most of its neighbours agree (removes specks, fills small holes)
      const mask = new Uint8Array(n);
      let on = 0;
      for (let y = 0; y < detRows; y++) {
        for (let x = 0; x < DET_COLS; x++) {
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              const yy = y + dy;
              if (xx >= 0 && xx < DET_COLS && yy >= 0 && yy < detRows) count += raw[yy * DET_COLS + xx];
            }
          }
          mask[y * DET_COLS + x] = count >= 5 ? 1 : 0;
          on += mask[y * DET_COLS + x];
        }
      }

      // if more than half of the picture is "different" for a few seconds, the light changed or the camera
      // moved. forget the old room and learn it again.
      this.crowded = on / n > CROWDED ? this.crowded + dt : 0;
      if (this.crowded > CROWDED_SECONDS) {
        this.reset();
        return null;
      }

      // the empty room keeps learning slowly. a body is learned much more slowly,
      // so somebody standing still stays visible for minutes.
      for (let i = 0; i < n; i++) {
        const rate = mask[i] ? 0.0015 : 0.05;
        for (let c = 0; c < 3; c++) bg[i * 3 + c] += (data[i * 4 + c] - bg[i * 3 + c]) * rate;
      }
      this.prev = mask;
      return mask;
    },
  };

  // the body model, loaded in the background with the same two scripts as the BodyGame (p5 and ml5)
  const model = {
    state: "idle", // idle | loading | ready | failed
    seg: null,
    result: null, // the newest answer from the model
    at: 0, // when it came
    crowded: 0,
    get active() {
      return this.state === "ready" && this.result && performance.now() - this.at < 2000;
    },
  };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = src;
      el.onload = resolve;
      el.onerror = () => reject(new Error("could not load " + src));
      document.head.appendChild(el);
    });
  }

  async function loadModel() {
    if (model.state !== "idle") return;
    model.state = "loading";
    const giveUp = setTimeout(() => {
      if (model.state === "loading") model.state = "failed";
    }, MODEL_TIMEOUT_MS);
    try {
      // p5 starts itself in "global mode" when there is a setup function, like in the BodyGame sketch.
      // we do not draw with it. ml5 needs it for the mask picture.
      if (!window.setup) {
        window.setup = function () {
          if (typeof window.noCanvas === "function") window.noCanvas();
        };
      }
      await loadScript("https://cdn.jsdelivr.net/npm/p5@2.3.3/lib/p5.min.js");
      if (window.p5 && !window.p5.instance) new window.p5();
      await loadScript("https://unpkg.com/ml5@1/dist/ml5.min.js");
      const seg = await window.ml5.bodySegmentation("SelfieSegmentation", { maskType: "person" });
      if (model.state !== "loading") return; // gave up while waiting
      model.seg = seg;
      model.state = "ready";
      if (camera.video && !world.open) seg.detectStart(camera.video, gotResults);
    } catch (error) {
      model.state = "failed";
    } finally {
      clearTimeout(giveUp);
    }
  }

  function gotResults(result) {
    model.result = result;
    model.at = performance.now();
  }

  const camera = {
    state: "starting", // starting | calibrating | live | denied | unavailable | off
    stream: null,
    video: null,
    lastDetect: 0,
    sampler: document.createElement("canvas"),
    sctx: null,
  };

  function setStatus(words, live) {
    statusEl.textContent = words;
    statusEl.classList.toggle("is-live", !!live);
  }

  function describeCamera() {
    switch (camera.state) {
      case "starting":
        return ["CAMERA: ALLOW IT WHEN THE BROWSER ASKS", false];
      case "calibrating":
        return ["CAMERA: LEARNING THE ROOM - STEP OUT OF THE PICTURE", false];
      case "live":
        return ["CAMERA: LIVE - STEP IN" + (model.active ? " (BODY MODEL)" : " (MOTION)"), true];
      case "denied":
        return ["CAMERA: BLOCKED - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
      case "unavailable":
        return ["NO CAMERA FOUND - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
      default:
        return ["CAMERA: OFF - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
    }
  }
  // a message that stays readable for a while, also when the camera has something to say
  let messageUntil = 0;
  function say(words, live, ms) {
    setStatus(words, live);
    messageUntil = performance.now() + ms;
    setTimeout(refreshStatus, ms + 50);
  }

  function refreshStatus() {
    camBtn.lastElementChild.textContent = camera.stream ? "camera: on" : "camera: off";
    learnBtn.hidden = !(touchScreen && camera.stream && !world.open);
    // while the camera follows the visitor, a finger is free to scroll the page
    stage.classList.toggle("has-camera", !!camera.stream);
    if (world.open || performance.now() < messageUntil) return; // other words are on the screen
    const [words, live] = describeCamera();
    setStatus(words, live);
  }

  async function startCamera(keepRoom) {
    if (camera.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camera.state = "unavailable";
      return refreshStatus();
    }
    camera.state = "starting";
    refreshStatus();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });
      camera.stream = stream;
      // the video is only a source for the pixels. it is never shown.
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("aria-hidden", "true");
      video.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none";
      video.srcObject = stream;
      stage.appendChild(video);
      await video.play();
      camera.video = video;
      if (!keepRoom || !detector.bg) detector.reset();
      camera.state = detector.calibrating ? "calibrating" : "live";
      if (world.open) camera.state = "live"; // inside the geometry only the hands are followed (hands.js)
      else if (model.state === "ready") model.seg.detectStart(video, gotResults);
      else loadModel();
    } catch (error) {
      stopCamera(false);
      const name = error && error.name;
      camera.state = name === "NotFoundError" || name === "OverconstrainedError" ? "unavailable" : "denied";
    }
    refreshStatus();
  }

  function restModel() {
    if (model.state === "ready" && model.seg && camera.stream) {
      try {
        model.seg.detectStop();
      } catch (error) {
        /* nothing to stop */
      }
    }
    model.result = null;
  }

  function stopCamera(userChoice) {
    if (!world.open) restModel();
    if (camera.stream) camera.stream.getTracks().forEach((t) => t.stop());
    if (camera.video) camera.video.remove();
    camera.stream = null;
    camera.video = null;
    if (userChoice) camera.state = "off";
    refreshStatus();
  }

  // the model's mask is a picture where the person is see-through (alpha under 128), the same as in the
  // BodyGame (Ball.isOnBody). the mask is not mirrored, so we flip x here.
  function fillFromModel() {
    const mask = model.result.mask;
    if (!mask || !mask.pixels) return false;
    mask.loadPixels();
    const mw = mask.width;
    const mh = mask.height;
    let on = 0;
    const body = new Uint8Array(COLS * rows);
    for (let i = 0; i < body.length; i++) {
      const mx = Math.min(mw - 1, Math.max(0, Math.floor((1 - cellU[i]) * mw)));
      const my = Math.min(mh - 1, Math.max(0, Math.floor(cellV[i] * mh)));
      if (mask.pixels[(my * mw + mx) * 4 + 3] < 128) {
        body[i] = 1;
        on++;
      }
    }
    // a sanity check: if almost the whole picture is "body" for a few seconds, the mask is not
    // what we expect. stop using the model and go back to the motion detector.
    model.crowded = on / body.length > 0.9 ? model.crowded + 1 : 0;
    if (model.crowded > DETECT_FPS * 4) {
      model.state = "failed";
      try {
        model.seg.detectStop();
      } catch (error) {
        /* nothing to stop */
      }
      return false;
    }
    for (let i = 0; i < body.length; i++) presence[i] += (body[i] - presence[i]) * 0.6;
    return true;
  }

  // look at the camera and turn it into numbers
  function detect(now) {
    if (!camera.stream || !camera.video || camera.video.readyState < 2) return;
    if (now - camera.lastDetect < 1000 / DETECT_FPS) return;
    const dt = Math.min(0.5, (now - camera.lastDetect) / 1000);
    camera.lastDetect = now;

    const v = camera.video;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    if (!vw || !vh) return;
    if (Math.abs(vw / vh - videoAspect) > 0.01) {
      videoAspect = vw / vh;
      buildMap();
    }
    const wantRows = Math.round(DET_COLS / videoAspect);
    const s = camera.sampler;
    if (s.width !== DET_COLS || s.height !== wantRows) {
      s.width = DET_COLS;
      s.height = wantRows;
      detRows = wantRows;
      detector.reset();
      camera.sctx = s.getContext("2d", { willReadFrequently: true });
    }

    // 1) the body model, when it is ready
    const usingModel = model.active && fillFromModel();

    // 2) the motion detector always keeps looking, so it is ready if the model stops
    camera.sctx.save();
    camera.sctx.scale(-1, 1);
    camera.sctx.drawImage(v, -DET_COLS, 0, DET_COLS, detRows);
    camera.sctx.restore();
    const mask = detector.process(camera.sctx.getImageData(0, 0, DET_COLS, detRows).data, dt);
    if (!usingModel && mask) {
      // the camera grid has the same mirrored view as the screen, so u and v pick the camera pixel
      for (let i = 0; i < presence.length; i++) {
        const dx = Math.min(DET_COLS - 1, Math.floor(cellU[i] * DET_COLS));
        const dy = Math.min(detRows - 1, Math.floor(cellV[i] * detRows));
        presence[i] += (mask[dy * DET_COLS + dx] - presence[i]) * 0.6;
      }
    }

    const nextState = usingModel || !detector.calibrating ? "live" : "calibrating";
    if (nextState !== camera.state || (nextState === "live" && statusEl.textContent.indexOf(usingModel ? "MODEL" : "MOTION") < 0)) {
      camera.state = nextState;
      refreshStatus();
    }
  }

  // no camera? the mouse or a finger lights pixels instead
  const pointer = { x: -1, y: -1, down: false, inside: false };
  function pointerCell(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * COLS;
    pointer.y = ((e.clientY - r.top) / r.height) * rows;
  }
  // not beside the screen or on the panels under it
  const onScreen = (e) => {
    const box = screenbox.getBoundingClientRect();
    return e.clientY <= box.bottom && e.clientX >= box.left && e.clientX <= box.right;
  };
  stage.addEventListener("pointermove", (e) => {
    pointer.inside = onScreen(e);
    pointerCell(e);
  });
  stage.addEventListener("pointerdown", (e) => {
    pointer.down = pointer.inside = onScreen(e);
    pointerCell(e);
  });
  window.addEventListener("pointerup", () => (pointer.down = false));
  stage.addEventListener("pointercancel", () => (pointer.down = pointer.inside = false)); // the finger went to scrolling
  stage.addEventListener("pointerleave", () => (pointer.inside = false));

  function paintPointer() {
    if (camera.state === "live" || camera.state === "calibrating") return;
    if (!pointer.inside) return;
    const r = pointer.down ? BRUSH * 1.5 : BRUSH;
    for (let y = Math.max(0, Math.floor(pointer.y - r)); y <= Math.min(rows - 1, Math.ceil(pointer.y + r)); y++) {
      for (let x = Math.max(0, Math.floor(pointer.x - r)); x <= Math.min(COLS - 1, Math.ceil(pointer.x + r)); x++) {
        if ((x - pointer.x) ** 2 + (y - pointer.y) ** 2 <= r * r) presence[y * COLS + x] = 1;
      }
    }
  }

  // ---------------------------------------------------------------
  // 4. the heat
  // ---------------------------------------------------------------
  // a box blur in one direction (running sum), used to give the glow a soft edge
  function boxPass(src, dst, horizontal) {
    const R = GLOW_RADIUS;
    const len = horizontal ? COLS : rows;
    const lines = horizontal ? rows : COLS;
    const step = horizontal ? 1 : COLS;
    const lineStep = horizontal ? COLS : 1;
    const inv = 1 / (2 * R + 1);
    for (let l = 0; l < lines; l++) {
      const base = l * lineStep;
      let sum = 0;
      for (let k = 0; k <= R && k < len; k++) sum += src[base + k * step];
      for (let k = 0; k < len; k++) {
        dst[base + k * step] = sum * inv;
        const add = k + R + 1;
        const drop = k - R;
        if (add < len) sum += src[base + add * step];
        if (drop >= 0) sum -= src[base + drop * step];
      }
    }
  }
  // two passes each way make a smooth, round falloff
  function softEdge(src, dst) {
    boxPass(src, blurTmp, true);
    boxPass(blurTmp, dst, false);
    boxPass(dst, blurTmp, true);
    boxPass(blurTmp, dst, false);
  }

  function updateHeat(dt) {
    const grow = dt / DWELL_SECONDS;
    const fade = dt / FADE_SECONDS;
    // 1) where somebody stays, "dwell" grows
    for (let i = 0; i < heat.length; i++) {
      if (presence[i] > 0.5) dwell[i] = Math.min(1, dwell[i] + grow);
      else dwell[i] = Math.max(0, dwell[i] - grow * 2);
    }
    // 2) give the body a soft edge, so the glow fades out into the dark
    softEdge(presence, field);
    softEdge(dwell, dwellField);
    // 3) the heat follows the soft body quickly and fades slowly. a new body starts at 25%, and
    //    the longer you stay the stronger it gets: olive, yellow, and an orange core.
    for (let i = 0; i < heat.length; i++) {
      const f = Math.min(1, field[i] * 1.15);
      if (f > heat[i]) {
        heat[i] += (f - heat[i]) * Math.min(1, dt * 12);
        if (!reduceMotion) heat[i] = Math.min(1, Math.max(0, heat[i] + (Math.random() - 0.5) * 0.03));
      } else {
        heat[i] = Math.max(f, heat[i] - fade);
      }
      const level = START_GLOW + (1 - START_GLOW) * Math.min(1, dwellField[i] * 1.15);
      shown[i] = Math.min(1, heat[i] * level);
      // the numbers from the camera fall back to zero when nobody is there
      if (!camera.stream) presence[i] *= 0.9;
    }
  }

  // ---------------------------------------------------------------
  // 5. drawing the screen
  // ---------------------------------------------------------------
  // the screen is one picture of pixels that we write directly (fast, even with many small pixels)
  const PX_ROW_A = pack(BASE); // #101010
  const PX_ROW_B = pack(BLACK); // #000000
  const PX_DOT = pack([34, 34, 34]); // the small CRT dot in the middle of each pixel
  const PX_BAND = pack([26, 26, 26]);
  const PX_NOISE = pack([44, 44, 44]);
  let img = null;
  let buf = null;
  let bandRow = 0; // the VHS tracking band that rolls down the screen
  let glitchUntil = 0;
  let nextGlitch = 4000;

  function draw(now) {
    const W = COLS * CELL;
    const H = rows * CELL;
    if (!img || img.width !== W || img.height !== H) {
      img = ctx.createImageData(W, H);
      buf = new Uint32Array(img.data.buffer);
    }
    const scale = rows / 54; // the band and the glitch keep the same size on screen
    if (!reduceMotion) {
      bandRow = (bandRow + 0.12 * scale) % (rows + 6 * scale);
      if (now > nextGlitch) {
        glitchUntil = now + 140;
        nextGlitch = now + 5000 + Math.random() * 6000;
      }
    }
    const glitching = now < glitchUntil;
    const glitchRow = Math.floor(Math.random() * rows);

    for (let y = 0; y < rows; y++) {
      // alternate dark rows: #101010 and #000000
      const rowFill = y % 2 === 0 ? PX_ROW_A : PX_ROW_B;
      const inBand = !reduceMotion && Math.abs(y - bandRow) < 1.5 * scale;
      const shift =
        inBand || (glitching && Math.abs(y - glitchRow) < 2 * scale) ? (Math.random() < 0.5 ? 1 : -1) * Math.ceil(scale) : 0;
      for (let x = 0; x < COLS; x++) {
        const sx = Math.min(COLS - 1, Math.max(0, x + shift));
        const hv = shown[y * COLS + sx];
        const lit = hv >= 0.015;
        const li = lit ? Math.min(LUT_SIZE - 1, Math.floor(hv * (LUT_SIZE - 1))) : 0;
        const fill = lit ? LUT[li] : inBand ? PX_BAND : rowFill;
        const dot = lit ? LUT_DOT[li] : PX_DOT;
        const gap = lit ? LUT_GAP[li] : fill;
        const px = x * CELL;
        let o = y * CELL * W + px;
        for (let j = 0; j < CELL; j++, o += W) {
          for (let k = 0; k < CELL; k++) {
            buf[o + k] = j === 1 && k === 1 ? dot : j === CELL - 1 || k === CELL - 1 ? gap : fill;
          }
        }
      }
    }
    // analog noise: a few random pixels flicker brighter
    if (!reduceMotion) {
      for (let i = 0; i < 160; i++) {
        const cx = Math.floor(Math.random() * COLS);
        const cy = Math.floor(Math.random() * rows);
        if (shown[cy * COLS + cx] >= 0.015) continue; // sparks only on the dark background, not on a body
        const nx = cx * CELL;
        const ny = cy * CELL;
        for (let j = 0; j < CELL; j++) for (let k = 0; k < CELL; k++) buf[(ny + j) * W + nx + k] = PX_NOISE;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // the small frame counter in the corner: real frames drawn per second
  let fpsFrames = 0;
  let fpsStart = performance.now();
  function countFps(now) {
    fpsFrames++;
    if (now - fpsStart >= 500) {
      const fps = (fpsFrames * 1000) / (now - fpsStart);
      fpsEl.textContent = "FPS " + Math.round(fps);
      if (world.open && world.picture) window.Hands.spare(fps);
      fpsFrames = 0;
      fpsStart = now;
    }
  }

  let last = performance.now();
  function frame(now) {
    if (world.open) return; // resting while the geometry world is open
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    detect(now);
    paintPointer();
    updateHeat(dt);
    draw(now);
    countFps(now);
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------
  // 6. the buttons
  // ---------------------------------------------------------------
  // See Your Geometry: the visit works everywhere. the picture in the round window comes from TouchDesigner
  // (geometry-live.js). where it does not run, a note stands there instead.
  const geoView = document.getElementById("geometry");
  const resetBtn = document.getElementById("reset");
  const soundBtn = document.getElementById("sound");
  const micBtn = document.getElementById("mic");
  const captureBtn = document.getElementById("capture-btn");
  const engineNote = document.getElementById("engine-note");

  // the picture, or a note in its place
  function showPicture(on, words) {
    world.picture = on;
    geoView.hidden = !on;
    engineNote.hidden = !words;
    engineNote.textContent = words;
  }

  function showWorld(open) {
    world.open = open;
    stage.classList.toggle("is-geometry", open);
    showPicture(false, "");
    resetBtn.hidden = !open;
    learnBtn.hidden = !(touchScreen && camera.stream && !open);
    soundBtn.hidden = !open;
    micBtn.hidden = !open;
    captureBtn.hidden = !open;
    if (!open) window.Capture.close();
    quiet(open);
  }

  // the quiet display: a few seconds after the visitor arrived, all words fade until they are hardly there.
  // the mouse wakes only what is near it. hands that come up show the Control panel for a moment
  const QUIET_AFTER = 12000;
  const NEAR = 90; // pixels
  const PARTS = [...document.querySelectorAll(".panel.in-world, .hud-bottom > *")];
  const until = new Map(); // how long each part stays awake
  let quietTimer = 0;
  function wake(part, ms) {
    until.set(part, Math.max(until.get(part) || 0, performance.now() + ms));
    part.classList.add("is-awake");
  }
  function quiet(on) {
    clearInterval(quietTimer);
    stage.classList.remove("is-alone", "is-awake");
    stage.classList.toggle("is-quiet", on);
    until.clear();
    if (!on) return;
    for (const part of PARTS) wake(part, QUIET_AFTER);
    wake(stage, 4000); // the mouse pointer
    quietTimer = setInterval(() => {
      const now = performance.now();
      for (const part of PARTS) part.classList.toggle("is-awake", now < until.get(part) || part.matches(":focus-within"));
      stage.classList.toggle("is-alone", now > until.get(stage));
    }, 250);
  }
  // a moving mouse or a finger that taps brings the faded words and buttons back
  stage.addEventListener("pointermove", stir);
  stage.addEventListener("pointerdown", stir);
  function stir(e) {
    if (!world.open) return;
    wake(stage, 3000);
    stage.classList.remove("is-alone");
    for (const part of PARTS) {
      const b = part.getBoundingClientRect();
      const far = Math.hypot(Math.max(b.left - e.clientX, 0, e.clientX - b.right), Math.max(b.top - e.clientY, 0, e.clientY - b.bottom));
      if (b.width && (far < NEAR || e.pointerType === "touch")) wake(part, e.pointerType === "touch" ? 5000 : 2500);
    }
  }
  // a new reading has to be read
  const reading = document.getElementById("reading");
  new MutationObserver(() => {
    if (world.open && reading.textContent) wake(document.getElementById("panel-you"), 45000);
  }).observe(reading, { childList: true, characterData: true, subtree: true });
  let handsAt = -1e9;
  function handsUp() {
    const now = performance.now();
    if (now - handsAt > 10000) wake(document.getElementById("panel-control"), 7000);
    handsAt = now;
  }

  function leaveWorld() {
    if (!world.open) return;
    showWorld(false);
    last = performance.now();
    requestAnimationFrame(frame); // the pixels wake up again
    window.Hands.stop();
    window.Person.forget();
    window.Hud.clear();
    if (camera.stream && camera.video) {
      if (detector.calibrating) camera.state = "calibrating";
      if (model.state === "ready") model.seg.detectStart(camera.video, gotResults);
    }
    messageUntil = 0;
    refreshStatus();
  }

  // the frame counter now counts the pictures that arrive from TouchDesigner
  function countGeometry(now) {
    if (world.open) countFps(now);
  }
  let hudAt = 0;
  function hudFrame(now) {
    if (!world.open) return;
    if (!world.picture) countFps(now);
    if (now - hudAt > 31) {
      hudAt = now; // the display needs only 30 pictures per second. the rest of the power is for the geometry
      window.Hud.frame(now, window.GeometryLive.meter());
    }
    requestAnimationFrame(hudFrame);
  }

  // the button opens the intro, and the intro opens the geometry
  const intro = document.getElementById("intro");
  const rings = { right: document.getElementById("hand-right"), left: document.getElementById("hand-left") };

  function showIntro(open) {
    intro.hidden = !open;
    startBtn.hidden = open;
    resetBtn.hidden = !open;
    stage.classList.toggle("is-intro", open);
    if (open && !touchScreen) document.getElementById("p-name").focus(); // on a phone the keyboard would cover the form
    if (open) showOnPhone(intro);
  }

  startBtn.addEventListener("click", () => {
    showIntro(true);
    if (camera.stream) window.Hands.prepare(); // loads while the visitor is typing
  });
  document.getElementById("p-skip").addEventListener("click", () => enter(null));
  intro.addEventListener("submit", (e) => {
    e.preventDefault();
    let person;
    try {
      person = window.Person.readPerson();
    } catch (error) {
      return window.Person.note(error.message, true);
    }
    enter(person);
  });

  // the rings follow the hands over the whole window
  function showHands(at) {
    if (at.right || at.left) handsUp();
    for (const side of ["right", "left"]) {
      const p = at[side];
      rings[side].hidden = !p;
      if (p) rings[side].style.transform = `translate(${p[0] * screenbox.clientWidth}px, ${p[1] * screenbox.clientHeight}px)`;
    }
  }

  // on a phone the page scrolls to what is new: the screen, or the form under it
  function showOnPhone(el) {
    if (stacked.matches) el.scrollIntoView({ block: "start", behavior: "smooth" });
    else if (touchScreen) stage.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function enter(person) {
    showIntro(false);
    window.dispatchEvent(new CustomEvent("exhibition:start", { detail: { camera: camera.state } }));
    // the body model and the pixels rest during the visit. the camera only follows the hands now
    restModel();
    window.Hud.open(!!camera.stream);
    showWorld(true);
    showOnPhone(screenbox);
    setStatus("YOUR MANTRA: LIVE", true);
    const yours = window.GeometryLive.open(geoView, person, {
      picture() {
        showPicture(true, "");
        setStatus("YOUR GEOMETRY: LIVE", true);
      },
      loading(x) {
        const words = x < 1 ? "LOADING YOUR GEOMETRY " + Math.floor(x * 20) * 5 + "%" : "YOUR GEOMETRY: LIVE";
        if (statusEl.textContent !== words) setStatus(words, true);
      },
      drawn(now) {
        countGeometry(now);
        window.Capture.frame(geoView); // the capture asks for a copy of the picture just drawn (capture.js)
      },
      none(why) {
        showPicture(false, why === "moved" ? "Open In Another Window" : "Need TD Engine Running");
        setStatus("YOUR MANTRA: LIVE", true);
      },
      mic(words) {
        micBtn.lastElementChild.textContent = "breath mic: " + words;
      },
      yours: (m) => person && window.Hud.visitor(person, m),
    });
    if (person) {
      window.Hud.visitor(person, yours);
      window.Person.read(person, yours);
    }
    window.Hands.start(() => camera.video, window.GeometryLive.send, showHands);
    requestAnimationFrame(hudFrame);
  }
  window.Hands.listen(stage, screenbox);

  window.GeometryLive.follow(window.Hud.live, window.Hud.sing, window.Hud.breath);

  // reset: from everywhere back to the main menu, ready for the next visitor.
  // closing the connection also tells TouchDesigner to go back to its own settings
  function reset() {
    if (world.open) leaveWorld();
    else {
      window.Person.forget();
      window.Hud.clear();
    }
    window.GeometryLive.close();
    showIntro(false);
    startBtn.focus({ preventScroll: true });
    startBtn.blur();
    showOnPhone(screenbox);
  }
  resetBtn.addEventListener("click", reset);

  soundBtn.addEventListener("click", () => {
    world.sound = !world.sound;
    window.GeometryLive.setSound(world.sound);
    soundBtn.lastElementChild.textContent = world.sound ? "sound: on" : "sound: off";
  });

  micBtn.addEventListener("click", () => window.GeometryLive.nextMic());

  // the screen capture (capture.js): a flash and a card of your sky, your chart and your geometry
  captureBtn.addEventListener("click", () => {
    window.Capture.take();
    if (stacked.matches) showOnPhone(screenbox); // the card opens on the screen, above the button
  });

  camBtn.addEventListener("click", () => {
    if (camera.stream) stopCamera(true);
    else startCamera(false);
  });

  fullBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.requestFullscreen) stage.requestFullscreen();
  });

  // some phones (iPhone) can not show a part of a page full screen
  if (!stage.requestFullscreen) fullBtn.hidden = true;

  learnBtn.addEventListener("click", learnRoom);
  function learnRoom() {
    detector.reset();
    if (camera.stream) camera.state = "calibrating";
    refreshStatus();
  }

  // the keys: R reset, S sound, M microphone for the breath, P capture, C camera, F full screen, L learn the empty room again (when the light changed).
  // while somebody is typing, only Escape works: it is the reset of the form
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === "Escape" && window.Capture.isOpen()) return window.Capture.close();
    if (e.key === "Escape" && !intro.hidden) return reset();
    if (e.target.closest && e.target.closest("input, select")) return;
    // the place of the key counts, so it also works with a Persian keyboard
    if (e.code === "KeyR") reset();
    else if (e.code === "KeyS" && world.open) soundBtn.click();
    else if (e.code === "KeyM" && world.open) micBtn.click();
    else if (e.code === "KeyP" && world.open) captureBtn.click();
    else if (e.code === "KeyC") camBtn.click();
    else if (e.code === "KeyF") fullBtn.click();
    else if (e.code === "KeyL" && !world.open) learnRoom();
  });

  // the camera is switched off when the tab is hidden, and back on when it returns
  let wasOn = false;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      wasOn = !!camera.stream;
      if (wasOn) stopCamera(false);
    } else if (wasOn) {
      wasOn = false;
      startCamera(true);
    }
  });
  window.addEventListener("pagehide", () => stopCamera(false));

  let resizeTimer = 0;
  // the pixel grid follows the shape of the screen, which changes with the window and, on a
  // phone, when the introduction or the geometry opens and closes
  function fitGrid() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const w = screenbox.clientWidth;
      const h = screenbox.clientHeight;
      if (w && h && Math.max(12, Math.round((COLS * h) / w)) !== rows) buildGrid();
    }, 200);
  }
  window.addEventListener("resize", fitGrid);
  if (window.ResizeObserver) new ResizeObserver(fitGrid).observe(screenbox);

  buildGrid();
  refreshStatus();
  startCamera(false);
  requestAnimationFrame(frame);
})();
