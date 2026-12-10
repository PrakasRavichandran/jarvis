const el = id => document.getElementById(id);
let history = [], busy = false;
const status = text => el("status").textContent = text;
const coach = {General:"Give concise, useful answers.", Gym:"Coach general fitness. Ask about goals, equipment and injuries before planning workouts.", Electrical:"Explain industrial electrical engineering with units and assumptions. Verify equipment-specific claims against documentation. Never invent ratings or certifications.", "Spoken English":"Practise conversation interactively. Correct one sentence and ask one follow-up."};
function lock(value) {
  busy = value;
  for (const id of ["send","mic","reset","online","language","mode"]) el(id).disabled=value;
}
function message(name, text, sources = []) {
  el("welcome").hidden = true;
  const item = document.createElement("article"), title = document.createElement("strong"), p = document.createElement("p");
  title.textContent = name; p.textContent = text; item.append(title, p);
  sources.forEach((source,i) => {
    if (!/^https?:\/\//i.test(source.url)) return;
    const link = document.createElement("a");
    link.href = source.url; link.target = "_blank"; link.rel = "noopener noreferrer";
    link.textContent = "[" + (i+1) + "] " + source.title;
    item.append(link, document.createElement("br"));
  });
  el("log").append(item); el("log").scrollTop = el("log").scrollHeight;
}

function say(text,language) {
  if (!el("spoken").checked || !window.speechSynthesis) return;
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = language === "Tamil" ? "ta-IN" : "en-IN";
  const voices = speechSynthesis.getVoices();
  speech.voice = voices.find(v=>v.lang === speech.lang) || voices.find(v=>v.lang.startsWith(speech.lang.slice(0,2))) || null;
  speech.onerror = e=>{if(!["interrupted","canceled"].includes(e.error)) status("Audio unavailable. Check the browser's installed voices.");};
  speechSynthesis.speak(speech);
}
function localReply(q) {
  const text=q.toLowerCase().trim().replace(/[.!?]+$/,"");
  for(const [language,commands] of Object.entries({English:["speak in english","switch to english","ஆங்கிலத்தில் பேசு"],Tamil:["speak in tamil","switch to tamil","தமிழில் பேசு","தமிழ்ல பேசு"]})){
    if(commands.includes(text)){el("language").value=language;return language==="English"?"I’ll speak in English.":"சரி, தமிழில் பேசுகிறேன்.";}
  }
  if(/^(what time is it|what is the time|current time|இப்போது மணி என்ன)$/.test(text)) return new Date().toLocaleTimeString(el("language").value==="Tamil"?"ta-IN":"en-IN",{hour:"numeric",minute:"2-digit"});
  return "";
}
async function ask(q) {
  if (!q || busy) return;
  window.speechSynthesis?.cancel(); lock(true); message("You",q);
  try {
    let answer=localReply(q), sources=[];
    if(!answer){
      if(!window.puter) throw Error("Cloud chat could not load. Check your connection and reload.");
      if(!puter.auth.isSignedIn()){status("Waiting for Puter sign-in…");await puter.auth.signIn();}
      status("Thinking…");
      const search=el("online").checked;
      const settings=search?{model:"openai/gpt-6-luna",tools:[{type:"web_search"}]}:{};
      const response=await puter.ai.chat([{role:"system",content:"You are Ariv. Reply in "+el("language").value+". "+coach[el("mode").value]+(search?" Search the public web. Include source URLs for current claims.":"")},...history,{role:"user",content:q}],settings);
      const body=response?.message?.content;
      answer=typeof body==="string"?body:Array.isArray(body)?body.map(p=>p.text||"").join("\n"):"";
      if(!answer.trim())throw Error("The provider returned an empty reply. Please try again.");
      if(search) sources=[...new Set(answer.match(/https?:\/\/[^\s<>\])]+/g)||[])].slice(0,8).map(url=>({url,title:url}));
    }
    message("Ariv",answer,sources);history.push({role:"user",content:q},{role:"assistant",content:answer});history=history.slice(-8);status("Ready");say(answer,el("language").value);
  }catch(e){status(e.message||e.error?.message||"Cloud chat could not finish. Check sign-in and your usage allowance.");}
  finally{lock(false);}
}
document.querySelector("form").onsubmit = event => {
  event.preventDefault(); const q = el("question").value.trim(); if (!busy && q) {el("question").value=""; ask(q);}
};
el("question").onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {event.preventDefault();document.querySelector("form").requestSubmit();}
};
const prompts = [["Spoken English","Role-play a vendor call about a delayed PLC panel."],["Gym","Help me plan a workout. Ask about my goals and equipment first."],["Electrical","Explain how a PLC reads a 4–20 mA pressure transmitter."]];
document.querySelectorAll("#prompts button").forEach((btn,i) => btn.onclick = () => {if (!busy) {el("mode").value = prompts[i][0];ask(prompts[i][1]);}});
el("reset").onclick = () => {window.speechSynthesis?.cancel();history=[]; document.querySelectorAll("#log article").forEach(x=>x.remove());el("welcome").hidden=false; status("Ready");};
el("spoken").onchange=()=>{if(!el("spoken").checked) window.speechSynthesis?.cancel();};
el("online").onchange=()=>{el("connection").textContent=el("online").checked?"●   Web research":"●   Cloud chat";};
el("mic").onclick=()=>{
  const Recognizer=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognizer){status("This browser lacks voice input. Try Chrome or Edge, or type a question.");return;}
  window.speechSynthesis?.cancel();
  const rec=new Recognizer();rec.lang=el("language").value==="Tamil"?"ta-IN":"en-IN";
  let transcript="";
  rec.onresult=e=>{transcript=e.results[0][0].transcript;};
  rec.onerror=e=>status("Microphone: "+e.error);
  rec.onend=()=>{lock(false);if(transcript) {el("question").value=transcript;document.querySelector("form").requestSubmit();}else if(el("status").textContent==="Listening…") status("No speech detected.");};
  try{rec.start();lock(true);status("Listening…");}catch(e){lock(false);status(e.message);}
};