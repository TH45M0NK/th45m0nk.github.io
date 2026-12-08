// person.js
// the intro: name, date of birth and birth chart become numbers, and the numbers become a geometry and a mantra.
//
// the birth chart is calculated by the Birth Chart App of Lab 09 (its file chart.js), here in the browser.
// TouchDesigner on this computer only gets numbers, never the name or the date. nothing is saved.
// if the visitor gives an OpenRouter key, an AI model writes a short reading. it only gets the finished chart,
// not the name and not the date of birth.

window.Person = (() => {
  const API_URL = "https://openrouter.ai/api/v1/chat/completions";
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
  async function read(p, yours) {
    const key = $("p-key").value.trim();
    const box = $("reading");
    if (!key) return;
    asking = new AbortController();
    const mine = asking;
    box.hidden = false;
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
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        signal: mine.signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "openrouter/free", messages: [{ role: "user", content: prompt }], max_tokens: 1500, temperature: 0.6, reasoning: { effort: "low", exclude: true } }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || response.statusText);
      const words = data.choices?.[0]?.message?.content;
      if (!words) throw new Error("the model sent back an empty answer");
      if (asking === mine) box.textContent = words.trim();
    } catch (error) {
      if (asking === mine) box.textContent = "The reading did not work: " + error.message;
    }
  }

  // the next visitor starts with an empty form. the key stays until the page is closed or reloaded
  function forget() {
    if (asking) asking.abort();
    asking = null;
    place = null;
    places = [];
    for (const id of ["p-name", "p-date", "p-time", "p-place"]) $(id).value = "";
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
