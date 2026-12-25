// sketch.js
// The game: an isometric (old-arcade, seen from above at an angle) graveyard on a haunted island.
//
//   mouse           the Lantern Swordsman walks to the mouse
//   left click      Storm Slash: a dash and three sword strokes
//   right click     calls Mochi, the friend. Right click again: Mochi says goodbye.
//   space           Thunder Fall: the special move
//   M               sound on / off
//
// How the code is organised (like the Lab 10 starter):
//   STATES          the names of everything a creature can be doing
//   Creature        a little state machine. It asks its personality HOW to move.
//   personalities.js  Brave, Timid, Sneaky, Showoff (and Loyal for the friend)
//   The Creature never asks "which personality am I?". It only calls this.personality.chase(...) etc.
//
// To add a new state: (1) add its name to STATES, (2) add a case for it in Creature.update(),
// (3) give it a way IN (call this.setState(...) somewhere) and a way OUT (inside its case),
// (4) give it a look in Creature.show().

const STATES = {
  wandering: "wandering", // strolling around the graveyard
  chasing: "chasing", // rivals: chasing the hero
  fleeing: "fleeing", // running away from the hero after a hit
  dizzy: "dizzy", // stars spinning, after a hit        (in: hit by Brave / Showoff   out: timer, then fleeing)
  sleeping: "sleeping", // dozing off when bored          (in: wandered too long        out: hero comes close, or a hit)
  hiding: "hiding", // behind a grave or a tree           (in: hit while Sneaky         out: hero far away, or comes too close)
  dancing: "dancing", // Mochi's landing dance            (in: Mochi lands near them    out: timer, then chasing)
  dead: "dead", // playing dead                            (in: thunder, or hit while Timid  out: timer)
};

// ---------------------------------------------------------------
// the picture: a 320 x 200 low-resolution buffer drawn at 2x. Every pixel is big on purpose.
// The ground is a square world (WORLD x WORLD) turned 45 degrees and squashed to half height
// (the classic 2:1 "isometric" look). iso() turns a ground position into a screen position,
// and worldFrom() does the opposite (the mouse picks a spot on the ground).
// ---------------------------------------------------------------
const WORLD = 260;
const BUF_W = 320;
const BUF_H = 200;
const SCALE = 2;
const OX = 160; // where the top corner of the island sits on the screen
const OY = 34;
const KX = 0.6;
const KY = 0.3;
const EDGE = 10; // characters stay this far from the edge of the island (the walls stand there)

// the three stone buildings in the corners (x0, y0, x1, y1). Nobody can walk into them.
const BLOCKS = [
  { x0: 0, y0: 0, x1: 30, y1: 30 }, // the gatehouse at the back
  { x0: WORLD - 26, y0: 0, x1: WORLD, y1: 26 }, // the tower on the right
  { x0: 0, y0: WORLD - 26, x1: 26, y1: WORLD }, // the tower on the left
];

// keeps a position on the walkable ground: inside the walls and outside the buildings
function keepOnGround(o) {
  o.x = constrain(o.x, EDGE, WORLD - EDGE);
  o.y = constrain(o.y, EDGE, WORLD - EDGE);
  for (const b of BLOCKS) {
    if (o.x > b.x0 && o.x < b.x1 && o.y > b.y0 && o.y < b.y1) {
      // pushed out through the nearest side
      const out = [o.x - b.x0, b.x1 - o.x, o.y - b.y0, b.y1 - o.y];
      const side = out.indexOf(min(...out));
      if (side === 0) o.x = b.x0;
      else if (side === 1) o.x = b.x1;
      else if (side === 2) o.y = b.y0;
      else o.y = b.y1;
      o.x = constrain(o.x, EDGE, WORLD - EDGE);
      o.y = constrain(o.y, EDGE, WORLD - EDGE);
    }
  }
}

function iso(x, y) {
  return { x: OX + (x - y) * KX, y: OY + (x + y) * KY };
}

function worldFrom(bx, by) {
  const u = (bx - OX) / KX; // x - y
  const v = (by - OY) / KY; // x + y
  return { x: (u + v) / 2, y: (v - u) / 2 };
}

let pg; // the low-resolution picture
let sceneLayer; // sky, moon, island: drawn once
let props = [];
let creatures = []; // the rivals
let hero;
let friend = null;
let particles = [];
let fx = [];
let frontLayer; // the iron fence at the front, drawn in front of everybody
let canvasEl;

const mouse = { x: WORLD / 2, y: WORLD * 0.7, bx: 160, by: 120 };
const game = {
  running: false,
  freeze: 0, // frames of "hit stop"
  shake: 0,
  flash: 0, // white screen flash
  invert: 0, // inverted colors (anime impact frame)
  dark: 0, // 0..1 dark screen while the special charges
  score: 0,
  thunderCool: 0,
  thunders: 0,
  nextQuip: 900,
  tick: 0, // counts game steps (frameCount keeps counting even while the game is frozen)
};

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------
// p5: setup and draw
// ---------------------------------------------------------------

function setup() {
  createCanvas(BUF_W * SCALE, BUF_H * SCALE);
  pixelDensity(1);
  noSmooth();
  canvasEl = drawingContext.canvas;
  canvasEl.classList.add("arcade");
  canvasEl.setAttribute("aria-label", "Isometric graveyard game");
  canvasEl.addEventListener("contextmenu", (e) => e.preventDefault());
  canvasEl.addEventListener("pointermove", onPointerMove);
  canvasEl.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("keydown", onKeyDown);

  buildPictures();
  pg = makeLayer();
  sceneLayer = makeLayer();
  frontLayer = makeLayer();
  buildScene();
  newGame();

  // the start panel (in index.html): the key comes first, then the game loads
  $("start-ai").addEventListener("click", () => startGame(true));
  $("start-stock").addEventListener("click", () => startGame(false));
  $("key").addEventListener("keydown", (e) => {
    if (e.key === "Enter") startGame(true);
  });
  $("btn-friend").addEventListener("click", () => {
    toggleFriend();
    $("btn-friend").blur();
  });
  $("btn-thunder").addEventListener("click", () => {
    startSpecial();
    $("btn-thunder").blur();
  });
  $("btn-sound").addEventListener("click", () => {
    $("btn-sound").textContent = Sfx.toggleMute() ? "sound: off" : "sound: on";
    $("btn-sound").blur();
  });
  LLM.loadModels($("model"));
  noLoop(); // nothing moves until the start button is pressed
}

function makeLayer() {
  const g = createGraphics(BUF_W, BUF_H);
  g.pixelDensity(1);
  g.noSmooth();
  g.drawingContext.imageSmoothingEnabled = false;
  return g;
}

function draw() {
  if (!game.running) return;
  if (game.freeze > 0) game.freeze--;
  else update();
  render();
}

// ---------------------------------------------------------------
// starting: the key comes first (same idea as Lab 09), then the game loads
// ---------------------------------------------------------------

function panelMessage(words, isError) {
  $("start-message").textContent = words;
  $("start-message").className = isError ? "small err" : "small";
}

async function startGame(useAI) {
  if (game.running) return;
  const key = $("key").value.trim();
  if (useAI && key.length < 10) {
    panelMessage("paste your OpenRouter key first, or choose \"play without AI\".", true);
    return;
  }
  $("start-ai").disabled = true;
  $("start-stock").disabled = true;
  Sfx.init(); // this click is the gesture the browser needs before it allows sound

  if (useAI) {
    LLM.key = key;
    LLM.model = $("model").value;
    LLM.enabled = true;
    panelMessage("asking the model to write the dialogue for the whole cast (one call)...", false);
    const taken = await LLM.fillLines();
    if (taken === 0 && !LLM.enabled) {
      // the key was refused: stay here so it can be fixed
      panelMessage("OpenRouter did not accept that key. check it and try again.", true);
      $("start-ai").disabled = false;
      $("start-stock").disabled = false;
      return;
    }
    LLM.status = taken > 0 ? "AI voices" : "AI: stock lines for now";
  } else {
    LLM.enabled = false;
    LLM.status = "stock lines";
  }
  $("key").value = ""; // the key lives only in LLM.key, in this page
  document.body.classList.add("playing");
  $("start-panel").hidden = true;
  $("controls").hidden = false;
  if (Phone.touch) $("controls").scrollIntoView({ block: "start" });
  game.running = true;
  Sfx.startMusic();
  loop();
}

// ---------------------------------------------------------------
// input
// ---------------------------------------------------------------

function onPointerMove(e) {
  const rect = canvasEl.getBoundingClientRect();
  // the page may shrink the canvas, so the position is scaled back to the buffer
  mouse.bx = ((e.clientX - rect.left) / rect.width) * BUF_W;
  mouse.by = ((e.clientY - rect.top) / rect.height) * BUF_H;
  const w = worldFrom(mouse.bx, mouse.by);
  mouse.x = constrain(w.x, EDGE, WORLD - EDGE);
  mouse.y = constrain(w.y, EDGE, WORLD - EDGE);
}

function onPointerDown(e) {
  if (!game.running) return;
  e.preventDefault();
  onPointerMove(e);
  if (e.button === 2) toggleFriend(); // right click
  else if (e.button === 0) hero.startAttack(mouse.x, mouse.y); // left click
}

function onKeyDown(e) {
  if (!game.running) return;
  const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement && document.activeElement.tagName);
  if (typing) return;
  if (e.code === "Space") {
    e.preventDefault(); // the page must not scroll
    startSpecial();
  } else if (e.key === "m" || e.key === "M") {
    $("btn-sound").textContent = Sfx.toggleMute() ? "sound: off" : "sound: on";
  }
}

// ---------------------------------------------------------------
// a new game: props on the ground, the hero, and 14 rivals
// ---------------------------------------------------------------

function newGame() {
  randomSeed(11);
  props = [];
  // the buildings first: they are drawn as props so characters can stand in front of or behind them
  const gate = gateImage(30, 36);
  props.push({ x: 30, y: 30, kind: "gate", img: gate.img, ox: gate.ox, oy: gate.oy, hide: false, shadow: false, box: { x0: 0, y0: 0, x1: 30, y1: 30 } });
  const towerR = towerImage(26, 30, false);
  props.push({ x: WORLD, y: 26, kind: "tower", img: towerR.img, ox: towerR.ox, oy: towerR.oy, hide: false, shadow: false, box: { x0: WORLD - 26, y0: 0, x1: WORLD, y1: 26 } });
  const towerL = towerImage(26, 26, true); // this one is a ruin
  props.push({ x: 26, y: WORLD, kind: "tower", img: towerL.img, ox: towerL.ox, oy: towerL.oy, hide: false, shadow: false, box: { x0: 0, y0: WORLD - 26, x1: 26, y1: WORLD } });

  // then the things that stand around the graveyard
  const kinds = ["grave", "grave", "grave", "grave", "grave", "grave", "cross", "cross", "cross", "cross", "lantern", "lantern", "brazier", "brazier", "brazier", "brazier", "pumpkin", "pumpkin", "tree", "tree", "tree", "tree", "barrel", "barrel", "crate", "crate", "rubble", "rubble", "rubble"];
  for (const kind of kinds) {
    for (let tries = 0; tries < 60; tries++) {
      const x = random(EDGE + 8, WORLD - EDGE - 8);
      const y = random(EDGE + 8, WORLD - EDGE - 8);
      const nearHero = dist(x, y, WORLD / 2, WORLD * 0.7) < 45;
      const nearOther = props.some((p) => dist(x, y, p.x, p.y) < 26);
      const inBlock = BLOCKS.some((b) => x > b.x0 - 12 && x < b.x1 + 12 && y > b.y0 - 12 && y < b.y1 + 12);
      if (!nearHero && !nearOther && !inBlock) {
        const img = PROPS[kind];
        // hide = a creature can duck behind it. shadow = it gets a shadow on the ground
        props.push({ x, y, kind, img, ox: img.width / 2, oy: img.height - 2, hide: !["lantern", "brazier", "rubble"].includes(kind), shadow: true });
        break;
      }
    }
  }
  randomSeed(Date.now() % 100000);

  hero = new Hero();
  creatures = [];
  for (let i = 0; i < 14; i++) {
    let x, y;
    do {
      x = random(EDGE + 10, WORLD - EDGE - 10);
      y = random(EDGE + 10, WORLD - EDGE - 10);
    } while (dist(x, y, hero.x, hero.y) < 115 || BLOCKS.some((b) => x > b.x0 - 10 && x < b.x1 + 10 && y > b.y0 - 10 && y < b.y1 + 10));
    const c = new Creature(x, y, new (random(RIVALS))());
    if (random() < 0.2) c.setState(STATES.sleeping); // a few start asleep
    creatures.push(c);
  }
}

// ---------------------------------------------------------------
// Creature: a little state machine. It knows WHEN to do things.
// Its personality knows HOW.
// ---------------------------------------------------------------

class Creature {
  constructor(x, y, personality) {
    this.x = x;
    this.y = y;
    this.personality = personality;
    this.state = STATES.wandering;
    this.timer = 0; // frames spent in this state
    this.heading = random(TWO_PI);
    this.face = 1;
    this.anim = random(100);
    this.moved = 0;
    this.flash = 0; // white flash when hit
    this.z = 0; // height above the ground (falling, hopping)
    this.vx = 0; // knock-back
    this.vy = 0;
    this.stopAt = 12; // how close a chaser stands to this creature
    this.sleepy = random(0.7, 1.3);
    this.danceTime = 150;
    this.free = false; // true = may leave the island (the friend, when leaving)
    this.speech = null;
    this.talkWait = 0;
    this.back = false; // true = walking away from the viewer (shows the back of the head)
    this.phase = random(80); // so that they do not all breathe at the same moment
    this.fist = 0; // frames left of a punch (the friend)
  }

  // the way IN to every state goes through here
  setState(next) {
    if (this.state === next) return;
    const before = this.state;
    this.state = next;
    this.timer = 0;
    switch (next) {
      case STATES.chasing:
        if (before === STATES.sleeping) Sfx.alert();
        this.say("chase", 0.3);
        break;
      case STATES.fleeing:
        this.say("flee", 0.45);
        break;
      case STATES.dizzy:
        Sfx.dizzy();
        break;
      case STATES.sleeping:
        break;
      case STATES.hiding:
        this.hideSpot = nearestProp(this.x, this.y);
        Sfx.poof();
        smoke(this.x, this.y);
        break;
      case STATES.dancing:
        this.cx = this.x; // dances in a small circle around where it stood
        this.cy = this.y;
        break;
      case STATES.dead:
        Sfx.flop();
        break;
    }
  }

  update(target) {
    this.timer++;
    if (this.flash > 0) this.flash--;
    if (this.fist > 0) this.fist--;
    if (this.talkWait > 0) this.talkWait--;
    if (this.speech && --this.speech.t <= 0) this.speech = null;
    this.moved = 0;
    if (this.z > 0) this.z = max(0, this.z - 3.5); // falling
    if (abs(this.vx) + abs(this.vy) > 0.05) {
      this.x += this.vx; // sliding after a hit
      this.y += this.vy;
      this.vx *= 0.84;
      this.vy *= 0.84;
    }

    const d = dist(this.x, this.y, target.x, target.y);
    const me = this.personality;

    switch (this.state) {
      case STATES.wandering:
        me.wander(this);
        if (d < me.sight) this.setState(STATES.chasing); // sees the hero
        else if (this.timer > me.sleepAfter * this.sleepy) this.setState(STATES.sleeping); // bored
        break;

      case STATES.chasing:
        me.chase(this, target);
        if (d > me.lose) this.setState(STATES.wandering); // lost the hero
        break;

      case STATES.fleeing:
        me.flee(this, target);
        if (me.calmDown(this, d)) this.setState(STATES.wandering);
        if (this.timer % 7 === 0 && this.moved > 0.5) dust(this.x, this.y);
        break;

      case STATES.dizzy:
        if (this.timer > me.dizzyTime) this.setState(STATES.fleeing);
        break;

      case STATES.sleeping:
        if (d < 45) this.setState(STATES.chasing); // the hero came too close
        break;

      case STATES.hiding: {
        const spot = this.hideSpot;
        if (spot) this.moveToward(spot.x - 6, spot.y - 6, 2.2, 1); // slips in behind the prop
        if (d < 34) this.setState(STATES.fleeing); // found!
        else if (this.timer > me.hideTime || (this.timer > 160 && d > 150)) this.setState(STATES.wandering);
        break;
      }

      case STATES.dancing: {
        const a = this.timer * 0.13;
        this.x = this.cx + cos(a) * 9;
        this.y = this.cy + sin(a) * 9;
        this.face = cos(a + 1.57) > 0 ? 1 : -1;
        if (this.timer % 14 === 0) Sfx.boing();
        if (this.timer > this.danceTime) this.setState(STATES.chasing);
        break;
      }

      case STATES.dead:
        if (this.timer > me.deadTime) {
          this.setState(STATES.wandering);
          this.speak("...is it over?", 110);
        }
        break;
    }

    if (!this.free) keepOnGround(this);
    this.anim += this.moved * 2.4;
  }

  // ----- movement helpers (the personalities use these) -----

  // moves by (dx, dy) on the ground and remembers which way it faces on the screen
  walk(dx, dy) {
    this.x += dx;
    this.y += dy;
    const sx = (dx - dy) * KX;
    const sy = (dx + dy) * KY;
    if (abs(sx) > 0.02) this.face = sx > 0 ? 1 : -1; // left or right on the screen
    if (abs(sy) > 0.03) this.back = sy < 0; // walking up the screen = we see its back
    this.moved += sqrt(dx * dx + dy * dy);
  }

  moveToward(tx, ty, speed, stopAt) {
    const d = dist(this.x, this.y, tx, ty);
    const stop = stopAt === undefined ? 2 : stopAt;
    if (d > stop) {
      const step = min(speed, d - stop);
      this.walk(((tx - this.x) / d) * step, ((ty - this.y) / d) * step);
    }
  }

  moveAway(tx, ty, speed) {
    const d = max(dist(this.x, this.y, tx, ty), 0.01);
    this.walk(((this.x - tx) / d) * speed, ((this.y - ty) / d) * speed);
  }

  // ----- being hit -----

  // a light touch: a flash and a little slide. The state does not change.
  stagger(fromX, fromY) {
    this.flash = 6;
    const a = atan2(this.y - fromY, this.x - fromX);
    this.vx += cos(a) * 1.6;
    this.vy += sin(a) * 1.6;
  }

  // a real hit. The personality picks the state to go to.
  hit(fromX, fromY, power) {
    this.flash = 10;
    const a = atan2(this.y - fromY, this.x - fromX);
    this.vx += cos(a) * (power || 3.4);
    this.vy += sin(a) * (power || 3.4);
    this.setState(this.personality.onHit(this));
    this.say("hit", 0.55);
    game.score++;
  }

  // ----- talking -----

  say(kind, chance) {
    if (this.talkWait > 0 || random() > chance) return;
    const words = this.personality.line(kind);
    if (words) this.speak(words, 150);
  }

  speak(text, frames, force) {
    if (!force && creatures.concat(friend ? [friend] : [], [hero]).filter((c) => c.speech).length >= 3) return;
    this.speech = { text: text, t: frames || 150 };
    this.talkWait = 240;
  }

  // ----- the look -----

  show(g) {
    const p = iso(this.x, this.y);
    const hop = this.z;

    // shadow and the colored ring that shows the personality
    g.noStroke();
    g.fill(0, 0, 0, 80);
    g.ellipse(p.x, p.y, 13 - min(hop * 0.05, 6), 5);
    g.noFill();
    g.stroke(this.personality.color);
    g.strokeWeight(1);
    g.ellipse(p.x, p.y, 15, 7);
    g.noStroke();

    const key = this.personality.key;
    const walking = floor(this.anim / 7) % 2 === 1;
    const white = this.flash > 0 && this.flash % 4 < 2;
    const t = this.timer;
    let opt = { face: this.face, step: walking, white: white, back: this.back };
    let sy = p.y - hop;

    switch (this.state) {
      case STATES.chasing:
        // angry: a red mark, and little speed streaks behind it
        if (t < 60 || this.posing) glyph(g, G_BANG, p.x - 1, sy - 22, "#ff4d3d");
        if (this.moved > 0.4) {
          g.stroke(255, 255, 255, 110);
          g.line(p.x - this.face * 9, sy - 9, p.x - this.face * 14, sy - 9);
          g.line(p.x - this.face * 9, sy - 5, p.x - this.face * 13, sy - 5);
          g.noStroke();
        }
        if (this.posing) {
          sy -= abs(sin(t * 0.3)) * 2; // posing: a little bounce and a sparkle
          glyph(g, G_STAR, p.x + 8, sy - 16, "#ffe14a");
        }
        break;

      case STATES.fleeing:
        // sweat drops flying off, and the body leans away
        g.fill(120, 190, 255);
        g.rect(p.x + this.face * -7, sy - 14 - (t % 8), 1, 2);
        g.rect(p.x + this.face * 8, sy - 12 - ((t + 4) % 8), 1, 2);
        g.noStroke();
        break;

      case STATES.dizzy:
        opt.back = false;
        opt.dx = sin(t * 0.35) * 2; // wobbling
        for (let i = 0; i < 3; i++) {
          const a = t * 0.2 + (i * TWO_PI) / 3;
          glyph(g, G_STAR, p.x + cos(a) * 8 - 1, sy - 18 + sin(a) * 2, "#ffe14a");
        }
        break;

      case STATES.sleeping:
        opt.back = false;
        opt.squash = 0.78; // curled up
        opt.step = false;
        for (let i = 0; i < 3; i++) {
          const k = ((t * 0.02 + i * 0.33) % 1);
          glyph(g, G_Z, p.x + 6 + k * 6, sy - 14 - k * 14, "#cfe0ff", 1 - k);
        }
        break;

      case STATES.hiding:
        opt.alpha = 150; // half seen, peeking out from behind the prop
        opt.dy = 2;
        break;

      case STATES.dancing:
        opt.back = false;
        sy -= abs(sin(t * 0.26)) * 5; // hopping
        opt.face = floor(t / 12) % 2 ? 1 : -1;
        opt.step = floor(t / 6) % 2 === 0;
        glyph(g, G_NOTE, p.x + 7, sy - 20 - (t % 20) * 0.3, "#ffd84a");
        break;

      case STATES.dead:
        opt.back = false;
        opt.rotate = HALF_PI * this.face; // lying on its back
        opt.step = false;
        glyph(g, G_X, p.x - 1 + this.face * 3, sy - 9, "#16121f");
        // a small ghost-halo
        g.noFill();
        g.stroke(255, 240, 160, 170);
        g.ellipse(p.x, sy - 17 - sin(t * 0.1) * 1.5, 7, 2);
        g.noStroke();
        break;
    }

    // breathing: when standing still the body rises and falls by one pixel
    if (this.moved < 0.05 && !opt.rotate && !opt.squash) opt.dy = (opt.dy || 0) - (floor((game.tick + this.phase) / 26) % 2);

    drawSprite(g, key, p.x, sy, opt);

    // a punch: the arm shoots out sideways and ends in a red mitten
    if (this.fist > 0) {
      const reach = 6 + (12 - this.fist) * 0.9;
      const fx0 = p.x + this.face * 4;
      const fx1 = p.x + this.face * (4 + reach);
      g.stroke("#fdfbf4");
      g.strokeWeight(2);
      g.line(fx0, sy - 8, fx1, sy - 8);
      g.strokeWeight(1);
      g.noStroke();
      g.fill("#e0504f");
      g.rect(round(fx1) - 1 + (this.face > 0 ? 1 : -2), sy - 10, 3, 4);
    }
  }
}

// the closest grave, cross, pumpkin or tree to a spot
function nearestProp(x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of props) {
    if (!p.hide) continue;
    const d = dist(x, y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// ---------------------------------------------------------------
// the Hero: follows the mouse. Click = Storm Slash. Space = Thunder Fall.
// ---------------------------------------------------------------

const SLASH_AT = [8, 20, 32]; // frames of the three strokes
const SLASH_END = 48;

class Hero {
  constructor() {
    this.x = WORLD / 2;
    this.y = WORLD * 0.7;
    this.face = 1;
    this.anim = 0;
    this.moved = 0;
    this.stopAt = 28; // how close the friend stands
    this.atk = null; // the Storm Slash in progress
    this.sp = null; // the Thunder Fall in progress
    this.trail = [];
    this.speech = null;
    this.talkWait = 0;
    this.back = false;
  }

  get busy() {
    return this.atk !== null || this.sp !== null;
  }

  startAttack(tx, ty) {
    if (this.atk || this.sp) return;
    const d = dist(this.x, this.y, tx, ty);
    const dir = atan2(ty - this.y, tx - this.x);
    const reach = max(0, min(d, 90) - 14); // dashes toward the click, up to 90 steps
    this.atk = { t: 0, dir: dir, fx: this.x, fy: this.y, tx: this.x + cos(dir) * reach, ty: this.y + sin(dir) * reach };
    const sx = (cos(dir) - sin(dir)) * KX;
    if (abs(sx) > 0.05) this.face = sx > 0 ? 1 : -1;
    this.back = cos(dir) + sin(dir) < 0; // dashing up the screen: we see his back
  }

  update() {
    this.moved = 0;
    if (this.talkWait > 0) this.talkWait--;
    if (this.speech && --this.speech.t <= 0) this.speech = null;

    if (this.atk) {
      this.runAttack();
    } else if (this.sp) {
      this.runSpecial();
    } else {
      // walk to the mouse
      const d = dist(this.x, this.y, mouse.x, mouse.y);
      if (d > 3) {
        const step = min(2.5, d * 0.25 + 0.3);
        const dx = ((mouse.x - this.x) / d) * step;
        const dy = ((mouse.y - this.y) / d) * step;
        this.x += dx;
        this.y += dy;
        const sx = (dx - dy) * KX;
        if (abs(sx) > 0.05) this.face = sx > 0 ? 1 : -1;
        if (abs(dx + dy) * KY > 0.05) this.back = dx + dy < 0;
        this.moved = step;
      }
    }
    this.anim += this.moved * 1.6;
    keepOnGround(this);
  }

  // ----- Storm Slash: a dash, then three strokes -----
  runAttack() {
    const a = this.atk;
    a.t++;
    if (a.t <= 8) {
      const k = 1 - pow(1 - a.t / 8, 3); // fast start, soft stop
      this.x = lerp(a.fx, a.tx, k);
      this.y = lerp(a.fy, a.ty, k);
      this.trail.push({ x: this.x, y: this.y, t: 7 });
    }
    const i = SLASH_AT.indexOf(a.t);
    if (i >= 0) this.slash(i);
    if (a.t >= SLASH_END) this.atk = null;
  }

  slash(i) {
    const a = this.atk;
    Sfx.slash(i);
    if (i === 0 && random() < 0.5) this.speak(pick(LINES.hero.slash), 90);
    const range = i < 2 ? 34 : 52;
    let landed = 0;
    for (const c of creatures) {
      if (dist(this.x, this.y, c.x, c.y) > range) continue;
      if (i < 2) {
        // the first two strokes only reach the front
        const front = cos(atan2(c.y - this.y, c.x - this.x) - a.dir);
        if (front < -0.3) continue;
        c.stagger(this.x, this.y);
      } else {
        c.hit(this.x, this.y);
      }
      landed++;
      const p = iso(c.x, c.y);
      starBurst(p.x, p.y - 8, i === 2 ? "#ffe14a" : "#ffffff");
    }
    if (landed > 0) {
      Sfx.hit();
      game.freeze = i === 2 ? 6 : 3;
      game.shake = max(game.shake, i === 2 ? 6 : 3);
      if (i === 2) liveReaction("hero", "just sent several rivals running with a three-stroke sword combo", "special", landed >= 2);
    }
    addSlashFx(this, i, a.dir);
  }

  // ----- Thunder Fall -----
  startSpecial() {
    if (this.sp || this.atk || game.thunderCool > 0) return;
    this.sp = { t: 0 };
    Sfx.charge();
    this.speak(pick(LINES.hero.special), 80);
  }

  runSpecial() {
    const s = this.sp;
    s.t++;
    game.dark = s.t < 34 ? min(1, s.t / 18) : max(0, game.dark - 0.04);
    const p = iso(this.x, this.y);
    if (s.t < 34 && s.t % 2 === 0) {
      // sparks fly in toward the hero
      const a = random(TWO_PI);
      particles.push({ x: p.x + cos(a) * 36, y: p.y - 8 + sin(a) * 18, vx: -cos(a) * 1.6, vy: -sin(a) * 0.8, g: 0, life: 22, max: 22, col: "#ffe14a", size: 1 });
    }
    if (s.t === 34) strikeThunder(this);
    if (s.t >= 64) {
      this.sp = null;
      game.thunderCool = 480;
    }
  }

  speak(text, frames) {
    if (this.talkWait > 0) return;
    this.speech = { text: text, t: frames || 100 };
    this.talkWait = 200;
  }

  show(g) {
    const p = iso(this.x, this.y);
    // after-images while dashing
    for (const tr of this.trail) {
      const q = iso(tr.x, tr.y);
      drawSprite(g, "hero", q.x, q.y, { face: this.face, step: true, alpha: tr.t * 22 });
    }
    g.noStroke();
    g.fill(0, 0, 0, 90);
    g.ellipse(p.x, p.y, 13, 5);
    g.noFill();
    g.stroke(255, 225, 74); // a gold ring: this one is you
    g.ellipse(p.x, p.y, 16, 8);
    g.noStroke();

    const walking = floor(this.anim / 7) % 2 === 1;
    let sy = p.y;
    const opt = { face: this.face, step: walking, back: this.back };
    // a lunge: leaning into the dash, with wind streaks trailing behind
    if (this.atk && this.atk.t <= 10) {
      opt.dx = this.face * 1.5;
      g.stroke(255, 255, 255, 150);
      for (let i = 0; i < 3; i++) g.line(p.x - this.face * 6, p.y - 5 - i * 4, p.x - this.face * (14 + i * 4), p.y - 5 - i * 4);
      g.noStroke();
    }
    if (!this.busy && this.moved < 0.05) opt.dy = -(floor(game.tick / 26) % 2); // breathing
    if (this.sp) {
      // crouches while charging, then stands tall with the blade raised
      sy -= this.sp.t < 34 ? 0 : abs(sin(this.sp.t * 0.5)) * 1;
      opt.dx = this.sp.t < 34 ? random(-0.8, 0.8) : 0;
    }
    if (this.atk) opt.step = floor(this.atk.t / 3) % 2 === 0;

    // the sword is drawn first when it points away, otherwise on top
    drawSprite(g, "hero", p.x, sy, opt);
    this.drawBlade(g, p.x, sy);

    if (this.sp) {
      // lightning crawling around the body
      g.strokeWeight(1);
      for (let i = 0; i < 6; i++) {
        const a = random(TWO_PI);
        const r1 = random(6, 10);
        g.stroke(i % 2 ? "#ffffff" : "#8fd7ff");
        g.line(p.x + cos(a) * r1, sy - 9 + sin(a) * r1 * 0.9, p.x + cos(a + 0.6) * (r1 + 5), sy - 9 + sin(a + 0.6) * (r1 + 5) * 0.9);
      }
      g.noStroke();
    }
  }

  // one sword, drawn in code: silver blade, gold handle
  drawBlade(g, sx, sy) {
    let hx = sx + this.face * 5;
    let hy = sy - 8;
    let tx, ty, len = 9;
    if (this.atk && this.atk.t >= SLASH_AT[0] - 2) {
      // follows the slash that is happening
      const i = SLASH_AT.filter((s) => this.atk.t >= s - 2).length - 1;
      const k = constrain((this.atk.t - (SLASH_AT[i] - 2)) / 9, 0, 1);
      const ang = slashAngle(i, k, this.face);
      len = i === 2 ? 20 : 15;
      tx = sx + cos(ang) * len;
      ty = sy - 8 + sin(ang) * len * 0.55;
    } else if (this.sp && this.sp.t > 20) {
      tx = hx + this.face * 2; // held high, pointing at the sky
      ty = hy - 18;
    } else {
      tx = hx + this.face * 3; // resting at the side
      ty = hy + 7;
      hy -= 1;
    }
    g.strokeWeight(1.5);
    g.stroke("#dfe9f5");
    g.line(hx, hy, tx, ty);
    g.stroke("#e2b341"); // handle
    const dx = tx - hx;
    const dy = ty - hy;
    const l = max(sqrt(dx * dx + dy * dy), 0.01);
    g.line(hx - (dx / l) * 2, hy - (dy / l) * 2, hx + (dx / l), hy + (dy / l));
    g.strokeWeight(1);
    g.noStroke();
  }
}

// the angle (in degrees turned to radians) of the sword for stroke i, k = 0..1 through the stroke
function slashAngle(i, k, face) {
  let from, to;
  if (i === 0) {
    from = -170;
    to = -10;
  } else if (i === 1) {
    from = 10;
    to = 170;
  } else {
    from = -90;
    to = 270;
  }
  let deg = lerp(from, to, k);
  if (face < 0) deg = 180 - deg;
  return radians(deg);
}

function startSpecial() {
  if (game.running) hero.startSpecial();
}

// the moment of the lightning
function strikeThunder(h) {
  Sfx.thunder();
  game.flash = 8;
  game.invert = 3; // like an anime "impact frame"
  game.shake = 20;
  game.freeze = 6;
  game.thunders++;
  const hp = iso(h.x, h.y);
  const victims = [];
  for (const c of creatures) {
    const d = dist(h.x, h.y, c.x, c.y);
    if (d < 150) {
      victims.push(c);
      const p = iso(c.x, c.y);
      addBolt(p.x + random(-14, 14), p.x, p.y);
      Sfx.zap();
      starBurst(p.x, p.y - 8, "#8fd7ff");
      c.flash = 12;
      c.vx += ((c.x - h.x) / max(d, 1)) * 2;
      c.vy += ((c.y - h.y) / max(d, 1)) * 2;
      c.setState(STATES.dead);
      game.score++;
    } else if (c.state === STATES.sleeping || c.state === STATES.wandering) {
      c.setState(STATES.fleeing); // far away: just scared awake
    }
  }
  addBolt(hp.x, hp.x, hp.y); // a bolt on the hero too, the source of the power
  fx.push({ t: 0, max: 30, layer: "buf", draw: (g, k) => ringFx(g, hp.x, hp.y, 20 + k * 220, 255 - k * 255) });
  fx.push({ t: 0, max: 70, layer: "main", draw: (g, k) => bigText(g, "THUNDER FALL", k) });
  if (victims.length > 0) {
    const talker = random(victims);
    liveReaction(talker.personality.key, "knocked flat by a giant lightning strike and now playing dead", "hit", true, talker);
  }
}

// ---------------------------------------------------------------
// the friend: Mochi. It is also a Creature, with the Loyal personality.
// ---------------------------------------------------------------

function toggleFriend() {
  if (!game.running) return;
  if (!friend) summonFriend();
  else if (!friend.leaving) sendFriendOff();
}

function summonFriend() {
  const side = hero.x > WORLD / 2 ? -1 : 1;
  friend = new Creature(constrain(hero.x + side * 28, 10, WORLD - 10), constrain(hero.y + 10, 10, WORLD - 10), new Loyal());
  friend.z = 150; // drops in from above
  friend.stopAt = 14;
  friend.landed = false;
  friend.cool = 0;
  friend.punches = 0;
  friend.leaving = false;
  friend.setState(STATES.dancing); // a happy landing dance
  friend.cx = friend.x;
  friend.cy = friend.y;
  friend.danceTime = 120;
  Sfx.arrive();
}

function sendFriendOff() {
  friend.leaving = true;
  friend.waiting = true;
  friend.setState(STATES.dancing); // waves goodbye by hopping
  friend.cx = friend.x;
  friend.cy = friend.y;
  friend.danceTime = 99999;
  friend.speak("...", 600, true);
  const moment = "waving goodbye to the swordsman after helping him beat a graveyard full of rivals";
  // the goodbye is always a live call (if the AI is on). if it fails, a stock line is used
  LLM.liveLine("friend", moment, "goodbye", true, (line) => {
    if (!friend) return;
    friend.speak(line, 170, true);
    Sfx.goodbye();
    friend.waiting = false;
    friend.leaveAt = game.tick + 170;
  });
}

// runs every frame while the friend is on the island
function friendLogic() {
  const f = friend;
  if (f.leaving) {
    if (!f.waiting && game.tick >= f.leaveAt && f.state !== STATES.fleeing) {
      f.free = true;
      f.exitX = f.x < WORLD / 2 ? -40 : WORLD + 40;
      f.exitY = f.y < WORLD / 2 ? -40 : WORLD + 40;
      f.setState(STATES.fleeing);
    }
    if (f.x < -12 || f.x > WORLD + 12 || f.y < -12 || f.y > WORLD + 12) {
      friend = null; // gone
    }
    return;
  }

  // landing: a shockwave, and every rival close by stops and dances
  if (!f.landed && f.z <= 0) {
    f.landed = true;
    const p = iso(f.x, f.y);
    Sfx.hit();
    game.shake = 8;
    puff(f.x, f.y);
    fx.push({ t: 0, max: 22, layer: "buf", draw: (g, k) => ringFx(g, p.x, p.y, 8 + k * 80, 220 - k * 220) });
    for (const c of creatures) {
      if (dist(f.x, f.y, c.x, c.y) < 120 && (c.state === STATES.chasing || c.state === STATES.wandering || c.state === STATES.sleeping)) {
        c.danceTime = 140 + random(40);
        c.setState(STATES.dancing);
      }
    }
    f.speak(pick(LINES.friend.arrive), 120, true);
    liveReaction("friend", "dropping in from the sky to help the swordsman, very hungry", "arrive", true, f);
  }

  // after the landing dance, Mochi fights: it goes after the nearest rival that can still fight
  if (f.cool > 0) f.cool--;
  let target = hero;
  let best = 170;
  for (const c of creatures) {
    if (c.state === STATES.dead || c.state === STATES.dizzy || c.state === STATES.fleeing || c.state === STATES.hiding) continue;
    const d = dist(hero.x, hero.y, c.x, c.y);
    if (d < best) {
      best = d;
      target = c;
    }
  }
  f.target = target;
  if (f.state === STATES.chasing && target !== hero && dist(f.x, f.y, target.x, target.y) < 18 && f.cool <= 0) friendAttack(f);
  if (f.state === STATES.chasing && f.moved > 0.5 && f.timer % 10 === 0) f.z = 3; // little hops while running
}

function friendAttack(f) {
  f.cool = 40;
  f.fist = 12; // the arm shoots out
  f.punches++;
  const kick = f.punches % 3 === 0; // every third attack is a spinning kick that hits all around
  const range = kick ? 36 : 22;
  Sfx.punch();
  let landed = 0;
  for (const c of creatures) {
    if (dist(f.x, f.y, c.x, c.y) < range) {
      c.hit(f.x, f.y, kick ? 4.2 : 3);
      landed++;
      const p = iso(c.x, c.y);
      starBurst(p.x, p.y - 8, "#ff6a5f");
    }
  }
  const p = iso(f.x, f.y);
  if (kick) fx.push({ t: 0, max: 14, layer: "buf", draw: (g, k) => ringFx(g, p.x, p.y - 4, 8 + k * 30, 255 - k * 255) });
  fx.push({ t: 0, max: 22, layer: "main", draw: (g, k) => popText(g, kick ? "KICK!" : "POW!", p.x * SCALE, (p.y - 26) * SCALE, k) });
  if (landed > 0) {
    game.freeze = 3;
    game.shake = max(game.shake, 4);
    if (random() < 0.4) f.speak(pick(LINES.friend.fight), 90);
  }
}

// one fresh AI line, for a moment that just happened (if the AI is allowed to speak right now)
function liveReaction(who, moment, fallbackKind, allowed, speaker) {
  if (allowed === false) return;
  LLM.liveLine(who, moment, fallbackKind, false, (line) => {
    if (!line) return;
    const s = speaker || hero;
    if (s.speak) s.speak(line, 150, true);
  });
}

// ---------------------------------------------------------------
// the update: one step of the whole game
// ---------------------------------------------------------------

function update() {
  game.tick++;
  hero.update();
  hero.trail = hero.trail.filter((t) => --t.t > 0);

  for (const c of creatures) c.update(hero);
  separate(creatures);
  for (const c of creatures) keepOnGround(c); // the pushing apart must not push anyone into a wall
  if (friend) {
    friend.update(friend.target || hero);
    friendLogic();
  }

  // ghost flames rising from the braziers
  if (game.tick % 2 === 0) {
    for (const pr of props) {
      if (pr.kind !== "brazier") continue;
      const s = iso(pr.x, pr.y);
      particles.push({ x: s.x + random(-2, 2), y: s.y - 10, vx: random(-0.12, 0.12), vy: -0.45, g: -0.005, life: 14, max: 14, col: random() < 0.5 ? "#8a5cf0" : "#e6d6ff", size: 1 });
    }
  }
  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.g;
    p.life--;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const f of fx) f.t++;
  fx = fx.filter((f) => f.t < f.max);

  if (game.shake > 0) game.shake *= 0.84;
  if (game.flash > 0) game.flash--;
  if (game.invert > 0) game.invert--;
  if (!hero.sp && game.dark > 0) game.dark = max(0, game.dark - 0.05);
  if (game.thunderCool > 0) game.thunderCool--;

  // the hero mutters now and then when nothing happens
  game.nextQuip--;
  if (game.nextQuip <= 0) {
    game.nextQuip = 900 + random(600);
    if (!hero.busy) hero.speak(pick(LINES.hero.idle), 110);
  }
}

// creatures push each other apart a little so they do not stack
function separate(list) {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.state === STATES.hiding || b.state === STATES.hiding || a.state === STATES.dancing || b.state === STATES.dancing) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d < 9 && d > 0.01) {
        const push = (9 - d) * 0.15;
        const dx = ((a.x - b.x) / d) * push;
        const dy = ((a.y - b.y) / d) * push;
        a.x += dx;
        a.y += dy;
        b.x -= dx;
        b.y -= dy;
      }
    }
  }
}

// ---------------------------------------------------------------
// drawing
// ---------------------------------------------------------------

function render() {
  const g = pg;
  g.image(sceneLayer, 0, 0);

  // light on the ground around lanterns (yellow) and braziers (purple ghost flame), flickering
  for (const p of props) {
    if (p.kind !== "lantern" && p.kind !== "brazier") continue;
    const s = iso(p.x, p.y);
    const f = 22 + sin(frameCount * 0.13 + p.x) * 5 + random(-2, 2);
    const purple = p.kind === "brazier";
    g.noStroke();
    g.fill(purple ? 150 : 255, purple ? 100 : 205, purple ? 255 : 90, f * 0.5);
    g.ellipse(s.x, s.y, purple ? 66 : 54, purple ? 32 : 26);
    g.fill(purple ? 190 : 255, purple ? 140 : 205, purple ? 255 : 90, f);
    g.ellipse(s.x, s.y, purple ? 36 : 30, purple ? 16 : 14);
  }

  // everything that stands on the ground is drawn from the back to the front
  // Buildings are big boxes, so a single depth number is wrong for them: a rival standing
  // beside a wall has a smaller x+y than the building's corner but is still in front of it.
  // Rule: an item is in front of a box if item.x >= box.x1 or item.y >= box.y1. So we sort
  // everything small by x+y, then slot each building in right after the last item behind it.
  const things = [];
  const boxes = [];
  for (const p of props) {
    if (p.box) boxes.push(p);
    else things.push({ x: p.x, y: p.y, depth: p.x + p.y, draw: () => drawProp(g, p) });
  }
  for (const c of creatures) things.push({ x: c.x, y: c.y, depth: c.x + c.y, draw: () => c.show(g) });
  if (friend) things.push({ x: friend.x, y: friend.y, depth: friend.x + friend.y + 0.5, draw: () => friend.show(g) });
  things.push({ x: hero.x, y: hero.y, depth: hero.x + hero.y + 0.5, draw: () => hero.show(g) });
  things.sort((a, b) => a.depth - b.depth);
  for (const b of boxes) {
    let last = -1;
    for (let i = 0; i < things.length; i++) {
      const t = things[i];
      if (!t.isBox && t.x < b.box.x1 && t.y < b.box.y1) last = i;
    }
    things.splice(last + 1, 0, { isBox: true, draw: () => drawProp(g, b) });
  }
  for (const t of things) t.draw();
  g.image(frontLayer, 0, 0); // the iron fence, in front of everybody

  // the target marker on the ground (where the mouse points)
  const m = iso(mouse.x, mouse.y);
  g.noFill();
  g.stroke(255, 225, 74, 160);
  g.quad(m.x, m.y - 3, m.x + 6, m.y, m.x, m.y + 3, m.x - 6, m.y);
  g.noStroke();

  // thin purple mist drifting across the ground
  for (let i = 0; i < 5; i++) {
    const x = ((frameCount * (0.07 + i * 0.03) + i * 80) % 460) - 70;
    g.fill(i % 2 ? 175 : 150, i % 2 ? 160 : 130, 235, 16);
    g.ellipse(x, 84 + i * 24, 160, 20);
  }

  // particles and effects
  for (const p of particles) {
    g.fill(p.col);
    g.rect(round(p.x), round(p.y), p.size, p.size);
  }
  for (const f of fx) if (f.layer === "buf") f.draw(g, f.t / f.max);

  // the dark screen while the special charges, with the hero lit up again on top
  if (game.dark > 0) {
    g.noStroke();
    g.fill(8, 0, 28, game.dark * 150);
    g.rect(0, 0, BUF_W, BUF_H);
    const hp = iso(hero.x, hero.y);
    // speed lines pointing out from the hero
    g.strokeWeight(1);
    for (let i = 0; i < 26; i++) {
      const a = random(TWO_PI);
      const r1 = random(30, 70);
      g.stroke(255, 255, 255, 90 * game.dark);
      g.line(hp.x + cos(a) * r1, hp.y - 8 + sin(a) * r1 * 0.6, hp.x + cos(a) * 400, hp.y - 8 + sin(a) * 400 * 0.6);
    }
    g.noStroke();
    hero.show(g);
  }

  if (game.flash > 0) {
    g.noStroke();
    g.fill(255, 255, 255, game.flash * 32);
    g.rect(0, 0, BUF_W, BUF_H);
  }
  if (game.invert > 0) {
    g.blendMode(DIFFERENCE); // colors flip for a moment, like an anime impact frame
    g.fill(255);
    g.rect(0, 0, BUF_W, BUF_H);
    g.blendMode(BLEND);
  }

  // the small picture goes onto the real canvas, big and sharp-edged
  background(8, 6, 16);
  const sx = random(-game.shake, game.shake);
  const sy = random(-game.shake, game.shake);
  image(g, sx, sy, BUF_W * SCALE, BUF_H * SCALE);

  // text is drawn on the big canvas so it stays readable
  for (const f of fx) if (f.layer === "main") f.draw(window, f.t / f.max);
  drawBubbles(sx, sy);
  drawHud();
}

function drawProp(g, p) {
  const s = iso(p.x, p.y);
  if (p.shadow) {
    g.noStroke();
    g.fill(0, 0, 0, 60);
    g.ellipse(s.x, s.y, p.img.width + 2, 5);
  }
  g.image(p.img, round(s.x - p.ox), round(s.y - p.oy));
}

// ---------------------------------------------------------------
// the island and the sky (drawn once)
// ---------------------------------------------------------------

function buildScene() {
  const g = sceneLayer;
  randomSeed(5);
  g.noStroke();

  // night sky in bands: deep blue at the top, purple at the horizon
  for (let y = 0; y < BUF_H; y += 4) {
    const k = y / BUF_H;
    g.fill(lerp(10, 52, k), lerp(8, 30, k), lerp(34, 84, k));
    g.rect(0, y, BUF_W, 4);
  }
  for (let i = 0; i < 70; i++) {
    g.fill(255, 255, random(200, 255), random(90, 220));
    g.rect(floor(random(BUF_W)), floor(random(70)), 1, 1);
  }
  // purple clouds, with a lighter lip where the moon touches them
  for (const [cx, cy, cw] of [[40, 40, 70], [110, 22, 54], [210, 50, 80], [300, 62, 60]]) {
    g.fill(70, 50, 120, 120);
    g.ellipse(cx, cy, cw, 12);
    g.ellipse(cx + 12, cy - 4, cw * 0.6, 10);
    g.fill(120, 100, 170, 70);
    g.ellipse(cx - 6, cy - 2, cw * 0.5, 4);
  }
  // the moon, with a halo
  g.fill(190, 170, 240, 40);
  g.ellipse(268, 26, 46, 46);
  g.fill(244, 236, 205);
  g.ellipse(268, 26, 26, 26);
  g.fill(214, 204, 172);
  g.ellipse(262, 22, 6, 6);
  g.ellipse(272, 31, 5, 5);
  g.ellipse(275, 20, 3, 3);
  // the sea under the island, with white-capped waves
  g.fill(16, 14, 40);
  g.rect(0, 150, BUF_W, 50);
  for (let i = 0; i < 60; i++) {
    const wx = floor(random(BUF_W));
    const wy = floor(random(156, 198));
    g.fill(34, 40, 92);
    g.rect(wx, wy, floor(random(8, 18)), 1);
    if (i % 3 === 0) {
      g.fill(110, 120, 190);
      g.rect(wx + 2, wy - 1, floor(random(3, 7)), 1);
    }
  }

  // the cliffs under the island: purple rock with strata and moss hanging over the edge
  const L = iso(0, WORLD);
  const B = iso(WORLD, WORLD);
  const R = iso(WORLD, 0);
  const thick = 16;
  g.fill(46, 40, 70);
  g.quad(L.x, L.y, B.x, B.y, B.x, B.y + thick, L.x, L.y + thick);
  g.fill(30, 26, 50);
  g.quad(B.x, B.y, R.x, R.y, R.x, R.y + thick, B.x, B.y + thick);
  g.stroke(24, 20, 40);
  for (let i = 1; i < 14; i++) {
    const a = iso((WORLD / 14) * i, WORLD);
    g.line(a.x, a.y, a.x, a.y + thick - (i % 4) * 2);
    const b = iso(WORLD, (WORLD / 14) * i);
    g.line(b.x, b.y, b.x, b.y + thick - (i % 5) * 2);
  }
  g.stroke(60, 54, 90, 120);
  for (let r = 1; r < 3; r++) {
    g.line(L.x, L.y + r * 5, B.x, B.y + r * 5);
    g.line(B.x, B.y + r * 5, R.x, R.y + r * 5);
  }
  g.noStroke();
  g.fill(70, 120, 84);
  for (let i = 0; i < 40; i++) {
    const t = random();
    const onLeft = i % 2 === 0;
    const a = onLeft ? iso(WORLD * t, WORLD) : iso(WORLD, WORLD * t);
    g.rect(round(a.x), round(a.y), 2, floor(random(2, 6)));
  }

  // the ground: a grid of stone tiles, each one of a few kinds
  const N = 13;
  const T = WORLD / N;
  const kinds = {};
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const path = i === 6 || j === 6; // two crossing paths
      const r = random();
      kinds[i + "," + j] = path ? (r < 0.15 ? "cracked" : "path") : r < 0.1 ? "dark" : r < 0.22 ? "moss" : r < 0.32 ? "cracked" : r < 0.4 ? "moonlit" : "stone";
    }
  }
  // two open graves in the stone
  kinds["3,9"] = "grave";
  kinds["10,3"] = "grave";
  const colors = {
    stone: ["#5a5678", "#545070"],
    path: ["#76729a", "#6e6a92"],
    dark: ["#433f5f", "#3e3a59"],
    moss: ["#56607a", "#505a72"],
    cracked: ["#575372", "#514d6c"],
    moonlit: ["#667090", "#606a8a"],
    grave: ["#5a5678", "#545070"],
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const kind = kinds[i + "," + j];
      g.noStroke();
      g.fill(colors[kind][(i + j) % 2]);
      const a = iso(i * T, j * T);
      const b = iso((i + 1) * T, j * T);
      const c = iso((i + 1) * T, (j + 1) * T);
      const d = iso(i * T, (j + 1) * T);
      g.quad(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      // a light edge on the two upper sides and a dark edge on the two lower sides: the tiles look thick
      g.strokeWeight(1);
      g.stroke(255, 255, 255, 28);
      g.line(a.x, a.y, b.x, b.y);
      g.line(a.x, a.y, d.x, d.y);
      g.stroke(10, 8, 24, 90);
      g.line(b.x, b.y, c.x, c.y);
      g.line(d.x, d.y, c.x, c.y);
      g.noStroke();
      const mid = iso((i + 0.5) * T, (j + 0.5) * T);
      if (kind === "moss") {
        g.fill(70, 112, 86, 200);
        for (let m = 0; m < 6; m++) g.rect(round(mid.x + random(-9, 9)), round(mid.y + random(-3, 3)), floor(random(2, 5)), 1);
        g.fill(96, 150, 104);
        for (let m = 0; m < 4; m++) g.rect(round(mid.x + random(-8, 8)), round(mid.y + random(-3, 3)) - 1, 1, 2);
      } else if (kind === "cracked") {
        g.stroke(24, 20, 40, 220);
        let cx = mid.x - 6;
        let cy = mid.y - 1;
        for (let s = 0; s < 4; s++) {
          const nx = cx + random(2, 4);
          const ny = cy + random(-2, 2);
          g.line(cx, cy, nx, ny);
          cx = nx;
          cy = ny;
        }
        g.noStroke();
      } else if (kind === "moonlit") {
        g.fill(150, 170, 230, 36);
        g.quad(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      } else if (kind === "dark") {
        g.fill(10, 6, 30, 70);
        g.quad(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      } else if (kind === "grave") {
        // an open grave: a dark slot with a soil mound at one end
        const q = (u, v) => iso((i + u) * T, (j + v) * T);
        g.fill(18, 12, 30);
        const p1 = q(0.25, 0.3);
        const p2 = q(0.75, 0.3);
        const p3 = q(0.75, 0.7);
        const p4 = q(0.25, 0.7);
        g.quad(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p4.x, p4.y);
        g.fill(70, 52, 44);
        const m1 = q(0.78, 0.3);
        const m2 = q(0.95, 0.3);
        const m3 = q(0.95, 0.7);
        const m4 = q(0.78, 0.7);
        g.quad(m1.x, m1.y, m2.x, m2.y, m3.x, m3.y, m4.x, m4.y);
      }
    }
  }
  // grass tufts and little stones in the gaps
  for (let n = 0; n < 90; n++) {
    const s = iso(random(EDGE, WORLD - EDGE), random(EDGE, WORLD - EDGE));
    if (n % 3 === 0) {
      g.fill(70, 120, 90);
      g.rect(round(s.x), round(s.y), 1, 2);
      g.rect(round(s.x) + 2, round(s.y) - 1, 1, 2);
    } else if (n % 3 === 1) {
      g.fill(160, 166, 196);
      g.rect(round(s.x), round(s.y), 2, 1);
    }
  }

  // the two walls at the back, running between the buildings: stone blocks with crenellations
  const project = (x, y, z) => ({ x: OX + (x - y) * KX, y: OY + (x + y) * KY - (z || 0) });
  for (let x = 30; x < WORLD - 26; x += 14) {
    const w = min(14, WORLD - 26 - x);
    drawBox(g, project, x, 0, w, 9, 0, 12, STONE, true);
    drawBox(g, project, x + 2, 0, 4, 9, 12, 16, STONE, false);
    drawBox(g, project, x + 9, 0, 4, 9, 12, 16, STONE, false);
  }
  for (let y = 30; y < WORLD - 26; y += 14) {
    const d = min(14, WORLD - 26 - y);
    drawBox(g, project, 0, y, 9, d, 0, 12, STONE, true);
    drawBox(g, project, 0, y + 2, 9, 4, 12, 16, STONE, false);
    drawBox(g, project, 0, y + 9, 9, 4, 12, 16, STONE, false);
  }

  // the front: an iron fence on the two edges nearest to us, in its own picture that is drawn
  // on top of the characters (so they stand behind the bars)
  const f = frontLayer;
  f.clear();
  f.strokeWeight(1);
  const post = (x, y) => {
    const p = iso(x, y);
    f.stroke(22, 18, 40);
    f.line(p.x, p.y, p.x, p.y - 10);
    f.stroke(150, 144, 190);
    f.point(p.x, p.y - 11); // the point of the spike
    f.stroke(22, 18, 40);
    f.line(p.x - 1, p.y - 10, p.x + 1, p.y - 10);
  };
  for (const edge of ["x", "y"]) {
    for (let t = EDGE - 4; t <= WORLD - EDGE + 4; t += 10) {
      const a = edge === "x" ? [t, WORLD - 3] : [WORLD - 3, t];
      const b = edge === "x" ? [t + 10, WORLD - 3] : [WORLD - 3, t + 10];
      post(a[0], a[1]);
      if (t + 10 <= WORLD - EDGE + 4) {
        const pa = iso(a[0], a[1]);
        const pb = iso(b[0], b[1]);
        f.stroke(22, 18, 40);
        f.line(pa.x, pa.y - 3, pb.x, pb.y - 3);
        f.line(pa.x, pa.y - 8, pb.x, pb.y - 8);
      }
    }
  }
  f.noStroke();
}

// ---------------------------------------------------------------
// speech bubbles and the HUD (drawn on the big canvas)
// ---------------------------------------------------------------

let placed = [];

function drawBubbles(ox, oy) {
  const all = creatures.concat(friend ? [friend] : [], [hero]);
  placed = []; // the boxes already drawn this frame, so bubbles can move out of each other's way
  textFont("'Share Tech Mono', 'Courier New', monospace");
  textSize(11);
  for (const c of all) {
    if (!c.speech) continue;
    const p = iso(c.x, c.y);
    const z = c.z || 0;
    bubble(c.speech.text, p.x * SCALE + ox, (p.y - 23 - z) * SCALE + oy, min(1, c.speech.t / 20));
  }
}

function bubble(message, x, y, alpha) {
  // wrap the words into lines of at most 150 pixels
  const words = String(message).split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (textWidth(test) > 150 && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  lines.push(line);
  const w = max(...lines.map((l) => textWidth(l))) + 12;
  const h = lines.length * 13 + 8;
  const bx = constrain(x - w / 2, 4, width - w - 4);
  let by = constrain(y - h, 4, height - h - 4);
  // if it would sit on top of another bubble, lift it above that one
  for (let tries = 0; tries < 4; tries++) {
    const hit = placed.find((r) => bx < r.x + r.w && bx + w > r.x && by < r.y + r.h && by + h > r.y);
    if (!hit) break;
    by = max(4, hit.y - h - 3);
  }
  placed.push({ x: bx, y: by, w: w, h: h });
  noStroke();
  fill(246, 240, 224, 240 * alpha);
  rect(bx, by, w, h);
  fill(246, 240, 224, 240 * alpha);
  triangle(x - 4, by + h, x + 4, by + h, x, by + h + 6);
  stroke(22, 18, 31, 255 * alpha);
  noFill();
  rect(bx + 0.5, by + 0.5, w - 1, h - 1);
  noStroke();
  fill(22, 18, 31, 255 * alpha);
  textAlign(LEFT, TOP);
  for (let i = 0; i < lines.length; i++) text(lines[i], bx + 6, by + 4 + i * 13);
}

function drawHud() {
  textFont("'Share Tech Mono', 'Courier New', monospace");
  textAlign(LEFT, TOP);
  textSize(12);
  noStroke();
  fill(8, 6, 16, 170);
  rect(0, 0, 214, 20);
  fill(255, 225, 74);
  text("SENT PACKING " + game.score + "   THUNDERS " + game.thunders, 6, 4);

  textAlign(RIGHT, TOP);
  fill(8, 6, 16, 170);
  rect(width - 190, 0, 190, 20);
  fill(LLM.enabled ? "#9be3a0" : "#bdb8a8");
  text(LLM.status + (LLM.enabled ? " " + LLM.calls + "/" + LLM.budget : ""), width - 6, 4);

  // the special gauge
  const ready = game.thunderCool <= 0;
  const k = ready ? 1 : 1 - game.thunderCool / 480;
  fill(8, 6, 16, 170);
  rect(width - 200, height - 22, 200, 22);
  fill(ready ? "#8fd7ff" : "#4a5566");
  rect(width - 194, height - 16, 84 * k, 10);
  noFill();
  stroke(255, 255, 255, 150);
  rect(width - 194.5, height - 16.5, 84, 10);
  noStroke();
  fill(ready ? "#8fd7ff" : "#8a8f99");
  textAlign(LEFT, TOP);
  textSize(11);
  text(ready ? (Phone.touch ? "thunder ready" : "SPACE: thunder") : "charging...", width - 104, height - 17);

  textAlign(LEFT, BOTTOM);
  fill(8, 6, 16, 170);
  rect(0, height - 22, 330, 22);
  fill(222, 218, 205);
  text(Phone.touch ? "drag: walk   tap: slash   buttons: Mochi, thunder, sound" : "click: slash   right click: friend   space: thunder   m: sound", 6, height - 5);
}

// ---------------------------------------------------------------
// effects
// ---------------------------------------------------------------

function addSlashFx(h, i, dir) {
  const p = iso(h.x, h.y);
  const face = h.face;
  fx.push({
    t: 0,
    max: i < 2 ? 10 : 16,
    layer: "buf",
    draw: (g, k) => {
      const R = i < 2 ? 22 : 32;
      const cy = p.y - 8;
      const prog = min(1, k * 2.2);
      const n = 14;
      for (let s = 0; s < n; s++) {
        const k0 = (s / n) * prog;
        const k1 = ((s + 1) / n) * prog;
        const a0 = slashAngle(i, k0, face);
        const a1 = slashAngle(i, k1, face);
        const fade = (s / n) * (1 - k * 0.8);
        g.strokeWeight(1 + 4 * (s / n));
        g.stroke(70, 190, 210, 190 * fade);
        g.line(p.x + cos(a0) * R, cy + sin(a0) * R * 0.55, p.x + cos(a1) * R, cy + sin(a1) * R * 0.55);
        g.strokeWeight(1 + 1.5 * (s / n));
        g.stroke(255, 255, 255, 255 * fade);
        g.line(p.x + cos(a0) * R, cy + sin(a0) * R * 0.55, p.x + cos(a1) * R, cy + sin(a1) * R * 0.55);
      }
      g.strokeWeight(1);
      g.noStroke();
    },
  });
  if (i === 2) {
    fx.push({ t: 0, max: 40, layer: "main", draw: (g, k) => popText(g, "STORM SLASH", p.x * SCALE, (p.y - 40) * SCALE, k) });
    // a crescent of wind flies out in the direction of the stroke
    const vx = (cos(dir) - sin(dir)) * KX;
    const vy = (cos(dir) + sin(dir)) * KY;
    const len = max(sqrt(vx * vx + vy * vy), 0.01);
    fx.push({
      t: 0,
      max: 20,
      layer: "buf",
      draw: (g, k) => {
        const travel = 12 + k * 52;
        g.push();
        g.translate(p.x + (vx / len) * travel, p.y - 8 + (vy / len) * travel);
        g.rotate(atan2(vy, vx));
        g.noFill();
        g.strokeWeight(3);
        g.stroke(110, 200, 230, 200 * (1 - k));
        g.arc(0, 0, 14, 30, -1.2, 1.2);
        g.strokeWeight(1);
        g.stroke(255, 255, 255, 255 * (1 - k));
        g.arc(0, 0, 14, 30, -1.2, 1.2);
        g.pop();
        g.noStroke();
      },
    });
  }
}

// a zigzag lightning bolt from the top of the screen down to a spot
function addBolt(topX, x, y) {
  const pts = [{ x: topX, y: -4 }];
  const steps = 9;
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    pts.push({ x: lerp(topX, x, k) + random(-9, 9), y: lerp(-4, y - 6, k) });
  }
  pts.push({ x: x, y: y - 6 });
  fx.push({
    t: 0,
    max: 16,
    layer: "buf",
    draw: (g, k) => {
      const flick = k < 0.7 ? 1 : random() < 0.5 ? 1 : 0;
      if (!flick) return;
      const fade = 1 - k * 0.6;
      for (const pass of [
        { w: 6, c: [90, 140, 255, 110 * fade] },
        { w: 3, c: [255, 240, 120, 230 * fade] },
        { w: 1, c: [255, 255, 255, 255 * fade] },
      ]) {
        g.strokeWeight(pass.w);
        g.stroke(...pass.c);
        for (let i = 0; i < pts.length - 1; i++) g.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      }
      g.strokeWeight(1);
      g.noStroke();
    },
  });
}

function ringFx(g, x, y, r, alpha) {
  g.noFill();
  g.strokeWeight(2);
  g.stroke(255, 255, 255, alpha);
  g.ellipse(x, y, r * 2, r);
  g.stroke(143, 215, 255, alpha * 0.7);
  g.ellipse(x, y, r * 1.7, r * 0.85);
  g.strokeWeight(1);
  g.noStroke();
}

// big anime-style title text (big canvas)
function bigText(g, words, k) {
  const a = k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1;
  textFont("'VT323', 'Courier New', monospace");
  textAlign(CENTER, CENTER);
  textSize(70 + k * 16);
  push();
  translate(width / 2, height * 0.36);
  rotate(-0.07);
  fill(10, 8, 30, 255 * a);
  for (const [dx, dy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) text(words, dx, dy);
  fill(255, 240, 110, 255 * a);
  text(words, 0, 0);
  pop();
}

// small floating word (big canvas)
function popText(g, words, x, y, k) {
  textFont("'VT323', 'Courier New', monospace");
  textAlign(CENTER, CENTER);
  textSize(26 + (k < 0.2 ? k * 40 : 8));
  const a = k > 0.6 ? (1 - k) / 0.4 : 1;
  fill(10, 8, 30, 255 * a);
  text(words, x + 2, y - k * 14 + 2);
  fill(255, 245, 160, 255 * a);
  text(words, x, y - k * 14);
}

// tiny pixel pictures, drawn pixel by pixel
const G_BANG = ["#", "#", "#", ".", "#"];
const G_Z = ["###", "..#", ".#.", "#..", "###"];
const G_STAR = [".#.", "###", ".#."];
const G_NOTE = ["..#", "..#", "..#", "##.", "##."];
const G_X = ["#.#", ".#.", "#.#"];

function glyph(g, rows, x, y, col, alpha) {
  const c = color(col);
  c.setAlpha(255 * (alpha === undefined ? 1 : alpha));
  g.noStroke();
  g.fill(c);
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < rows[j].length; i++) {
      if (rows[j][i] === "#") g.rect(round(x) + i, round(y) + j, 1, 1);
    }
  }
}

function starBurst(x, y, color) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TWO_PI + random(-0.2, 0.2);
    const s = random(1, 2.8);
    particles.push({ x: x, y: y, vx: cos(a) * s, vy: sin(a) * s * 0.7, g: 0.05, life: 16, max: 16, col: i % 3 === 0 ? "#ffffff" : color, size: 1 + (i % 2) });
  }
}

function dust(wx, wy) {
  const p = iso(wx, wy);
  for (let i = 0; i < 2; i++) particles.push({ x: p.x + random(-2, 2), y: p.y - 1, vx: random(-0.3, 0.3), vy: -0.2, g: 0, life: 14, max: 14, col: "#8a929c", size: 1 });
}

// a bigger, lighter cloud: when something heavy lands
function puff(wx, wy) {
  const p = iso(wx, wy);
  for (let i = 0; i < 14; i++) {
    const a = random(TWO_PI);
    particles.push({ x: p.x + cos(a) * 3, y: p.y - 1, vx: cos(a) * random(0.4, 1.3), vy: sin(a) * 0.4 - 0.15, g: 0, life: 20, max: 20, col: i % 2 ? "#c8c4e6" : "#9a96bd", size: 2 });
  }
}

function smoke(wx, wy) {
  const p = iso(wx, wy);
  for (let i = 0; i < 12; i++) particles.push({ x: p.x + random(-5, 5), y: p.y - random(2, 10), vx: random(-0.4, 0.4), vy: random(-0.5, 0), g: 0, life: 24, max: 24, col: i % 2 ? "#4a3a6a" : "#2a2040", size: 2 });
}

// ---------------------------------------------------------------
// drawing one sprite: facing, walking, squashed, lying down, see-through, white flash...
// ---------------------------------------------------------------

function drawSprite(g, name, x, y, o) {
  const set = SPRITES[name];
  const pre = o.back ? "b" : ""; // "b" pictures show the back of the character
  const img = set[pre + (o.white ? (o.step ? "stepW" : "idleW") : o.step ? "step" : "idle")];
  g.push();
  g.translate(round(x + (o.dx || 0)), round(y + (o.dy || 0)));
  if (o.rotate) {
    g.translate(0, -3);
    g.rotate(o.rotate);
    g.translate(0, 3);
  }
  g.scale((o.face || 1) * 1, o.squash || 1);
  if (o.alpha !== undefined) g.tint(255, o.alpha);
  g.image(img, -8, -16);
  g.noTint();
  g.pop();
}
