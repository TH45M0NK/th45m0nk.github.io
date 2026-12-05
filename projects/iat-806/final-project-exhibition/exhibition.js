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
  const COLS = 96; // pixels across. the rows follow the shape of the window
  const CELL = 8; // size of one pixel on the canvas (the canvas is scaled to the window)
  const DETECT_FPS = 15; // how often we look at the camera
  const CALIBRATE_FRAMES = 20; // frames used to learn the empty room
  const THRESHOLD = 70; // how different a pixel must be from the empty room (0 to 765)
  const START_GLOW = 0.25; // a new body starts at 25% of the site colors...
  const MAX_GLOW = 0.9; // the strongest glow: bright yellow (orange and white are only for sparks)
  const DWELL_SECONDS = 6; // ...and glows up to full strength after this long standing still
  const FADE_SECONDS = 1.2; // how fast the glow fades after you leave
  const BRUSH = 4; // the mouse brush size in pixels (when there is no camera)

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = document.getElementById("stage");
  const canvas = document.getElementById("screen");
  const ctx = canvas.getContext("2d", { alpha: false });
  const statusEl = document.getElementById("status");
  const startBtn = document.getElementById("start");
  const camBtn = document.getElementById("camera-toggle");
  const fullBtn = document.getElementById("fullscreen");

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
  const css = (c) => "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";

  const BASE = [16, 16, 16]; // #101010
  const BLACK = [0, 0, 0]; // #000000
  const ACCENT = readColor("--accent", [240, 219, 25]);
  const HOVER = readColor("--hover", [255, 170, 0]);
  const INK = readColor("--ink", [253, 253, 251]);

  // the heat ramp, like a thermal camera: dark, then 25% yellow, then more yellow, orange, white.
  // 0.25 on the ramp is exactly 25% of the site's yellow over the dark background.
  const STOPS = [
    [0.0, BASE],
    [0.25, mix(BASE, ACCENT, 0.25)],
    [0.6, mix(BASE, ACCENT, 0.6)],
    [0.85, ACCENT],
    [0.95, HOVER],
    [1.0, INK],
  ];
  const LUT_SIZE = 64;
  const LUT = [];
  for (let i = 0; i < LUT_SIZE; i++) {
    const h = i / (LUT_SIZE - 1);
    let k = 1;
    while (k < STOPS.length - 1 && STOPS[k][0] < h) k++;
    const [h0, c0] = STOPS[k - 1];
    const [h1, c1] = STOPS[k];
    LUT.push({ fill: css(mix(c0, c1, (h - h0) / (h1 - h0))), dot: css(mix(mix(c0, c1, (h - h0) / (h1 - h0)), INK, 0.18)) });
  }

  // ---------------------------------------------------------------
  // the grid. it is rebuilt when the window changes shape
  // ---------------------------------------------------------------
  let rows = 54;
  let presence = new Float32Array(COLS * rows); // 0..1, smoothed "somebody is here"
  let heat = new Float32Array(COLS * rows); // 0..1, what we draw
  let dwell = new Float32Array(COLS * rows); // 0..1, how long somebody stayed here

  function buildGrid() {
    const w = stage.clientWidth || 960;
    const h = stage.clientHeight || 540;
    rows = Math.max(12, Math.round((COLS * h) / w));
    presence = new Float32Array(COLS * rows);
    heat = new Float32Array(COLS * rows);
    dwell = new Float32Array(COLS * rows);
    canvas.width = COLS * CELL;
    canvas.height = rows * CELL;
    detector.reset();
  }

  // ---------------------------------------------------------------
  // 3. the camera and the detector
  // ---------------------------------------------------------------
  // The detector learns what the empty room looks like, then marks every pixel that is different.
  // It is the "foreground" idea from the bodygame, without a model to download.
  const detector = {
    bg: null, // the empty room, 3 numbers per pixel
    frames: 0,
    prev: null, // last foreground mask, used to ignore the body when we measure the light
    reset() {
      this.bg = new Float32Array(COLS * rows * 3);
      this.frames = 0;
      this.prev = new Uint8Array(COLS * rows);
    },
    get calibrating() {
      return this.frames < CALIBRATE_FRAMES;
    },
    // data: RGBA of the small grid. gives back a 0/1 mask (or null while it is still learning)
    process(data) {
      const n = COLS * rows;
      const bg = this.bg;
      if (this.calibrating) {
        // average the first frames together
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
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < COLS; x++) {
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              const yy = y + dy;
              if (xx >= 0 && xx < COLS && yy >= 0 && yy < rows) count += raw[yy * COLS + xx];
            }
          }
          mask[y * COLS + x] = count >= 5 ? 1 : 0;
        }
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
        return ["CAMERA: LIVE - STEP IN", true];
      case "denied":
        return ["CAMERA: BLOCKED - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
      case "unavailable":
        return ["NO CAMERA FOUND - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
      default:
        return ["CAMERA: OFF - MOVE THE MOUSE OR TOUCH THE SCREEN", false];
    }
  }
  function refreshStatus() {
    const [words, live] = describeCamera();
    setStatus(words, live);
    camBtn.textContent = camera.stream ? "[ camera: on ]" : "[ camera: off ]";
  }

  async function startCamera() {
    if (camera.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camera.state = "unavailable";
      return refreshStatus();
    }
    camera.state = "starting";
    refreshStatus();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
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
      detector.reset();
      camera.state = "calibrating";
    } catch (error) {
      stopCamera(false);
      const name = error && error.name;
      camera.state = name === "NotFoundError" || name === "OverconstrainedError" ? "unavailable" : "denied";
    }
    refreshStatus();
  }

  function stopCamera(userChoice) {
    if (camera.stream) camera.stream.getTracks().forEach((t) => t.stop());
    if (camera.video) camera.video.remove();
    camera.stream = null;
    camera.video = null;
    if (userChoice) camera.state = "off";
    refreshStatus();
  }

  // look at the camera and turn it into a small grid of numbers
  function detect(now) {
    if (!camera.stream || !camera.video || camera.video.readyState < 2) return;
    if (now - camera.lastDetect < 1000 / DETECT_FPS) return;
    camera.lastDetect = now;

    const v = camera.video;
    const s = camera.sampler;
    if (s.width !== COLS || s.height !== rows) {
      s.width = COLS;
      s.height = rows;
      camera.sctx = s.getContext("2d", { willReadFrequently: true });
    }
    // cut the camera picture to the shape of the window (like object-fit: cover) and flip it like a mirror
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    if (!vw || !vh) return;
    const want = COLS / rows;
    let sw = vw;
    let sh = vw / want;
    if (sh > vh) {
      sh = vh;
      sw = vh * want;
    }
    const sx = (vw - sw) / 2;
    const sy = (vh - sh) / 2;
    camera.sctx.save();
    camera.sctx.scale(-1, 1);
    camera.sctx.drawImage(v, sx, sy, sw, sh, -COLS, 0, COLS, rows);
    camera.sctx.restore();
    const data = camera.sctx.getImageData(0, 0, COLS, rows).data;

    const mask = detector.process(data);
    if (camera.state === "calibrating" && !detector.calibrating) {
      camera.state = "live";
      refreshStatus();
    }
    if (mask) {
      for (let i = 0; i < mask.length; i++) presence[i] += ((mask[i] ? 1 : 0) - presence[i]) * 0.6;
    }
  }

  // no camera? the mouse or a finger lights pixels instead
  const pointer = { x: -1, y: -1, down: false, inside: false };
  function pointerCell(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * COLS;
    pointer.y = ((e.clientY - r.top) / r.height) * rows;
  }
  stage.addEventListener("pointermove", (e) => {
    pointer.inside = true;
    pointerCell(e);
  });
  stage.addEventListener("pointerdown", (e) => {
    pointer.down = true;
    pointerCell(e);
  });
  window.addEventListener("pointerup", () => (pointer.down = false));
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
  function updateHeat(dt) {
    const grow = dt / DWELL_SECONDS;
    const fade = dt / FADE_SECONDS;
    for (let i = 0; i < heat.length; i++) {
      const p = presence[i];
      if (p > 0.5) {
        dwell[i] = Math.min(1, dwell[i] + grow);
        const target = START_GLOW + (MAX_GLOW - START_GLOW) * dwell[i];
        // the glow rises quickly to the target, with a little thermal shimmer
        heat[i] += (target - heat[i]) * Math.min(1, dt * 12);
        if (!reduceMotion) heat[i] = Math.min(1, Math.max(0, heat[i] + (Math.random() - 0.5) * 0.04));
      } else {
        dwell[i] = Math.max(0, dwell[i] - grow * 2);
        heat[i] = Math.max(0, heat[i] - fade);
      }
      // the numbers from the camera fall back to zero when nobody is there
      if (!camera.stream) presence[i] *= 0.9;
    }
  }

  // ---------------------------------------------------------------
  // 5. drawing the screen
  // ---------------------------------------------------------------
  const ROW_A = css(BASE); // #101010
  const ROW_B = css(BLACK); // #000000
  const DOT_BASE = "rgb(34,34,34)";
  let bandRow = 0; // the VHS tracking band that rolls down the screen
  let glitchUntil = 0;
  let nextGlitch = 4000;

  function draw(now) {
    // the VHS band and the glitch
    if (!reduceMotion) {
      bandRow = (bandRow + 0.12) % (rows + 6);
      if (now > nextGlitch) {
        glitchUntil = now + 140;
        nextGlitch = now + 5000 + Math.random() * 6000;
      }
    }
    const glitching = now < glitchUntil;
    const glitchRow = Math.floor(Math.random() * rows);

    for (let y = 0; y < rows; y++) {
      // alternate dark rows: #101010 and #000000
      const rowFill = y % 2 === 0 ? ROW_A : ROW_B;
      const inBand = !reduceMotion && Math.abs(y - bandRow) < 1.5;
      const shift = inBand || (glitching && Math.abs(y - glitchRow) < 2) ? (Math.random() < 0.5 ? 1 : -1) : 0;
      for (let x = 0; x < COLS; x++) {
        const sx = Math.min(COLS - 1, Math.max(0, x + shift));
        const hv = heat[y * COLS + sx];
        const px = x * CELL;
        const py = y * CELL;
        if (hv < 0.02) {
          ctx.fillStyle = inBand ? "rgb(26,26,26)" : rowFill;
          ctx.fillRect(px, py, CELL, CELL);
          // the small CRT dots
          ctx.fillStyle = DOT_BASE;
          ctx.fillRect(px + 3, py + 3, 2, 2);
        } else {
          const e = LUT[Math.min(LUT_SIZE - 1, Math.floor(hv * (LUT_SIZE - 1)))];
          ctx.fillStyle = e.fill;
          ctx.fillRect(px, py, CELL, CELL);
          ctx.fillStyle = e.dot;
          ctx.fillRect(px + 3, py + 3, 2, 2);
          // a dark gap on the right and bottom edge makes each pixel look like a lamp
          ctx.fillStyle = "#000";
          ctx.fillRect(px + CELL - 1, py, 1, CELL);
          ctx.fillRect(px, py + CELL - 1, CELL, 1);
        }
      }
    }
    // analog noise: a few random pixels flicker brighter
    if (!reduceMotion) {
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      for (let i = 0; i < 40; i++) {
        ctx.fillRect(Math.floor(Math.random() * COLS) * CELL, Math.floor(Math.random() * rows) * CELL, CELL, CELL);
      }
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    detect(now);
    paintPointer();
    updateHeat(dt);
    draw(now);
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------
  // 6. the buttons
  // ---------------------------------------------------------------
  startBtn.addEventListener("click", () => {
    // the first stage of the exhibition is this screen. the geometry world comes next, so for now the
    // button flashes and tells the page (and anything listening) that somebody pressed start.
    startBtn.classList.add("is-pressed");
    startBtn.disabled = true;
    window.dispatchEvent(new CustomEvent("exhibition:start", { detail: { camera: camera.state } }));
    setStatus("LOADING YOUR GEOMETRY...", true);
    setTimeout(() => {
      startBtn.classList.remove("is-pressed");
      startBtn.disabled = false;
      setStatus("THE GEOMETRY WORLD IS NOT CONNECTED YET", false);
      setTimeout(refreshStatus, 3000);
    }, 900);
  });

  camBtn.addEventListener("click", () => {
    if (camera.stream) stopCamera(true);
    else startCamera();
  });

  fullBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.requestFullscreen) stage.requestFullscreen();
  });

  // press R to learn the empty room again (for example when the light changed)
  window.addEventListener("keydown", (e) => {
    if (e.key === "r" || e.key === "R") {
      detector.reset();
      if (camera.stream) camera.state = "calibrating";
      refreshStatus();
    }
  });

  // the camera is switched off when the tab is hidden, and back on when it returns
  let wasOn = false;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      wasOn = !!camera.stream;
      if (wasOn) stopCamera(false);
    } else if (wasOn) {
      wasOn = false;
      startCamera();
    }
  });
  window.addEventListener("pagehide", () => stopCamera(false));

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      buildGrid();
      if (camera.stream) camera.state = "calibrating";
      refreshStatus();
    }, 200);
  });

  buildGrid();
  refreshStatus();
  startCamera();
  requestAnimationFrame(frame);
})();
