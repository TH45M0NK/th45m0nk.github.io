// hands.js
// turns hand movements into three numbers for TouchDesigner:
//   right  how fast the right hand draws circles (degrees per second, + = clockwise): turns the main geometry
//   left   the same for the left hand: turns the second geometry
//   gap    how far the hands are from each other: -1 = together (zoom out), 0 = relaxed, 1 = wide open (zoom in)
// without a camera the mouse or a finger works too: draw circles on the right or left half, and use the wheel to zoom.

window.Hands = (() => {
  const LOOK_MS = 30; // look at the camera up to 33 times per second, but never twice at the same picture
  const MEMORY_MS = 900; // a circle is recognised from the last 0.9 seconds
  const TOGETHER = 1.6; // distances between the palms, counted in palm lengths
  const RELAXED = [3.5, 5]; // between these two nothing zooms
  const WIDE = 7.5;
  const HOLD_MS = 10000; // hands that touch each other look like one hand. then they count as together, at most this long

  const here = document.currentScript.src;
  let worker = null;
  let ready = false;
  let busy = false;
  let lastShown = 0;
  let timer = 0;
  let pace = LOOK_MS;
  // resting hands: the picture and the breath get the time, and we only check now and then if the hands move again
  const REST_AFTER = 3000;
  const REST_MS = 100;
  const REST_HANDS_MS = 200;
  let movedAt = 0;
  let sentAt = 0;
  let handsAt = 0;
  let chestAt = 0;
  let source = () => null; // gives the camera video, or null
  let tell = () => {};
  let show = () => {};
  const trail = { right: [], left: [] };
  const pair = { gap: null, t: -1e9 }; // the last time both hands were seen
  const steady = { right: null, left: null }; // the filtered position of each hand
  const mouse = { side: null, gap: null, gapAt: 0 };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // the 1 euro filter (Casiez, Roussel and Vogel, 2012): a resting hand is held very still, a fast hand is followed
  // without delay
  const REST_HZ = 1.6;
  const FAST = 5;
  function steadied(side, h) {
    const s = steady[side];
    const dt = s ? (h.t - s.t) / 1000 : 0;
    if (!s || dt <= 0 || dt > 0.4 || Math.hypot(h.x - s.x, h.y - s.y) > 0.35) return { ...(steady[side] = { ...h, vx: 0, vy: 0 }) };
    const part = (hz) => 1 - Math.exp(-2 * Math.PI * hz * dt);
    const v = part(1.5);
    s.vx += ((h.x - s.x) / dt - s.vx) * v;
    s.vy += ((h.y - s.y) / dt - s.vy) * v;
    const k = part(REST_HZ + FAST * Math.hypot(s.vx, s.vy));
    s.x += (h.x - s.x) * k;
    s.y += (h.y - s.y) * k;
    s.size += (h.size - s.size) * part(1);
    s.t = h.t;
    return { ...s };
  }

  // the area that a path covers around its own middle, divided by its size, is the speed of the circle.
  // waving back and forth covers no area, so it does not turn anything
  function circling(points, now, small) {
    while (points.length && now - points[0].t > MEMORY_MS) points.shift();
    if (points.length < 4 || now - points[0].t < MEMORY_MS * 0.4) return 0;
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

  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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
      const hand = { x: (1 - h.x) * m.aspect, y: h.y, size: h.size, sure: h.sure, t: m.time };
      const side = h.side === "Right" ? "right" : "left";
      if (!seen[side]) seen[side] = hand;
      else {
        // two hands with the same name: the one further right in the mirror is the right hand
        const [l, r] = [seen[side], hand].sort((p, q) => p.x - q.x);
        seen.left = l;
        seen.right = r;
      }
    }
    // the model sometimes changes its mind about left and right. a hand does not jump: the one that is near the last right
    // hand is the right hand
    if (seen.right && !seen.left) {
      const only = seen.right;
      if (steady.left && m.time - steady.left.t < 300 && near(only, steady.left) < 0.12 && !(steady.right && near(only, steady.right) < 0.2)) {
        seen.left = only;
        delete seen.right;
      }
    } else if (seen.left && !seen.right) {
      const only = seen.left;
      if (steady.right && m.time - steady.right.t < 300 && near(only, steady.right) < 0.12 && !(steady.left && near(only, steady.left) < 0.2)) {
        seen.right = only;
        delete seen.left;
      }
    }
    let speed = 0;
    for (const side of ["right", "left"]) {
      if (!seen[side]) continue;
      const known = steady[side] && m.time - steady[side].t < 400;
      if (!known) movedAt = m.time; // a hand came up
      seen[side] = steadied(side, seen[side]);
      speed = Math.max(speed, Math.hypot(seen[side].vx, seen[side].vy));
      palm = Math.max(palm, seen[side].size);
    }
    if (seen.right || seen.left) window.Breath.hand(speed);
    if (speed > 0.08) movedAt = m.time;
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
      if (now - sentAt < LOOK_MS) return;
      sentAt = now;
      if (mouse.side || now - mouse.gapAt < 4000) send({ right: 0, left: 0, gap: null }, now);
      return;
    }
    const shown = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality().totalVideoFrames : 0;
    const resting = now - movedAt > REST_AFTER;
    if (busy || (shown && shown === lastShown) || now - sentAt < (resting ? REST_MS : pace) - 5) return; // still working, no new picture, or too early
    const hands = !resting || now - handsAt > REST_HANDS_MS;
    sentAt = now;
    if (hands) handsAt = now;
    const breath = resting || now - chestAt > 300; // moving hands hide the breath, so it is measured less often
    if (breath) chestAt = now;
    lastShown = shown;
    busy = true;
    try {
      const picture = await createImageBitmap(video);
      worker.postMessage({ picture, time: now, hands, breath }, [picture]);
    } catch (error) {
      busy = false; // the camera stopped in this moment
    }
  }

  // load the hand finder early, while the visitor fills in the form
  function prepare() {
    if (worker) return;
    worker = new Worker(new URL("hands-worker.js?v=10", here));
    worker.onmessage = (e) => {
      if (e.data.type === "ready") ready = true;
      else if (e.data.type === "seen") {
        busy = false;
        if (!timer) return;
        if (e.data.body) window.Breath.body(e.data.body.up, e.data.body.speed);
        if (e.data.looked) found(e.data);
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
    steady.right = steady.left = null;
    pair.gap = null;
    clearInterval(timer);
    timer = setInterval(look, 10);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    mouse.side = null;
    mouse.gapAt = -1e9;
    show({});
  }

  // the mouse or a finger on the geometry
  // el hears the events, area is the screen they are measured on
  function listen(el, area = el) {
    const point = (e) => {
      const box = area.getBoundingClientRect();
      return { x: (e.clientX - box.left) / box.height, y: (e.clientY - box.top) / box.height, t: performance.now() };
    };
    el.addEventListener("pointerdown", (e) => {
      if (!timer || e.target.closest("button")) return;
      const box = area.getBoundingClientRect();
      if (e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) return; // on a phone: a finger beside or under the screen
      mouse.side = e.clientX - box.left > box.width / 2 ? "right" : "left";
      trail[mouse.side].length = 0;
      trail[mouse.side].push(point(e));
    });
    el.addEventListener("pointermove", (e) => mouse.side && trail[mouse.side].push(point(e)));
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(end, () => (mouse.side = null));
    el.addEventListener(
      "wheel",
      (e) => {
        if (!timer || e.clientY > area.getBoundingClientRect().bottom) return;
        e.preventDefault();
        const now = performance.now();
        mouse.gap = clamp((now - mouse.gapAt < 4000 ? mouse.gap : 0) - Math.sign(e.deltaY) * 0.2, -1, 1);
        mouse.gapAt = now;
      },
      { passive: false }
    );
  }

  // the picture comes first: when it gets close to 45 frames per second, the camera is looked at less often
  let mean = 60;
  function spare(fps) {
    mean += (fps - mean) * 0.3;
    const want = mean < 51 ? Math.min(90, pace + 10) : mean > 56 ? Math.max(LOOK_MS, pace - 5) : pace;
    pace = want;
  }

  return { prepare, start, stop, listen, spare, ready: () => ready, pace: () => pace };
})();
