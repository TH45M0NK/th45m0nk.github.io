// shapes.js
// every sign has its own sacred geometry.
// the element of the sign picks the family (fire = tetrahedron, earth = cube, air = octahedron, water = icosahedron),
// and the three signs of an element are the solid, a variation of it, and a relative of it.

const PHI = (1 + Math.sqrt(5)) / 2; // the golden ratio

// all the points you get by moving the numbers around and flipping their signs.
// (1, 1, 0) gives 12 points, (0, 1, 2) gives 24 points
function everyPoint(numbers) {
  const found = {};
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const order of orders) {
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        for (const sz of [1, -1]) {
          const p = [numbers[order[0]] * sx, numbers[order[1]] * sy, numbers[order[2]] * sz, 0];
          found[p.map((n) => n.toFixed(4)).join(",")] = p.map((n) => n + 0); // + 0 turns -0 into 0
        }
      }
    }
  }
  return Object.values(found);
}

// only the points that go around in a circle (a, b, c), (b, c, a), (c, a, b)
function cyclicPoints(a, b, c) {
  const found = {};
  for (const [x, y, z] of [[a, b, c], [b, c, a], [c, a, b]]) {
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        for (const sz of [1, -1]) {
          const p = [x * sx, y * sy, z * sz, 0];
          found[p.map((n) => n.toFixed(4)).join(",")] = p.map((n) => n + 0);
        }
      }
    }
  }
  return Object.values(found);
}

function between(a, b) {
  let total = 0;
  for (let i = 0; i < 4; i++) total += (a[i] - b[i]) * (a[i] - b[i]);
  return Math.sqrt(total);
}

// the lines of a solid: we join the points that are closest to each other.
// "length" can be given when the lines are not the shortest distance (the stella octangula).
function makeShape(name, points, length) {
  let closest = length;
  if (!closest) {
    closest = Infinity;
    for (let a = 0; a < points.length; a++) {
      for (let b = a + 1; b < points.length; b++) closest = Math.min(closest, between(points[a], points[b]));
    }
  }
  const lines = [];
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      if (Math.abs(between(points[a], points[b]) - closest) < closest * 0.02) lines.push([a, b]);
    }
  }
  // make every shape the same size: the farthest point is 1 away from the middle
  let biggest = 0;
  for (const p of points) biggest = Math.max(biggest, Math.hypot(p[0], p[1], p[2], p[3]));
  return { name: name, fourD: points.some((p) => p[3] !== 0), points: points.map((p) => p.map((n) => n / biggest)), lines: lines };
}

function makeShapes() {
  const cube = everyPoint([1, 1, 1]);

  // the tetrahedron is half of the cube corners: the ones with an even number of minus signs
  const half = cube.filter((p) => p[0] * p[1] * p[2] > 0);

  // the tesseract is a cube in 4 dimensions: 16 points, every one is + or - 1
  const tesseract = [];
  for (let m = 0; m < 16; m++) {
    tesseract.push([m & 1 ? 1 : -1, m & 2 ? 1 : -1, m & 4 ? 1 : -1, m & 8 ? 1 : -1]);
  }

  const rhombic = cube.concat([[2, 0, 0, 0], [-2, 0, 0, 0], [0, 2, 0, 0], [0, -2, 0, 0], [0, 0, 2, 0], [0, 0, -2, 0]]);

  return {
    Tetrahedron: makeShape("Tetrahedron", half),
    "Stella Octangula": makeShape("Stella Octangula", cube, 2 * Math.SQRT2), // two tetrahedra in one cube
    "Truncated Tetrahedron": makeShape("Truncated Tetrahedron", everyPoint([3, 1, 1]).filter((p) => p[0] * p[1] * p[2] > 0)),
    Cube: makeShape("Cube", cube),
    Tesseract: makeShape("Tesseract", tesseract),
    "Rhombic Dodecahedron": makeShape("Rhombic Dodecahedron", rhombic),
    Octahedron: makeShape("Octahedron", everyPoint([1, 0, 0])),
    Cuboctahedron: makeShape("Cuboctahedron", everyPoint([1, 1, 0])),
    "Truncated Octahedron": makeShape("Truncated Octahedron", everyPoint([0, 1, 2])),
    Icosahedron: makeShape("Icosahedron", cyclicPoints(0, 1, PHI)),
    Icosidodecahedron: makeShape("Icosidodecahedron", everyPoint([0, 0, PHI]).concat(cyclicPoints(0.5, PHI / 2, (PHI * PHI) / 2))),
    Dodecahedron: makeShape("Dodecahedron", cube.concat(cyclicPoints(0, 1 / PHI, PHI))),
  };
}

// the sign, its element, and the geometry that belongs to it
const SIGN_SHAPES = [
  { sign: "Aries", element: "Fire", shape: "Tetrahedron" },
  { sign: "Taurus", element: "Earth", shape: "Cube" },
  { sign: "Gemini", element: "Air", shape: "Octahedron" },
  { sign: "Cancer", element: "Water", shape: "Icosahedron" },
  { sign: "Leo", element: "Fire", shape: "Stella Octangula" },
  { sign: "Virgo", element: "Earth", shape: "Tesseract" },
  { sign: "Libra", element: "Air", shape: "Cuboctahedron" },
  { sign: "Scorpio", element: "Water", shape: "Icosidodecahedron" },
  { sign: "Sagittarius", element: "Fire", shape: "Truncated Tetrahedron" },
  { sign: "Capricorn", element: "Earth", shape: "Rhombic Dodecahedron" },
  { sign: "Aquarius", element: "Air", shape: "Truncated Octahedron" },
  { sign: "Pisces", element: "Water", shape: "Dodecahedron" },
];

// draws a shape on a canvas. time is in seconds, and the shape turns slowly with it.
function drawShape(canvas, shape, time) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const spin = time * 0.35; // turning around the up axis
  const tilt = 0.45 + Math.sin(time * 0.2) * 0.12; // tilting a little forward and back
  const flat4 = time * 0.3; // the tesseract also turns in its 4th dimension
  const size = Math.min(w, h) * 0.36;

  // turn every point, then flatten it to the screen
  const flat = shape.points.map((p) => {
    let [x, y, z, v] = p;
    if (shape.fourD) {
      // 4th dimension: turn x and v, then push the point into 3D (far points in v get smaller)
      const x4 = x * Math.cos(flat4) - v * Math.sin(flat4);
      const v4 = x * Math.sin(flat4) + v * Math.cos(flat4);
      const squash = 1.6 / (2.2 - v4);
      x = x4 * squash;
      y = y * squash;
      z = z * squash;
    }
    // turn around the up axis
    const x1 = x * Math.cos(spin) + z * Math.sin(spin);
    const z1 = -x * Math.sin(spin) + z * Math.cos(spin);
    // tilt
    const y2 = y * Math.cos(tilt) - z1 * Math.sin(tilt);
    const z2 = y * Math.sin(tilt) + z1 * Math.cos(tilt);
    const near = 1 / (3 - z2); // closer points look a bit bigger
    return { x: w / 2 + x1 * size * near * 3, y: h / 2 + y2 * size * near * 3, z: z2 };
  });

  ctx.lineWidth = 1.2;
  for (const l of shape.lines) {
    const a = flat[l[0]];
    const b = flat[l[1]];
    const depth = (a.z + b.z) / 2; // far lines are dimmer
    ctx.strokeStyle = "rgba(253, 253, 251, " + (0.35 + 0.4 * (depth + 1) / 2).toFixed(2) + ")";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const p of flat) {
    ctx.fillStyle = "rgba(240, 219, 25, " + (0.55 + 0.45 * (p.z + 1) / 2).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

if (typeof module !== "undefined") module.exports = { makeShapes, SIGN_SHAPES, PHI };
