// geometry-live.js
// the geometry world: the running TouchDesigner picture inside the exhibition window, and the mantra that is
// made live from its values.
//
// how it works:
//   1. the page asks TouchDesigner (on this same computer) for the picture. every frame arrives complete, pixel by
//      pixel. there is no video compression, so the lines and particles look the same as in TouchDesigner.
//   2. TouchDesigner also sends its live numbers 20 times per second: rotation, movement, feedback, chord...
//   3. the mantra (mantra-worklet.js) follows those numbers slowly. nothing is recorded, every moment is new.
// on the website, or when TouchDesigner is closed, engine.js makes the numbers instead. then everything works except
// the picture. the local portal keeps looking for TouchDesigner and shows the picture as soon as it runs.

window.GeometryLive = (() => {
  const TD = "ws://127.0.0.1:9981";
  const WAIT_MS = 6000; // no picture after this long = not there
  const AGAIN_MS = 3000; // then look again
  const LOAD_MAX_S = 10; // the whole loading, with the waiting before it, never takes longer
  const READY_MS = 350; // TouchDesigner has changed everything this long after its answer
  const PATIENCE_MS = 1500; // start anyway when the answer does not come
  const PIXEL = 6; // size of one loading pixel on the screen, like the pixels of the menu
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // only the local portal looks for TouchDesigner. the website never tries to reach a visitor's computer
  const isPortal = location.hostname === "127.0.0.1" || location.hostname === "localhost";

  const here = document.currentScript.src;
  let socket = null;
  let pixels = null; // the second connection, only for the picture
  let visit = null; // the visitor who is here now
  let onLive = () => {};
  let onSing = () => {};
  let onBreath = () => {};

  // ---------------------------------------------------------------
  // the sound
  // ---------------------------------------------------------------
  const sound = { ctx: null, node: null, master: null, on: true, tdOn: true, volume: 0.7, meter: null, voice: null };

  // the hall: an echo that fades out over a few seconds, with the high tones taken away
  function hall(ctx) {
    const seconds = 7;
    const ir = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    const soft = 1 - Math.exp((-2 * Math.PI * 900) / ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let a = 0;
      let b = 0;
      let power = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate;
        a += (Math.random() * 2 - 1 - a) * soft;
        b += (a - b) * soft;
        d[i] = b * Math.exp(-t / 1.6) * Math.min(1, t / 0.04) * Math.min(1, (seconds - t) * 2);
        power += d[i] * d[i];
      }
      const n = 1 / Math.sqrt(power);
      for (let i = 0; i < d.length; i++) d[i] *= n;
    }
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = ir;
    return conv;
  }

  // must be called from the click, because browsers only allow sound after one
  async function startSound() {
    if (!sound.ctx) {
      const ctx = new AudioContext({ latencyHint: "playback" });
      sound.ctx = ctx;
      ctx.resume();
      await ctx.audioWorklet.addModule(new URL("mantra-worklet.js?v=10", here));
      sound.node = new AudioWorkletNode(ctx, "mantra", { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
      sound.node.port.onmessage = (e) => onSing(e.data);
      sound.master = ctx.createGain();
      sound.master.gain.value = 0;
      const limit = ctx.createDynamicsCompressor(); // a safety net, so it can never distort
      limit.threshold.value = -6;
      limit.ratio.value = 12;
      const echo = hall(ctx);
      sound.node.connect(sound.master, 0);
      sound.node.connect(echo, 1).connect(sound.master);
      sound.meter = ctx.createAnalyser();
      sound.meter.fftSize = 8192; // the HUD draws it
      sound.master.connect(limit).connect(sound.meter).connect(ctx.destination);
    }
    await sound.ctx.resume();
  }

  // a phone stops the sound after a call, a locked screen or another app: the next tap brings it back
  window.addEventListener("pointerup", () => {
    if (visit && sound.ctx && sound.ctx.state !== "running") sound.ctx.resume();
  });

  function fade(seconds) {
    if (!sound.master) return;
    const live = visit && sound.on && sound.tdOn;
    sound.master.gain.setTargetAtTime(live ? sound.volume : 0, sound.ctx.currentTime, seconds / 3);
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // the breath (breath.js), and how loud the mantra is in this moment. TouchDesigner gets both: the void opens with the
  // breath, and the waves of the particles follow the sound that is really heard
  const air = { now: { cycle: 0, f: 0.1, value: 0, sure: 0, calm: 0 }, wave: null };
  function loudness() {
    if (!sound.meter) return 0;
    if (!air.wave) air.wave = new Float32Array(sound.meter.fftSize);
    sound.meter.getFloatTimeDomainData(air.wave);
    let sum = 0;
    for (const v of air.wave) sum += v * v;
    return clamp(Math.sqrt(sum / air.wave.length) / 0.4, 0, 1);
  }
  function breathe(b) {
    air.now = b;
    onBreath(b);
    if (socket && socket.readyState === 1)
      socket.send(JSON.stringify({ type: "breath", value: +b.value.toFixed(4), calm: +b.calm.toFixed(4), sound: +loudness().toFixed(3) }));
  }

  let angle = 0;
  let lastAngle = null;
  function hear(m) {
    if (!sound.node) return;
    const p = m.audio;
    const r = p.Reaction;
    const b = air.now;
    window.Breath.settings(10 * p.Breath, 0);
    // the hands: the right one opens the overtones, the left one calls the choir. coming closer makes the voices near and
    // warm, going away gives them to the hall
    const turn = (i) => clamp(Math.abs((m.spin || [0, 0])[i]) / 45, 0, 1) * Math.min(1.5, r);
    const [right, left] = [turn(0), turn(1)];
    const close = clamp(((m.zoom || 1) - 1) / 0.2, 0, 1) * Math.min(1, r);
    const away = clamp((1 - (m.zoom || 1)) / 0.35, 0, 1) * Math.min(1, r);
    const deep = b.calm; // stillness
    const voice = sound.voice; // the vowels and the melody from the name of the visitor (person.js)
    let chord = m.chord;
    if (voice) {
      // the highest tone moves to the nearest tone of the visitor's own scale
      const tones = voice.scale.flatMap((t) => [t * 2, t]);
      const far = (t) => Math.abs(Math.log(t / m.chord[2]));
      chord = [1, m.chord[1], tones.reduce((a, b) => (far(b) < far(a) ? b : a))];
    }
    // the rotation goes from 359 back to 0. count it on, so the sound never jumps
    if (lastAngle !== null) angle += ((m.angle - lastAngle + 540) % 360) - 180;
    lastAngle = m.angle;
    sound.node.port.postMessage({
      root: p.Root * clamp(Math.pow(2 / Math.max(0.1, m.scale), 0.3 * r), 0.75, 1.3), // bigger geometry = deeper
      chord,
      vowels: voice ? voice.vowels : null,
      melody: voice ? voice.melody : null,
      turn: (angle * Math.PI) / 180,
      motion: clamp((m.energy / 0.12) * r, 0, 1.5), // how much the geometry moves
      open: clamp(0.35 + ((m.memory - 0.08) / 0.12) * r + 0.4 * left, 0, 1), // more traces in the feedback = a more open mouth
      e8: m.e8,
      reaction: r,
      cycle: b.cycle, f: b.f,
      spread: 0.45 * clamp(((m.spin || [0, 0])[0] + (m.spin || [0, 0])[1]) / 60, -1, 1) * Math.min(1, r), // the sound turns with the hand
      ground: p.Ground * (1 + 0.45 * deep),
      hum: p.Hum * (1 + 0.5 * close - 0.35 * away),
      choir: p.Choir * (1 + 1.3 * left) * (1 - 0.35 * deep),
      overtone: Math.min(0.75, p.Overtone + 0.5 * right),
      high: p.Highlimit * (1 + 0.5 * right) * (1 - 0.4 * deep),
      throat: Math.min(1.6, p.Throat + 0.9 * deep), // the tone an octave below the chant
      hall: clamp(p.Hall * (1 - 0.6 * close) + 0.4 * away + 0.2 * deep, 0, 1),
      smooth: p.Smooth,
    });
    if (sound.volume !== p.Volume || sound.tdOn !== !!p.Sound) {
      sound.volume = p.Volume;
      sound.tdOn = !!p.Sound;
      fade(2);
    }
  }

  // ---------------------------------------------------------------
  // the picture
  // ---------------------------------------------------------------
  // draws the frames with the graphics card. one number (float) holds the red, green and blue of one pixel
  const VERTEX = `#version 300 es
    void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
  const UNPACK = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    uniform sampler2D img; out vec4 c;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      int v = int(texelFetch(img, ivec2(p.x >> 2, p.y), 0)[p.x & 3]); // whole numbers up to 16777215: exact
      c = vec4(vec3(v & 255, (v >> 8) & 255, (v >> 16) & 255) / 255.0, 1.0);
    }`;
  // the loading: the picture is already complete and alive, but the window shows it like a screen that receives it
  // pixel by pixel. every pixel waits for its turn as a dark pixel of the menu screen, wakes up as a big block in the
  // colors of the website, and gets finer until it is the real picture. rows slip sideways, less and less
  const LOAD = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    uniform sampler2D img; uniform vec3 place; uniform float load, time, cells; uniform vec3 accent, hot; out vec4 c;
    float rnd(vec3 p) {
      uvec3 v = uvec3(ivec3(p) + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u);
      uint n = (v.x ^ v.y ^ v.z) * 1597334673u;
      return float((n ^ (n >> 15)) >> 8) / 16777216.0;
    }
    void main() {
      vec2 uv = (gl_FragCoord.xy - place.xy) / place.z;
      float tick = floor(time * 9.0);
      float left = 1.0 - load;
      // torn rows: only a few at a time, and always in whole pixels
      float band = floor(uv.y * cells / 3.0);
      if (rnd(vec3(band, tick, 7.0)) < 0.16 * left) uv.x += floor((rnd(vec3(band, tick, 8.0)) - 0.5) * 14.0 * left) / cells;
      vec2 cell = floor(uv * cells);
      vec2 in_ = fract(uv * cells);
      // when it is the turn of this pixel: by chance, in clusters, and roughly from the top to the bottom
      float turn = 0.4 * rnd(vec3(cell, 1.0)) + 0.25 * rnd(vec3(floor(cell / 4.0), 2.0)) + 0.15 * rnd(vec3(floor(cell / 12.0), 3.0)) + 0.2 * (1.0 - uv.y);
      float age = (load * 1.3 - turn) / 0.3;                                // 0 = wakes up, 1 = finished
      vec3 seen = textureLod(img, (gl_FragCoord.xy - place.xy) / place.z, 0.0).rgb;
      if (age >= 1.0 && cell == floor((gl_FragCoord.xy - place.xy) / place.z * cells)) { c = vec4(seen, 1.0); return; }
      float gap = step(0.25, in_.x) * step(0.25, in_.y);                    // the thin dark line between the pixels
      if (age < 0.0) {
        float spark = step(0.992, rnd(vec3(cell, tick + 20.0)));
        vec3 dark = vec3(mod(cell.y, 2.0) < 1.0 ? 0.063 : 0.0);
        if (in_.x > 0.25 && in_.x < 0.5 && in_.y > 0.5 && in_.y < 0.75) dark = vec3(0.133);
        c = vec4(mix(dark, vec3(0.17), spark), 1.0);
        return;
      }
      int big = int(floor(3.0 * (1.0 - clamp(age * 1.1, 0.0, 1.0)) + 0.5)); // blocks of 8, 4, 2 and 1 pixels
      float size = cells / float(1 << big);
      vec2 mid = (floor(uv * size) + 0.5) / size;
      vec3 block = textureLod(img, mid, log2(float(textureSize(img, 0).x) / size)).rgb * (1.5 + 0.5 * float(big));
      float light = clamp(max(block.r, max(block.g, block.b)), 0.0, 1.0);
      vec3 site = light < 0.5 ? accent * light * 1.6 : mix(accent * 0.8, hot, light * 2.0 - 1.0);
      vec3 col = mix(site, block, smoothstep(0.25, 0.7, age));
      col = max(col, accent * 0.35 * step(age, 0.05));                      // a short glow when it wakes up
      c = vec4(mix(col * mix(0.45, 1.0, gap), seen, smoothstep(0.8, 1.0, age)), 1.0);
    }`;
  // the window is usually smaller than the picture. every screen pixel is the average of all the picture pixels under
  // it, so thin lines stay even and do not flicker
  const SHOW = `#version 300 es
    precision highp float; precision highp sampler2D;
    uniform sampler2D img; uniform vec3 place; out vec4 c;
    void main() {
      vec3 sum = vec3(0.0);
      float wide = max(0.0, 1.0 - place.z / float(textureSize(img, 0).x)); // 0 = same size: every pixel exactly as it is
      for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
        sum += textureLod(img, (gl_FragCoord.xy - place.xy + (vec2(x, y) - 1.5) / 4.0 * wide) / place.z, 0.0).rgb;
      c = vec4(sum / 16.0, 1.0);
    }`;

  let painter = null;
  function makePainter(canvas) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error("no WebGL2");
    const program = (fragment) => {
      const p = gl.createProgram();
      for (const [kind, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
        const sh = gl.createShader(kind);
        gl.shaderSource(sh, code);
        gl.compileShader(sh);
        gl.attachShader(p, sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("the picture shader failed");
      return p;
    };
    const texture = (filter) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, filter);
      return t;
    };
    const unpack = program(UNPACK);
    const show = program(SHOW);
    const load = program(LOAD);
    const at = (p, name) => gl.getUniformLocation(p, name);
    const place = at(show, "place");
    const u = Object.fromEntries(["place", "load", "time", "cells", "accent", "hot"].map((k) => [k, at(load, k)]));
    const css = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const siteColor = (name, other) => {
      css.fillStyle = other;
      css.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      css.fillRect(0, 0, 1, 1);
      return [...css.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
    };
    const accent = siteColor("--accent", "#f0db19");
    const hot = siteColor("--hover", "#ffaa00");
    const raw = texture(gl.NEAREST);
    const img = texture(gl.LINEAR);
    const target = gl.createFramebuffer();
    let size = 0;
    return {
      canvas,
      lost: () => gl.isContextLost(),
      // a new picture from TouchDesigner
      take(data) {
        const n = Math.round(Math.sqrt(data.byteLength / 4)); // the picture is square
        if (n !== size) {
          size = n;
          gl.bindTexture(gl.TEXTURE_2D, img);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, img, 0);
          gl.bindTexture(gl.TEXTURE_2D, raw);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n / 4, n, 0, gl.RGBA, gl.FLOAT, null);
        }
        gl.bindTexture(gl.TEXTURE_2D, raw);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n / 4, n, gl.RGBA, gl.FLOAT, new Float32Array(data));
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, n, n);
        gl.useProgram(unpack);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      // how much of it is loaded: 0 = nothing, 1 = the exact picture
      show(loaded, seconds) {
        if (!size) return;
        // as many pixels as the screen really has, also in full screen
        const w = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
        const h = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const side = Math.min(w, h);
        const x = (w - side) >> 1;
        const y = (h - side) >> 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(x, y, side, side);
        const loading = loaded < 1;
        gl.useProgram(loading ? load : show);
        gl.uniform3f(loading ? u.place : place, x, y, side);
        gl.bindTexture(gl.TEXTURE_2D, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, loading ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR);
        if (loading) {
          gl.generateMipmap(gl.TEXTURE_2D); // the big blocks are the average of everything under them
          gl.uniform1f(u.load, loaded);
          gl.uniform1f(u.time, seconds);
          gl.uniform1f(u.cells, Math.round(side / devicePixelRatio / PIXEL));
          gl.uniform3fv(u.accent, accent);
          gl.uniform3fv(u.hot, hot);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  function hangUp() {
    const s = socket;
    const p = pixels;
    socket = pixels = null;
    if (s) {
      if (s.readyState === 1) s.send(JSON.stringify({ type: "bye" })); // TouchDesigner goes back to its own settings
      s.close();
    }
    if (p) p.close();
    lastAngle = null;
  }

  function close() {
    if (visit) clearTimeout(visit.again);
    visit = null;
    hangUp();
    window.Engine.stop();
    window.Breath.stop();
    fade(1.5);
  }

  const tellAll = (m) => {
    hear(m);
    onLive(m);
  };

  // starts the visit at once, with or without TouchDesigner. gives back what the numbers of the visitor become.
  //   person        from person.js, or null
  //   on.picture()  the first picture of TouchDesigner is there
  //   on.loading(x) how much of the picture is loaded, 0 to 1
  //   on.drawn(now) every new picture
  //   on.mic(words) which microphone listens to the breath: "on", "headset", "off" or "blocked"
  //   on.none(why)  there is no picture (any more): "engine" = TouchDesigner does not run, "moved" = it is open in another window
  //   on.yours(m)   TouchDesigner has made a geometry of the person
  function open(canvas, person, on) {
    close();
    const me = { canvas, person, on, again: 0, recipe: window.Engine.recipe(person && person.message) };
    visit = me;
    sound.voice = person ? person.voice : null;
    window.Engine.start(me.recipe, tellAll);
    window.Breath.start(breathe);
    startSound()
      .then(() => {
        fade(6);
        if (visit === me) listen();
      })
      .catch(() => {}); // everything else works without sound
    if (isPortal) look(me);
    else on.none("engine");
    return me.recipe.about;
  }

  // the microphone, only for the breath
  async function listen() {
    if (!visit || !sound.ctx) return;
    const me = visit;
    let words = "off";
    Phone.micSound(); // iPhone: the microphone needs this
    try {
      words = await window.Breath.openMic(sound.ctx);
    } catch (error) {
      words = "blocked"; // the camera alone also finds the breath
    }
    if (words === "off" || words === "blocked") Phone.playSound(); // no microphone: not muted by the silent switch
    if (visit === me) me.on.mic(words);
  }

  function look(me) {
    if (visit !== me) return;
    const ws = new WebSocket(TD);
    let shown = false;
    let fromTD = false;
    let readyAt = me.person ? Infinity : 0; // when TouchDesigner shows the geometry of this visitor
    socket = ws;
    const fail = (why) => {
      if (socket !== ws) return;
      clearTimeout(timer);
      hangUp();
      if (fromTD) window.Engine.start(me.recipe, tellAll); // the small engine takes over again
      me.on.none(why === "moved" ? "moved" : "engine");
      if (why !== "moved") me.again = setTimeout(() => look(me), AGAIN_MS);
    };
    const timer = setTimeout(() => fail("timeout"), WAIT_MS);
    ws.onopen = () => ws.send(JSON.stringify({ type: "hello", want: "pixels" }));
    ws.onerror = ws.onclose = () => fail("not running");
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      const m = JSON.parse(e.data);
      if (m.type === "live") {
        if (!fromTD) {
          fromTD = true;
          window.Engine.stop();
          lastAngle = null;
        }
        tellAll(m);
      } else if (m.type === "moved") fail("moved");
      else if (m.type === "yours") {
        readyAt = performance.now() + READY_MS;
        me.on.yours(m);
      }
      else if (m.type === "pixels") {
        window.Breath.settings(0, m.still);
        receive(m);
        if (me.person) ws.send(JSON.stringify(me.person.message)); // only numbers
      }
    };

    function receive(m) {
      const px = new WebSocket(`ws://127.0.0.1:${m.port}/${m.key}`);
      px.binaryType = "arraybuffer";
      pixels = px;
      let newest = null;
      let waiting = false; // a drawing is already planned
      let first = 0; // when the first picture came
      let began = 0; // when the loading began
      let loaded = calm || me.seen ? 1 : 0; // after a short break of the connection there is no second loading
      const seconds = Math.min(LOAD_MAX_S, Math.max(0.5, m.load || 8));
      const plan = () => {
        if (!waiting) requestAnimationFrame(paint);
        waiting = true;
      };
      const paint = () => {
        waiting = false;
        const now = performance.now();
        const data = newest;
        newest = null;
        if (pixels !== px || (!data && loaded === 1)) return;
        if (!first) first = now;
        if (loaded < 1) {
          if (!began && now >= Math.min(readyAt, first + PATIENCE_MS)) began = now;
          const long = Math.min(seconds * 1000, LOAD_MAX_S * 1000 - (began - first));
          loaded = began ? Math.min(1, (now - began) / long) : 0;
          me.on.loading(loaded);
          if (loaded === 1) me.seen = true;
          else plan(); // the pixels also move when TouchDesigner is busy
        }
        try {
          if (!painter || painter.canvas !== me.canvas) painter = makePainter(me.canvas);
          if (painter.lost()) throw new Error("graphics card lost");
          if (data) painter.take(data);
          painter.show(loaded, (now - first) / 1000);
        } catch (error) {
          painter = null;
          return fail(error.message);
        }
        if (!shown) {
          shown = true;
          clearTimeout(timer);
          me.on.picture();
        }
        if (data) me.on.drawn(now);
      };
      px.onmessage = (e) => {
        px.send("k"); // "got it": TouchDesigner never sends more than the page can take
        newest = e.data;
        plan();
      };
      px.onerror = px.onclose = () => fail("picture stopped");
    }
  }

  function send(message) {
    window.Engine.hands(message); // only listens while TouchDesigner is not there
    if (socket && socket.readyState === 1) socket.send(JSON.stringify(message));
  }

  // the portal also opens when TouchDesigner is closed (portal.js)
  if (isPortal && navigator.serviceWorker) navigator.serviceWorker.register(new URL("portal.js", here), { scope: "/" }).catch(() => {});

  return {
    open,
    close,
    send,
    setSound(on) {
      sound.on = on;
      fade(1.5);
    },
    meter: () => (sound.on && sound.tdOn ? sound.meter : null),
    nextMic() {
      window.Breath.nextMic();
      listen();
    },
    follow(live, sing, breath) {
      onLive = live;
      onSing = sing;
      onBreath = breath;
    },
    debug: () => ({ sound, pixels }),
  };
})();
