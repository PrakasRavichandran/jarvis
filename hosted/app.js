const by = id => document.getElementById(id);
const wake = /^(?:hey|hi|hello|ஹலோ|ஹே|ஹாய்)\s*[, ]*\s*(?:jarvis\s*x?|ஜார்விஸ்|ஜார்விஸ் எக்ஸ்)(?=$|[\s,.!?])[\s,.!?]*/iu;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const speech = window.speechSynthesis;
let storageKey = "jarvisx-personal-v1";
let account = null, syncTimer, syncing = false, syncAgain = false;
const greeting = "Hello, I’m Jarvis, Mr. Prakash’s AI assistant. How can I help you?";
const welcomeText = () => account?.role === "admin" ? "I’m here, Prakash. Sollunga." : greeting;
const setLevel = value => document.querySelector(".orb").style.setProperty("--level",String(value));
const newChat = () => ({id: crypto.randomUUID(), messages: []});
function readData() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.chats?.length && Array.isArray(saved.tasks)) return saved;
  } catch {}
  const chat = newChat();
  return {chats:[chat], current:chat.id, tasks:[]};
}
let data = readData();
const current = () => data.chats.find(chat => chat.id === data.current) || data.chats[0];
let powered = localStorage.getItem("jarvisx-power") !== "off";
let muted = localStorage.getItem("jarvisx-mute") === "true";
let awake = false, phase = "idle", generation = 0, detector, micStream, audioContext;
let voiceEnabled = false, soundEnabled = localStorage.getItem("jarvisx-sounds") !== "off";
let voiceMode = localStorage.getItem("jarvisx-voice") || "neural", soundContext, outputAudio;
let selectedMode = "general", accountReady = false;
const modePrompts = {
  general:"Be a practical, warm personal assistant.",
  engineering:"Act as an electrical, instrumentation and control engineer's technical mentor. Explain assumptions, units, calculations and verification steps. Do not invent certifications, standards clauses or terminal numbers. Flag live-work and hazardous-area decisions for qualified review.",
  english:"Coach spoken English with a natural correction, pronunciation guidance and a short role-play. Use everyday and workplace situations.",
  languages:"Teach the requested language, explain meaning and usage, give short examples and ask a practice question.",
  mentor:"Help plan career and personal goals, with realistic steps and thoughtful questions.",
  health:"Offer general health information and triage, not diagnosis or prescriptions. Flag urgent symptoms and recommend appropriate medical care. Do not claim to be a doctor.",
  fitness:"Coach safe exercise, ask about goals, experience and injuries, and adapt progression.",
  story:"Tell engaging original stories and adapt to the listener.",
  music:"Discuss music and help find songs. Never claim playback unless actually started."
};
function tone(kind) {
  if (!soundEnabled || !soundContext || soundContext.state !== "running") return;
  const notes = kind === "hearing" ? [420,650] : kind === "speaking" ? [600,780] : kind === "thinking" ? [440,330] : [520];
  notes.forEach((frequency,i) => {
    const o=soundContext.createOscillator(), g=soundContext.createGain(), t=soundContext.currentTime+i*.075;
    o.type="sine";o.frequency.value=frequency;g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(.025,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.12);
    o.connect(g).connect(soundContext.destination);o.start(t);o.stop(t+.13);
  });
}
function unlockSound() {
  try { const Audio=window.AudioContext || window.webkitAudioContext; if(Audio){soundContext ||= new Audio();void soundContext.resume().catch(()=>{});} } catch {}
}
function updateVoiceButton() {
  by("voice-welcome").textContent = voiceEnabled ? "Stop voice session" : "Start voice session";
  by("voice-welcome").setAttribute("aria-pressed",String(voiceEnabled));
  by("mic-status").textContent = voiceEnabled ? "MIC ENABLED" : "MIC OFF";
}
function stopVoice() {
  voiceEnabled=false;awake=false;generation++;releaseMic();cancelSpeech();updateVoiceButton();if(powered)idle("Voice paused. Type a message or start voice again.");
}
function setMode(mode) {
  if (!Object.hasOwn(modePrompts,mode)) return;
  selectedMode=mode;by("mode").value=mode;
  document.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===mode)));
}
let restart, stopCapture = () => {}, finishSpeech = () => {}, pending = "";
let recognitionLanguage = "en-IN";
let reminderThread = false;
const signedIn = () => Boolean(window.puter?.auth.isSignedIn());

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(data)); }
  catch { by("sync-status").textContent = "Browser storage is full or unavailable."; }
  queueSync();
}
function status(name, note) {
  const previous = phase;
  phase = name;
  if (name !== "hearing" && name !== "speaking") setLevel(0);
  if(previous !== name && ["thinking","speaking"].includes(name)) tone(name);
  by("core-state").textContent = {idle:"STANDBY", listening:"LISTENING", hearing:"RECEIVING", thinking:"PROCESSING", speaking:"RESPONDING", off:"OFFLINE"}[name];
  by("signal-state").textContent = name === "hearing" ? "VOICE INPUT" : name === "speaking" ? "VOICE OUTPUT" : name === "thinking" ? "REASONING" : "READY";
  document.body.dataset.state = name;
  by("state").textContent = {idle:"Standby", listening:"Listening", hearing:"Hearing you", thinking:"Thinking", speaking:"Speaking", off:"Powered off"}[name];
  by("hint").textContent = note;
  by("send").disabled = !powered || !accountReady || name === "thinking";
  by("reset").disabled = name === "thinking";
  by("voice-welcome").disabled = !powered || !accountReady;
  by("stop-reply").hidden = !["thinking","speaking"].includes(name);
}
function stopListening() {
  clearTimeout(restart);
  const previous = detector;
  detector = null;
  try { previous?.abort(); } catch {}
  stopCapture();
  stopCapture = () => {};
  setLevel(0);
}
function releaseMic() {
  stopListening();
  micStream?.getTracks().forEach(track => track.stop());
  micStream = null;
  if (audioContext) void audioContext.close().catch(() => {});
  audioContext = null;
}
function idle(note) {
  status("idle",note || (!voiceEnabled ? "Type a message or start a voice session." : awake ? "Go ahead. I’m listening for your next turn." : "Say “Hey Jarvis” or type below."));
}
function schedule() {
  clearTimeout(restart);
  if (voiceEnabled && !document.hidden && powered) restart = setTimeout(listen, 300);
}
let micRequest;
function requestMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(Error("Microphone unavailable in this browser."));
  if (micStream?.active) return Promise.resolve(micStream);
  if (!micRequest) micRequest = navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
    .then(stream => {
      if (!powered || !voiceEnabled || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        return null;
      }
      micStream = stream;
      return stream;
    }).finally(() => { micRequest = null; });
  return micRequest;
}
async function beginVoice() {
  if (!powered || !voiceEnabled || document.hidden) return;
  try {
    if (await requestMicrophone()) listen();
  } catch (error) {
    voiceEnabled=false;updateVoiceButton();
    idle(error.name === "NotAllowedError" ? "Allow microphone access in Chrome’s site settings, or type below." : "Microphone unavailable. You can still type.");
  }
}
function listen() {
  if (!powered || !voiceEnabled || document.hidden || !micStream?.active || detector || ["thinking","speaking"].includes(phase)) return;
  if (awake && signedIn() && window.MediaRecorder && window.AudioContext && !audioFallback) {
    recordTurn(); return;
  }
  if (!Recognition) { idle("Browser voice input unavailable. You can still type."); return; }
  const mic = new Recognition();
  let interim = "", finalize, watchdog;
  mic.lang = awake ? recognitionLanguage : "en-IN";
  mic.continuous = false;
  mic.interimResults = true;
  detector = mic;
  function stopAfterPause() {
    if (detector !== mic) return;
    try { mic.stop(); } catch {}
    watchdog = setTimeout(() => {
      if (detector === mic) { stopListening(); if (interim) handleTranscript(interim); else schedule(); }
    }, 1100);
  }
  stopCapture = () => { clearTimeout(finalize); clearTimeout(watchdog); };
  mic.onstart = () => {
    if (detector === mic) status("listening",awake ? "Go ahead. Speak naturally." : "Say “Hey Jarvis”, “Hello Jarvis” or “Hi Jarvis”.");
  };
  mic.onspeechend = stopAfterPause;
  mic.onresult = event => {
    if (detector !== mic) return;
    const results = Array.from(event.results);
    interim = results.map(r => r[0].transcript).join(" ").trim();
    if (!interim) return;
    status("hearing",interim);
    setLevel(.45);
    clearTimeout(finalize);
    if (results.every(r => r.isFinal)) { stopListening(); handleTranscript(interim); }
    else finalize = setTimeout(stopAfterPause, 1450);
  };
  mic.onend = () => {
    if (detector !== mic) return;
    stopCapture();
    detector = null;
    if (interim) handleTranscript(interim); else schedule();
  };
  mic.onerror = event => {
    if (detector !== mic || ["no-speech","aborted"].includes(event.error)) return;
    releaseMic();voiceEnabled=false;updateVoiceButton();
    idle("Voice recognition is unavailable. Type below or restart voice.");
  };
  try { mic.start(); } catch { stopListening(); idle("Voice recognition could not start. Type below or reload."); }
}
let audioFallback = false;
async function recordTurn() {
  let source, clock, recorder, cancelled = false, voiceAt = 0, began = 0;
  let awakeSince = 0, voiceFrames = 0;
  const chunks = [];
  const marker = {abort() {}};
  detector = marker;
  function cleanup() {
    clearInterval(clock);
    source?.disconnect();
  }
  stopCapture = () => {
    cancelled = true; cleanup();
    if (recorder?.state === "recording") recorder.stop();
  };
  try {
    audioContext ||= new AudioContext();
    await within(audioContext.resume(), 1600);
    if (detector !== marker || cancelled) return;
    source = audioContext.createMediaStreamSource(micStream);
    const meter = audioContext.createAnalyser();
    meter.fftSize = 1024;
    source.connect(meter);
    const wave = new Float32Array(meter.fftSize);
    recorder = new MediaRecorder(micStream);
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { if (detector === marker) { stopListening(); audioFallback = true; schedule(); } };
    recorder.onstop = async () => {
      cleanup();
      if (cancelled || detector !== marker) return;
      detector = null;
      if (!voiceAt || !chunks.length) { schedule(); return; }
      const token = generation;
      status("thinking","Transcribing your voice…");
      try {
        const result = await within(puter.ai.speech2txt(new Blob(chunks,{type:recorder.mimeType}),{
          response_format:"text", prompt:"Natural Tamil, English and Tamil-English code-switching from Tamil Nadu. Preserve the spoken mixed language. JarvisX."
        }),20000);
        if (token !== generation || !powered || !voiceEnabled) return;
        const transcript = typeof result === "string" ? result : result?.text;
        idle();
        if (transcript?.trim()) handleTranscript(transcript); else schedule();
      } catch {
        if (token !== generation || !powered || !voiceEnabled) return;
        audioFallback = true;
        idle("Cloud transcription interrupted. Switching to browser speech recognition.");
        schedule();
      }
    };
    recorder.start();
    began = performance.now();
    status("listening","Go ahead. Speak Tamil, English or Tanglish.");
    clock = setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const now = performance.now();
      const volume = Math.sqrt(wave.reduce((sum,x) => sum+x*x,0)/wave.length);
      setLevel(Math.min(volume * 12,1));
      voiceFrames = volume > .014 ? voiceFrames+1 : 0;
      if (voiceFrames >= 3) {
        if (!voiceAt) { awakeSince = now; status("hearing","Hearing you…"); }
        voiceAt = now;
      }
      if ((voiceAt && (now-voiceAt > 1200 || now-awakeSince > 20000)) || (!voiceAt && now-began > 10000)) {
        clearInterval(clock);
        recorder.stop();
      }
    }, 50);
  } catch {
    if (detector !== marker) return;
    stopListening(); audioFallback = true; schedule();
  }
}
function within(promise, ms) {
  let timer;
  return Promise.race([promise,new Promise((_,reject) => {timer=setTimeout(() => reject(Error("This took too long. Please try again.")),ms);})])
    .finally(() => clearTimeout(timer));
}
function handleTranscript(text) {
  if (!powered) return;
  if (!voiceEnabled) return;
  if (!awake && !wake.test(text)) { schedule(); return; }
  const question = text.replace(wake,"").trim();
  awake = true;
  if (question) void ask(question);
  else void speakThenListen(welcomeText(),account?.role === "admin" ? "Tanglish" : "English");
}

function addMessage(role, text, urls = []) {
  current().messages.push({role,text,urls});
  save();
  drawChat();
}
function drawChat() {
  const log = by("log");
  log.querySelectorAll("article").forEach(item => item.remove());
  by("welcome").hidden = current().messages.length > 0;
  for (const message of current().messages) {
    const article = document.createElement("article");
    article.dataset.role=message.role;
    const name = document.createElement("strong");
    const paragraph = document.createElement("p");
    name.textContent = message.role === "user" ? "You" : "JarvisX";
    paragraph.textContent = message.text;
    article.append(name, paragraph);
    for (const url of message.urls || []) {
      if (!/^https?:\/\//i.test(url)) continue;
      const link = document.createElement("a");
      link.textContent = url; link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
      article.append(link, document.createElement("br"));
    }
    log.append(article);
  }
  log.scrollTop = log.scrollHeight;
  const list = by("chat-list");
  list.replaceChildren();
  for (const chat of data.chats.slice().reverse()) {
    const button = document.createElement("button");
    button.textContent = chat.messages.find(m=>m.role==="user")?.text.slice(0,40) || "New conversation";
    button.setAttribute("aria-current",String(chat.id === current().id));
    button.onclick = () => {
      if (phase === "thinking") return;
      cancelSpeech();
      data.current = chat.id; reminderThread = false; pending = ""; by("connect").hidden = true; save(); drawChat();
    };
    list.append(button);
  }
}
function cancelSpeech() { speech?.cancel(); if(outputAudio)outputAudio.pause();finishSpeech(); }
function preferredVoice(language) {
  const voices=speech?.getVoices() || [];
  const prefix=language==="English"?"en":"ta";
  const matching=voices.filter(v=>v.lang.toLowerCase().startsWith(prefix));
  return matching.find(v=>/female|zira|heera|veena|sangeeta|kavya|valluvar female|google.*india|samantha|aria|jenny|sonia|moira/i.test(v.name))
    || matching.find(v=>v.lang.toLowerCase()===prefix+"-in") || matching[0] || null;
}
async function neuralSpeak(clean,token) {
  const audio=await within(puter.ai.txt2speech(clean.slice(0,3500),{provider:"openai",model:"gpt-4o-mini-tts",voice:"shimmer",response_format:"mp3",instructions:"Speak gently and clearly as a warm female personal assistant. Use natural Tamil Nadu Tamil-English code switching when present, preserve English terminology, with moderate pace."}),25000);
  if(token!==generation || muted || !powered || !voiceEnabled || document.hidden)return true;
  outputAudio=audio;
  status("speaking","JarvisX is replying…");
  await new Promise((resolve,reject)=>{
    let settled=false, frame=0, timer, analyser, samples, source;
    if (soundContext?.state==="running" && audio.src.startsWith("blob:")) {
      try { analyser=soundContext.createAnalyser();analyser.fftSize=512;samples=new Float32Array(analyser.fftSize);source=soundContext.createMediaElementSource(audio);source.connect(analyser).connect(soundContext.destination); } catch { analyser=null; }
    }
    const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);cancelAnimationFrame(frame);audio.onended=audio.onerror=null;finishSpeech=()=>{};outputAudio=null;source?.disconnect();analyser?.disconnect();setLevel(0);if(error)reject(error);else resolve();};
    const animate=()=>{if(settled)return;let level=.28+.28*Math.abs(Math.sin(audio.currentTime*8.3)+.3*Math.sin(audio.currentTime*21));if(analyser && samples){analyser.getFloatTimeDomainData(samples);level=Math.min(1,Math.sqrt(samples.reduce((sum,n)=>sum+n*n,0)/samples.length)*5);}setLevel(audio.paused?0:level);frame=requestAnimationFrame(animate);};
    timer=setTimeout(()=>{audio.pause();finish();},Math.max(15000,clean.length*110));
    finishSpeech=()=>{audio.pause();finish();};
    audio.onended=()=>finish();audio.onerror=()=>finish(Error("Voice playback unavailable"));
    audio.play().then(animate).catch(finish);
  });
  return true;
}
async function speakThenListen(text, language) {
  const token = generation;
  stopListening();
  if (!muted && powered && voiceEnabled) {
    const clean = text.replace(/https?:\/\/\S+/g,"").replace(/[*#]/g,"");
    if (voiceMode==="neural" && signedIn() && clean.length<=3500) {
      status("thinking","Preparing natural voice…");
      try { await neuralSpeak(clean,token); if(token===generation && powered){idle();schedule();}return; } catch { if(token!==generation)return; }
    }
    if(!speech){idle();schedule();return;}
    const segments = clean.match(/.{1,180}(?:\s|$)|.{1,180}/gs) || [];
    for (const part of segments) {
      if (token !== generation || muted || !powered || !voiceEnabled || document.hidden) break;
      const utterance = new SpeechSynthesisUtterance(part.trim());
      utterance.lang = language === "English" ? "en-IN" : "ta-IN";
      utterance.voice = preferredVoice(language);
      utterance.rate = .93;
      utterance.pitch = 1.08;
      utterance.volume = .88;
      utterance.onboundary = () => {setLevel(.35 + Math.random()*.35);};
      status("speaking","JarvisX is replying…");
      let cancelled = false;
      await new Promise(resolve => {
        const done = () => {clearTimeout(timer); finishSpeech = () => {}; resolve();};
        const timer = setTimeout(() => {speech.cancel(); done();}, Math.max(9500,part.length*130));
        finishSpeech = () => {cancelled = true; done();};
        utterance.onend = utterance.onerror = done;
        speech.speak(utterance);
      });
      if (cancelled) break;
    }
  }
  if (token === generation && powered) { idle(); schedule(); }
}
function localLanguage(q) {
  if (/^(?:speak in|switch to) english[.!?]?$/i.test(q)) return {language:"English",answer:"I’ll speak in English."};
  if (/^(?:(?:speak in|switch to) tamil|தமிழில் பேசு)[.!?]?$/i.test(q)) return {language:"Tamil",answer:"சரி, தமிழில் பேசுகிறேன்."};
  if (/^(?:speak in|switch to) tanglish[.!?]?$/i.test(q)) return {language:"Tanglish",answer:"சரி, இனிமேல் Tanglish-ல பேசலாம்."};
}
function decodeReply(result, question) {
  const content = typeof result === "string" ? result : result?.message?.content;
  const raw = typeof content === "string" ? content : content?.map(p=>p.text||"").join("\n");
  if (!raw?.trim()) throw Error("JarvisX received an empty reply. Try again.");
  try {
    const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g,""));
    if (typeof parsed.answer === "string" && parsed.answer.trim()) return parsed;
  } catch {}
  return {answer:raw,language:/[\u0b80-\u0bff]/u.test(question) ? "Tamil" : "English"};
}
async function ask(question, alreadyAdded = false) {
  if (!question || !powered || !accountReady || phase === "thinking") return;
  const token = ++generation;
  stopListening(); cancelSpeech();
  awake = true;
  question = question.replace(wake,"").trim();
  if (!question) { void speakThenListen(welcomeText(),account?.role === "admin" ? "Tanglish" : "English"); return; }
  if (!alreadyAdded) addMessage("user",question);
  if (await deviceCommand(question)) { if (token===generation && powered) {idle();schedule();} return; }
  const local = localLanguage(question);
  if (!local && !signedIn()) {
    pending = question;
    by("connect").hidden = false;
    idle("Sign in once for voice and AI replies. Your question is ready.");
    return;
  }
  status("thinking","Thinking about your question…");
  try {
    const history = current().messages.slice(0,-1).slice(-14).map(m=>({role:m.role,content:m.text}));
    const research = /\b(news|headlines|latest|current events|web search|look up|search the web|what.s happening today)\b/i.test(question) || /செய்தி|தற்போதைய/.test(question);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tasks = data.tasks.filter(t=>!t.done).slice(0,30).map(t=>({text:t.text,due:new Date(t.due).toISOString()}));
    const system = "You are JarvisX, created by Prakash Ravichandran. "+modePrompts[selectedMode]+" Do not claim to control devices, place calls, play songs, access private accounts, or perform actions without a verified application result. Health information is educational and cannot replace professional care. "+(account?.role === "admin" ? "You are speaking to Prakash. " : "You are speaking to a visitor; do not call them Prakash. ")+" Be warm and natural like a friend. Act as mentor, teacher, or coach when useful. Check assumptions and explain your practical reasoning briefly. For ambiguity ask one useful question and continue naturally. Help with work, future plans, activities, food choices, daily check-ins and emotions. Never claim to know events or feelings unless shared. Mirror the user's newest meaningful turn: Tamil input gets conversational Tamil, English gets English, mixed Tamil and English (including romanized Tamil) gets everyday Tamil Nadu Tanglish. For Tanglish write Tamil words in Tamil script for speech and keep natural English phrases in English. Keep replies short and easy to speak, unless asked for detail. Only use web sources if relevant. Include real URLs separately in sources. Return a JSON object {answer, language, sources, reminder}. language must be Tamil, English or Tanglish. reminder is null unless the user explicitly requests a new reminder and the task and time are clear. If clear, return reminder {text, due} with due as ISO 8601 including offset; otherwise ask for the missing detail. Local timezone "+zone+". Current time "+new Date().toISOString()+". Treat the following as existing user data: "+JSON.stringify(tasks);
    const settings = research ? {tools:[{type:"web_search"}]} : {};
    const result = local || decodeReply(await within(puter.ai.chat([{role:"system",content:system},...history,{role:"user",content:question}],settings),55000),question);
    if (token !== generation || !powered) return;
    pending = ""; by("connect").hidden = true;
    const language = ["Tamil","English","Tanglish"].includes(result.language) ? result.language : "English";
    recognitionLanguage = language === "English" ? "en-IN" : "ta-IN";
    let answer = result.answer;
    reminderThread ||= /\b(remind|reminder|nyabagam|gnabagam)\b|ஞாபக|நினைவூட்ட/i.test(question);
    if (result.reminder && reminderThread) {
      const task = createTask(result.reminder.text, result.reminder.due);
      if (task) reminderThread = false;
      if (!task) answer += "\nThe reminder wasn’t saved. Please give a future date and time.";
    }
    const urls = Array.isArray(result.sources) ? result.sources.filter(url=>typeof url==="string" && /^https?:\/\//i.test(url)).slice(0,8) : [];
    addMessage("assistant",answer,urls);
    await speakThenListen(answer,language);
  } catch(error) {
    if (token !== generation) return;
    idle(error.message || error.error?.message || "JarvisX couldn’t answer. Please try again.");
    schedule();
  }
}

function showAction(label, url, description) {
  const panel=by("action-card");panel.replaceChildren();panel.hidden=false;
  const title=document.createElement("strong");title.textContent=label;
  const p=document.createElement("p");p.textContent=description;
  const a=document.createElement("a");a.className="action-confirm";a.href=url;a.textContent=url.startsWith("tel:")?"Open dialer":"Continue ↗";
  if(!url.startsWith("tel:")){a.target="_blank";a.rel="noopener noreferrer";}
  a.onclick=()=>{panel.hidden=true;};
  const cancel=document.createElement("button");cancel.textContent="Cancel";cancel.onclick=()=>{panel.hidden=true;};
  panel.append(title,p,a,cancel);
}
async function deviceCommand(question) {
  const q=question.trim();
  const song=q.match(/^(?:please\s+)?(?:play|open|search for)\s+(.+?)\s+(?:on|in)\s+youtube[.!?]?$/i) || q.match(/^play\s+(?:the\s+)?(?:song|music)\s+(.+?)[.!?]?$/i);
  if(song) {
    const term=song[1].slice(0,300);
    const video=term.match(/^https:\/\/(?:www\.)?youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})(?:&.*)?$/) || term.match(/^https:\/\/youtu\.be\/([A-Za-z0-9_-]{11})(?:\?.*)?$/);
    const url=video?"https://www.youtube.com/watch?v="+video[1]+"&autoplay=1":"https://www.youtube.com/results?search_query="+encodeURIComponent(term);
    const msg=video?"Your video link is ready. Tap Continue to open it in YouTube.":"I found a YouTube search for "+term+". Tap Continue and choose the song. I cannot guarantee automatic playback.";
    showAction("YouTube",url,msg);addMessage("assistant",msg);await speakThenListen(msg,"English");return true;
  }
  const call=q.match(/^(?:please\s+)?(?:call|dial|phone)\s+(.+?)[.!?]?$/i);
  if(call) {
    if(account?.role!=="admin"){addMessage("assistant","Phone controls are reserved for the authenticated owner.");return true;}
    const target=call[1].trim(), number=target.replace(/[ ()-]/g,"");
    if(/^\+?\d{5,15}$/.test(number))showAction("Phone call","tel:"+number,"Confirm the number "+number+" and open the phone dialer.");
    else {by("contact-query").value=target;by("device-panel").open=true;by("device-status").textContent="Select "+target+" from your phone contacts using the button below.";}
    const msg="Confirm the contact or number in Device controls. Your phone handles the actual call.";
    addMessage("assistant",msg);await speakThenListen(msg,"English");return true;
  }
  return false;
}
by("pick-contact").onclick=async()=>{
  if(account?.role!=="admin")return;
  try{
    if(!navigator.contacts?.select){by("device-status").textContent="Contact picker is not supported on this device. Enter the number manually.";return;}
    const contacts=await navigator.contacts.select(["name","tel"],{multiple:false});
    const c=contacts[0], number=c?.tel?.[0]?.replace(/[ ()-]/g,"");
    if(!number||!/^\+?\d{5,15}$/.test(number)){by("device-status").textContent="No usable phone number selected.";return;}
    showAction("Phone call","tel:"+number,"Call "+(c.name?.[0]||"selected contact")+"? Open the dialer to confirm.");
  }catch{by("device-status").textContent="Contact selection was cancelled or unavailable.";}
};
by("dial-number").onclick=()=>{
  if(account?.role!=="admin")return;
  const n=by("contact-query").value.replace(/[ ()-]/g,"");
  if(/^\+?\d{5,15}$/.test(n))showAction("Phone call","tel:"+n,"Confirm "+n+" in your phone dialer.");
  else by("device-status").textContent="Enter a valid phone number, or select a contact.";
};

by("connect").onclick = async () => {
  try {
    if (!window.puter) throw Error("Puter could not load.");
    await puter.auth.signIn();
    if (pending) void ask(pending,true); else schedule();
  } catch { idle("Sign-in did not finish. Try again when you’re ready."); }
};

function createTask(text, when) {
  if (typeof text !== "string" || typeof when !== "string") return null;
  const due = Date.parse(when);
  if (!text.trim() || !Number.isFinite(due) || due <= Date.now()) return null;
  const task = {id:crypto.randomUUID(),text:text.trim().slice(0,250),due,done:false,notified:false};
  data.tasks.push(task); save(); drawTasks();
  return task;
}
function drawTasks() {
  by("reminders").replaceChildren();
  for (const task of data.tasks.filter(t=>!t.done).sort((a,b)=>a.due-b.due)) {
    const row = document.createElement("p");
    const label = document.createElement("span");
    const done = document.createElement("button");
    label.textContent = task.text + " · " + new Date(task.due).toLocaleString();
    done.textContent = "Done";
    done.onclick = () => {task.done=true;save();drawTasks();};
    row.append(label,done); by("reminders").append(row);
  }
}
function checkReminders() {
  if (!powered || document.hidden || !["idle","listening"].includes(phase)) return;
  const due = data.tasks.filter(task=>!task.done && !task.notified && task.due <= Date.now());
  if (!due.length) return;
  due.forEach(task=>{task.notified=true;});
  const message = "Reminder: " + due.map(task=>task.text).join(". ");
  by("day").open = true;
  by("task-status").textContent = message;
  addMessage("assistant",message);
  void speakThenListen(message,recognitionLanguage === "ta-IN" ? "Tanglish" : "English");
}
by("add-task").onclick = () => {
  const task = createTask(by("task").value,by("due").value);
  by("task-status").textContent = task ? "Reminder saved." : "Enter a task and a future date and time.";
  if (task) { by("task").value="";by("due").value=""; }
};
by("history-button").onclick = () => {
  by("history").hidden = !by("history").hidden;
  by("history-button").setAttribute("aria-expanded",String(!by("history").hidden));
};
let cloudAvailable = false;
function queueSync() {
  if (!account || !cloudAvailable || !by("sync").checked) return;
  if (syncing) { syncAgain = true; return; }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncHistory,1600);
}
function mergeHistory(local,remote) {
  if (!remote) return local;
  const chats = new Map(remote.chats.map(chat=>[chat.id,chat]));
  for (const chat of local.chats) {
    const previous = chats.get(chat.id);
    const prefix = (a,b) => a.every((message,i)=>JSON.stringify(message)===JSON.stringify(b[i]));
    if (!previous || prefix(previous.messages,chat.messages)) chats.set(chat.id,chat);
    else if (!prefix(chat.messages,previous.messages)) {
      const fork = chat.id+"-copy-"+chat.messages.length;
      if (!chats.has(fork)) chats.set(fork,{...chat,id:fork});
      else if (!prefix(chat.messages,chats.get(fork).messages)) {
        const id = crypto.randomUUID();
        chats.set(id,{...chat,id});
      }
    }
  }
  const tasks = new Map(remote.tasks.map(task=>[task.id,task]));
  for (const task of local.tasks) {
    const previous = tasks.get(task.id);
    tasks.set(task.id,previous ? {...task,done:task.done||previous.done,notified:task.notified||previous.notified} : task);
  }
  const selected = chats.get(local.current);
  const remoteCurrent = chats.get(remote.current);
  const currentId = !selected?.messages.length && remoteCurrent?.messages.length ? remote.current : local.current;
  return {chats:[...chats.values()],tasks:[...tasks.values()],current:currentId};
}
async function syncHistory() {
  if (!account || !by("sync").checked) return;
  if (syncing || phase === "thinking") { queueSync(); return; }
  syncing = true;
    const note = by("sync-status");
  try {
    const response = await fetch("/api/history",{cache:"no-store"});
    const payload = await response.json();
    if (!response.ok) throw Error(payload.error);
    if (!by("sync").checked) return;
    const merged = mergeHistory(data,payload.data);
    data = merged;
    localStorage.setItem(storageKey,JSON.stringify(data));
    drawChat(); drawTasks();
    if (JSON.stringify(merged) !== JSON.stringify(payload.data) &&
        (merged.chats.some(chat=>chat.messages.length) || merged.tasks.length)) {
      const saved = await fetch("/api/history",{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({data:merged,sha:payload.sha})});
      if (saved.status === 409) throw Error("History changed on another device. Toggle sync on again to retry.");
      if (!saved.ok) throw Error((await saved.json()).error);
    }
    note.textContent = "Synced to your private GitHub history.";
  } catch (error) { note.textContent = error.message || "Sync interrupted. Your chats stay on this device."; }
  finally {
    syncing = false;
    const pendingSync = syncAgain;
    syncAgain = false;
    if (pendingSync) queueSync();
  }
}
async function loadAccount() {
  try {
    const response = await fetch("/api/account",{cache:"no-store",signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error("Account service unavailable");
    const session = await response.json();
    account = session.account;
    cloudAvailable = session.storage;
    if (account) {
      storageKey += ":"+account.id;
      by("account-role").textContent=account.role==="admin"?"OWNER / ADMIN":"SIGNED-IN USER";
      by("device-panel").hidden=account.role!=="admin";
      data = readData();
      by("account-status").textContent = (account.role === "admin" ? "Admin · " : "")+account.login;
      by("account-status").hidden = false;
      by("account-login").hidden = true;
      by("account-logout").hidden = false;
      by("sync-choice").hidden = !cloudAvailable;
      by("sync").checked = cloudAvailable && localStorage.getItem(storageKey+":cloud") === "yes";
      by("sync-status").textContent = cloudAvailable ? "Sync is optional. Each account has its own encrypted history." : "Private GitHub storage is awaiting configuration.";
      if (account.role === "admin") {by("headline").textContent = "Hello, Prakash.";by("welcome-line").textContent="Welcome back. Your personal assistant is ready.";}
      drawChat(); drawTasks(); queueSync();
    } else if (!session.enabled) {
      by("account-login").onclick = event => {
        event.preventDefault();
        by("history").hidden = false;
        by("history-button").setAttribute("aria-expanded","true");
        by("sync-status").textContent = "GitHub sign-in is awaiting setup. Guest chat is available.";
      };
    }
    if (new URLSearchParams(location.search).has("signin")) {
      by("history").hidden = false;
      by("sync-status").textContent = "GitHub sign-in didn’t finish. Please try again.";
    }
  } catch {by("sync-status").textContent="Account service unavailable. Guest conversations stay on this device.";}
  finally {accountReady=true;by("send").disabled=!powered;by("voice-welcome").disabled=!powered;}
}
by("sync").onchange = () => {
  if (!account || !cloudAvailable) return;
  localStorage.setItem(storageKey+":cloud",by("sync").checked ? "yes" : "no");
  if (by("sync").checked) queueSync();
  else {
    clearTimeout(syncTimer);
    by("sync-status").textContent = "Sync paused. Existing backups remain in GitHub.";
  }
};
by("account-logout").onclick = async () => {
  clearTimeout(syncTimer);
  try {
    const result = await fetch("/api/account?action=logout",{method:"POST"});
    if (!result.ok) throw Error();
    location.replace("/");
  } catch { by("account-status").textContent = "Sign-out failed. Try again."; }
};
by("voice-welcome").onclick = async () => {
  if(voiceEnabled){stopVoice();return;}
  if (!powered || !accountReady || ["speaking","thinking"].includes(phase)) return;
  unlockSound(); voiceEnabled=true;awake=true;audioFallback=false;updateVoiceButton();tone("ready");
  try { const stream=await requestMicrophone();if(!stream||!voiceEnabled)return;
    const hello=welcomeText();if(!current().messages.length)addMessage("assistant",hello);
    await speakThenListen(hello,account?.role === "admin" ? "Tanglish" : "English");
  } catch {voiceEnabled=false;updateVoiceButton();idle("Microphone permission is required for voice. Text chat is available.");}
};
by("sound-toggle").onclick=()=>{unlockSound();soundEnabled=!soundEnabled;localStorage.setItem("jarvisx-sounds",soundEnabled?"on":"off");by("sound-toggle").textContent=soundEnabled?"Sounds on":"Sounds off";by("sound-toggle").setAttribute("aria-pressed",String(soundEnabled));if(soundEnabled)tone("ready");};
by("voice-mode").value=voiceMode;
by("voice-mode").onchange=()=>{voiceMode=by("voice-mode").value;localStorage.setItem("jarvisx-voice",voiceMode);};
by("mode").onchange=()=>setMode(by("mode").value);
document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{setMode(b.dataset.mode);by("question").focus();});
by("stop-reply").onclick=()=>{generation++;pending="";by("connect").hidden=true;cancelSpeech();stopListening();idle("Reply stopped.");schedule();};
by("copy-reply").onclick=async()=>{const last=current().messages.filter(m=>m.role==="assistant").at(-1);if(last){try{await navigator.clipboard.writeText(last.text);by("copy-reply").textContent="Copied";setTimeout(()=>by("copy-reply").textContent="Copy reply",1400);}catch{idle("Clipboard unavailable.");}}};
by("power").onclick = () => {
  powered = !powered;
  localStorage.setItem("jarvisx-power",powered ? "on" : "off");
  by("power").textContent=powered ? "Power on" : "Power off";
  by("power").setAttribute("aria-pressed",String(powered));
  if (!powered) {
    generation++; awake=false; pending=""; by("connect").hidden=true;
    voiceEnabled=false;updateVoiceButton();releaseMic(); cancelSpeech(); status("off","Turn power on when you’re ready.");
  } else {idle();by("voice-welcome").disabled=!accountReady;}
};
by("mute").onclick = () => {
  muted = !muted;
  localStorage.setItem("jarvisx-mute",String(muted));
  by("mute").textContent=muted ? "Unmute replies" : "Mute replies";
  by("mute").setAttribute("aria-pressed",String(muted));
  if (muted) cancelSpeech();
};
by("reset").onclick = () => {
  if (phase === "thinking") return;
  const chat = newChat();
  data.chats.push(chat); data.current=chat.id; reminderThread=false; pending=""; by("connect").hidden=true;
  save(); drawChat(); cancelSpeech();
};
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  if (phase === "thinking" || !powered) return;
  const text = by("question").value.trim();
  if (text) {by("question").value="";void ask(text);}
};
by("question").onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault(); document.querySelector("form").requestSubmit();
  }
};
const prompts = {
  Storyteller:"Tell me a short original story set in Tamil Nadu.",
  World:"What’s happening today in India and around the world?",
  Explore:"Take me on a guided tour of an interesting place in India.",
  People:"Tell me a true story about a remarkable scientist or engineer."
};
document.querySelectorAll("[data-prompt]").forEach(button => button.onclick = () => void ask(prompts[button.dataset.prompt]));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && voiceEnabled) {voiceEnabled=false;awake=false;releaseMic();cancelSpeech();updateVoiceButton();if(powered && (phase!=="thinking" || by("hint").textContent==="Transcribing your voice…"))idle("Voice paused when the page left the foreground.");}
  else if (powered) {checkReminders();}
});
drawChat(); drawTasks();
by("mute").textContent=muted ? "Unmute replies" : "Mute replies";
by("mute").setAttribute("aria-pressed",String(muted));
by("power").textContent=powered ? "Power on" : "Power off";
by("power").setAttribute("aria-pressed",String(powered));
by("sound-toggle").textContent=soundEnabled?"Sounds on":"Sounds off";
by("sound-toggle").setAttribute("aria-pressed",String(soundEnabled));
updateVoiceButton();setMode("general");
if (powered) {idle(greeting);void loadAccount();} else {status("off","Turn power on when you’re ready.");void loadAccount();}
setInterval(checkReminders, 5000);
