// personalities.js
// A Personality knows HOW a creature moves. The Creature (in sketch.js) knows WHEN.
// The Creature never asks which personality it has. It only calls the same methods:
//
//   this.personality.chase(this, target)   move toward the target
//   this.personality.flee(this, target)    move away from the target
//   this.personality.wander(this)          drift around with no target
//   this.personality.onHit(this)           which state to go to when the hero lands a hit
//   this.personality.calmDown(this, d)     has the creature run far enough to stop fleeing?
//   this.personality.color                 the color of its ring on the ground
//
// Each personality also fills in numbers: how far it sees, when it falls asleep, and so on.
// (STATES, pick and LINES come from the other files. They are only used while the game runs.)

class Personality {
  constructor() {
    this.key = "brave"; // which sprite and which pile of spoken lines it uses
    this.name = "Rival";
    this.color = "#efe6d0";
    this.sight = 80; // sees the hero from this far away and starts chasing
    this.lose = 140; // gives up chasing when the hero is this far
    this.sleepAfter = 1300; // frames of wandering before it dozes off
    this.dizzyTime = 150;
    this.deadTime = 240;
    this.hideTime = 420;
  }

  // the default wander: pick a new direction every little while and stroll
  wander(c) {
    if (c.timer % 80 === 1) c.heading = random(TWO_PI);
    c.walk(cos(c.heading) * 0.35, sin(c.heading) * 0.35);
  }

  chase(c, target) {
    c.moveToward(target.x, target.y, 0.8);
  }

  flee(c, target) {
    c.moveAway(target.x, target.y, 1.6);
  }

  // after a hit, which state? (a personality can choose any state in STATES)
  onHit(c) {
    return STATES.dizzy;
  }

  // done running away?
  calmDown(c, d) {
    return d > 170 || c.timer > 420;
  }

  // a line to say for a moment ("chase", "hit", "flee", "sleep")
  line(kind) {
    const pile = LINES[this.key] && LINES[this.key][kind];
    return pile ? pick(pile) : "";
  }
}

// Bone Duelist: runs straight at you, stands tall in a duel stance, runs away only a little.
// A hit makes it dizzy.
class Brave extends Personality {
  constructor() {
    super();
    this.key = "brave";
    this.name = "Bone Duelist";
    this.color = "#f2e9d0";
    this.sight = 90;
    this.lose = 150;
  }
  chase(c, target) {
    c.moveToward(target.x, target.y, 1.05, 22); // stops 22 away: duel distance
  }
  flee(c, target) {
    c.moveAway(target.x, target.y, 1.9);
  }
  calmDown(c, d) {
    return d > 140 || c.timer > 300;
  }
}

// Wisp Apprentice: creeps closer in nervous little pulses, loses interest fast,
// runs away fast and for a long time. A hit makes it faint and play dead.
class Timid extends Personality {
  constructor() {
    super();
    this.key = "timid";
    this.name = "Wisp Apprentice";
    this.color = "#8fa6ff";
    this.sight = 62;
    this.lose = 100;
    this.sleepAfter = 700;
    this.deadTime = 320;
  }
  chase(c, target) {
    const pulse = 0.55 + 0.45 * sin(c.timer * 0.12); // creeps, then freezes, then creeps
    c.moveToward(target.x, target.y, 0.6 * max(pulse, 0.1), 34);
  }
  flee(c, target) {
    c.moveAway(target.x, target.y, 2.4);
    c.walk(sin(c.timer * 0.4) * 0.5, cos(c.timer * 0.4) * 0.5); // wobbles in panic
  }
  calmDown(c, d) {
    return d > 210 || c.timer > 600;
  }
  onHit(c) {
    return STATES.dead;
  }
}

// Shadow Blade: never comes straight. It circles the hero and tightens the circle (an ambush).
// Runs away in zigzags. A hit makes it vanish and hide behind the nearest grave or tree.
class Sneaky extends Personality {
  constructor() {
    super();
    this.key = "sneaky";
    this.name = "Shadow Blade";
    this.color = "#b58cff";
    this.sight = 100;
    this.lose = 160;
  }
  chase(c, target) {
    if (c.orbit === undefined) c.orbit = random(TWO_PI);
    c.orbit += 0.045;
    const r = max(24, 74 - c.timer * 0.22); // the circle gets smaller the longer it chases
    c.moveToward(target.x + cos(c.orbit) * r, target.y + sin(c.orbit) * r * 0.9, 1.5);
  }
  flee(c, target) {
    c.moveAway(target.x, target.y, 2.5);
    c.walk(sin(c.timer * 0.25) * 1.3, cos(c.timer * 0.25) * 1.3);
  }
  onHit(c) {
    return STATES.hiding;
  }
}

// Pumpkin Knight: strolls up slowly, but keeps stopping to pose. Runs away in dramatic zigzags.
// A hit leaves it dizzy for a long time (its pumpkin is heavy).
class Showoff extends Personality {
  constructor() {
    super();
    this.key = "showoff";
    this.name = "Pumpkin Knight";
    this.color = "#ff9b2f";
    this.sight = 78;
    this.lose = 140;
    this.dizzyTime = 270;
  }
  chase(c, target) {
    c.posing = c.timer % 150 < 50; // 50 frames of posing every 150
    if (!c.posing) c.moveToward(target.x, target.y, 0.8, 24);
  }
  flee(c, target) {
    c.posing = false;
    c.moveAway(target.x, target.y, 1.5);
    c.walk(sin(c.timer * 0.18) * 1.4, cos(c.timer * 0.18) * 1.4);
  }
}

// Mochi, the friend. It is also a Creature, with a personality of its own:
// it is "chasing" whatever the game gives it as a target (the nearest rival, or the hero),
// and "fleeing" means leaving the island at the end of the visit.
class Loyal extends Personality {
  constructor() {
    super();
    this.key = "friend";
    this.name = "Mochi";
    this.color = "#ffffff";
    this.sight = Infinity;
    this.lose = Infinity; // never stops following
  }
  chase(c, target) {
    c.moveToward(target.x, target.y, 2.3, target.stopAt || 14);
  }
  flee(c, target) {
    c.moveToward(c.exitX, c.exitY, 2.6); // runs for the edge of the island
  }
  calmDown(c, d) {
    return false; // once it is leaving, it keeps leaving
  }
}

// the four kinds of rival (the game picks from this list)
const RIVALS = [Brave, Timid, Sneaky, Showoff];
