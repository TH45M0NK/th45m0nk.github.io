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
  // only the local portal looks for TouchDesigner. the website never tries to reach a visitor's computer
  const isPortal = location.hostname === "127.0.0.1" || location.hostname === "localhost";

  const here = document.currentScript.src;
  let socket = null;
  let pixels = null; // the second connection, only for the picture
  let visit = null; // the visitor who is here now
  let onLive = () => {};
  let onSing = () => {};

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
      await ctx.audioWorklet.addModule(new URL("mantra-worklet.js?v=7", here));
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

  function fade(seconds) {
    if (!sound.master) return;
    const live = visit && sound.on && sound.tdOn;
    sound.master.gain.setTargetAtTime(live ? sound.volume : 0, sound.ctx.currentTime, seconds / 3);
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let angle = 0;
  let lastAngle = null;
  function hear(m) {
    if (!sound.node) return;
    const p = m.audio;
    const r = p.Reaction;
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
      open: clamp(0.35 + ((m.memory - 0.08) / 0.12) * r, 0, 1), // more traces in the feedback = a more open mouth
      e8: m.e8,
      reaction: r,
      ground: p.Ground, hum: p.Hum, choir: p.Choir, overtone: p.Overtone,
      high: p.Highlimit, throat: p.Throat, hall: p.Hall, breath: p.Breath, smooth: p.Smooth,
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
    const place = gl.getUniformLocation(show, "place");
    const raw = texture(gl.NEAREST);
    const img = texture(gl.LINEAR);
    const target = gl.createFramebuffer();
    let size = 0;
    return {
      canvas,
      lost: () => gl.isContextLost(),
      draw(data) {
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
        gl.useProgram(show);
        gl.uniform3f(place, x, y, side);
        gl.bindTexture(gl.TEXTURE_2D, img);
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
    fade(1.5);
  }

  const tellAll = (m) => {
    hear(m);
    onLive(m);
  };

  // starts the visit at once, with or without TouchDesigner. gives back what the numbers of the visitor become.
  //   person        from person.js, or null
  //   on.picture()  the first picture of TouchDesigner is there
  //   on.drawn(now) every new picture
  //   on.none(why)  there is no picture (any more): "engine" = TouchDesigner does not run, "moved" = it is open in another window
  //   on.yours(m)   TouchDesigner has made a geometry of the person
  function open(canvas, person, on) {
    close();
    const me = { canvas, person, on, again: 0, recipe: window.Engine.recipe(person && person.message) };
    visit = me;
    sound.voice = person ? person.voice : null;
    window.Engine.start(me.recipe, tellAll);
    startSound()
      .then(() => fade(6))
      .catch(() => {}); // everything else works without sound
    if (isPortal) look(me);
    else on.none("engine");
    return me.recipe.about;
  }

  function look(me) {
    if (visit !== me) return;
    const ws = new WebSocket(TD);
    let shown = false;
    let fromTD = false;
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
      else if (m.type === "yours") me.on.yours(m);
      else if (m.type === "pixels") {
        receive(m);
        if (me.person) ws.send(JSON.stringify(me.person.message)); // only numbers
      }
    };

    function receive(m) {
      const px = new WebSocket(`ws://127.0.0.1:${m.port}/${m.key}`);
      px.binaryType = "arraybuffer";
      pixels = px;
      let newest = null;
      const paint = (now) => {
        const data = newest;
        newest = null;
        if (pixels !== px || !data) return;
        try {
          if (!painter || painter.canvas !== me.canvas) painter = makePainter(me.canvas);
          if (painter.lost()) throw new Error("graphics card lost");
          painter.draw(data);
        } catch (error) {
          painter = null;
          return fail(error.message);
        }
        if (!shown) {
          shown = true;
          clearTimeout(timer);
          me.on.picture();
        }
        me.on.drawn(now);
      };
      px.onmessage = (e) => {
        px.send("k"); // "got it": TouchDesigner never sends more than the page can take
        if (!newest) requestAnimationFrame(paint);
        newest = e.data;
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
    follow(live, sing) {
      onLive = live;
      onSing = sing;
    },
    debug: () => ({ sound, pixels }),
  };
})();
