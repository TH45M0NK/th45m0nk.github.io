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
  const PLANET_COLORS = { Ketu: [0.72, 0.78, 0.5], Venus: [1, 0.72, 0.85], Sun: [1, 0.45, 0.18], Moon: [0.85, 0.92, 1], Mars: [1, 0.28, 0.2], Rahu: [0.85, 0.55, 0.3], Jupiter: [1, 0.82, 0.3], Saturn: [0.35, 0.5, 1], Mercury: [0.35, 1, 0.55] };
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

  const SCALE = 2.46; // the size of the main geometry

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------
  // one color theme for everything
  // ---------------------------------------------------------------
  // calculated in OKLCH (lightness, strength, hue), where the same lightness looks equally bright in every hue.
  // one hue leads, the others stand at the classic angles of the color wheel. how far the moon was from the sun picks
  // the angle: close together (new moon) = neighbours, opposite (full moon) = opposite colors
  const THEMES = [[60, "analogous", 30], [120, "triadic", 120], [160, "split complementary", 150], [181, "complementary", 180]];

  function lch(rgb) {
    const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI];
  }

  // a color the screen cannot show gets weaker until it fits. its hue never changes
  function hex(L, C, h) {
    const x = Math.cos((h * Math.PI) / 180);
    const y = Math.sin((h * Math.PI) / 180);
    const at = (c) => {
      const [l, m, s] = [[0.3963377774, 0.2158037573], [-0.1055613458, -0.0638541728], [-0.0894841775, -1.291485548]].map(([i, j]) => (L + c * (i * x + j * y)) ** 3);
      return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    };
    const fits = (q) => Math.min(...q) >= -1e-4 && Math.max(...q) <= 1.0001;
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (fits(at(mid))) lo = mid;
      else hi = mid;
    }
    const q = at(fits(at(C)) ? C : lo).map((v) => clamp(v, 0, 1));
    return "#" + q.map((v) => Math.floor((v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255 + 0.5).toString(16).padStart(2, "0")).join("");
  }

  // gives back the name of the harmony, and the colors of the main form, the second form and the particles
  function theme(m, planet) {
    let [L, C, h] = lch(PLANET_COLORS[planet]);
    L = 0.8;
    C = clamp(C, 0.06, 0.15);
    h += (m.pada - 2.5) * 8; // the quarter of the nakshatra gives a fine nuance
    if (m.color >= 0) {
      const [fl, fc, fh] = lch([16, 8, 0].map((k) => ((m.color >> k) & 255) / 255)); // the favorite color of the visitor leads
      L = Math.max(0.66, fl); // dark colors are lifted, so they shine on black
      C = fc;
      if (fc > 0.03) h = fh;
    }
    const away = 180 - Math.abs(m.phase * 360 - 180);
    const [, word, angle] = THEMES.find(([limit]) => away < limit);
    const side = m.nameNumber % 2 ? 1 : -1;
    const soft = Math.min(C, 0.14);
    return [word, [hex(L, C, h), hex(0.7, Math.max(0.03, soft * 0.95), h + side * angle), hex(0.85, Math.max(0.015, soft * 0.75), angle < 180 ? h - side * angle : h)].join(" ")];
  }

  // m: the numbers of the visitor (person.js), or null
  function recipe(m) {
    if (!m) return { solid: "cube", e8: 8, scale: SCALE, audio: { ...BASE }, about: null };
    const [solid, , most] = SIGNS[m.moonSign];
    const rule = RULES[m.moonSign % 3];
    const full = 0.5 - 0.5 * Math.cos(2 * Math.PI * m.phase); // 0 = new moon, 1 = full moon
    const [planet, tone] = LORDS[m.nakshatra % 9];
    const [element, voices] = ELEMENTS[m.moonSign % 4];
    const e8 = 4 + Math.floor((m.life - 1) / 2);
    const audio = { ...BASE, Root: tone, Breath: BASE.Breath * (0.85 + 0.5 * full) };
    for (const k in voices) audio[k] = BASE[k] * voices[k];
    const division = Math.min(m.pada, SOLIDS[solid][1][LIMIT[rule]], most);
    const [word, colors] = theme(m, planet);
    const about = { type: "yours", solid: SOLIDS[solid][0], division, rule, layer: "E" + e8, planet, sunPlanet: SIGNS[m.sunSign][1], element, tone, theme: word, favorite: m.color >= 0, colors };
    return { solid, e8, scale: SCALE * (0.9 + 0.2 * full), audio, about };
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
