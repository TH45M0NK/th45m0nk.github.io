// hud.js
// the game display around the round window: the flower of life, the sky ring, the gauges and the panels.
//
// everything is drawn in three SVG layers, so only the small gauges are drawn again for every picture. the unit is 1/1000 of the window height, and 0,0 is the middle of the round window.
//   - flower of life: every circle is exactly as big as the round window, and the window is the circle in its middle
//   - sky ring: 27 small steps for the nakshatras, 12 names for the signs, and a mark for every planet.
//     in the menu it shows the sky of this moment. with a date of birth it turns to the sky of that day
//   - on the rim: two small arrows follow the rotation of both forms, and arcs show what the hands do

window.Hud = (() => {
  const R = 392; // radius of the round window (the same number is in exhibition.css: 78.4cqmin wide)
  const NS = "http://www.w3.org/2000/svg";
  const $ = (id) => document.getElementById(id);
  const svg = $("art-ring");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SHORT = { Sun: "Su", Moon: "Mo", Mars: "Ma", Mercury: "Me", Jupiter: "Ju", Venus: "Ve", Saturn: "Sa", Rahu: "Ra", Ketu: "Ke", Rising: "As" };

  const make = (tag, attrs, parent = svg) => {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    parent.append(el);
    return el;
  };
  // angles are counted clockwise from the top
  const at = (deg, r) => {
    const a = (deg * Math.PI) / 180;
    return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)];
  };
  const arc = (from, to, r) =>
    `M${at(from, r)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${at(to, r)}`;
  const tick = (deg, r0, r1) => `M${at(deg, r0)}L${at(deg, r1)}`;

  // ---------------------------------------------------------------
  // the flower of life
  // ---------------------------------------------------------------
  const flower = $("art-flower");
  for (let row = -4; row <= 4; row++) {
    for (let col = -7; col <= 7; col++) {
      const x = (col + (row & 1) / 2) * R;
      const y = (row * Math.sqrt(3) * R) / 2;
      if (Math.abs(x) < 2600 && Math.abs(y) < 1900) make("circle", { cx: x.toFixed(2), cy: y.toFixed(2), r: R }, flower);
    }
  }

  // ---------------------------------------------------------------
  // the sky ring
  // ---------------------------------------------------------------
  make("circle", { r: R + 5, class: "rim" });
  make("path", { d: Array.from({ length: 27 }, (_, i) => tick((i * 360) / 27, 407, 417)).join(""), class: "steps" });
  make("path", { d: Array.from({ length: 12 }, (_, i) => tick(i * 30, 407, 446)).join(""), class: "borders" });
  make("circle", { r: 446, class: "outer" });
  const nakArc = make("path", { class: "nakshatra" });
  const signText = [];
  const names = typeof Jyotish !== "undefined" ? Jyotish.SIGNS : [];
  names.forEach((s, i) => {
    const mid = i * 30 + 15;
    const under = mid > 90 && mid < 270; // the lower half is written the other way round, so nothing is upside down
    make("path", { id: "sign-" + i, d: under ? arc(i * 30 + 29, i * 30 + 1, 438) : arc(i * 30 + 1, i * 30 + 29, 425), fill: "none" });
    const text = make("text", { class: "sign" });
    const path = make("textPath", { href: "#sign-" + i, startOffset: "50%" }, text);
    path.textContent = (typeof s === "string" ? s : s.name).toUpperCase();
    signText.push(text);
  });

  // the planets. they glide to their places
  const marks = Object.keys(SHORT).map((name) => {
    const g = make("g", { class: "planet is-" + name.toLowerCase() });
    const line = make("path", {}, g);
    const text = make("text", {}, g);
    text.textContent = SHORT[name];
    g.style.display = "none";
    return { name, g, line, text, now: null, from: 0, way: 0 };
  });
  let gliding = 0;

  function place() {
    const seen = marks.filter((m) => m.now !== null && m.g.style.display === "").sort((a, b) => norm(a.now) - norm(b.now));
    // names that are too close move apart. their lines still point to the exact place
    const spot = seen.map((m) => norm(m.now));
    for (let pass = 0; pass < 30; pass++) {
      for (let i = 0; i < spot.length; i++) {
        const j = (i + 1) % spot.length;
        if (i === j) break;
        const gap = spot[j] - spot[i] + (j === 0 ? 360 : 0);
        if (gap < 3.7) {
          spot[i] -= (3.7 - gap) / 2;
          spot[j] += (3.7 - gap) / 2;
        }
      }
    }
    seen.forEach((m, i) => {
      m.line.setAttribute("d", `M${at(m.now, 440)}L${at(m.now, 452)}L${at(spot[i], 460)}`);
      const [x, y] = at(spot[i], 473);
      m.text.setAttribute("x", x);
      m.text.setAttribute("y", y);
    });
  }
  const norm = (d) => ((d % 360) + 360) % 360;

  // what the ring shows right now (the capture, capture.js, draws the same ring on its card)
  let shownSky = { personal: false, moon: null };
  function skyNow() {
    return { ...shownSky, planets: marks.filter((m) => m.now !== null).map((m) => ({ name: m.name, short: SHORT[m.name], lon: m.now })) };
  }

  // show a chart on the ring. without one: the sky of this moment
  function sky(chart, lagna) {
    if (typeof Jyotish === "undefined" || typeof Astronomy === "undefined") return;
    const personal = !!chart;
    if (!chart) {
      const d = new Date();
      chart = Jyotish.makeChart({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), lat: 0, lon: 0, offset: 0 }, d);
    }
    const lon = Object.fromEntries(chart.planets.map((p) => [p.name, p.lon]));
    if (lagna) lon.Rising = lagna.lon;
    for (const m of marks) {
      const goal = lon[m.name];
      m.g.style.display = goal === undefined ? "none" : "";
      if (goal === undefined) {
        m.now = null;
        continue;
      }
      if (m.now === null || calm) m.now = goal;
      m.from = m.now;
      m.way = norm(goal - m.now + 180) - 180; // the shorter way round
    }
    const moon = chart.planets.find((p) => p.name === "Moon");
    shownSky = { personal, moon: personal ? { sign: moon.sign, nakshatra: moon.nakshatraIndex } : null };
    signText.forEach((t, i) => t.classList.toggle("is-on", personal && i === moon.sign));
    nakArc.setAttribute("d", personal ? arc((moon.nakshatraIndex * 360) / 27 + 0.6, ((moon.nakshatraIndex + 1) * 360) / 27 - 0.6, 412) : "");
    $("sky-words").textContent = personal ? "THE SKY OF YOUR BIRTH" : "THE SKY NOW";
    const start = performance.now();
    const run = ++gliding;
    const glide = (now) => {
      if (run !== gliding) return;
      const t = calm ? 1 : Math.min(1, Math.max(0, (now - start) / 3500));
      const e = t * t * t * (t * (6 * t - 15) + 10);
      for (const m of marks) if (m.now !== null) m.now = m.from + m.way * e;
      place();
      if (t < 1) requestAnimationFrame(glide);
    };
    glide(start);
  }

  // ---------------------------------------------------------------
  // the gauges on the rim
  // ---------------------------------------------------------------
  const gauges = $("art-gauges");
  const spinArc = [make("path", { class: "gauge is-right" }, gauges), make("path", { class: "gauge is-left" }, gauges)];
  const zoomArc = make("path", { class: "gauge is-zoom" }, gauges);
  make("path", { d: tick(90, R - 6, R + 12) + tick(270, R - 6, R + 12) + tick(180, R - 6, R + 12), class: "zero" }, gauges);
  const arrows = [make("path", { d: `M0 ${-R + 4}l-8 17h16z`, class: "arrow" }, gauges), make("path", { d: `M0 ${-R + 4}l-8 17h16z`, class: "arrow is-second" }, gauges)];

  let live = null; // the newest numbers from TouchDesigner
  const shown = { angle: [0, 0], spin: [0, 0], zoom: 1, fresh: true };
  const signed = (v) => (Math.abs(v) < 0.5 ? "0" : (v > 0 ? "+" : "-") + Math.abs(v).toFixed(0));

  // the breath and the stillness, only as two quiet words
  let air = null;
  // the breath of the last 40 seconds, ten times a second, for the capture card (capture.js).
  // it is forgotten when the visitor leaves (clear)
  const trace = [];
  function breath(b) {
    air = b;
    if (!b) return;
    const now = performance.now();
    if (trace.length && now - trace[trace.length - 1].t < 100) return;
    trace.push({ t: now, value: b.value, calm: b.calm });
    while (trace.length && now - trace[0].t > 40000) trace.shift();
  }

  const say = (id, words) => $(id).textContent !== words && ($(id).textContent = words);

  let lastDraw = 0;
  let lastText = 0;
  function frame(now, meter) {
    if (!live) return;
    const k = shown.fresh ? 1 : 1 - Math.exp(-Math.min(0.1, (now - lastDraw) / 1000) / 0.12);
    shown.fresh = false;
    lastDraw = now;
    [live.angle, live.angle2 || 0].forEach((goal, i) => {
      shown.angle[i] += (norm(goal - shown.angle[i] + 180) - 180) * k;
      arrows[i].setAttribute("transform", `rotate(${shown.angle[i].toFixed(2)})`);
    });
    [0, 1].forEach((i) => {
      shown.spin[i] += (((live.spin || [0, 0])[i] || 0) - shown.spin[i]) * k;
      const long = Math.max(-40, Math.min(40, shown.spin[i] * 0.66));
      const zero = i ? 270 : 90;
      spinArc[i].setAttribute("d", Math.abs(long) > 0.3 ? arc(zero, zero + long, R + 5) : "");
    });
    shown.zoom += ((live.zoom || 1) - shown.zoom) * k;
    const wide = Math.abs(shown.zoom - 1) * 100;
    zoomArc.setAttribute("d", wide > 0.4 ? arc(180 - wide, 180 + wide, R + 5) : "");
    zoomArc.classList.toggle("is-out", shown.zoom < 1);
    if (now - lastText > 90) {
      lastText = now;
      $("v-right").textContent = signed(shown.spin[0]) + "°/s";
      $("v-left").textContent = signed(shown.spin[1]) + "°/s";
      $("v-zoom").textContent = Math.round(shown.zoom * 100) + "%";
      if (air) {
        say("v-breath", (air.sure > 0.45 ? "yours, " : "guide, ") + Math.round(air.f * 60) + " / min");
        say("v-calm", Math.round(air.calm * 20) * 5 + "%");
      }
      drawSound(meter);
    }
  }

  // the mantra as blocks: low tones on the left, high tones on the right
  const pane = $("spectrum");
  const pen = pane.getContext("2d");
  const BARS = 32;
  const STEPS = 10;
  pane.width = BARS * 6 - 2;
  pane.height = STEPS * 5 - 2;
  const css = getComputedStyle(document.documentElement);
  const YELLOW = css.getPropertyValue("--accent").trim() || "#f0db19";
  const ORANGE = css.getPropertyValue("--hover").trim() || "rgb(255, 170, 0)";
  let bins = null;
  function drawSound(meter) {
    pen.clearRect(0, 0, pane.width, pane.height);
    if (meter) {
      if (!bins || bins.length !== meter.frequencyBinCount) bins = new Float32Array(meter.frequencyBinCount);
      meter.getFloatFrequencyData(bins);
    }
    for (let i = 0; i < BARS; i++) {
      let level = 0;
      if (meter) {
        const hz = (f) => Math.round((f * meter.fftSize) / meter.context.sampleRate);
        const from = hz(28 * Math.pow(45, i / BARS));
        const to = Math.max(from + 1, hz(28 * Math.pow(45, (i + 1) / BARS)));
        let top = -200;
        for (let b = from; b < to; b++) top = Math.max(top, bins[b]);
        level = Math.max(0, Math.min(STEPS, Math.round(((top + 88) / 62) * STEPS)));
      }
      for (let s = 0; s < STEPS; s++) {
        pen.globalAlpha = s < level ? 1 : 0.1;
        pen.fillStyle = s < level && s > 6 ? ORANGE : YELLOW;
        pen.fillRect(i * 6, (STEPS - 1 - s) * 5, 4, 3);
      }
    }
    pen.globalAlpha = 1;
  }

  // ---------------------------------------------------------------
  // the panels
  // ---------------------------------------------------------------
  function rows(id, list) {
    $(id).replaceChildren(
      ...list.filter(Boolean).flatMap(([k, v]) => {
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = k;
        dd.append(v);
        return [dt, dd];
      })
    );
  }
  const RULE = { frequency: "frequency", symmetry: "symmetry lines", harmonic: "harmonic" };

  // where the theme comes from, and its three colors: main form, second form, particles
  function palette(yours) {
    const box = document.createElement("span");
    box.className = "palette";
    box.append(yours.favorite ? "favorite" : yours.planet);
    for (const c of yours.colors.split(" ")) {
      const i = document.createElement("i");
      i.style.background = c;
      box.append(i);
    }
    return box;
  }

  // yours: what TouchDesigner made of the numbers
  function visitor(p, yours) {
    const moon = p.phase < 0.03 || p.phase > 0.97 ? "new" : Math.abs(p.phase - 0.5) < 0.03 ? "full" : p.phase < 0.5 ? "growing" : "shrinking";
    $("card-name").textContent = p.name;
    rows("rows-you", [["Moon", p.moon.signName], ["Nakshatra", p.moon.nakshatra + " " + p.moon.pada], ["Sun", p.sun.signName], p.lagna && ["Rising", p.lagna.signName], ["Phase", moon + " moon"]]);
    $("card-note").textContent = p.exact ? "" : "Calculated for noon. Time and place of birth make it more exact.";
    rows("rows-form", [
      ["Solid", yours.solid],
      ["Element", yours.element],
      ["Division", yours.division + " " + (RULE[yours.rule] || yours.rule)],
      ["Second", yours.layer],
      ["Harmony", yours.theme],
      ["Colors", palette(yours)],
    ]);
    rows("rows-voice", [["Root tone", yours.tone.toFixed(1) + " Hz"], ["Planet", yours.planet]]);
    $("letters").replaceChildren(
      ...p.letters.slice(0, p.voice.melody.length).map((ch) => {
        const s = document.createElement("span");
        s.textContent = ch.toUpperCase();
        return s;
      })
    );
    $("panel-you").hidden = $("panel-form").hidden = false;
  }

  // the mantra sings the name, one letter per breath. the letters of the two singers light up
  function sing(letters) {
    [...$("letters").children].forEach((s, i) => s.classList.toggle("is-on", letters.includes(i)));
  }

  function open(withCamera) {
    live = air = null;
    shown.fresh = true;
    $("k-right").textContent = withCamera ? "Right hand" : "Mouse right";
    $("k-left").textContent = withCamera ? "Left hand" : "Mouse left";
    $("k-zoom").textContent = withCamera ? "Both hands" : "Wheel";
    $("how").textContent = withCamera
      ? "Draw slow circles to turn. Close or open your hands to zoom."
      : "Hold and draw slow circles to turn. Use the wheel to zoom.";
  }

  function clear() {
    live = null;
    trace.length = 0;
    $("panel-you").hidden = $("panel-form").hidden = $("reading").hidden = $("again").hidden = true;
    for (const id of ["card-name", "card-note", "reading", "letters", "rows-you", "rows-form", "rows-voice"]) $(id).textContent = "";
    sky();
  }

  sky();
  return { sky, skyNow, frame, visitor, sing, open, clear, live: (m) => (live = m), breath, breathTrace: () => trace.slice() };
})();
