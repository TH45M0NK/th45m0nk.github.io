// geometry-live.js
// the geometry world: the running TouchDesigner picture inside the exhibition window, and the mantra that is
// made live from its values.
//
// how it works:
//   1. the page asks TouchDesigner (on this same computer) for the picture. every frame arrives complete, pixel by
//      pixel. there is no video compression, so the lines and particles look the same as in TouchDesigner.
//   2. TouchDesigner also sends its live numbers 20 times per second: rotation, movement, feedback, chord...
//   3. the mantra (mantra-worklet.js) follows those numbers slowly. nothing is recorded, every moment is new.
// on any other computer TouchDesigner is not there, and connect() simply says so.

window.GeometryLive = (() => {
  const TD = "ws://127.0.0.1:9981";
  const WAIT_MS = 20000; // the browser may first ask for permission to reach this computer

  // on the public website only the exhibition computer looks for TouchDesigner, so visitors never get a
  // permission question. open the page once with #exhibition at the end of the address to mark a computer
  // (#visitor takes the mark away). the local page (127.0.0.1) always works.
  function isExhibitionComputer() {
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") return true;
    try {
      if (location.hash === "#exhibition") localStorage.setItem("exhibition", "on");
      if (location.hash === "#visitor") localStorage.removeItem("exhibition");
      return localStorage.getItem("exhibition") === "on";
    } catch (error) {
      return location.hash === "#exhibition";
    }
  }
  isExhibitionComputer();

  const here = document.currentScript.src;
  let socket = null;
  let pixels = null; // the second connection, only for the picture
  let onEnd = null;

  // ---------------------------------------------------------------
  // the sound
  // ---------------------------------------------------------------
  const sound = { ctx: null, node: null, master: null, on: true, tdOn: true, volume: 0.7, meter: null };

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
      await ctx.audioWorklet.addModule(new URL("mantra-worklet.js?v=4", here));
      sound.node = new AudioWorkletNode(ctx, "mantra", { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
      sound.master = ctx.createGain();
      sound.master.gain.value = 0;
      const limit = ctx.createDynamicsCompressor(); // a safety net, so it can never distort
      limit.threshold.value = -6;
      limit.ratio.value = 12;
      const echo = hall(ctx);
      sound.node.connect(sound.master, 0);
      sound.node.connect(echo, 1).connect(sound.master);
      sound.meter = ctx.createAnalyser();
      sound.meter.fftSize = 32768;
      sound.master.connect(limit).connect(sound.meter).connect(ctx.destination);
    }
    await sound.ctx.resume();
  }

  function fade(seconds) {
    if (!sound.master) return;
    const live = pixels && sound.on && sound.tdOn;
    sound.master.gain.setTargetAtTime(live ? sound.volume : 0, sound.ctx.currentTime, seconds / 3);
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let angle = 0;
  let lastAngle = null;
  function hear(m) {
    if (!sound.node) return;
    const p = m.audio;
    const r = p.Reaction;
    // the rotation goes from 359 back to 0. count it on, so the sound never jumps
    if (lastAngle !== null) angle += ((m.angle - lastAngle + 540) % 360) - 180;
    lastAngle = m.angle;
    sound.node.port.postMessage({
      root: p.Root * clamp(Math.pow(2 / Math.max(0.1, m.scale), 0.3 * r), 0.75, 1.3), // bigger geometry = deeper
      chord: m.chord,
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

  function close(reason) {
    const tell = onEnd;
    onEnd = null;
    const s = socket;
    const p = pixels;
    socket = pixels = null;
    fade(1.5);
    if (s) s.close();
    if (p) p.close();
    lastAngle = null;
    if (tell) tell(reason);
  }

  // gives back a promise: ready when the first picture is drawn on the canvas.
  // drawn(now) is called for every new picture, ended(reason) when TouchDesigner stops
  function connect(canvas, ended, drawn) {
    close();
    if (!isExhibitionComputer()) return Promise.reject(new Error("not the exhibition computer"));
    startSound().catch(() => {}); // the picture still works without sound
    return new Promise((resolve, reject) => {
      if (!painter || painter.canvas !== canvas) painter = makePainter(canvas);
      let done = false;
      const ws = new WebSocket(TD);
      socket = ws;
      const fail = (why) => {
        if (socket !== ws) return;
        clearTimeout(timer);
        if (!done) {
          done = true;
          close();
          reject(new Error(why));
        } else close(why);
      };
      const timer = setTimeout(() => fail("timeout"), WAIT_MS);
      ws.onopen = () => ws.send(JSON.stringify({ type: "hello", want: "pixels" }));
      ws.onerror = () => fail("not running");
      ws.onclose = () => fail("stopped");
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "live") hear(m);
        else if (m.type === "moved") fail("opened somewhere else");
        else if (m.type === "pixels" && socket === ws) receive(m);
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
          if (painter.lost()) {
            painter = null;
            return fail("graphics card lost");
          }
          painter.draw(data);
          if (!done) {
            done = true;
            clearTimeout(timer);
            onEnd = ended;
            fade(6);
            resolve();
          }
          if (drawn) drawn(now);
        };
        px.onmessage = (e) => {
          px.send("k"); // "got it": TouchDesigner never sends more than the page can take
          if (!newest) requestAnimationFrame(paint);
          newest = e.data;
        };
        px.onerror = px.onclose = () => fail("picture stopped");
      }
    });
  }

  return {
    connect,
    close,
    setSound(on) {
      sound.on = on;
      fade(1.5);
    },
    debug: () => ({ sound, pixels }),
  };
})();
