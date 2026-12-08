// hands.js
// turns hand movements into three numbers for TouchDesigner:
//   right  how fast the right hand draws circles (degrees per second, + = clockwise): turns the main geometry
//   left   the same for the left hand: turns the second geometry
//   gap    how far the hands are from each other: -1 = together (zoom out), 0 = relaxed, 1 = wide open (zoom in)
// without a camera the mouse or a finger works too: draw circles on the right or left half, and use the wheel to zoom.

window.Hands = (() => {
  const LOOK_MS = 40; // look at the camera 25 times per second
  const MEMORY_MS = 900; // a circle is recognised from the last 0.9 seconds
  const TOGETHER = 1.6; // distances between the palms, counted in palm lengths
  const RELAXED = [3.5, 5]; // between these two nothing zooms
  const WIDE = 7.5;
  const HOLD_MS = 10000; // hands that touch each other look like one hand. then they count as together, at most this long

  const here = document.currentScript.src;
  let worker = null;
  let ready = false;
  let busy = false;
  let timer = 0;
  let source = () => null; // gives the camera video, or null
  let tell = () => {};
  let show = () => {};
  const trail = { right: [], left: [] };
  const pair = { gap: null, t: -1e9 }; // the last time both hands were seen
  const mouse = { side: null, gap: null, gapAt: 0 };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // the area that a path covers around its own middle, divided by its size, is the speed of the circle.
  // waving back and forth covers no area, so it does not turn anything
  function circling(points, now, small) {
    while (points.length && now - points[0].t > MEMORY_MS) points.shift();
    if (points.length < 6 || now - points[0].t < MEMORY_MS * 0.4) return 0;
    let mx = 0;
    let my = 0;
    for (const p of points) {
      mx += p.x / points.length;
      my += p.y / points.length;
    }
    let area = 0;
    let size = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      area += (a.x - mx) * (b.y - my) - (a.y - my) * (b.x - mx);
      size += ((b.x - mx) ** 2 + (b.y - my) ** 2) * (b.t - a.t);
    }
    const radius = Math.sqrt(size / (now - points[0].t || 1));
    const sure = clamp((radius - small) / small, 0, 1); // a trembling hand is not a circle
    return size > 0 ? ((area / size) * 1000 * 180 * sure) / Math.PI : 0;
  }

  function gapOf(a, b, palm) {
    const d = Math.hypot(a.x - b.x, a.y - b.y) / palm;
    if (d < RELAXED[0]) return -clamp((RELAXED[0] - d) / (RELAXED[0] - TOGETHER), 0, 1);
    return clamp((d - RELAXED[1]) / (WIDE - RELAXED[1]), 0, 1);
  }

  function found(m) {
    // mirrored, like the visitor sees themselves. x and y are counted in picture heights
    const seen = {};
    let palm = 0;
    for (const h of m.hands) {
      const x = (1 - (h.wrist[0] + h.palm[0]) / 2) * m.aspect;
      const y = (h.wrist[1] + h.palm[1]) / 2;
      const size = Math.hypot((h.wrist[0] - h.palm[0]) * m.aspect, h.wrist[1] - h.palm[1]);
      const hand = { x, y, size, sure: h.sure, t: m.time };
      const side = h.side === "Right" ? "right" : "left";
      if (!seen[side]) seen[side] = hand;
      else {
        // two hands with the same name: the one further right in the mirror is the right hand
        const [l, r] = [seen[side], hand].sort((p, q) => p.x - q.x);
        seen.left = l;
        seen.right = r;
      }
      palm = Math.max(palm, size);
    }
    const out = { right: 0, left: 0, gap: null };
    for (const side of ["right", "left"]) {
      const path = trail[side];
      const h = seen[side];
      if (h) {
        const before = path[path.length - 1];
        if (before && Math.hypot(h.x - before.x, h.y - before.y) > 0.35) path.length = 0; // jumped: another hand
        path.push(h);
      }
      out[side] = circling(path, m.time, Math.max(0.02, 0.22 * (palm || 0.15)));
    }
    if (seen.right && seen.left && palm > 0) {
      out.gap = pair.gap = gapOf(seen.right, seen.left, palm);
      pair.t = m.time;
    } else if (pair.gap < -0.35 && m.time - pair.t < HOLD_MS && (seen.right || seen.left || m.time - pair.t < 1500)) out.gap = -1;
    show({ right: seen.right && [seen.right.x / m.aspect, seen.right.y], left: seen.left && [seen.left.x / m.aspect, seen.left.y] });
    send(out, m.time);
  }

  function send(out, now) {
    if (mouse.side) out[mouse.side] = circling(trail[mouse.side], now, 0.02);
    if (out.gap === null && now - mouse.gapAt < 4000) out.gap = mouse.gap;
    tell({ type: "hands", right: Math.round(out.right), left: Math.round(out.left), gap: out.gap === null ? null : +out.gap.toFixed(3) });
  }

  async function look() {
    const video = source();
    const now = performance.now();
    if (!video || !ready || video.readyState < 2) {
      if (mouse.side || now - mouse.gapAt < 4000) send({ right: 0, left: 0, gap: null }, now);
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const picture = await createImageBitmap(video);
      worker.postMessage({ picture, time: now }, [picture]);
    } catch (error) {
      busy = false; // the camera stopped in this moment
    }
  }

  // load the hand finder early, while the visitor fills in the form
  function prepare() {
    if (worker) return;
    worker = new Worker(new URL("hands-worker.js?v=8", here));
    worker.onmessage = (e) => {
      if (e.data.type === "ready") ready = true;
      else if (e.data.type === "hands") {
        busy = false;
        if (timer) found(e.data);
      } else stopWorker();
    };
    worker.onerror = stopWorker;
  }
  function stopWorker() {
    if (worker) worker.terminate();
    worker = null;
    ready = busy = false;
  }

  function start(getVideo, onNumbers, onShow) {
    prepare();
    source = getVideo;
    tell = onNumbers;
    show = onShow;
    trail.right.length = trail.left.length = 0;
    pair.gap = null;
    clearInterval(timer);
    timer = setInterval(look, LOOK_MS);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    mouse.side = null;
    mouse.gapAt = -1e9;
    show({});
  }

  // the mouse or a finger on the geometry
  function listen(el) {
    const point = (e) => {
      const box = el.getBoundingClientRect();
      return { x: (e.clientX - box.left) / box.height, y: (e.clientY - box.top) / box.height, t: performance.now() };
    };
    el.addEventListener("pointerdown", (e) => {
      if (!timer || e.target.closest("button")) return;
      const box = el.getBoundingClientRect();
      mouse.side = e.clientX - box.left > box.width / 2 ? "right" : "left";
      trail[mouse.side].length = 0;
      trail[mouse.side].push(point(e));
    });
    el.addEventListener("pointermove", (e) => mouse.side && trail[mouse.side].push(point(e)));
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(end, () => (mouse.side = null));
    el.addEventListener(
      "wheel",
      (e) => {
        if (!timer) return;
        e.preventDefault();
        const now = performance.now();
        mouse.gap = clamp((now - mouse.gapAt < 4000 ? mouse.gap : 0) - Math.sign(e.deltaY) * 0.2, -1, 1);
        mouse.gapAt = now;
      },
      { passive: false }
    );
  }

  return { prepare, start, stop, listen, ready: () => ready };
})();
