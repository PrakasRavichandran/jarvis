const el = id => document.getElementById(id);
let history = [], busy = false, recording = null, player = null;
const status = message => el("status").textContent = message;
function lock(value) {
  busy = value;
  for (const id of ["send","mic","reset","online","language","mode"]) el(id).disabled = value;
  el("neural").disabled = value || !el("online").checked;
}
async function api(path, body, isAudio = false) {
  const response = await fetch("/api/" + path, {method:"POST",
    headers:{"Content-Type":isAudio ? "application/octet-stream" : "application/json"},
    body:isAudio ? body : JSON.stringify(body)});
  if (!response.ok) throw new Error((await response.json()).error || "Request failed.");
  return response;
}
function message(name, text, sources = []) {
  el("welcome").hidden = true;
  const item = document.createElement("article"), title = document.createElement("strong"), p = document.createElement("p");
  title.textContent = name; p.textContent = text; item.append(title, p);
  sources.forEach((source,i) => {
    if (!/^https?:\/\//i.test(source.url)) return;
    const link = document.createElement("a");
    link.href = source.url; link.target = "_blank"; link.rel = "noopener noreferrer";
    link.textContent = "[" + (i+1) + "] " + source.title + " · " + source.retrieved;
    item.append(link, document.createElement("br"));
  });
  el("log").append(item); el("log").scrollTop = el("log").scrollHeight;
}
function stopPlayback() {
  if (player) {player.pause(); URL.revokeObjectURL(player.src); player = null;}
}
async function ask(question) {
  if (!question || busy) return;
  stopPlayback(); lock(true); message("You", question); status("Thinking…");
  try {
    const response = await api("chat", {question, history, mode:el("mode").value,
      language:el("language").value, online:el("online").checked});
    const r = await response.json();
    el("language").value = r.language; message("Ariv · " + r.status, r.answer, r.sources);
    history.push({role:"user",content:question},{role:"assistant",content:r.answer.slice(0,12000)});
    history = history.slice(-8); status("Ready");
    if (el("spoken").checked) {
      status("Preparing speech…");
      const audio = await api("speak",{text:r.answer,language:r.language,neural:el("online").checked && el("neural").checked});
      player = new Audio(URL.createObjectURL(await audio.blob()));
      player.onended = () => { stopPlayback(); status("Ready"); };
      await player.play(); status("Speaking…");
    }
  } catch (e) {status(e.message);}
  finally {lock(false);}
}
el("spoken").onchange = () => {if (!el("spoken").checked) {stopPlayback(); status("Ready");}};
document.querySelector("form").onsubmit = event => {
  event.preventDefault(); const q = el("question").value.trim(); if (!busy && q) {el("question").value=""; ask(q);}
};
el("question").onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {event.preventDefault();document.querySelector("form").requestSubmit();}
};
el("online").onchange = () => {
  const online = el("online").checked; el("connection").textContent = online ? "●   Online research" : "●   Local mode";
  el("neural").disabled = !online; if (!online) el("neural").checked = false;
};
const prompts = [["Spoken English","Role-play a vendor call about a delayed PLC panel."],["Gym","Help me plan a workout. Ask about my goals and equipment first."],["Electrical","Explain how a PLC reads a 4–20 mA pressure transmitter."]];
document.querySelectorAll("#prompts button").forEach((btn,i) => btn.onclick = () => {if (!busy) {el("mode").value = prompts[i][0];ask(prompts[i][1]);}});
el("reset").onclick = () => {stopPlayback();history=[]; document.querySelectorAll("#log article").forEach(x=>x.remove());el("welcome").hidden=false; status("Ready");};
el("mic").onclick = async () => {
  if (recording?.state === "recording") {recording.stop(); return;}
  if (busy) return;
  stopPlayback(); lock(true);
  let stream, timer;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const recorder = new MediaRecorder(stream), chunks = []; recording = recorder;
    recorder.ondataavailable = e => {if (e.data.size) chunks.push(e.data);};
    recorder.onstop = async () => {
      clearTimeout(timer); stream.getTracks().forEach(track=>track.stop()); recording=null;
      lock(true); el("mic").textContent="Microphone"; status("Transcribing locally…");
      try {
        const r = await (await api("listen", new Blob(chunks,{type:recorder.mimeType}), true)).json();
        lock(false); if (r.text.trim()) await ask(r.text.trim()); else status("No speech detected. Try again.");
      } catch(err) {lock(false);status(err.message);}
    };
    recorder.start(); el("mic").disabled=false; el("mic").textContent="Finish recording"; status("Listening · Select Finish recording when done.");
    timer=setTimeout(()=>{if(recorder.state==="recording") recorder.stop();},30000);
  } catch(err) {stream?.getTracks().forEach(track=>track.stop());recording=null;lock(false);status("Microphone unavailable: "+err.message);}
};
