// engine.js
// the exhibition without TouchDesigner. on the website, or when TouchDesigner is closed, this small engine makes the
// same numbers that TouchDesigner would send: what a birth chart becomes, how the hands turn and zoom, and the
// values the mantra follows. only the picture needs the real TouchDesigner.
//
// the tables and formulas are the ones of the "visitor" node (36_visitor.py). change both together.

window.Engine = (() => {
  // solid: name, highest division for harmonic / symmetry / frequency, and its faces, corners, edges
  const SOLIDS = {
    tetrahedron: ["Tetrahedron", [7, 4, 12], [4, 4, 6]],
    octahedron: ["Octahedron", [7, 3, 12], [8, 6, 12]],
    cube: ["Cube", [13, 3, 12], [6, 8, 12]],
    icosahedron: ["Icosahedron", [7, 4, 8], [20, 12, 30]],
    dodecahedron: ["Dodecahedron", [5, 4, 6], [12, 20, 30]],
    star: ["Star Tetrahedron (Stella Octangula)", [7, 3, 12], [8, 8, 12]],
    cubeocta: ["Cube + Octahedron", [13, 3, 12], [14, 14, 24]],
    icosidodeca: ["Icosidodecahedron", [7, 4, 6], [32, 30, 60]],
    smallstar: ["Small Stellated Dodecahedron", [7, 4, 6], [12, 12, 30]],
    greatdodeca: ["Great Dodecahedron", [7, 4, 6], [12, 12, 30]],
    greatstar: ["Great Stellated Dodecahedron", [7, 4, 6], [12, 20, 30]],
    greaticosa: ["Great Icosahedron", [7, 4, 8], [20, 12, 30]],
  };
  // the 12 signs from Aries to Pisces: solid, planet, highest division
  const SIGNS = [
    ["tetrahedron", "Mars", 4], ["cube", "Venus", 4], ["octahedron", "Mercury", 4], ["icosahedron", "Moon", 4],
    ["star", "Sun", 4], ["greatdodeca", "Mercury", 2], ["cubeocta", "Venus", 4], ["icosidodeca", "Mars", 3],
    ["smallstar", "Jupiter", 3], ["greatstar", "Saturn", 2], ["greaticosa", "Saturn", 1], ["dodecahedron", "Jupiter", 4],
  ];
  // the lords of the nakshatras, in their order, with their tones in Hz
  const LORDS = [["Ketu", 87.81], ["Venus", 55.31], ["Sun", 63.11], ["Moon", 52.61], ["Mars", 72.36], ["Rahu", 58.54], ["Jupiter", 91.79], ["Saturn", 73.93], ["Mercury", 70.64]];
  const ELEMENTS = [
    ["Fire", { Ground: 1.15, Hum: 0.8, Choir: 0.9, Overtone: 1, Throat: 1.5 }],
    ["Earth", { Ground: 1.2, Hum: 1.2, Choir: 0.7, Overtone: 0.6, Throat: 1.2 }],
    ["Air", { Ground: 0.7, Hum: 0.9, Choir: 1.1, Overtone: 2, Throat: 0.6 }],
    ["Water", { Ground: 0.8, Hum: 1, Choir: 1.4, Overtone: 1, Throat: 0.8 }],
  ];
  const RULES = ["frequency", "symmetry", "harmonic"]; // movable, fixed and dual signs
  const LIMIT = { harmonic: 0, symmetry: 1, frequency: 2 };
  const PURE = [1, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 9 / 5, 2, 9 / 4, 12 / 5, 5 / 2, 8 / 3, 3];
  // the settings of the TouchDesigner project without a visitor
  const BASE = { Sound: 1, Volume: 0.7, Ground: 1, Hum: 0.75, Choir: 0.5, Overtone: 0.1, Highlimit: 500, Root: 65.4, Throat: 0.4, Hall: 0.5, Reaction: 1, Smooth: 4, Breath: 1 };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // m: the numbers of the visitor (person.js), or null
  function recipe(m) {
    if (!m) return { solid: "cube", e8: 8, scale: 2, audio: { ...BASE }, about: null };
    const [solid, , most] = SIGNS[m.moonSign];
    const rule = RULES[m.moonSign % 3];
    const full = 0.5 - 0.5 * Math.cos(2 * Math.PI * m.phase); // 0 = new moon, 1 = full moon
    const [planet, tone] = LORDS[m.nakshatra % 9];
    const [element, voices] = ELEMENTS[m.moonSign % 4];
    const e8 = 4 + Math.floor((m.life - 1) / 2);
    const audio = { ...BASE, Root: tone, Breath: BASE.Breath * (0.85 + 0.5 * full) };
    for (const k in voices) audio[k] = BASE[k] * voices[k];
    const division = Math.min(m.pada, SOLIDS[solid][1][LIMIT[rule]], most);
    const about = { type: "yours", solid: SOLIDS[solid][0], division, rule, layer: "E" + e8, planet, sunPlanet: SIGNS[m.sunSign][1], element, tone };
    return { solid, e8, scale: 2 * (0.9 + 0.2 * full), audio, about };
  }

  // ---------------------------------------------------------------
  // the hands: everything is only for the moment, and goes back by itself
  // ---------------------------------------------------------------
  const MAX_TURN = 60;
  const SLOW_DOWN = 4;
  const RETURN_AFTER = 1.5;
  const RETURN_TIME = 8;
  const ZOOM_HOLD = 4;
  const ZOOM_OUT = 0.35;
  const ZOOM_IN = 0.2;
  let h = null;
  const rest = () => ({ want: [0, 0], seen: -99, v: [0, 0], a: [0, 0], push: [-99, -99], home: [null, null], pull: [0, 0], gap: null, gapSeen: -99, gapWas: 0, gapMoved: -99, zoom: 1 });
  const clock = () => performance.now() / 1000;

  function hands(m) {
    if (!h) return;
    const now = clock();
    h.want = [m.right, m.left];
    h.seen = now;
    if (m.gap === null) return;
    h.gap = m.gap;
    h.gapSeen = now;
    if (Math.abs(h.gap - h.gapWas) > 0.1) {
      h.gapWas = h.gap;
      h.gapMoved = now;
    }
  }

  function follow(dt, now) {
    for (const i of [0, 1]) {
      const want = now - h.seen < 0.5 ? clamp(h.want[i] * 0.3, -MAX_TURN, MAX_TURN) : 0;
      let v = h.v[i];
      if (Math.abs(want) > 2) {
        h.push[i] = now;
        h.home[i] = null;
        h.pull[i] = 0;
      }
      if (Math.abs(want) > 2 && (want * v < 0 || Math.abs(want) > Math.abs(v))) v += (want - v) * (1 - Math.exp(-dt / 0.7)); // the hand pushes
      else {
        v *= Math.exp((-dt * (1 - h.pull[i])) / SLOW_DOWN); // it floats on
        if (now - h.push[i] > RETURN_AFTER) {
          const k = 5.8 / RETURN_TIME; // and a soft spring brings it back
          if (h.home[i] === null) h.home[i] = Math.round((h.a[i] + v / k) / 360) * 360;
          h.pull[i] += (1 - h.pull[i]) * (1 - Math.exp(-dt / 1.5));
          v += (k * k * (h.home[i] - h.a[i]) - 2 * k * v) * h.pull[i] * dt;
        }
      }
      h.v[i] = v;
      h.a[i] += v * dt;
    }
    const held = h.gap !== null && now - h.gapSeen < 1 && now - h.gapMoved < ZOOM_HOLD;
    const goal = held ? 1 + h.gap * (h.gap > 0 ? ZOOM_IN : ZOOM_OUT) : 1;
    h.zoom += (goal - h.zoom) * (1 - Math.exp(-dt / (held ? 1.5 : 2.5)));
  }

  // ---------------------------------------------------------------
  // the live values, 20 times per second like TouchDesigner
  // ---------------------------------------------------------------
  let timer = 0;
  function start(r, tell) {
    stop();
    h = rest();
    const [lo, mid, hi] = SOLIDS[r.solid][2].slice().sort((a, b) => a - b);
    const near = (x) => PURE.reduce((a, b) => (Math.max(b / x, x / b) < Math.max(a / x, x / a) ? b : a));
    const chord = [1, near(mid / lo), near(hi / lo)];
    let last = clock();
    timer = setInterval(() => {
      const now = clock();
      const gone = Math.min(1, now - last); // a tab in the background is slower
      last = now;
      for (let t = gone; t > 0; t -= 0.05) follow(Math.min(0.05, t), now);
      const slow = (seconds, start) => Math.sin((now / seconds) * 2 * Math.PI + start);
      tell({
        type: "live", chord, scale: r.scale, e8: r.e8, audio: r.audio,
        // slow waves instead of the moving geometry
        angle: 70 * slow(97, 0) + 25 * slow(41, 2) + h.a[0],
        angle2: 50 * slow(131, 1) + 20 * slow(59, 4) + h.a[1],
        energy: 0.08 + 0.025 * slow(23, 0) + 0.0006 * Math.min(60, Math.abs(h.v[0]) + Math.abs(h.v[1])),
        memory: 0.05 + 0.02 * slow(37, 3),
        spin: h.v, zoom: h.zoom,
      });
    }, 50);
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    h = null;
  }

  return { recipe, start, stop, hands };
})();
