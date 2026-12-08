// sprites.js
// All the pictures in the game are drawn here as tiny text maps. Every letter is a color, a dot is empty.
// Nothing is loaded from the internet: the characters are original and made for this lab.
//
//   hero      the swordsman you steer (follows the mouse)
//   brave     bone duelist (rival)
//   timid     wisp apprentice (rival)
//   sneaky    shadow blade (rival)
//   showoff   pumpkin knight (rival)
//   friend    mochi, the little helper (right click)

const PAL = {
  hero: { k: "#16121f", h: "#cfd8e6", w: "#f6ead6", o: "#e8743b", c: "#2f7280", d: "#1f4a56", g: "#e2b341", s: "#e8b98c", p: "#2a2c4a", f: "#14121f", x: "#b7413a" },
  brave: { k: "#16121f", b: "#efe6d0", B: "#b9ad8f", r: "#c0392b" },
  timid: { k: "#2a2f5a", w: "#e4edff", W: "#a9bdf0", b: "#6676c4", c: "#ffb3c1" },
  sneaky: { k: "#0b0912", p: "#3b2a63", P: "#6a4cb0", y: "#ffe14a" },
  showoff: { k: "#16121f", o: "#f08a24", O: "#c4621a", y: "#ffd84a", g: "#4a8a3a", a: "#56627a", A: "#2e3646", r: "#a8322f" },
  friend: { k: "#16121f", w: "#fdfbf4", W: "#d9d4c6", g: "#4fa05a", r: "#e0504f", p: "#ffb3b3" },
  props: { k: "#0e0c16", s: "#6f7a8a", S: "#4c5566", m: "#3e6b4a", t: "#3a2a22", T: "#241a16", y: "#ffd84a", o: "#f08a24", O: "#c4621a", g: "#4a8a3a", i: "#2b2f3d", b: "#e8e0c8" },
};

// each character: 13 body rows, then 3 leg rows for the standing pose (A) and the walking pose (B)
const ART = {
  hero: {
    body: [
      "....kkkkkkk.....",
      "...khhhhhhhk....",
      "..khhhhhhhhhk...",
      "..kwwwwwwwwwk...",
      "..kwkwwwwwkwk...",
      "..kwwwwooowwk...",
      "...kwwwwwwwk....",
      "...kkcccccckk...",
      "..kcdcccccdck...",
      ".kccgggggggcck..",
      ".kscdccccccdsk..",
      ".kscccxxxcccsk..",
      "..kkcdcccdckk...",
    ],
    A: ["...kppk.kppk....", "...kppk.kppk....", "...kffk.kffk...."],
    B: ["...kppk..kpk....", "..kppk...kppk...", "..kffk....kffk.."],
  },
  brave: {
    body: [
      "....kkkkkkk.....",
      "...kbbbbbbbk....",
      "..kbbbbbbbbbk...",
      "..krrrrrrrrrk...",
      "..kbkkbbbkkbk...",
      "..kbkkbbbkkbk...",
      "...kbbbkbbbk....",
      "....kbkbkbk.....",
      "..kbBbbbbbBbk...",
      "..kbkBBBBBkbk...",
      "..kbkbBBBbkbk...",
      "..kbkrrrrrkbk...",
      "...kkbbbbbkk....",
    ],
    A: ["....kbk.kbk.....", "....kbk.kbk.....", "...kbbk.kbbk...."],
    B: ["....kbk..kbk....", "...kbk....kbk...", "..kbbk....kbbk.."],
  },
  timid: {
    body: [
      "................",
      "....kkkkkkk.....",
      "...kwwwwwwwk....",
      "..kwwwwwwwwwk...",
      "..kwwkkwkkwwk...",
      "..kwwkkwkkwwk...",
      "..kwcwwwwwcwk...",
      "..kwwwkkkwwwk...",
      "..kwwwwwwwwWk...",
      ".kwwwwwwwwwWWk..",
      ".kwwwwwwwwWWWk..",
      ".kwwwwwwwWWWWk..",
      ".kwwwwwwWWWWbk..",
    ],
    A: [".kwwWwwwWwwWWk..", ".kwk.kWwk.kwk...", "..k...k...k....."],
    B: [".kwWwwwWwwwWWk..", "..kwk.kWk.kwk...", "...k...k...k...."],
  },
  sneaky: {
    body: [
      "....kkkkkkk.....",
      "...kpppppppk....",
      "..kpppppppppk...",
      "..kppkkkkkppk...",
      "..kpkyykyykpk...",
      "..kppkkkkkppk...",
      "..kkpppppppkk...",
      ".kpPppppppPppk..",
      ".kpppPPPPPpppk..",
      ".kpkppPPPppkpk..",
      ".kpkpppppppkpk..",
      "..kkpPpppPpkk...",
      "...kpppppppk....",
    ],
    A: ["....kpk.kpk.....", "....kpk.kpk.....", "...kppk.kppk...."],
    B: ["....kpk..kpk....", "...kpk....kpk...", "..kppk....kppk.."],
  },
  showoff: {
    body: [
      ".......gg.......",
      "....kkkgkkk.....",
      "...kooooooook...",
      "..kooooooooook..",
      "..koykooookyok..",
      "..kokkoooookkok.",
      "..kooooyoooooOk.",
      "..koyokkkkkoyok.",
      "...kooOOOOOOok..",
      "..kaaaAAAAAaaak.",
      "..kaAaaaaaaAaak.",
      "..kaaarrrrraaak.",
      "...kAaaaaaaAk...",
    ],
    A: ["...kAAk.kAAk....", "...kAAk.kAAk....", "...kkkk.kkkk...."],
    B: ["...kAAk..kAk....", "..kAAk...kAAk...", "..kkkk....kkkk.."],
  },
  friend: {
    body: [
      ".......gg.......",
      "......gggg......",
      "....kkkggkk.....",
      "...kwwwwwwwk....",
      "..kwwwwwwwwwk...",
      "..kwwkwwwkwwk...",
      "..kwpwwwwwpwk...",
      ".krkwwwkkwwwkrk.",
      "krrkwwwwwwwkrrk.",
      "krrkwwwwwwwkrrk.",
      ".kk.kwwwwwwk.kk.",
      "...kwwwwwwwwk...",
      "...kWWWWWWWWk...",
    ],
    A: ["....kwk..kwk....", "....kkk..kkk....", "................"],
    B: ["...kwwk..kwk....", "...kkk...kkkk...", "................"],
  },
};

// things that stand on the ground. each has its own size
const PROP_ART = {
  grave: [
    "..kkkk..",
    ".ksssSk.",
    "ksssssSk",
    "kssSSssk",
    "ksssssSk",
    "ksSsssSk",
    "ksssssSk",
    "ksssssSk",
    "kkkkkkkk",
    ".mmkkmm.",
  ],
  cross: [
    "...kk...",
    "..ksSk..",
    "kkksSkkk",
    "ksssssSk",
    "kkksSkkk",
    "..ksSk..",
    "..ksSk..",
    "..ksSk..",
    "..ksSk..",
    ".kkkkkk.",
    ".mmkkmm.",
  ],
  lantern: [
    "..kkkk..",
    ".kyyyyk.",
    ".kyyyyk.",
    ".kkkkkk.",
    "...kt...",
    "...kt...",
    "...kt...",
    "...kt...",
    "...kt...",
    "...kt...",
    "...kt...",
    "..kttk..",
    ".kkkkkk.",
  ],
  pumpkin: [
    "...gg...",
    ".kkggkk.",
    "kooooook",
    "koyokyok",
    "kooooook",
    "kokkkkok",
    ".koooook",
    "..kkkk..",
  ],
  tree: [
    "..........kk..........",
    ".kk......ktk......kk..",
    ".ktk....kttk.....ktk..",
    "..ktk..kttk....kttk...",
    "...kttkttk...kttk.....",
    "....kttttkkkttk.......",
    ".....kttttttk.........",
    "......kttttk..........",
    "......kttttk..........",
    "......kttTtk..........",
    "......kttTtk..........",
    ".....kttTttk..........",
    ".....kttTttk..........",
    "....kttTTttk..........",
    "....kkkkkkkk..........",
  ],
};

// turns a text map into a p5 picture (call this once p5 is ready)
function pictureFrom(rows, palette) {
  const w = Math.max(...rows.map((r) => r.length));
  const img = createImage(w, rows.length);
  img.loadPixels();
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x] || ".";
      const i = (y * w + x) * 4;
      if (ch === "." || !palette[ch]) {
        img.pixels[i + 3] = 0;
      } else {
        const c = palette[ch];
        img.pixels[i] = parseInt(c.slice(1, 3), 16);
        img.pixels[i + 1] = parseInt(c.slice(3, 5), 16);
        img.pixels[i + 2] = parseInt(c.slice(5, 7), 16);
        img.pixels[i + 3] = 255;
      }
    }
  }
  img.updatePixels();
  return img;
}

const SPRITES = {};
const PROPS = {};

function buildPictures() {
  for (const name in ART) {
    const a = ART[name];
    // the same pictures painted all white: shown for a moment when a creature is hit
    const white = {};
    for (const letter in PAL[name]) white[letter] = "#ffffff";
    SPRITES[name] = {
      idle: pictureFrom(a.body.concat(a.A), PAL[name]),
      step: pictureFrom(a.body.concat(a.B), PAL[name]),
      idleW: pictureFrom(a.body.concat(a.A), white),
      stepW: pictureFrom(a.body.concat(a.B), white),
    };
  }
  for (const name in PROP_ART) PROPS[name] = pictureFrom(PROP_ART[name], PAL.props);
}
