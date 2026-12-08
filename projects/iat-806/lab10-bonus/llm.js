// llm.js
// The "voices" of the game. Same idea as Lab 09: the visitor pastes their own OpenRouter key,
// it stays in this page's memory and is never saved or sent anywhere except OpenRouter.
//
// OpenRouter's free models allow 20 requests a minute and 50 a day (1,000 a day if the account
// ever bought $10 of credits), so the game is careful:
//   1. ONE call at the start fills big piles of lines for every character.
//   2. A few "live" calls during play, never closer than 25 seconds apart, at most 20 a session.
//   3. The friend's goodbye is always a live call.
// If anything fails (no key, wrong key, rate limit, slow model) the game quietly uses STOCK lines.
// Text from the model is only ever drawn on the canvas as plain text, never as HTML.

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELS_URL = "https://openrouter.ai/api/v1/models";

// the free models change all the time; these words are looked for in the names first
const LIKED = ["nemotron-3-ultra", "minimax-m3", "laguna-s"];

// ---------------------------------------------------------------
// the cast, described once. The model is told to use ONLY these characters.
// ---------------------------------------------------------------
const CAST = `Setting: a foggy haunted island at night, with a graveyard, old lanterns and pumpkins.
Characters (all invented for this game):
- The Lantern Swordsman: the hero. Calm, dry-witted, few words. Fights with sword strokes and a thunder move.
- Mochi: his friend. A round white creature with red mittens and a tiny leaf crown. Loud, kind, always hungry. Fights with fists and kicks.
- Bone Duelist (brave rival): a proud skeleton with a red headband. Formal, old-fashioned duelling manners.
- Wisp Apprentice (timid rival): a shy little ghost. Stammers, apologizes, easily scared.
- Shadow Blade (sneaky rival): a purple shadow with yellow eyes. Sly, whispers, loves ambushes.
- Pumpkin Knight (show-off rival): a vain knight with a pumpkin for a head. Boastful, dramatic, calls himself magnificent.
Rules: family friendly, funny, original. NEVER mention or imitate any anime, manga, game or movie characters, titles, attack names or catchphrases.`;

// ---------------------------------------------------------------
// stock lines: used when there is no AI (or when the AI fails)
// ---------------------------------------------------------------
const STOCK = {
  brave: {
    chase: ["En garde!", "Stand and duel!", "I accept your challenge!", "Face me, swordsman!"],
    hit: ["My ribs!", "A fine stroke...", "Rattled, not beaten!", "Ouch, my femur!"],
    flee: ["A tactical retreat!", "I'll be back!", "Rematch at dawn!", "Retreat! Politely!"],
    sleep: ["zzz... en garde...", "zzz... duel..."],
  },
  timid: {
    chase: ["Um... hi?", "S-sorry, coming through...", "Please don't hurt me...", "I'm c-chasing you. Sorry."],
    hit: ["Eep!", "I'm fine! I'm fine!", "Sorry sorry sorry!", "Oh no oh no!"],
    flee: ["Waaah!", "Run away!", "Mommy!", "Nope nope nope!"],
    sleep: ["zzz... boo...", "zzz... sorry..."],
  },
  sneaky: {
    chase: ["Behind you...", "Shh... ambush.", "You didn't see me.", "Closer... closer..."],
    hit: ["Impossible!", "You saw me?!", "Rude.", "My shadow!"],
    flee: ["Into the dark...", "Vanishing now.", "You'll never find me.", "Poof."],
    sleep: ["zzz... sneak...", "zzz... shh..."],
  },
  showoff: {
    chase: ["Behold, magnificent me!", "Witness my greatness!", "Bow to the knight!", "Look at this pumpkin!"],
    hit: ["My beautiful pumpkin!", "That was a lucky one!", "Do not mess the hair!", "Ow, my glory!"],
    flee: ["A dramatic exit!", "Fear not, I return!", "Save my fans!", "Cape secured!"],
    sleep: ["zzz... magnificent...", "zzz... applause..."],
  },
  hero: {
    slash: ["Hold still.", "Quiet now.", "Three strokes.", "Steady."],
    special: ["Stand back.", "Lights out.", "Enough.", "Thunder, answer me."],
    idle: ["Foggy tonight.", "Hm. Too quiet.", "Who lit these lanterns?", "Keep moving."],
  },
  friend: {
    arrive: ["I'm here! Where's the food?", "Mochi has arrived!", "Did somebody say fight?", "Let's goooo!"],
    fight: ["Punch time!", "Take this!", "Hungry for a fight!", "Hiyaaa!"],
    goodbye: ["Bye bye! Save me a snack!", "Gotta go eat. Good fight!", "See you soon, my friend!", "Call me again! I'm hungry!"],
  },
};

// the lines in use right now (stock, then replaced by AI lines when they arrive)
const LINES = JSON.parse(JSON.stringify(STOCK));

// who is speaking, in words the model can use
const SPEAKER = {
  hero: "the Lantern Swordsman",
  friend: "Mochi",
  brave: "the Bone Duelist",
  timid: "the Wisp Apprentice",
  sneaky: "the Shadow Blade",
  showoff: "the Pumpkin Knight",
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// ---------------------------------------------------------------
// talking to OpenRouter
// ---------------------------------------------------------------
const LLM = {
  key: "",
  model: "openrouter/free",
  enabled: false, // false = stock lines only
  calls: 0, // calls made this session
  budget: 20, // most calls allowed this session
  minGap: 25000, // milliseconds between live calls
  lastLive: 0,
  pausedUntil: 0, // set after a rate limit
  busy: false,
  status: "stock lines", // shown in the corner of the game

  // asks OpenRouter which free models exist right now and fills the list
  async loadModels(select) {
    try {
      const response = await fetch(MODELS_URL);
      const data = await response.json();
      const free = data.data.filter((m) => m.id.endsWith(":free") && (m.architecture?.output_modalities || ["text"]).includes("text"));
      const rank = (m) => {
        const i = LIKED.findIndex((word) => m.id.includes(word));
        return i === -1 ? LIKED.length : i;
      };
      free.sort((a, b) => rank(a) - rank(b) || (b.context_length || 0) - (a.context_length || 0));
      if (free.length === 0) return;
      select.innerHTML = "";
      for (const m of free.slice(0, 15)) {
        const option = document.createElement("option");
        option.value = m.id;
        option.textContent = m.name || m.id;
        select.appendChild(option);
      }
      const router = document.createElement("option");
      router.value = "openrouter/free";
      router.textContent = "openrouter/free (router)";
      select.appendChild(router);
    } catch (error) {
      // the list keeps its one router option
    }
  },

  // one question, one answer (plain text). Throws on any problem.
  async ask(prompt, maxTokens, timeoutMs) {
    if (!this.enabled) throw new Error("AI is off");
    if (this.calls >= this.budget) throw new Error("call budget used");
    if (Date.now() < this.pausedUntil) throw new Error("waiting after a rate limit");
    this.calls++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 20000);
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: maxTokens || 600,
          temperature: 0.9,
          reasoning: { effort: "low", exclude: true },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 429) {
        this.pausedUntil = Date.now() + 60000;
        this.status = "AI resting (rate limit)";
        throw new Error("rate limit");
      }
      if (response.status === 401 || response.status === 403) {
        this.enabled = false;
        this.status = "key refused: stock lines";
        throw new Error("key refused");
      }
      if (!response.ok) throw new Error(data.error?.message || response.statusText);
      const words = data.choices?.[0]?.message?.content;
      if (!words) throw new Error("empty answer");
      return words.trim();
    } finally {
      clearTimeout(timer);
    }
  },

  // takes the text between the first { and the last } and reads it as JSON (or gives null)
  parseJson(text) {
    const a = text.indexOf("{");
    const b = text.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
      return JSON.parse(text.slice(a, b + 1));
    } catch (error) {
      return null;
    }
  },

  // makes one line safe and short: no markdown, no quotes, no new lines, at most 64 characters
  clean(line) {
    if (typeof line !== "string") return "";
    let s = line.replace(/<[^>]*>/g, "").replace(/[\r\n]+/g, " ").replace(/[*_`#<>]/g, "").replace(/^["'\s-]+|["'\s]+$/g, "").trim();
    if (s.length > 64) s = s.slice(0, 63).trim() + "…";
    return s;
  },

  // the big call at the start: new lines for every character, merged into LINES.
  // returns how many lines were taken from the AI (0 if it failed: stock lines stay)
  async fillLines() {
    const names = Object.keys(STOCK);
    const shape = {};
    for (const who of names) {
      shape[who] = {};
      for (const kind of Object.keys(STOCK[who])) shape[who][kind] = ["line", "line", "line", "line", "line"];
    }
    const prompt = `${CAST}
Write short spoken lines (at most 8 words each, plain text, no emoji) for a small arcade game. Give 5 different lines in every list. Each character must sound like their description.
When they speak: "chase" = while chasing the hero, "hit" = just struck by the hero, "flee" = running away, "sleep" = talking in their sleep. Hero: "slash" = while slashing, "special" = before his thunder move, "idle" = muttering. Mochi: "arrive" = dropping in to help, "fight" = punching a rival, "goodbye" = leaving after the fight.
Answer with ONLY this JSON shape, no other text:
${JSON.stringify(shape)}`;
    try {
      const data = this.parseJson(await this.ask(prompt, 3500, 45000));
      if (!data) return 0;
      let taken = 0;
      for (const who of names) {
        for (const kind of Object.keys(STOCK[who])) {
          const list = data[who] && Array.isArray(data[who][kind]) ? data[who][kind] : [];
          const clean = list.map((l) => this.clean(l)).filter((l) => l.length > 1 && l !== "line");
          if (clean.length >= 2) {
            LINES[who][kind] = clean;
            taken += clean.length;
          }
        }
      }
      return taken;
    } catch (error) {
      return 0;
    }
  },

  // true if a live call is allowed right now (spacing, budget, rate limit)
  canGoLive() {
    return this.enabled && !this.busy && this.calls < this.budget && Date.now() - this.lastLive > this.minGap && Date.now() > this.pausedUntil;
  },

  // one fresh line for a moment that just happened. If it can't, the callback gets a stock line.
  // force = skip the spacing rule (used for the goodbye, which is always a live call)
  async liveLine(who, moment, fallbackKind, force, done) {
    const fallback = () => pick(LINES[who][fallbackKind]);
    if (!force && !this.canGoLive()) return done(null);
    if (!this.enabled || this.busy) return done(force ? fallback() : null);
    this.busy = true;
    this.lastLive = Date.now();
    const prompt = `${CAST}
Write ONE new line of dialogue (at most 9 words, plain text, no quotes, no emoji) spoken by ${SPEAKER[who]}. The moment: ${moment}. Make it fresh and funny, in character. Answer with the line only. (random seed: ${Math.floor(Math.random() * 9999)})`;
    try {
      const raw = await this.ask(prompt, 700, 12000);
      const line = this.clean(raw);
      this.busy = false;
      // a real spoken line is short plain words. anything that looks like code or JSON is thrown away
      const good = line.length > 1 && raw.length < 240 && !/[{}\[\]]/.test(raw);
      done(good ? line : force ? fallback() : null);
    } catch (error) {
      this.busy = false;
      done(force ? fallback() : null);
    }
  },
};
