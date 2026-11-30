// app.js
// the page: reads the form, asks chart.js for the chart, shows it, and asks the AI for a reading.

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELS_URL = "https://openrouter.ai/api/v1/models";
const PLACES_URL = "https://geocoding-api.open-meteo.com/v1/search";

// the free models change all the time, so we ask OpenRouter which ones exist right now.
// these words are looked for in the model names first (the most used free models).
const LIKED = ["nemotron-3-ultra", "minimax-m3", "laguna-s"];

const shapes = makeShapes();
let places = [];
let currentShape = null;

const $ = (id) => document.getElementById(id);

function say(words, isError) {
  $("message").textContent = words;
  $("message").className = isError ? "small err" : "small";
}

// ---------------------------------------------------------------
// place of birth
// ---------------------------------------------------------------

async function findPlace() {
  const name = $("place").value.trim();
  if (name.length < 2) return say("type a city first", true);
  say("searching...");
  try {
    const response = await fetch(PLACES_URL + "?name=" + encodeURIComponent(name) + "&count=6&language=en&format=json");
    const data = await response.json();
    places = data.results || [];
  } catch (error) {
    return say("could not search for the place. type the latitude, longitude and time zone yourself.", true);
  }
  if (places.length === 0) return say("no place found with that name", true);

  const list = $("results");
  list.innerHTML = "";
  places.forEach((p, i) => {
    const option = document.createElement("option");
    option.value = i;
    option.textContent = [p.name, p.admin1, p.country].filter(Boolean).join(", ");
    list.appendChild(option);
  });
  list.hidden = false;
  pickPlace();
  say(places.length + " place(s) found. check that it is the right one.");
}

// puts the chosen place into the three boxes
function pickPlace() {
  const p = places[Number($("results").value)];
  if (!p) return;
  $("lat").value = p.latitude.toFixed(4);
  $("lon").value = p.longitude.toFixed(4);
  $("zone").value = p.timezone || "";
}

// ---------------------------------------------------------------
// the chart
// ---------------------------------------------------------------

function readForm() {
  const date = $("date").value; // 2026-11-29
  const time = $("time").value; // 14:35
  if (!date || !time) throw new Error("fill in the date and the time of birth");

  const lat = Number($("lat").value);
  const lon = Number($("lon").value);
  if ($("lat").value.trim() === "" || $("lon").value.trim() === "") throw new Error("fill in the latitude and longitude (or find the place)");
  if (!isFinite(lat) || Math.abs(lat) > 89) throw new Error("latitude must be a number between -89 and 89");
  if (!isFinite(lon) || Math.abs(lon) > 180) throw new Error("longitude must be a number between -180 and 180");

  const input = {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
    hour: Number(time.slice(0, 2)),
    minute: Number(time.slice(3, 5)),
    lat: lat,
    lon: lon,
  };

  // the time zone is either a name like Asia/Tehran or a number of hours like 3.5
  const zone = $("zone").value.trim();
  if (zone === "") throw new Error("fill in the time zone (or find the place)");
  if (/^[-+]?\d+(\.\d+)?$/.test(zone)) {
    input.offset = Number(zone);
  } else {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
    } catch (error) {
      throw new Error("the time zone '" + zone + "' is not known. use a name like Asia/Tehran or a number like 3.5");
    }
    input.zone = zone;
  }
  return input;
}

function runChart() {
  const key = $("key").value.trim();
  if (!key) {
    $("key").focus();
    return say("paste your OpenRouter key first (step 1). the chart needs it.", true);
  }

  let input;
  try {
    input = readForm();
  } catch (error) {
    return say(error.message, true);
  }

  if (typeof Astronomy === "undefined") {
    return say("the calculation library did not load (check your internet connection and reload the page)", true);
  }

  let chart;
  try {
    chart = Jyotish.makeChart(input, new Date());
  } catch (error) {
    return say("the chart could not be calculated: " + error.message, true);
  }

  showChart(chart);
  say("");

  askModel(chart, key);
}

// 14.5 degrees becomes 14°30'
function degrees(d) {
  let whole = Math.floor(d);
  let minutes = Math.round((d - whole) * 60);
  if (minutes === 60) {
    whole += 1;
    minutes = 0;
  }
  return whole + "°" + String(minutes).padStart(2, "0") + "'";
}

function day(date) {
  return date.toISOString().slice(0, 10);
}

function addRow(table, cells, head) {
  const tr = document.createElement("tr");
  cells.forEach((text, i) => {
    const cell = document.createElement(head || i === 0 ? "th" : "td");
    cell.textContent = text;
    tr.appendChild(cell);
  });
  table.appendChild(tr);
}

function showChart(chart) {
  const sun = chart.planets.find((p) => p.name === "Sun");
  const moon = chart.planets.find((p) => p.name === "Moon");

  // the geometry belongs to the Moon sign (the sign of the Moon is the "birth sign" in Jyotish)
  const info = SIGN_SHAPES[moon.sign];
  currentShape = shapes[info.shape];
  $("caption").textContent = moon.signName + " · " + info.element + " · " + info.shape;

  const table = $("essentials");
  table.innerHTML = "";
  addRow(table, ["Lagna (rising)", chart.lagna.signName + " " + degrees(chart.lagna.degree)]);
  addRow(table, ["", chart.lagna.nakshatra + " pada " + chart.lagna.pada]);
  addRow(table, ["Moon sign", moon.signName + " " + degrees(moon.degree)]);
  addRow(table, ["Nakshatra", moon.nakshatra + " pada " + moon.pada]);
  addRow(table, ["Sun sign", sun.signName + " " + degrees(sun.degree)]);
  addRow(table, ["Geometry", info.shape + " (" + info.element + ")"]);
  const d = chart.dasha;
  if (d.current) {
    addRow(table, ["Dasha now", d.current.lord + " until " + day(d.current.end)]);
    if (d.sub) addRow(table, ["Sub period", d.sub.lord + " until " + day(d.sub.end)]);
  }
  addRow(table, ["Ayanamsa", chart.ayanamsa.toFixed(4) + "° Lahiri"]);

  const planets = $("planets");
  planets.innerHTML = "";
  addRow(planets, ["Planet", "Sign", "Degree", "Nakshatra", "House", ""], true);
  for (const p of chart.planets) {
    addRow(planets, [p.name, p.signName, degrees(p.degree), p.nakshatra + " " + p.pada, p.house, p.retrograde ? "R" : ""]);
  }

  // old charts and the clock: before about 1900 the time zone database uses local mean time
  const warnings = [];
  if (chart.input.year < 1900) warnings.push("Before 1900 the clock was local mean time. Check the time zone number by hand.");
  if (chart.input.zone) warnings.push("Time zone used: " + chart.input.zone + ", " + (chart.offset >= 0 ? "+" : "") + chart.offset.toFixed(2) + " hours from UT on that date.");
  $("warning").textContent = warnings.join(" ");
  $("warning").className = chart.input.year < 1900 ? "small err" : "small";

  $("output").hidden = false;
  $("output").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---------------------------------------------------------------
// the AI reading
// ---------------------------------------------------------------

// asks OpenRouter which free models there are right now, and puts them in the list
async function loadModels() {
  try {
    const response = await fetch(MODELS_URL);
    const data = await response.json();
    let free = data.data.filter((m) => m.id.endsWith(":free") && (m.architecture?.output_modalities || ["text"]).includes("text"));
    // the liked ones first, then the ones that can read the most
    const rank = (m) => {
      const i = LIKED.findIndex((word) => m.id.includes(word));
      return i === -1 ? LIKED.length : i;
    };
    free.sort((a, b) => rank(a) - rank(b) || (b.context_length || 0) - (a.context_length || 0));
    if (free.length === 0) return;

    const list = $("model");
    list.innerHTML = "";
    for (const m of free.slice(0, 15)) {
      const option = document.createElement("option");
      option.value = m.id;
      option.textContent = m.name || m.id;
      list.appendChild(option);
    }
    const router = document.createElement("option");
    router.value = "openrouter/free";
    router.textContent = "openrouter/free (router)";
    list.appendChild(router);
  } catch (error) {
    // the list stays with the one router option
  }
}

// the facts we give to the AI. every number in here was calculated by chart.js
function factsOf(chart) {
  const moon = chart.planets.find((p) => p.name === "Moon");
  const info = SIGN_SHAPES[moon.sign];
  const lines = [
    "Lagna (rising sign): " + chart.lagna.signName + " " + degrees(chart.lagna.degree) + ", " + chart.lagna.nakshatra + " pada " + chart.lagna.pada,
    "Moon sign (Rashi): " + moon.signName + ", nakshatra " + moon.nakshatra + " pada " + moon.pada,
    "Sacred geometry of the Moon sign: " + info.shape + " (" + info.element + " element)",
  ];
  if (chart.dasha.current) {
    lines.push("Vimshottari dasha now: " + chart.dasha.current.lord + (chart.dasha.sub ? " / " + chart.dasha.sub.lord : "") + ", the main period ends " + day(chart.dasha.current.end));
  }
  lines.push("Planets: " + chart.planets.map((p) => p.name + " in " + p.signName + " (house " + p.house + (p.retrograde ? ", retrograde" : "") + ")").join("; "));
  return lines.join("\n");
}

async function askModel(chart, key) {
  const box = $("reading-box");
  const reading = $("reading");
  box.hidden = false;
  reading.className = "cursor";
  reading.textContent = "asking the model...";
  $("reading-note").textContent = "";

  const model = $("model").value;
  const prompt = `You are a warm, thoughtful guide who explains Jyotish (Vedic astrology) in plain, everyday words.
A birth chart was already calculated by software. Use ONLY the facts below. Do not calculate, change or add any position, sign, nakshatra, house or date.
Describe this person's birth chart and what it traditionally says about their character. Write 6 short paragraphs of 2 to 3 sentences each, about 250 words in total. Plain text only: no markdown, no bullet points, no headings. Start each paragraph with its topic word followed by a colon:
Rising: the Lagna sign, and how this person tends to meet the world.
Moon: the Moon sign and nakshatra, the inner nature and emotions.
Sun: the Sun sign and what drives the person.
Strengths: two or three traits that stand out from the planets in their houses.
Challenges: one or two gentle growth areas, shown as lessons, not as bad luck.
Now: the dasha period that is running now and what it asks for, then one line on the sacred geometry of the Moon sign and what it stands for.
Say "traditionally" or "is said to" for interpretations. Do not predict health, money, death or marriage, and do not give medical or financial advice.

FACTS:
${factsOf(chart)}`;

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: model, messages: [{ role: "user", content: prompt }], max_tokens: 3000, temperature: 0.6, reasoning: { effort: "low", exclude: true } }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || response.statusText);
    const words = data.choices?.[0]?.message?.content;
    if (!words) throw new Error("the model sent back an empty answer. try another model.");
    reading.textContent = words.trim();
    $("reading-note").textContent = "written by " + (data.model || model) + " from the numbers above. it did not calculate anything.";
  } catch (error) {
    reading.className = "err";
    reading.textContent = "the AI reading failed: " + error.message;
  }
}

// ---------------------------------------------------------------
// the rotating geometry
// ---------------------------------------------------------------

const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function animate(ms) {
  if (currentShape) drawShape($("shape"), currentShape, slow ? 0 : ms / 1000);
  requestAnimationFrame(animate);
}

$("find").addEventListener("click", findPlace);
$("place").addEventListener("keydown", (e) => {
  if (e.key === "Enter") findPlace();
});
$("results").addEventListener("change", pickPlace);
$("run").addEventListener("click", runChart);
loadModels();
requestAnimationFrame(animate);
