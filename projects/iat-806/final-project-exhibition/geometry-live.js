// geometry-live.js
// the geometry world: the running TouchDesigner picture inside the exhibition window, and the mantra that is
// made live from its values.
//
// how it works:
//   1. the page asks TouchDesigner (on this same computer) for the picture. the two then talk directly (WebRTC).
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
  let peer = null;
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
      await ctx.audioWorklet.addModule(new URL("mantra-worklet.js?v=3", here));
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
    const live = peer && sound.on && sound.tdOn;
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
  function close(reason) {
    const tell = onEnd;
    onEnd = null;
    const s = socket;
    const p = peer;
    socket = peer = null;
    fade(1.5);
    if (s) s.close();
    if (p) p.close();
    lastAngle = null;
    if (tell) tell(reason);
  }

  // WebRTC starts carefully, with a small and blurry picture, because it expects the internet. both sides are on
  // this computer, so we ask for the full quality at once (kbps is the Picture Quality set in TouchDesigner)
  function fullQuality(sdp, kbps) {
    const out = [];
    let video = false;
    for (const line of sdp.split("\r\n")) {
      out.push(line);
      if (line.startsWith("m=")) video = line.startsWith("m=video");
      if (!video) continue;
      // b=AS lifts the encoder's own limit (about 2 Mb/s), which would shrink the picture
      if (line.startsWith("c=")) out.push("b=AS:" + kbps);
      const vp8 = line.match(/^a=rtpmap:(\d+) VP8\/90000/);
      if (vp8) {
        const low = Math.round(kbps * 0.6);
        out.push(`a=fmtp:${vp8[1]} x-google-min-bitrate=${low};x-google-start-bitrate=${kbps};x-google-max-bitrate=${kbps}`);
      }
    }
    return out.join("\r\n");
  }

  // gives back a promise: ready when the first picture is visible in the video element
  function connect(video, ended) {
    close();
    if (!isExhibitionComputer()) return Promise.reject(new Error("not the exhibition computer"));
    startSound().catch(() => {}); // the picture still works without sound
    return new Promise((resolve, reject) => {
      let done = false;
      const ws = new WebSocket(TD);
      const pc = new RTCPeerConnection();
      socket = ws;
      peer = pc;
      const early = []; // addresses that arrive before the offer is in place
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
      ws.onopen = () => ws.send(JSON.stringify({ type: "hello" }));
      ws.onerror = () => fail("not running");
      ws.onclose = () => fail("stopped");
      ws.onmessage = async (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "live") hear(m);
        else if (m.type === "moved") fail("opened somewhere else");
        else if (m.type === "offer") {
          await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
          await pc.setLocalDescription(await pc.createAnswer());
          ws.send(JSON.stringify({ type: "answer", sdp: fullQuality(pc.localDescription.sdp, m.kbps || 30000) }));
          early.splice(0).forEach((c) => pc.addIceCandidate(c).catch(() => {}));
        } else if (m.type === "ice") {
          const c = { candidate: m.candidate, sdpMLineIndex: m.line, sdpMid: m.mid };
          if (pc.remoteDescription) pc.addIceCandidate(c).catch(() => {});
          else early.push(c);
        }
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: "ice", candidate: e.candidate.candidate, line: e.candidate.sdpMLineIndex, mid: e.candidate.sdpMid }));
        }
      };
      pc.onconnectionstatechange = () => pc.connectionState === "failed" && fail("connection lost");
      pc.ontrack = (e) => {
        if ("jitterBufferTarget" in e.receiver) e.receiver.jitterBufferTarget = 0; // show every frame as soon as it is here
        video.srcObject = e.streams[0] || new MediaStream([e.track]);
        const ready = () => {
          if (done || peer !== pc) return;
          done = true;
          clearTimeout(timer);
          onEnd = ended;
          fade(6);
          resolve();
        };
        video.play().catch(() => {});
        video.requestVideoFrameCallback(ready);
        // browsers sometimes forget to announce the first picture, or to start playing. look for ourselves too
        const look = setInterval(() => {
          if (done || peer !== pc) return clearInterval(look);
          if (video.paused) video.play().catch(() => {});
          else if (video.readyState >= 2 && video.videoWidth > 2) ready();
        }, 250);
      };
    });
  }

  return {
    connect,
    close,
    setSound(on) {
      sound.on = on;
      fade(1.5);
    },
    debug: () => ({ sound, peer }),
  };
})();
