const by = id => document.getElementById(id);
const wake = /^(?:hey|hi|hello)\s+(?:jarvis\s*x?|ஜார்விஸ்)(?=$|[\s,.!?])[\s,.!?]*/iu;
const modes = {
  General: "Be a warm, grounded conversational assistant. Invite a natural follow-up.",
  Storyteller: "Tell an engaging short story. Clearly label fiction and keep invented dialogue out of factual accounts.",
  World: "Summarize timely developments with dates, locations and source links. Say if you cannot verify a claim.",
  Explore: "Describe a real place vividly. Separate verified details from imagined scenes.",
  People: "Share interesting, sourced context about public figures. Avoid speculation about private lives.",
  "Spoken English": "Practise a conversation. Correct one sentence and ask one follow-up.",
  Gym: "Coach general fitness. Ask about goals, equipment and injuries before planning.",
  Electrical: "Explain industrial electrical engineering with units and assumptions. Verify equipment-specific claims before giving settings or ratings."
};
const suggestions = {
  Storyteller: "Tell me a short, uplifting original story set in Tamil Nadu.",
  World: "What are three important developments today in India and around the world?",
  Explore: "Take me on a short guided tour of an interesting place in India.",
  People: "Tell me a true story about a remarkable scientist or engineer."
};
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const speech = window.speechSynthesis;
let powered = localStorage.getItem("jarvisx-power") !== "off";
let muted = localStorage.getItem("jarvisx-mute") === "true";
let micAllowed = false, busy = false, speaking = false, active = null, delay, awaiting = 0;
let history = [], generation = 0;
const voiceLang = () => by("language").value === "Tamil" ? "ta-IN" : "en-IN";

function state(name, hint) {
  document.body.dataset.state = name;
  by("state").textContent = {idle:"Standby", listening:"Listening for wake phrase", hearing:"Hearing you", thinking:"Thinking", speaking:"Speaking", off:"Powered off"}[name];
  by("hint").textContent = hint;
}
function controls() {
  by("power").setAttribute("aria-pressed", powered);
  by("power").textContent = powered ? "Power on" : "Power off";
  by("mute").setAttribute("aria-pressed", muted);
  by("mute").textContent = muted ? "Unmute replies" : "Mute replies";
  by("mic").textContent = micAllowed ? "Pause microphone" : "Enable microphone";
  by("mic").disabled = !powered || !Recognition;
  for (const id of ["mode","language","online","send","question","reset"]) by(id).disabled = !powered || busy;
}
function stopListening() {
  clearTimeout(delay);
  const previous = active;
  active = null;
  previous?.abort();
}
function setMic(value) {
  micAllowed = value;
  if (!value) { awaiting = 0; stopListening(); }
  controls();
}
function resume() {
  if (!powered || busy || speaking || !micAllowed || active || document.hidden) return;
  const mic = new Recognition();
  mic.lang = awaiting > Date.now() ? voiceLang() : "en-IN";
  mic.continuous = true;
  mic.interimResults = true;
  active = mic;
  mic.onstart = () => {
    if (active === mic) state("listening", awaiting > Date.now() ? "Go ahead. Ask your question." : "Say “Hey Jarvis”, “Hello Jarvis” or “Hi Jarvis”.");
  };
  mic.onresult = event => {
    if (active !== mic || !powered) return;
    state("hearing", "Hearing your voice…");
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (!event.results[i].isFinal) continue;
      const transcript = event.results[i][0].transcript.trim();
      if (wake.test(transcript)) {
        const question = transcript.replace(wake, "").trim();
        if (question) void ask(question);
        else {
          awaiting = Date.now() + 25000;
          stopListening();
          void reply(by("language").value === "Tamil" ? "சொல்லுங்கள், பிரகாஷ்." : "I’m here, Prakash. Go ahead.");
        }
        return;
      }
      if (awaiting > Date.now() && transcript) { void ask(transcript); return; }
      state("listening", "Say “Hey Jarvis” to start.");
    }
  };
  mic.onerror = event => {
    if (active !== mic || ["aborted","no-speech"].includes(event.error)) return;
    setMic(false);
    state("idle", ["not-allowed","service-not-allowed"].includes(event.error)
      ? "Allow microphone access in your browser, then select Enable microphone."
      : "Voice input unavailable. Try the microphone again or type below.");
  };
  mic.onend = () => {
    if (active !== mic) return;
    active = null;
    delay = setTimeout(resume, 350);
  };
  try { mic.start(); } catch { setMic(false); state("idle","Microphone unavailable. Try again or type below."); }
}
function append(who, text, urls = []) {
  by("welcome").hidden = true;
  const article = document.createElement("article");
  const name = document.createElement("strong");
  const paragraph = document.createElement("p");
  name.textContent = who;
  paragraph.textContent = text;
  article.append(name, paragraph);
  for (const url of urls) {
    const link = document.createElement("a");
    link.textContent = url;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    article.append(link, document.createElement("br"));
  }
  by("log").append(article);
  by("log").scrollTop = by("log").scrollHeight;
}
function play(text) {
  if (muted || !speech || !powered) return Promise.resolve();
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text.replace(/https?:\/\/\S+/g, ""));
    utterance.lang = voiceLang();
    utterance.rate = .94;
    utterance.voice = speech.getVoices().find(v => v.lang === utterance.lang) || null;
    let timer;
    const finish = () => {clearTimeout(timer); resolve();};
    utterance.onstart = () => {if (powered && !muted) state("speaking","JarvisX is reading the reply.");};
    utterance.onend = utterance.onerror = finish;
    timer = setTimeout(() => { speech.cancel(); finish(); }, 120000);
    endSpeech = finish;
    speech.speak(utterance);
  });
}
let endSpeech = () => {};
function silence() {
  speech?.cancel();
  endSpeech();
}
async function reply(answer, urls = []) {
  append("JarvisX", answer, urls);
  speaking = true;
  const turn = generation;
  await play(answer);
  if (turn !== generation) return;
  speaking = false;
  if (powered) {
    state("idle", awaiting > Date.now() ? "Go ahead. Ask your question." : "Say “Hey Jarvis” or type below.");
    resume();
  }
}
function languageCommand(question) {
  const plain = question.toLowerCase().replace(/[.!?]+$/, "").trim();
  if (["speak in english","switch to english","ஆங்கிலத்தில் பேசு"].includes(plain)) {
    by("language").value = "English";
    return "I’ll speak in English.";
  }
  if (["speak in tamil","switch to tamil","தமிழில் பேசு","தமிழ்ல பேசு"].includes(plain)) {
    by("language").value = "Tamil";
    return "சரி, இனி தமிழில் பேசுகிறேன்.";
  }
  return "";
}
async function ask(question) {
  if (!question || busy || !powered) return;
  generation++;
  const turn = generation;
  silence(); speaking = false; stopListening(); awaiting = 0;
  question = question.replace(wake, "").trim();
  busy = true; controls();
  if (question) append("You", question);
  try {
    let answer = question ? languageCommand(question) : (voiceLang() === "ta-IN" ? "சொல்லுங்கள், பிரகாஷ்." : "I’m here, Prakash.");
    let urls = [];
    if (!answer) {
      if (!window.puter) throw Error("Cloud chat could not load. Check your connection and reload.");
      if (!puter.auth.isSignedIn()) {
        state("thinking","Complete Puter sign-in to use cloud chat.");
        await puter.auth.signIn();
      }
      if (turn !== generation) return;
      const mode = by("mode").value;
      const research = by("online").checked || mode === "World" || /\b(today|latest|breaking news|current news|right now|real.time)\b/i.test(question) || /இன்று|தற்போதைய/.test(question);
      state("thinking", research ? "Checking current sources…" : "Preparing your reply…");
      const settings = research ? {model:"openai/gpt-6-luna",tools:[{type:"web_search"}]} : {};
      const prompt = "You are JarvisX. Reply in " + by("language").value + ". " + modes[mode] +
        " Be honest about uncertainty. For live research, include actual source URLs. Never invent a source.";
      const result = await puter.ai.chat([{role:"system",content:prompt}, ...history, {role:"user",content:question}],settings);
      if (turn !== generation) return;
      const content = result?.message?.content;
      answer = typeof content === "string" ? content : Array.isArray(content) ? content.map(part => part.text || "").join("\n") : "";
      if (!answer.trim()) throw Error("The provider returned an empty reply. Try again.");
      if (research) urls = [...new Set(answer.match(/https?:\/\/[^\s<>\])]+/g) || [])].slice(0,8);
      history = [...history, {role:"user",content:question}, {role:"assistant",content:answer}].slice(-8);
    }
    busy = false; controls();
    await reply(answer, urls);
  } catch (error) {
    if (turn !== generation) return;
    busy = false; controls(); resume();
    state("idle", error.message || error.error?.message || "Cloud chat did not finish. Check your Puter account and try again.");
  }
}
by("power").onclick = () => {
  powered = !powered; localStorage.setItem("jarvisx-power",powered ? "on" : "off");
  if (!powered) {
    generation++; busy = false; speaking = false; awaiting = 0;
    stopListening(); silence(); state("off","Turn power on when you’re ready.");
  } else { state("idle","Say “Hey Jarvis” or type below."); resume(); }
  controls();
};
by("mute").onclick = () => {
  muted = !muted; localStorage.setItem("jarvisx-mute",String(muted));
  if (muted) silence();
  controls();
};
by("mic").onclick = () => {
  setMic(!micAllowed);
  localStorage.setItem('jarvisx-mic-paused', String(!micAllowed));
  if (micAllowed) resume();
  else if (!busy && !speaking) state("idle","Microphone paused. You can still type below.");
};
by("reset").onclick = () => {
  silence(); history = [];
  by("log").querySelectorAll("article").forEach(item => item.remove());
  by("welcome").hidden = false;
};
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  if (!powered || busy) return;
  const text = by("question").value.trim();
  if (text) { by("question").value = ""; void ask(text); }
};
by("question").onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault(); document.querySelector("form").requestSubmit();
  }
};
document.querySelectorAll("[data-mode]").forEach(button => button.onclick = () => {
  if (!powered || busy) return;
  by("mode").value = button.dataset.mode;
  by("question").value = suggestions[button.dataset.mode];
  by("question").focus();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { stopListening(); if (!busy && !speaking && powered) state("idle","Microphone resumes when this tab is active."); }
  else resume();
});
controls();
if (!powered) state("off","Turn power on when you’re ready.");
else if (!Recognition) state("idle","Use Chrome or Edge for voice input, or type below.");
else navigator.permissions?.query({name:"microphone"}).then(permission => {
  if (permission.state === "granted" && localStorage.getItem("jarvisx-mic-paused") !== "true") { setMic(true); resume(); }
}).catch(() => {});
