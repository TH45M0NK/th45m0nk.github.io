// scenery.js
// The stone architecture of the island: walls, towers and the gatehouse.
// Everything is a "box" seen in isometric view: a top and two sides, drawn with a few polygons
// and then given stone lines, windows and banners. An original purple gothic style.
//
// Two ways to use a box:
//   drawBox(g, project, ...)   paints it straight onto a picture (used for the walls at the back)
//   boxImage(w, d, h, deco)    paints it once into its own small picture, so it can stand in the
//                              game like a prop and be hidden behind (or in front of) the characters

const STONE = { top: "#7a76a0", left: "#55517a", right: "#403d60", line: "#2e2b48", glow: "#ffd85a" };

// a box from (x, y) with size w x d on the ground, from height z0 up to z1 (in pixels).
// project(x, y, z) says where a ground position and a height land on the picture.
function drawBox(g, project, x, y, w, d, z0, z1, cols, bricks) {
  const c = cols || STONE;
  const P = (px, py, pz) => project(px, py, pz);
  g.noStroke();
  // the two sides that face the viewer, then the top
  g.fill(c.left);
  quadOf(g, P(x, y + d, z1), P(x + w, y + d, z1), P(x + w, y + d, z0), P(x, y + d, z0));
  g.fill(c.right);
  quadOf(g, P(x + w, y, z1), P(x + w, y + d, z1), P(x + w, y + d, z0), P(x + w, y, z0));
  g.fill(c.top);
  quadOf(g, P(x, y, z1), P(x + w, y, z1), P(x + w, y + d, z1), P(x, y + d, z1));
  if (bricks === false) return;
  // stone courses: a line every 4 pixels of height, with short joints between them
  g.stroke(c.line);
  g.strokeWeight(1);
  for (let z = z0 + 4; z < z1; z += 4) {
    const a = P(x, y + d, z);
    const b = P(x + w, y + d, z);
    g.line(a.x, a.y, b.x, b.y);
    const e = P(x + w, y, z);
    g.line(b.x, b.y, e.x, e.y);
    const joint = ((z - z0) / 4) % 2 ? 0.3 : 0.7;
    const j1 = P(x + w * joint, y + d, z);
    const j2 = P(x + w * joint, y + d, z - 4);
    g.line(j1.x, j1.y, j2.x, j2.y);
    const k1 = P(x + w, y + d * joint, z);
    const k2 = P(x + w, y + d * joint, z - 4);
    g.line(k1.x, k1.y, k2.x, k2.y);
  }
  // a light edge on top so the shape reads clearly
  g.stroke(255, 255, 255, 50);
  const t1 = P(x, y + d, z1);
  const t2 = P(x + w, y + d, z1);
  const t3 = P(x + w, y, z1);
  g.line(t1.x, t1.y, t2.x, t2.y);
  g.line(t2.x, t2.y, t3.x, t3.y);
  g.noStroke();
}

function quadOf(g, a, b, c, d) {
  g.quad(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
}

// a window on one face of a box (face "y" = the side facing down-left, "x" = down-right)
function windowOn(g, project, face, fixed, u, z, uw, zh, color) {
  const P = (a, b) => (face === "y" ? project(a, fixed, b) : project(fixed, a, b));
  g.noStroke();
  g.fill(20, 14, 36);
  quadOf(g, P(u - 0.6, z - 1), P(u + uw + 0.6, z - 1), P(u + uw + 0.6, z + zh + 1), P(u - 0.6, z + zh + 1));
  g.fill(color || STONE.glow);
  quadOf(g, P(u, z), P(u + uw, z), P(u + uw, z + zh), P(u, z + zh));
  g.fill(20, 14, 36, 160);
  const m = P(u + uw / 2, z);
  const m2 = P(u + uw / 2, z + zh);
  g.stroke(20, 14, 36);
  g.line(m.x, m.y, m2.x, m2.y);
  g.noStroke();
}

// the small box for the top of a wall: little blocks standing up like teeth
function merlons(g, project, x, y, w, d, z, count, along) {
  for (let i = 0; i < count; i++) {
    const k = (i + 0.5) / count;
    const mx = along === "x" ? x + w * k - 2 : x;
    const my = along === "x" ? y : y + d * k - 2;
    drawBox(g, project, mx, my, along === "x" ? 4 : w, along === "x" ? d : 4, z, z + 4, STONE, false);
  }
}

// a tower: a tall box with a crenellated top and glowing windows.
// ruined = true gives it a broken top and no lights
function towerImage(size, height, ruined) {
  return boxImage(size, size, height, (g, P) => {
    const t = size;
    if (!ruined) {
      windowOn(g, P, "y", t, t * 0.3, height * 0.55, 3, 6);
      windowOn(g, P, "x", t, t * 0.35, height * 0.55, 3, 6);
      windowOn(g, P, "y", t, t * 0.66, height * 0.25, 3, 5);
    } else {
      windowOn(g, P, "y", t, t * 0.4, height * 0.5, 3, 6, "#3b3560");
    }
    // the top rim, a little wider than the tower
    drawBox(g, P, -1, -1, t + 2, t + 2, height, height + 3, STONE, false);
    if (ruined) {
      // a bite taken out of the rim, and a fallen stone
      g.fill(30, 26, 52);
      quadOf(g, P(t * 0.5, t + 1, height + 3), P(t + 1, t + 1, height + 3), P(t + 1, t + 1, height - 1), P(t * 0.5, t + 1, height - 1));
    } else {
      merlons(g, P, 0, 0, t, t, height + 3, 3, "x");
      merlons(g, P, 0, 0, t, t, height + 3, 3, "y");
      // a pointed purple roof flame at the top: a small lamp
      g.fill("#8a5cf0");
      const c = P(t / 2, t / 2, height + 9);
      g.rect(round(c.x) - 1, round(c.y) - 3, 3, 4);
      g.fill("#e6d6ff");
      g.rect(round(c.x), round(c.y) - 2, 1, 2);
    }
  });
}

// the gatehouse: a wide tower with an arched gate, two banners and lit windows
function gateImage(size, height) {
  return boxImage(size, size, height, (g, P) => {
    const t = size;
    // the arched gate on the down-left face
    const u0 = t * 0.3;
    const u1 = t * 0.7;
    g.noStroke();
    g.fill(10, 6, 22);
    quadOf(g, P(u0, t, 0), P(u1, t, 0), P(u1, t, 15), P(u0, t, 15));
    const a = P(u0, t, 15);
    const b = P(u1, t, 15);
    const apex = P((u0 + u1) / 2, t, 21);
    g.triangle(a.x, a.y, b.x, b.y, apex.x, apex.y);
    // a lighter frame around it
    g.stroke(STONE.top);
    const f0 = P(u0, t, 0);
    g.line(f0.x, f0.y, a.x, a.y);
    g.line(a.x, a.y, apex.x, apex.y);
    g.line(apex.x, apex.y, b.x, b.y);
    const f1 = P(u1, t, 0);
    g.line(b.x, b.y, f1.x, f1.y);
    g.noStroke();
    // two purple banners with a gold crescent
    for (const u of [t * 0.14, t * 0.82]) {
      g.fill("#5b2f9e");
      quadOf(g, P(u, t, 26), P(u + 3, t, 26), P(u + 3, t, 12), P(u, t, 12));
      g.fill("#e2b341");
      const m = P(u + 1.5, t, 20);
      g.rect(round(m.x) - 1, round(m.y) - 1, 2, 3);
      g.fill(STONE.left);
      g.rect(round(m.x), round(m.y) - 1, 1, 2);
    }
    windowOn(g, P, "x", t, t * 0.25, height * 0.62, 3, 6);
    windowOn(g, P, "x", t, t * 0.65, height * 0.62, 3, 6);
    windowOn(g, P, "y", t, t * 0.46, height * 0.7, 3, 6);
    drawBox(g, P, -1, -1, t + 2, t + 2, height, height + 3, STONE, false);
    merlons(g, P, 0, 0, t, t, height + 3, 4, "x");
    merlons(g, P, 0, 0, t, t, height + 3, 4, "y");
  });
}

// paints one box into a picture of its own. Returns { img, ox, oy }:
// ox, oy = where the front corner of the box sits inside the picture (the point that touches the ground)
function boxImage(w, d, h, deco) {
  const extra = 12;
  const gw = ceil((w + d) * KX) + 6;
  const gh = ceil((w + d) * KY) + h + extra + 6;
  const g = createGraphics(gw, gh);
  g.pixelDensity(1);
  g.noSmooth();
  g.drawingContext.imageSmoothingEnabled = false;
  const origin = { x: d * KX + 3, y: h + extra + 3 };
  const P = (x, y, z) => ({ x: origin.x + (x - y) * KX, y: origin.y + (x + y) * KY - (z || 0) });
  drawBox(g, P, 0, 0, w, d, 0, h, STONE, true);
  if (deco) deco(g, P);
  const front = P(w, d, 0);
  return { img: g, ox: front.x, oy: front.y };
}
