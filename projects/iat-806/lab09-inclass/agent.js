// agent.js
// two AIs debate each other. you pick their personalities and the subject,
// they talk for a round (5 messages each), then you can say something to both of them
// and they go another round, or you can reset everything.

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
// the model both debaters use, unless you type another model name for one of them
const MODEL = "nvidia/nemotron-3.5-super-vl:free";

// how many messages each debater says in one round
const MESSAGES_PER_ROUND = 5;

// the page
const keyBox = document.querySelector("#key");
const topicBox = document.querySelector("#topic");
const personalityBoxes = { A: document.querySelector("#personalityA"), B: document.querySelector("#personalityB") };
const modelBoxes = { A: document.querySelector("#modelA"), B: document.querySelector("#modelB") };
modelBoxes.A.placeholder = modelBoxes.B.placeholder = MODEL;
const startButton = document.querySelector("#start");
const stopButton = document.querySelector("#stop");
const resetButton = document.querySelector("#reset");
const feedbackPanel = document.querySelector("#feedback-panel");
const feedbackBox = document.querySelector("#feedback");
const nextButton = document.querySelector("#next");
const statusLine = document.querySelector("#status");
const log = document.querySelector("#log");

// the whole debate so far. each item is { who: "A" | "B" | "MODERATOR", text: "..." }
let transcript = [];
// the subject and the personalities are copied here when the debate starts, so changing the boxes later changes nothing
let debate = null;
// how many messages are still to be said in this round
let messagesLeft = 0;
// true while the AIs are talking
let running = false;
// lets the Stop button cancel the message that is being written
let controller = null;

startButton.addEventListener("click", start);
nextButton.addEventListener("click", nextRound);
stopButton.addEventListener("click", () => {
  if (controller) controller.abort();
});
resetButton.addEventListener("click", reset);

// ---------------------------------------------------------------
// the buttons
// ---------------------------------------------------------------

function start() {
  const key = keyBox.value.trim();
  const topic = topicBox.value.trim();
  const personalityA = personalityBoxes.A.value.trim();
  const personalityB = personalityBoxes.B.value.trim();
  if (!key || !topic || !personalityA || !personalityB) {
    setStatus("please fill in the key, the subject and both personalities first.");
    return;
  }
  transcript = [];
  log.textContent = "";
  // each debater can be a different AI: type its OpenRouter model name. empty means the usual model.
  debate = {
    topic,
    personalities: { A: personalityA, B: personalityB },
    models: { A: modelBoxes.A.value.trim() || MODEL, B: modelBoxes.B.value.trim() || MODEL },
  };
  messagesLeft = MESSAGES_PER_ROUND * 2;
  runRound();
}

// you said something (or nothing): both AIs hear it, and they go another round
function nextRound() {
  const words = feedbackBox.value.trim();
  if (words) {
    transcript.push({ who: "MODERATOR", text: words });
    addBubble("MODERATOR", words);
    feedbackBox.value = "";
  }
  messagesLeft = MESSAGES_PER_ROUND * 2;
  runRound();
}

function reset() {
  if (controller) controller.abort();
  transcript = [];
  debate = null;
  messagesLeft = 0;
  log.textContent = "";
  feedbackBox.value = "";
  setStatus("");
  setRunning(false);
}

// ---------------------------------------------------------------
// a round: the AIs take turns until the round is finished
// ---------------------------------------------------------------

async function runRound() {
  setRunning(true);
  while (messagesLeft > 0) {
    // A speaks first, then B, then A... the speaker is picked by how many messages the debaters said
    const spoken = transcript.filter((m) => m.who !== "MODERATOR").length;
    const who = spoken % 2 === 0 ? "A" : "B";
    const number = MESSAGES_PER_ROUND * 2 - messagesLeft + 1;
    setStatus("debater " + who + " is thinking... (message " + number + " of " + MESSAGES_PER_ROUND * 2 + ")");
    const thinking = addBubble(who, "...");
    thinking.classList.add("thinking");
    try {
      controller = new AbortController();
      const text = await chat(buildPrompt(who), keyBox.value.trim(), debate.models[who], controller.signal);
      thinking.remove();
      transcript.push({ who, text });
      addBubble(who, text);
      messagesLeft--;
    } catch (err) {
      thinking.remove();
      if (err.name === "AbortError") {
        setStatus("stopped. press 'continue' to go on, or reset to start again.");
      } else {
        setStatus("something went wrong: " + err.message + " (press 'continue' to try again)");
      }
      setRunning(false);
      return;
    }
  }
  setStatus("round finished. say something to both of them, then continue, or reset.");
  setRunning(false);
}

// ---------------------------------------------------------------
// what we say to the AI
// ---------------------------------------------------------------

// each debater gets one prompt: who they are, the rules, and everything that was said so far.
function buildPrompt(who) {
  const other = who === "A" ? "B" : "A";
  const stance = who === "A" ? "FOR" : "AGAINST";
  const said = transcript
    .map((m) => (m.who === "MODERATOR" ? "THE MODERATOR (a human)" : "DEBATER " + m.who) + ": " + m.text)
    .join("\n");

  return `You are DEBATER ${who} in a debate with DEBATER ${other}.
Your personality: ${debate.personalities[who]}.
The subject of the debate: ${debate.topic}
You argue ${stance} the subject.

Rules:
- Stay in your personality the whole time.
- Your message must be TWO SENTENCES.
- Answer what the other debater just said. Do not repeat yourself.
- If the moderator said something, take it into account in this message.
- Write only your own message, without your name in front of it. Never write the other debater's message.

${said ? "What was said so far:\n" + said : "Nothing was said yet, so you speak first."}

Now write your next message.`;
}

async function chat(prompt, key, model, signal) {
  // the free models are sometimes busy (error 429). we wait a little and try again, 2 times.
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(API_URL, {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 429 && attempt < 2) {
      setStatus("the AI is busy, waiting a few seconds...");
      await new Promise((resolve) => setTimeout(resolve, 4000));
      continue;
    }
    if (!response.ok) throw new Error(data.error?.message || response.statusText);
    const text = (data.choices?.[0]?.message?.content || "").trim();
    if (!text) throw new Error("the AI sent an empty message");
    return cleanUp(text);
  }
}

// sometimes an AI starts with its own name ("Debater A: ..."). we take that away.
function cleanUp(text) {
  return text.replace(/^\s*(\*\*)?(debater\s*[ab]|moderator)\s*:?(\*\*)?\s*:?\s*/i, "").trim();
}

// ---------------------------------------------------------------
// the page
// ---------------------------------------------------------------

function addBubble(who, text) {
  const bubble = document.createElement("div");
  bubble.className = "bubble " + who.toLowerCase();
  const name = document.createElement("strong");
  name.textContent = who === "MODERATOR" ? "you" : "debater " + who.toLowerCase() + (debate ? " · " + debate.personalities[who] : "");
  if (who !== "MODERATOR" && debate && debate.models.A !== debate.models.B) name.textContent += " · " + debate.models[who]; // only when the two are different AIs
  const words = document.createElement("p");
  words.textContent = text; // textContent, so nothing the AI writes can change the page
  bubble.append(name, words);
  log.append(bubble);
  bubble.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return bubble;
}

function setStatus(words) {
  statusLine.textContent = words;
}

// while the AIs talk, the boxes are locked. between rounds, the feedback box is open.
function setRunning(on) {
  running = on;
  const started = debate !== null;
  for (const box of [keyBox, topicBox, personalityBoxes.A, personalityBoxes.B, modelBoxes.A, modelBoxes.B]) box.disabled = on || started;
  startButton.hidden = started;
  stopButton.hidden = !on;
  resetButton.hidden = !started;
  // between rounds (or after a stop or an error) you can say something and go on
  feedbackPanel.hidden = on || !started;
  nextButton.textContent = messagesLeft > 0 && messagesLeft < MESSAGES_PER_ROUND * 2 ? "continue the round" : "next round";
}

setRunning(false);
