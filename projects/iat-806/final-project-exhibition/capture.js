// capture.js
// the screen capture: press CAPTURE (or the P key) inside the geometry world and the screen flashes, then a scan
// line runs down a card that was made from this moment: your sky ring with the planets, the details of your chart,
// the details of your geometry, your colours, the pattern of your breath over the last 40 seconds, and the live
// geometry picture when TouchDesigner is running.
// "save image" keeps the card as a picture on your own device. nothing is sent anywhere or kept by the page.
//
//   Capture.take()    makes the card and shows it
//   Capture.frame(canvas)   called for every picture that arrives from TouchDesigner (see exhibition.js)
//   Capture.close()   hides it
//   Capture.isOpen()  true while the card is shown

window.Capture = (() => {
  const $ = (id) => document.getElementById(id);
  const layer = $("capture");
  const view = $("capture-view");
  const flash = $("capture-flash");
  const saveBtn = $("capture-save");
  const closeBtn = $("capture-close");
  const stage = $("stage");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const W = 1400; // the card is 1400 x 880 pixels
  const H = 880;
  const CX = 700; // the middle of the ring
  const CY = 470;
  const RING = 300; // the sky ring
  const WINDOW = 262; // the round window with the geometry
  const COLUMN = 280; // the width of the two columns of details, left and right of the ring

  const css = getComputedStyle(document.documentElement);
  const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const INK = color("--ink", "#fdfdfb");
  const ACCENT = color("--accent", "#f0db19");
  const HOVER = color("--hover", "rgb(255, 170, 0)");
  const MUTED = "#8d8d96";
  const FONT = color("--font-display", '"VT323", monospace');

  const card = document.createElement("canvas"); // the finished card
  card.width = W;
  card.height = H;
  view.width = W;
  view.height = H;
  const vctx = view.getContext("2d");
  let scan = 0; // the id of the running scan, so a new capture stops the old one

  // the picture of TouchDesigner is drawn by the graphics card and is gone from the canvas a moment later, so it
  // cannot be copied at any time. geometry-live.js tells us in the moment it has drawn a new picture, and only then
  // is it copied. take() asks for one picture and waits a short time for it.
  const still = document.createElement("canvas"); // the copy of the last picture that was asked for
  let wanted = null; // while take() waits: the function that tells it the picture came
  let haveStill = false;
  function frame(source) {
    if (!wanted || !source || !source.width) return;
    still.width = still.height = Math.min(1000, source.width);
    still.getContext("2d").drawImage(source, 0, 0, still.width, still.height);
    haveStill = true;
    wanted();
    wanted = null;
  }

  // ---------------------------------------------------------------
  // drawing the card
  // ---------------------------------------------------------------
  // angles are counted clockwise from the top, like the sky ring on the screen
  const at = (deg, r) => [CX + r * Math.sin((deg * Math.PI) / 180), CY - r * Math.cos((deg * Math.PI) / 180)];
  const norm = (d) => ((d % 360) + 360) % 360;

  function arcPath(c, from, to, r) {
    c.beginPath();
    c.arc(CX, CY, r, ((from - 90) * Math.PI) / 180, ((to - 90) * Math.PI) / 180);
  }

  function background(c) {
    // dark rows like the screen of the exhibition: #101010 and #000000
    for (let y = 0; y < H; y += 4) {
      c.fillStyle = (y / 4) % 2 === 0 ? "#101010" : "#000000";
      c.fillRect(0, y, W, 4);
    }
  }

  function scanlines(c) {
    c.fillStyle = "rgba(0, 0, 0, 0.28)";
    for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
  }

  function flowerOfLife(c, r) {
    c.strokeStyle = "rgba(253, 253, 251, 0.13)";
    c.lineWidth = 1.5;
    const s = r / 2.2;
    for (let row = -4; row <= 4; row++) {
      for (let col = -5; col <= 5; col++) {
        const x = CX + (col + (row & 1) / 2) * s;
        const y = CY + (row * Math.sqrt(3) * s) / 2;
        if (Math.hypot(x - CX, y - CY) > r + s) continue;
        c.beginPath();
        c.arc(x, y, s, 0, Math.PI * 2);
        c.stroke();
      }
    }
  }

  function skyRing(c, sky) {
    c.lineWidth = 2;
    c.strokeStyle = "rgba(253, 253, 251, 0.5)";
    c.beginPath();
    c.arc(CX, CY, RING - 24, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(CX, CY, RING + 14, 0, Math.PI * 2);
    c.stroke();
    // 27 small steps (the nakshatras) and 12 borders between the signs
    c.beginPath();
    for (let i = 0; i < 27; i++) {
      const a = at((i * 360) / 27, RING - 24);
      const b = at((i * 360) / 27, RING - 14);
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
    }
    c.stroke();
    c.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = at(i * 30, RING - 24);
      const b = at(i * 30, RING + 14);
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
    }
    c.stroke();
    if (sky.moon) {
      c.strokeStyle = ACCENT;
      c.lineWidth = 6;
      arcPath(c, (sky.moon.nakshatra * 360) / 27 + 0.6, ((sky.moon.nakshatra + 1) * 360) / 27 - 0.6, RING - 20);
      c.stroke();
    }
    // the names of the 12 signs. the ones in the lower half are turned so that nothing is upside down.
    const names = typeof Jyotish !== "undefined" ? Jyotish.SIGNS : [];
    c.font = "22px " + FONT;
    c.textAlign = "center";
    c.textBaseline = "middle";
    names.forEach((s, i) => {
      const mid = i * 30 + 15;
      const under = mid > 90 && mid < 270;
      c.save();
      c.translate(CX, CY);
      c.rotate((mid * Math.PI) / 180);
      c.translate(0, -(RING - 5)); // out to the ring, at the angle of the middle of the sign
      if (under) c.rotate(Math.PI); // the lower half is written the other way round, so it reads upright
      c.fillStyle = sky.moon && sky.moon.sign === i ? ACCENT : MUTED;
      c.fillText((typeof s === "string" ? s : s.name).toUpperCase(), 0, 0);
      c.restore();
    });
    // the planets: names that are too close move apart, their lines point to the exact place
    const list = sky.planets.map((p) => ({ ...p, lon: norm(p.lon) })).sort((a, b) => a.lon - b.lon);
    const spot = list.map((p) => p.lon);
    for (let pass = 0; pass < 40; pass++) {
      for (let i = 0; i < spot.length; i++) {
        const j = (i + 1) % spot.length;
        if (i === j) break;
        const gap = spot[j] - spot[i] + (j === 0 ? 360 : 0);
        if (gap < 6) {
          spot[i] -= (6 - gap) / 2;
          spot[j] += (6 - gap) / 2;
        }
      }
    }
    c.font = "28px " + FONT;
    list.forEach((p, i) => {
      const tone = p.name === "Moon" ? ACCENT : p.name === "Sun" ? HOVER : INK;
      c.strokeStyle = tone;
      c.lineWidth = 2;
      const a = at(p.lon, RING + 14);
      const b = at(p.lon, RING + 26);
      const d = at(spot[i], RING + 36);
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.lineTo(d[0], d[1]);
      c.stroke();
      const t = at(spot[i], RING + 52);
      c.fillStyle = tone;
      c.fillText(p.short, t[0], t[1]);
    });
  }

  // the geometry: the live picture when there is one. if not, the flower of life and the name of the solid
  function geometry(c, picture, yours) {
    c.save();
    c.beginPath();
    c.arc(CX, CY, WINDOW, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = "#000";
    c.fillRect(CX - WINDOW, CY - WINDOW, WINDOW * 2, WINDOW * 2);
    if (picture) {
      c.drawImage(picture, CX - WINDOW, CY - WINDOW, WINDOW * 2, WINDOW * 2);
    } else {
      flowerOfLife(c, WINDOW);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = ACCENT;
      const name = (yours.solid || "").toUpperCase();
      let size = 46;
      c.font = size + "px " + FONT;
      while (size > 20 && c.measureText(name).width > WINDOW * 1.6) c.font = --size + "px " + FONT; // long names get smaller
      c.fillText(name, CX, CY - 8);
      c.fillStyle = MUTED;
      c.font = "22px " + FONT;
      c.fillText("THE PICTURE NEEDS THE TD ENGINE", CX, CY + 32);
    }
    c.restore();
    c.strokeStyle = "rgba(253, 253, 251, 0.5)";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(CX, CY, WINDOW, 0, Math.PI * 2);
    c.stroke();
  }

  // a list of rows from the panels of the page: the name on the left, the value on the right.
  // a value that is too long for its row goes on a line of its own.
  function rows(c, id, x, y, width) {
    const box = $(id);
    c.font = "26px " + FONT;
    c.textBaseline = "alphabetic";
    for (let i = 0; i + 1 < box.children.length; i += 2) {
      const key = box.children[i].textContent.toUpperCase();
      const value = box.children[i + 1];
      const dots = [...value.querySelectorAll("i")];
      const words = dots.length ? (value.firstChild ? value.firstChild.textContent : "") : value.textContent;
      const room = width - dots.length * 26;
      c.textAlign = "left";
      c.fillStyle = MUTED;
      c.fillText(key, x, y);
      const long = c.measureText(key).width + c.measureText(words).width + 16 > room;
      if (long) y += 30;
      c.textAlign = "right";
      c.fillStyle = INK;
      c.fillText(words, x + room, y);
      dots.forEach((dot, k) => {
        c.fillStyle = dot.style.background || "#888"; // the colors: small squares
        c.fillRect(x + width - (dots.length - k) * 26 + 4, y - 18, 20, 20);
      });
      y += 38;
    }
    return y;
  }

  function heading(c, words, x, y, tone) {
    c.font = "30px " + FONT;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = tone || ACCENT;
    c.fillText(words, x, y);
    c.fillStyle = "rgba(253, 253, 251, 0.25)";
    c.fillRect(x, y + 10, COLUMN, 2);
    return y + 48;
  }

  // the pattern of the breath: the last 40 seconds. the line is the breath (up = full, down = empty),
  // the gray area is the stillness
  function breath(c, x, y) {
    y = heading(c, "BREATH", x, y);
    const trace = window.Hud.breathTrace();
    const h = 110;
    c.strokeStyle = "rgba(253, 253, 251, 0.25)";
    c.lineWidth = 2;
    c.strokeRect(x, y, COLUMN, h);
    c.font = "24px " + FONT;
    c.textBaseline = "alphabetic";
    if (trace.length < 20) {
      c.textAlign = "center";
      c.fillStyle = MUTED;
      c.fillText("NO BREATH YET", x + COLUMN / 2, y + h / 2 + 8);
    } else {
      const end = trace[trace.length - 1].t;
      const at = (p) => x + COLUMN - ((end - p.t) / 40000) * COLUMN;
      c.fillStyle = "rgba(253, 253, 251, 0.14)";
      c.beginPath();
      c.moveTo(at(trace[0]), y + h);
      for (const p of trace) c.lineTo(at(p), y + h - p.calm * (h - 8));
      c.lineTo(x + COLUMN, y + h);
      c.fill();
      c.strokeStyle = ACCENT;
      c.lineWidth = 3;
      c.beginPath();
      trace.forEach((p, i) => (i ? c.lineTo(at(p), y + h - 4 - p.value * (h - 8)) : c.moveTo(at(p), y + h - 4 - p.value * (h - 8))));
      c.stroke();
    }
    c.textAlign = "left";
    c.fillStyle = MUTED;
    c.fillText("RATE", x, y + h + 32);
    c.fillText("STILLNESS", x, y + h + 62);
    c.textAlign = "right";
    c.fillStyle = INK;
    c.fillText($("v-breath").textContent, x + COLUMN, y + h + 32);
    c.fillText($("v-calm").textContent, x + COLUMN, y + h + 62);
  }

  // your three colors: the main form, the second form and the particles
  function colours(c, x, y) {
    y = heading(c, "COLOURS", x, y);
    const dots = [...$("rows-form").querySelectorAll("i")];
    if (!dots.length) return;
    const size = 82;
    const gap = (COLUMN - size * 3) / 2;
    c.font = "22px " + FONT;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    ["MAIN FORM", "SECOND", "PARTICLES"].forEach((label, k) => {
      const px = x + k * (size + gap);
      c.fillStyle = (dots[k] && dots[k].style.background) || "#888";
      c.fillRect(px, y, size, size);
      c.fillStyle = MUTED;
      c.fillText(label, px + size / 2, y + size + 28);
    });
  }

  function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "  " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  function makeCard() {
    const c = card.getContext("2d");
    background(c);
    const sky = window.Hud.skyNow();
    const picture = haveStill ? still : null;
    const yours = { solid: ($("rows-form").children[1] || {}).textContent || "" };

    skyRing(c, sky);
    geometry(c, picture, yours);

    // the details of the chart (left) and of the geometry (right)
    // the name of the visitor is not on the card: the picture is saved on the computer of the exhibition
    let y = heading(c, sky.personal ? "YOUR CHART" : "THE SKY NOW", 40, 140);
    c.direction = "ltr";
    if ($("rows-you").children.length) {
      y = rows(c, "rows-you", 40, y, COLUMN);
      heading(c, "MANTRA", 40, y + 26);
      rows(c, "rows-voice", 40, y + 26 + 48, COLUMN);
    } else {
      c.font = "26px " + FONT;
      c.textAlign = "left";
      c.fillStyle = MUTED;
      c.fillText("THE SKY OF THIS MOMENT", 40, y);
    }
    y = heading(c, "GEOMETRY", W - 40 - COLUMN, 140);
    rows(c, "rows-form", W - 40 - COLUMN, y, COLUMN);

    breath(c, 40, 570);
    colours(c, W - 40 - COLUMN, 570);

    // the bars at the top and the bottom
    c.font = "30px " + FONT;
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    c.fillStyle = ACCENT;
    c.fillText("● CAPTURE", 40, 52);
    c.textAlign = "center";
    c.fillStyle = INK;
    c.fillText("FINAL PROJECT EXHIBITION", CX, 52);
    c.textAlign = "right";
    c.fillStyle = MUTED;
    c.fillText(stamp(), W - 40, 52);
    c.textAlign = "center";
    c.fillStyle = MUTED;
    c.font = "24px " + FONT;
    c.fillText(sky.personal ? "THE SKY OF YOUR BIRTH  ·  YOUR GEOMETRY" : "THE SKY NOW", CX, H - 12);
    // the corners of a viewfinder
    c.strokeStyle = ACCENT;
    c.lineWidth = 4;
    for (const [x, yy, dx, dy] of [[16, 16, 1, 1], [W - 16, 16, -1, 1], [16, H - 16, 1, -1], [W - 16, H - 16, -1, -1]]) {
      c.beginPath();
      c.moveTo(x + dx * 44, yy);
      c.lineTo(x, yy);
      c.lineTo(x, yy + dy * 44);
      c.stroke();
    }
    scanlines(c);
  }

  // ---------------------------------------------------------------
  // the effect: a flash, then a scan line that draws the card from the top to the bottom.
  // just above the line the picture is still torn: its rows slide sideways.
  // ---------------------------------------------------------------
  const SCAN_MS = 1100;
  const TORN = 70; // how tall the torn part above the line is

  function runScan() {
    const run = ++scan;
    if (calm) {
      vctx.drawImage(card, 0, 0);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      if (run !== scan) return;
      const t = Math.min(1, (now - start) / SCAN_MS);
      const y = t * (H + TORN);
      vctx.clearRect(0, 0, W, H);
      const solid = Math.max(0, Math.min(H, y - TORN));
      if (solid > 0) vctx.drawImage(card, 0, 0, W, solid, 0, 0, W, solid);
      for (let row = Math.max(0, Math.floor(solid)); row < Math.min(H, y); row += 4) {
        const near = (row - solid) / TORN; // 0 at the settled part, 1 at the line
        const slide = Math.round((Math.random() - 0.5) * 60 * near);
        vctx.globalAlpha = 0.35 + 0.65 * (1 - near);
        vctx.drawImage(card, 0, row, W, 4, slide, row, W, 4);
      }
      vctx.globalAlpha = 1;
      if (t < 1) {
        vctx.fillStyle = ACCENT;
        vctx.fillRect(0, Math.min(H - 3, y), W, 3);
        requestAnimationFrame(step);
      } else {
        vctx.clearRect(0, 0, W, H);
        vctx.drawImage(card, 0, 0);
      }
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------
  // the buttons
  // ---------------------------------------------------------------
  async function take() {
    if (!window.Hud) return;
    if (document.fonts && document.fonts.load) {
      try {
        await Promise.race([document.fonts.load("30px VT323"), new Promise((r) => setTimeout(r, 800))]);
      } catch (err) {
        // the font is not important. the page font stays.
      }
    }
    // ask for one picture of TouchDesigner. if none comes (it is not running), the card has no picture.
    haveStill = false;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 450);
      wanted = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    wanted = null;
    makeCard();
    layer.hidden = false;
    stage.classList.add("is-capturing");
    if (!calm) {
      flash.classList.remove("is-on");
      void flash.offsetWidth; // so the flash can start again
      flash.classList.add("is-on");
    }
    runScan();
    saveBtn.focus({ preventScroll: true });
  }

  function close() {
    scan++;
    layer.hidden = true;
    flash.classList.remove("is-on");
    stage.classList.remove("is-capturing");
  }

  function save() {
    card.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement("a");
      const d = new Date();
      const p = (n) => String(n).padStart(2, "0");
      link.download = "my-geometry-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + ".png";
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }, "image/png");
  }

  saveBtn.addEventListener("click", save);
  closeBtn.addEventListener("click", close);
  layer.addEventListener("click", (e) => {
    if (e.target === layer) close();
  });

  return { take, close, frame, isOpen: () => !layer.hidden };
})();
