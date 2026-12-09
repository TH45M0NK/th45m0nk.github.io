// breath.js
// one breath for everything: the mantra, the void in the middle of the particles and the main geometry share this clock.
//
//   1. the finder   looks for the breath of the visitor in two signals at once:
//                     camera      the shoulders rise when somebody breathes in (hands-worker.js measures it)
//                     microphone  the soft noise of the air, without the constant noise of the room
//                   it tries all breathing speeds from 4 to 27 per minute and keeps the one that explains both signals best
//   2. the clock    breathes by itself, calm and slow. when the finder is sure, it glides into the rhythm of the visitor
//   3. stillness    grows slowly while the visitor sits still and breathes, and is gone soon after they move
// nothing is recorded: the microphone only becomes one loudness number, 20 times per second.

window.Breath = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const wrap = (x) => x - Math.round(x); // the shorter way round, -0.5 to 0.5
  const TAU = Math.PI * 2;

  // ---------------------------------------------------------------
  // 1. the finder
  // ---------------------------------------------------------------
  const RATE = 10; // numbers per second
  const WINDOW = 26; // seconds it remembers
  const FADE = 10; // newer seconds count more
  const SPEEDS = Array.from({ length: 40 }, (_, i) => 0.07 * Math.pow(0.45 / 0.07, i / 39)); // breaths per second

  // the best mix of the given waves for a signal (weighted least squares). gives back the mix and how much it explains, 0 to 1
  function fit(waves, y, w) {
    const n = waves.length;
    const m = Array.from({ length: n }, () => new Float64Array(n + 1));
    let sw = 0;
    let sy = 0;
    let syy = 0;
    for (let i = 0; i < y.length; i++) {
      if (!w[i]) continue;
      sw += w[i];
      sy += w[i] * y[i];
      syy += w[i] * y[i] * y[i];
      for (let a = 0; a < n; a++) {
        const v = w[i] * waves[a][i];
        for (let b = a; b < n; b++) m[a][b] += v * waves[b][i];
        m[a][n] += v * y[i];
      }
    }
    for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) m[a][b] = m[b][a];
    const right = m.map((r) => r[n]);
    for (let a = 0; a < n; a++) m[a][a] += 1e-6 * sw + 1e-12;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const k = m[b][a] / m[a][a];
        for (let c = a; c <= n; c++) m[b][c] -= k * m[a][c];
      }
    }
    const x = new Float64Array(n);
    for (let a = n - 1; a >= 0; a--) {
      let v = m[a][n];
      for (let c = a + 1; c < n; c++) v -= m[a][c] * x[c];
      x[a] = v / m[a][a];
    }
    const all = syy - (sy * sy) / (sw || 1);
    const explained = x.reduce((s, v, i) => s + v * right[i], 0) - (sy * sy) / (sw || 1);
    return { x, part: all > 1e-12 ? clamp(explained / all, 0, 1) : 0, size: Math.sqrt(all / (sw || 1)) };
  }

  function makeFinder() {
    const rows = []; // { t, cam, camW, mic, micW }
    let now = { cam: 0, camW: 0, mic: 0, micW: 0 };
    let sure = 0;
    let best = null;
    let outLouder = 1; // 1 = breathing out is louder, -1 = breathing in. learned while the camera is sure
    let steps = 0;
    return {
      // up: how high the shoulders are, in shoulder widths. trust: 0 while the visitor moves
      camera(up, trust) {
        now.cam = up;
        now.camW = trust;
      },
      // air: how loud the breathing noise is, in dB over the quiet room. trust: 0 while somebody speaks
      microphone(air, trust) {
        now.mic = air;
        now.micW = trust;
      },
      // call it RATE times per second. clock: where the clock is now, in breaths
      step(t, clock) {
        rows.push({ t, ...now });
        while (rows.length && t - rows[0].t > WINDOW) rows.shift();
        if (++steps % 3 || t - rows[0].t < 7) return best && { ...best, sure };
        const age = rows.map((r) => r.t - t);
        const old = age.map((a) => Math.exp(a / FADE));
        const one = age.map(() => 1);
        const slope = age.map((a) => a / 10);
        const sum = (a) => a.reduce((x, y) => x + y, 0);
        const total = sum(old);
        const cam = rows.map((r) => r.cam);
        const mic = rows.map((r) => r.mic);
        const camW = rows.map((r, i) => r.camW * old[i]);
        const micW = rows.map((r, i) => r.micW * old[i]);
        // slow drifting is not breathing: take it away first
        const flat = (y, w) => {
          const f = fit([one, slope, slope.map((s) => s * s)], y, w);
          return [y.map((v, i) => v - f.x[0] - f.x[1] * slope[i] - f.x[2] * slope[i] * slope[i]), f.size * Math.sqrt(1 - f.part)];
        };
        const [camY, camSize] = flat(cam, camW);
        const [micY, micSize] = flat(mic, micW);
        const camOk = smooth(0.35, 0.8, sum(camW) / total) * smooth(0.0007, 0.002, camSize); // smaller movements are only camera noise
        const micOk = smooth(0.35, 0.8, sum(micW) / total) * smooth(0.5, 1.6, micSize);
        let top = null;
        if (camOk + micOk > 0.05) {
          for (const f of SPEEDS) {
            const c1 = age.map((a) => Math.cos(TAU * f * a));
            const s1 = age.map((a) => Math.sin(TAU * f * a));
            const C = camOk > 0.02 ? fit([one, c1, s1], camY, camW) : null;
            // the air is heard twice per breath, in and out
            const M = micOk > 0.02 ? fit([one, c1, s1, age.map((a) => Math.cos(2 * TAU * f * a)), age.map((a) => Math.sin(2 * TAU * f * a))], micY, micW) : null;
            const usual = 1 - 0.12 * Math.abs(Math.log2(f / 0.2)); // when two speeds fit equally well, the more usual one wins
            const score = (((C ? C.part * camOk * 1.3 : 0) + (M ? M.part * micOk : 0)) / (camOk * 1.3 + micOk)) * usual;
            if (!top || score > top.score) top = { f, score, C, M };
          }
        }
        let target = 0;
        if (top) {
          // where is the visitor now? 0 = empty, 0.5 = full
          let x = 0;
          let y = 0;
          const vote = (p, w) => {
            x += w * Math.cos(TAU * p);
            y += w * Math.sin(TAU * p);
          };
          const { C, M, f } = top;
          const camPart = C ? C.part * camOk : 0;
          const camPhase = C ? 0.5 - Math.atan2(C.x[2], C.x[1]) / TAU : 0;
          if (C) vote(camPhase, camPart * 1.3);
          if (M) {
            const twice = 0.25 - Math.atan2(M.x[4], M.x[3]) / (2 * TAU); // right, or half a breath wrong
            const big1 = Math.hypot(M.x[1], M.x[2]);
            const big2 = Math.hypot(M.x[3], M.x[4]);
            const loudest = -Math.atan2(M.x[2], M.x[1]) / TAU; // the phase of the louder half
            if (camPart > 0.4 && big1 > 0.3 * big2) outLouder = Math.abs(wrap(camPhase - loudest - 0.75)) < 0.25 ? 1 : -1;
            const byLoud = loudest + (outLouder > 0 ? 0.75 : 0.25);
            const guide = camPart > 0.25 ? camPhase : big1 > 0.3 * big2 ? byLoud : clock;
            const two = big2 > 0.5 * big1 ? (Math.abs(wrap(twice - guide)) < 0.25 ? twice : twice + 0.5) : byLoud;
            vote(two, M.part * micOk);
          }
          best = { phase: Math.atan2(y, x) / TAU, f, at: t, from: { camera: +camPart.toFixed(2), microphone: +(M ? M.part * micOk : 0).toFixed(2) } };
          target = smooth(0.42, 0.68, top.score) * smooth(0.15, 0.6, camOk + micOk) * smooth(7, 13, t - rows[0].t);
        }
        sure += (target - sure) * (target > sure ? 0.12 : 0.2);
        return best && { ...best, sure };
      },
    };
  }

  // ---------------------------------------------------------------
  // 2. the clock
  // ---------------------------------------------------------------
  function makeClock() {
    const c = { cycle: 0, f: 0.1, value: 0, sure: 0 };
    return {
      state: c,
      // own: how long a breath takes without a visitor, in seconds. seen: from the finder, or null
      step(dt, t, own, seen) {
        const s = seen && t - seen.at < 3 ? seen.sure : 0;
        c.sure = s;
        const follow = smooth(0.3, 0.6, s);
        const f = 1 / own + (follow ? (clamp(seen.f, 0.07, 0.45) - 1 / own) * follow : 0);
        c.f += (f - c.f) * (1 - Math.exp(-dt / 2.5));
        // it only goes a little faster or slower until both are together. it never jumps and never goes back
        const off = follow ? wrap(seen.phase + seen.f * (t - seen.at) - c.cycle) : 0;
        c.cycle += dt * c.f * (1 + clamp(off * 3, -0.45, 0.45) * follow);
        c.value = 0.5 - 0.5 * Math.cos(TAU * c.cycle); // 0 = empty, 1 = full
        return c;
      },
    };
  }

  // ---------------------------------------------------------------
  // the microphone: one number for the air, without the noise of the room
  // ---------------------------------------------------------------
  // the mantra is below 750 Hz and breathing is mostly above it, so even a mantra that leaks out of the headphones does not disturb
  const LOW = 900;
  const HIGH = 6000;
  const BANDS = 14;
  function makeEar(rate, bins) {
    const edge = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((LOW * Math.pow(Math.min(HIGH, rate * 0.46) / LOW, i / BANDS) * bins * 2) / rate));
    const floor = new Float64Array(BANDS).fill(-200);
    const soft = new Float64Array(BANDS).fill(-200);
    let air = 0;
    let talk = 0;
    // db: the spectrum of this moment
    return (db, dt) => {
      let sum = 0;
      let rough = 0;
      for (let b = 0; b < BANDS; b++) {
        let p = 0;
        let l = 0;
        const n = Math.max(1, edge[b + 1] - edge[b]);
        for (let i = edge[b]; i < edge[b] + n; i++) {
          const d = Math.max(-140, db[i]);
          p += Math.pow(10, d / 10) / n;
          l += d / n;
        }
        const level = 10 * Math.log10(p + 1e-14);
        rough += (level - l) / BANDS; // a voice has sharp tones, air has none
        if (soft[b] < -190) soft[b] = floor[b] = level;
        soft[b] += (level - soft[b]) * (1 - Math.exp(-dt / 0.25));
        // the quietest moments are the room: the floor falls at once and rises slowly
        floor[b] = soft[b] < floor[b] ? floor[b] + (soft[b] - floor[b]) * (1 - Math.exp(-dt / 0.3)) : floor[b] + Math.min(soft[b] - floor[b], 0.35 * dt);
        sum += clamp(soft[b] - floor[b] - 0.7, 0, 18) / BANDS;
      }
      air += (sum - air) * (1 - Math.exp(-dt / 0.2));
      talk = rough > 6.5 || sum > 16 ? 1 : talk * Math.exp(-dt / 1.2);
      return { air, trust: 1 - smooth(0.2, 0.7, talk) };
    };
  }

  // ---------------------------------------------------------------
  // everything together
  // ---------------------------------------------------------------
  const SEND_MS = 33;
  const mic = { stream: null, node: null, data: null, ear: null, label: "", wanted: "good" };
  const body = { up: 0, speed: 0, at: -1e9, hand: 0, handAt: -1e9 };
  let finder = makeFinder();
  let clock = makeClock();
  let calm = 0;
  let restless = 0;
  let timer = 0;
  let last = 0;
  let count = 0;
  let own = 10;
  let stillTime = 45;
  let seen = null;
  let air = { air: 0, trust: 0 };

  function look() {
    const ms = performance.now();
    const dt = Math.min(0.25, (ms - last) / 1000);
    const t = ms / 1000;
    last = ms;
    if (mic.node) {
      mic.node.getFloatFrequencyData(mic.data);
      if (mic.data[40] > -Infinity) air = mic.ear(mic.data, dt);
    }
    const here = ms - body.at < 700;
    const hand = ms - body.handAt < 300 ? body.hand : 0;
    // moving: hands that do something, or the whole body. breathing alone stays under it
    const busy = Math.max(smooth(0.1, 0.3, hand), here ? smooth(0.05, 0.16, body.speed) : 0);
    restless += (busy - restless) * (1 - Math.exp(-dt / (busy > restless ? 0.25 : 1)));
    if (++count % 3 === 0) {
      finder.camera(body.up, here ? 1 - smooth(0.1, 0.5, restless) : 0);
      finder.microphone(air.air, mic.node ? air.trust : 0);
      seen = finder.step(t, clock.state.cycle);
    }
    const c = clock.step(dt, t, own, seen);
    if (here && restless < 0.35) calm += (dt / stillTime) * (0.55 + 0.45 * c.sure);
    else calm *= Math.exp((-dt * (here ? restless : 0.5)) / 2.5);
    calm = clamp(calm, 0, 1);
    tell({ cycle: c.cycle, f: c.f, value: c.value, sure: c.sure, calm: calm * calm * (3 - 2 * calm) });
  }
  let tell = () => {};

  // a headset that is connected by Bluetooth plays music in telephone quality while its microphone is open. so the
  // breath is heard with another microphone if there is one. the key M changes it
  const PHONE = /hands-free|handsfree|bluetooth|\(bt\)|headset|airpods|buds/i;
  async function openMic(ctx) {
    closeMic();
    if (mic.wanted === "off" || !navigator.mediaDevices) return "off";
    const mine = (mic.turn = (mic.turn || 0) + 1);
    const get = (id) =>
      navigator.mediaDevices.getUserMedia({
        // these three would take the breath for noise and remove it
        audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    let list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    let stream = null;
    const real = () => list.filter((d) => d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications");
    if (!list.some((d) => d.label)) {
      stream = await get(); // the names are only known after the visitor has allowed it
      list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    }
    const head = real().find((d) => PHONE.test(d.label));
    const pick = mic.wanted === "head" ? head : real().find((d) => !PHONE.test(d.label));
    const open = stream && stream.getAudioTracks()[0];
    if (pick && (!open || open.getSettings().deviceId !== pick.deviceId)) {
      if (stream) stream.getTracks().forEach((x) => x.stop());
      stream = await get(pick.deviceId);
    } else if (!stream) stream = await get();
    if (mine !== mic.turn) {
      stream.getTracks().forEach((x) => x.stop()); // closed or changed meanwhile
      return mic.label;
    }
    mic.stream = stream;
    mic.hasHead = !!head && real().length > 1;
    mic.label = PHONE.test(stream.getAudioTracks()[0].label) ? "headset" : "on";
    mic.node = ctx.createAnalyser();
    mic.node.fftSize = 2048;
    mic.node.smoothingTimeConstant = 0;
    mic.data = new Float32Array(mic.node.frequencyBinCount);
    mic.source = ctx.createMediaStreamSource(stream);
    mic.source.connect(mic.node); // it goes nowhere else: it is never heard and never saved
    mic.ear = makeEar(ctx.sampleRate, mic.node.frequencyBinCount);
    return mic.label;
  }
  function closeMic() {
    mic.turn = (mic.turn || 0) + 1;
    if (mic.source) mic.source.disconnect();
    if (mic.stream) mic.stream.getTracks().forEach((x) => x.stop());
    mic.stream = mic.node = mic.source = mic.ear = null;
    mic.label = "off";
    air = { air: 0, trust: 0 };
  }

  return {
    start(onBreath) {
      tell = onBreath;
      finder = makeFinder();
      clock = makeClock();
      seen = null;
      calm = restless = 0;
      body.at = body.handAt = -1e9;
      last = performance.now();
      clearInterval(timer);
      timer = setInterval(look, SEND_MS);
    },
    stop() {
      clearInterval(timer);
      timer = 0;
      closeMic();
    },
    openMic,
    // the next choice: the good microphone, the headset (if there is one), off
    nextMic() {
      mic.wanted = mic.wanted === "good" ? (mic.hasHead ? "head" : "off") : mic.wanted === "head" ? "off" : "good";
      return mic.wanted;
    },
    // up: height of the shoulders. speed: movement of the body. both in shoulder widths
    body(up, speed) {
      Object.assign(body, { up, speed, at: performance.now() });
    },
    // the speed of the faster hand, in picture heights per second
    hand(speed) {
      Object.assign(body, { hand: speed, handAt: performance.now() });
    },
    settings(breath, still) {
      if (breath) own = clamp(breath, 4, 30);
      if (still) stillTime = still < 0 ? Infinity : clamp(still, 5, 300); // below 0 = switched off in TouchDesigner
    },
    debug: () => ({ seen, calm, restless, air, mic: mic.label, body: { ...body } }),
    parts: { makeFinder, makeClock, makeEar, RATE },
  };
})();
