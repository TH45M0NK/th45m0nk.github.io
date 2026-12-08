// person.js
// the intro: name, date of birth and birth chart become numbers, and the numbers become a geometry and a mantra.
//
// the birth chart is calculated by the Birth Chart App of Lab 09 (its file chart.js), here in the browser.
// TouchDesigner on this computer only gets numbers, never the name or the date. nothing is saved.
// if the visitor gives an OpenRouter key, an AI model writes a short reading. it only gets the finished chart,
// not the name and not the date of birth.

window.Person = (() => {
  const API_URL = "https://openrouter.ai/api/v1/chat/completions";
  const MODELS_URL = "https://openrouter.ai/api/v1/models";
  const PLACES_URL = "https://geocoding-api.open-meteo.com/v1/search";
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------
  // the name
  // ---------------------------------------------------------------
  // Persian and Arabic letters have had number values for more than a thousand years (abjad)
  const ABJAD = {
    ا: 1, آ: 1, أ: 1, إ: 1, ء: 1, ب: 2, پ: 2, ج: 3, چ: 3, د: 4, ه: 5, ة: 5, و: 6, ؤ: 6, ز: 7, ژ: 7, ح: 8, ط: 9, ی: 10, ي: 10, ى: 10, ئ: 10,
    ک: 20, ك: 20, گ: 20, ل: 30, م: 40, ن: 50, س: 60, ع: 70, ف: 80, ص: 90, ق: 100, ر: 200, ش: 300, ت: 400, ث: 500, خ: 600, ذ: 700, ض: 800, ظ: 900, غ: 1000,
  };
  const VOWELS = { a: "a", e: "e", i: "i", y: "i", o: "o", u: "u", w: "u", ا: "a", آ: "a", أ: "a", ع: "a", و: "u", ی: "i", ي: "i", ه: "e" };

  // 1987 becomes 25, 25 becomes 7
  const root = (n) => (n === 0 ? 9 : ((n - 1) % 9) + 1);

  function letterNumber(ch) {
    if (ABJAD[ch]) return ABJAD[ch];
    const latin = ch.charCodeAt(0) - 96; // a = 1, b = 2, ... i = 9, j = 1 again
    if (latin >= 1 && latin <= 26) return ((latin - 1) % 9) + 1;
    return (ch.codePointAt(0) % 9) + 1; // every other alphabet
  }

  function readName(name) {
    const letters = [...name.toLowerCase().normalize("NFD")].filter((ch) => /\p{L}/u.test(ch));
    const numbers = letters.map(letterNumber);
    const vowels = letters.map((ch) => VOWELS[ch]).filter(Boolean).slice(0, 7);
    return { letters, number: root(numbers.reduce((a, b) => a + b, 0)), steps: numbers.slice(0, 8).map(root), vowels: vowels.length ? vowels : ["a"] };
  }

  // the same name and date always give the same seed, and almost nobody else has it
  function seedOf(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
    return h % 10000;
  }

  // ---------------------------------------------------------------
  // the chart
  // ---------------------------------------------------------------
  let place = null; // { lat, lon, zone, name }

  // the chart alone. the sky ring already shows it while the visitor is typing
  function readChart() {
    const date = $("p-date").value;
    const time = $("p-time").value;
    if (!date) throw new Error("choose your date of birth");
    const [year, month, day] = date.split("-").map(Number);
    if (year < 1800 || new Date(date) > new Date()) throw new Error("check the year of your date of birth");
    if (typeof Astronomy === "undefined" || typeof Jyotish === "undefined") throw new Error("the birth chart did not load. check the internet connection and reload the page");

    // without a time we take noon. without a place we take noon in Greenwich, and leave the rising sign out
    const [hour, minute] = (time || "12:00").split(":").map(Number);
    const input = { year, month, day, hour, minute, lat: place ? place.lat : 0, lon: place ? place.lon : 0 };
    if (place) input.zone = place.zone;
    else input.offset = 0;
    const chart = Jyotish.makeChart(input, new Date());
    return { date, time, chart, lagna: time && place ? chart.lagna : null };
  }

  // the favorite color as one number, or -1 when the chart decides
  function favorite() {
    const picked = document.querySelector('input[name="p-color"]:checked');
    const value = picked && picked.value === "own" ? $("p-own").value : picked ? picked.value : "";
    return /^#[0-9a-f]{6}$/i.test(value) ? parseInt(value.slice(1), 16) : -1;
  }

  function readPerson() {
    const name = $("p-name").value.trim();
    const said = readName(name);
    if (!said.letters.length) throw new Error("type your name first");
    const { date, time, chart } = readChart();
    const exact = !!(time && place);
    const moon = chart.planets.find((p) => p.name === "Moon");
    const sun = chart.planets.find((p) => p.name === "Sun");
    const phase = (((moon.lon - sun.lon) % 360) + 360) % 360 / 360; // 0 new moon, 0.5 full moon

    // the melody: every letter is a step of a scale with five pure tones.
    // born under a growing moon = the bright scale, under a shrinking moon = the dark one
    const scale = phase < 0.5 ? [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3] : [1, 6 / 5, 4 / 3, 3 / 2, 9 / 5];
    return {
      name,
      chart,
      moon,
      sun,
      phase,
      exact,
      lagna: exact ? chart.lagna : null,
      letters: said.letters,
      voice: { vowels: [...said.vowels, "m"], scale, melody: said.steps.map((n) => scale[(n - 1) % 5]) },
      message: {
        type: "person",
        moonSign: moon.sign,
        sunSign: sun.sign,
        nakshatra: moon.nakshatraIndex,
        pada: moon.pada,
        phase,
        nameNumber: said.number,
        life: root(date.replace(/-/g, "").split("").reduce((a, b) => a + Number(b), 0)), // all digits of the date
        seed: seedOf(name.toLowerCase() + date),
        color: favorite(),
      },
    };
  }

  // ---------------------------------------------------------------
  // the place of birth (the same search as in Lab 09)
  // ---------------------------------------------------------------
  let places = [];
  const note = (words, bad) => {
    $("p-message").textContent = words;
    $("p-message").classList.toggle("is-bad", !!bad);
  };

  async function findPlace() {
    const name = $("p-place").value.trim();
    place = null;
    $("p-results").hidden = true;
    if (name.length < 2) return note("type a city first", true);
    note("searching...");
    try {
      const response = await fetch(PLACES_URL + "?name=" + encodeURIComponent(name) + "&count=6&language=en&format=json");
      places = ((await response.json()).results || []).filter((p) => p.timezone);
    } catch (error) {
      return note("the place search does not answer. you can go on without a place", true);
    }
    if (!places.length) return note("no place found with that name", true);
    $("p-results").replaceChildren(...places.map((p, i) => new Option([p.name, p.admin1, p.country].filter(Boolean).join(", "), i)));
    $("p-results").hidden = false;
    pickPlace();
    note("check that it is the right place");
  }

  function pickPlace() {
    const p = places[Number($("p-results").value)];
    place = p ? { lat: p.latitude, lon: p.longitude, zone: p.timezone } : null;
    turnSky();
  }

  // ---------------------------------------------------------------
  // the reading (the panels are in hud.js)
  // ---------------------------------------------------------------
  let asking = null;

  // the free models change all the time, and each one is sometimes busy or sends back nothing.
  // so we ask which ones exist right now, and try them one after the other
  const LIKED = ["gemma-4-31b", "nemotron-3-ultra", "gemma-4-26b", "nemotron-3.5-lightning", "gemma", "nemotron"];
  const TRIES = 5;
  const PATIENCE_MS = 30000; // for one model
  async function freeModels(signal) {
    const router = { id: "openrouter/free", reasoning: { effort: "low", exclude: true } };
    try {
      const data = await (await fetch(MODELS_URL, { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) })).json();
      const rank = (m) => LIKED.findIndex((word) => m.id.includes(word));
      const good = data.data.filter((m) => m.id.endsWith(":free") && rank(m) >= 0).sort((a, b) => rank(a) - rank(b));
      // a model that thinks for a long time can use up all its words before the answer. so thinking is off where that is possible
      const list = good.slice(0, TRIES - 1).map((m) => ({
        id: m.id,
        reasoning: !m.reasoning ? undefined : m.reasoning.mandatory ? { effort: "low", exclude: true } : { enabled: false },
      }));
      return [...list, router];
    } catch (error) {
      return [router, router, router];
    }
  }

  // asks one model. an error with .final = another model would not help either
  async function ask(model, prompt, key, signal) {
    const response = await fetch(API_URL, {
      method: "POST",
      signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE_MS)]),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: model.id, messages: [{ role: "user", content: prompt }], max_tokens: 4000, temperature: 0.6, reasoning: model.reasoning }),
    });
    const data = await response.json().catch(() => ({}));
    const problem = data.error || data.choices?.[0]?.error; // sometimes an error comes with the status "ok"
    if (!response.ok || problem) {
      const code = response.ok ? Number(problem.code) : response.status;
      const words = problem?.message || "error " + code;
      const error = new Error(words);
      if (code === 401) error.message = "OpenRouter does not accept this key. Check that it is complete.";
      else if (code === 402) error.message = "this OpenRouter account has no credit left.";
      else if (/per-day/.test(words)) error.message = "the free readings of this key are used up for today.";
      error.final = error.message !== words;
      throw error;
    }
    const words = (data.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
    if (words.length < 40) throw new Error("the models sent back empty answers.");
    return words;
  }

  async function read(p, yours) {
    const key = $("p-key").value.trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "");
    const box = $("reading");
    if (!key) return;
    asking = new AbortController();
    const mine = asking;
    box.hidden = false;
    $("again").hidden = true;
    box.textContent = "writing your reading...";
    const facts = [
      "Moon: " + p.moon.signName + ", nakshatra " + p.moon.nakshatra + " pada " + p.moon.pada,
      "Sun: " + p.sun.signName,
      p.lagna && "Rising sign: " + p.lagna.signName,
      p.chart.dasha.current && "Dasha period now: " + p.chart.dasha.current.lord,
      "Their sacred geometry: " + yours.solid + " (" + yours.element + ")",
      "Their mantra tone belongs to: " + yours.planet,
    ].filter(Boolean).join("\n");
    const prompt = `You write one short, calm text for a visitor of a meditative sacred geometry exhibition. A Jyotish birth chart was already calculated by software. Use ONLY the facts below. Do not calculate, change or add anything.
Write 4 short sentences, about 70 words, plain text, speaking to "you": what the Moon sign and nakshatra are traditionally said to mean, what their geometry stands for, and one gentle thought to keep while looking at it. No predictions, no health or money advice, no headings.

FACTS:
${facts}`;
    let problem = null;
    for (const model of await freeModels(mine.signal)) {
      if (asking !== mine) return; // this visitor has left
      try {
        const words = await ask(model, prompt, key, mine.signal);
        if (asking === mine) box.textContent = words;
        return;
      } catch (error) {
        console.warn("reading:", model.id, error.message);
        problem = error.name === "TimeoutError" ? new Error("the models are too slow right now.") : error.name === "TypeError" ? new Error("OpenRouter cannot be reached. Check the internet connection.") : error;
        if (error.final) break;
      }
    }
    if (asking !== mine) return;
    box.textContent = "The reading did not work: " + problem.message;
    $("again").hidden = false;
    $("again").onclick = () => read(p, yours);
  }

  // the next visitor starts with an empty form. the key stays until the page is closed or reloaded
  function forget() {
    if (asking) asking.abort();
    asking = null;
    place = null;
    places = [];
    for (const id of ["p-name", "p-date", "p-time", "p-place"]) $(id).value = "";
    $("p-chart").checked = true;
    $("p-results").hidden = true;
    note("");
  }

  // the ring turns to the sky of the birth as soon as there is a date
  function turnSky() {
    try {
      const c = readChart();
      window.Hud.sky(c.chart, c.lagna);
    } catch (error) {
      /* not finished yet */
    }
  }
  $("p-date").addEventListener("change", turnSky);
  for (const when of ["click", "input"]) $("p-own").addEventListener(when, () => ($("p-own-on").checked = true));
  $("p-time").addEventListener("change", turnSky);
  $("p-find").addEventListener("click", findPlace);
  $("p-results").addEventListener("change", pickPlace);
  $("p-place").addEventListener("input", () => {
    place = null; // the text changed, so the old place is not valid any more
    $("p-results").hidden = true;
  });
  $("p-place").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // Enter in this box searches, it does not start the geometry
    findPlace();
  });

  return { readPerson, readName, read, forget, note };
})();
