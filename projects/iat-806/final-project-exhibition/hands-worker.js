// hands-worker.js
// looks at the camera picture: where are the hands, and how do the shoulders move with the breath?
// (MediaPipe Hand Landmarker and Pose Landmarker by Google). it runs beside the page in its own thread, so the geometry
// stays smooth. the pictures stay on this computer and are thrown away at once.
const BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const MODELS = "https://storage.googleapis.com/mediapipe-models/";
const HANDS = MODELS + "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const POSE = MODELS + "pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

let hands = null;
let pose = null;

// the graphics card is the best place for the hands. but the small graphics chip inside a processor already draws the page,
// and the hands would take 10 to 15 pictures per second from the geometry. there, a free processor core does it
function strongCard() {
  const gl = new OffscreenCanvas(8, 8).getContext("webgl2");
  const more = gl && gl.getExtension("WEBGL_debug_renderer_info");
  const name = more ? gl.getParameter(more.UNMASKED_RENDERER_WEBGL) : "";
  if (gl) gl.getExtension("WEBGL_lose_context").loseContext();
  return /nvidia|geforce|radeon (rx|pro)|arc.*a\d{3}|apple/i.test(name);
}

async function start() {
  const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import(BASE + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(BASE + "/wasm");
  const best = strongCard() ? "GPU" : "CPU";
  const make = async (kind, model, more) => {
    const options = (delegate) => ({ baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO", ...more });
    try {
      return await kind.createFromOptions(files, options(best));
    } catch (error) {
      return kind.createFromOptions(files, options(best === "GPU" ? "CPU" : "GPU"));
    }
  };
  hands = await make(HandLandmarker, HANDS, { numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  postMessage({ type: "ready" });
  // the hands work without it, so it comes second
  pose = await make(PoseLandmarker, POSE, { numPoses: 1 }).catch(() => null);
}

// ---------------------------------------------------------------
// the shoulders
// ---------------------------------------------------------------
// the pose model only says where the shoulders are. it is not exact enough for breathing (a few millimetres). so we
// compare a small grey picture of the shoulders with an earlier one, and calculate how far it moved, much finer than
// one pixel. this small sum runs on the processor: sending it to the graphics card and back would take longer
const POSE_MS = 1000;
const CHEST_MS = 60;
const W = 112;
const H = 72;
const small = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
let box = null; // where the shoulders are: x, y, w, h in pixels, and the width of the shoulders
let ref = null; // the earlier picture
let refAt = 0;
let base = 0; // how high the shoulders were in that picture
let before = null;
let lastUp = 0;
let posedAt = -1e9;
let chestAt = -1e9;

function findShoulders(picture, time) {
  const p = pose.detectForVideo(picture, time).landmarks[0];
  if (!p || p[11].visibility < 0.6 || p[12].visibility < 0.6) {
    box = null;
    return;
  }
  const px = (q) => [q.x * picture.width, q.y * picture.height];
  const [a, b] = [px(p[11]), px(p[12])];
  const wide = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (wide < 40) {
    box = null;
    return;
  }
  const next = { x: (a[0] + b[0]) / 2 - wide * 0.7, y: (a[1] + b[1]) / 2 - wide * 0.3, w: wide * 1.4, h: wide * 0.9, wide };
  // the window stays where it is until the visitor really moves away. otherwise it would shake more than the breath
  if (box && Math.hypot(next.x - box.x, next.y - box.y) < wide * 0.12 && Math.abs(wide / box.wide - 1) < 0.15) return;
  box = next;
  ref = before = null;
}

function grey(picture) {
  small.drawImage(picture, box.x, box.y, box.w, box.h, 0, 0, W, H);
  const d = small.getImageData(0, 0, W, H).data;
  const g = new Float32Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.6 * d[i * 4 + 1] + 0.1 * d[i * 4 + 2];
  // a soft picture has slopes that are easy to follow
  const s = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      s[i] = (4 * g[i] + 2 * (g[i - 1] + g[i + 1] + g[i - W] + g[i + W]) + g[i - W - 1] + g[i - W + 1] + g[i + W - 1] + g[i + W + 1]) / 16;
    }
  return s;
}

// how far b is moved against a, in pixels of the small picture (the method of Lucas and Kanade)
function moved(a, b) {
  let dx = 0;
  let dy = 0;
  for (let round = 0; round < 4; round++) {
    let xx = 1e-3;
    let yy = 1e-3;
    let xy = 0;
    let xt = 0;
    let yt = 0;
    const fx = Math.floor(dx);
    const fy = Math.floor(dy);
    const ux = dx - fx;
    const uy = dy - fy;
    for (let y = 8; y < H - 8; y++)
      for (let x = 8; x < W - 8; x++) {
        const i = y * W + x;
        const j = (y + fy) * W + x + fx;
        const v = (b[j] * (1 - ux) + b[j + 1] * ux) * (1 - uy) + (b[j + W] * (1 - ux) + b[j + W + 1] * ux) * uy;
        const gx = (a[i + 1] - a[i - 1]) / 2;
        const gy = (a[i + W] - a[i - W]) / 2;
        const t = v - a[i];
        const w = 1 / (1 + (t * t) / 100); // places where something else happens count less
        xx += w * gx * gx;
        yy += w * gy * gy;
        xy += w * gx * gy;
        xt += w * gx * t;
        yt += w * gy * t;
      }
    const det = xx * yy - xy * xy;
    if (det < 1) return null;
    const sx = -(yy * xt - xy * yt) / det;
    const sy = -(xx * yt - xy * xt) / det;
    dx += sx;
    dy += sy;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) return null; // too far: the visitor moved
    if (Math.hypot(sx, sy) < 0.005) break;
  }
  return [dx, dy];
}

function chest(picture, time) {
  const now = grey(picture);
  const seconds = (time - chestAt) / 1000;
  const unit = (box.w / W) / box.wide; // one small pixel in shoulder widths
  let speed = 0;
  if (before) {
    const d = moved(before, now);
    speed = d ? (Math.hypot(d[0], d[1]) * unit) / seconds : 1;
  }
  before = now;
  const d = ref && moved(ref, now);
  const up = d ? base - d[1] * unit : lastUp; // the picture counts downward
  if (!d || time - refAt > 15000 || Math.abs(d[1]) > 3) {
    base = up; // compare with this picture from now on, without a jump
    ref = now;
    refAt = time;
  }
  lastUp = up;
  return { up, speed };
}

onmessage = (e) => {
  const { picture, time } = e.data;
  const answer = { type: "seen", time, looked: e.data.hands, hands: [], aspect: picture.width / picture.height, body: null };
  try {
    if (e.data.hands) {
      const found = hands.detectForVideo(picture, time);
      const names = found.handedness || found.handednesses || [];
      const a = answer.aspect;
      answer.hands = found.landmarks.map((p, i) => {
        // the wrist and the four knuckles: the middle of five points shakes less than one point, and the fingers may move freely
        const ring = [0, 5, 9, 13, 17];
        const far = (m, n) => Math.hypot((p[m].x - p[n].x) * a, p[m].y - p[n].y);
        return {
          side: names[i][0].categoryName, sure: names[i][0].score,
          x: ring.reduce((s, k) => s + p[k].x, 0) / 5, y: ring.reduce((s, k) => s + p[k].y, 0) / 5,
          size: Math.max(far(0, 9), far(5, 17) * 1.5), // the length of the palm, also when the hand is tilted
        };
      });
    }
    if (pose && e.data.breath && time - posedAt > POSE_MS) {
      posedAt = time;
      findShoulders(picture, time);
    }
    if (box && e.data.breath && time - chestAt > CHEST_MS) {
      answer.body = chest(picture, time);
      chestAt = time;
    }
  } catch (error) {
    answer.error = String(error);
  } finally {
    picture.close();
  }
  postMessage(answer);
};

start().catch((error) => postMessage({ type: "failed", why: String(error) }));
