// hands-worker.js
// finds the hands in the camera picture (MediaPipe Hand Landmarker by Google). it runs beside the page in its own
// thread, so the geometry stays smooth. the pictures stay on this computer and are thrown away at once.
const BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

let finder = null;

async function start() {
  const { FilesetResolver, HandLandmarker } = await import(BASE + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(BASE + "/wasm");
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    finder = await HandLandmarker.createFromOptions(files, options("GPU"));
  } catch (error) {
    finder = await HandLandmarker.createFromOptions(files, options("CPU"));
  }
  postMessage({ type: "ready" });
}

onmessage = (e) => {
  const { picture, time } = e.data;
  try {
    const found = finder.detectForVideo(picture, time);
    const names = found.handedness || found.handednesses || [];
    // we only need the wrist (0) and the start of the middle finger (9): the palm
    const hands = found.landmarks.map((p, i) => ({ side: names[i][0].categoryName, sure: names[i][0].score, wrist: [p[0].x, p[0].y], palm: [p[9].x, p[9].y] }));
    postMessage({ type: "hands", time, hands, aspect: picture.width / picture.height });
  } catch (error) {
    postMessage({ type: "hands", time, hands: [], aspect: 4 / 3, error: String(error) });
  } finally {
    picture.close();
  }
};

start().catch((error) => postMessage({ type: "failed", why: String(error) }));
