import os
import queue
import threading
import tkinter as tk
import webbrowser
from tkinter import scrolledtext, ttk

from feeds import FeedWatcher
from assistant import DATA, MODES, generate, language_command, sources_for
from voice import listen, speak


class Console:
    def __init__(self, root):
        self.root = root
        root.title("JarvisX · Personal assistant")
        root.geometry("900x640")
        root.minsize(630, 460)
        root.configure(bg="#10282d")
        self.events = queue.Queue()
        self.cancel = threading.Event()
        self.feeds = FeedWatcher(lambda note: self.events.put(('feed', note)))
        self.busy = False
        self.history = []
        self.language = tk.StringVar(value="Tamil")
        self.mode = tk.StringVar(value="General")
        self.online = tk.BooleanVar()
        self.neural = tk.BooleanVar()
        self.read_aloud = tk.BooleanVar(value=True)
        self.continuous = tk.BooleanVar()
        panel = ttk.Frame(root, padding=18)
        panel.pack(fill="both", expand=True, padx=8, pady=8)
        ttk.Label(panel, text="JarvisX", font=("Segoe UI", 27, "bold")).pack(anchor="w")
        row = ttk.Frame(panel)
        row.pack(fill="x", pady=8)
        for label, var, values in [("Reply in", self.language, ("Tamil","English")),
                                   ("Coach", self.mode, tuple(MODES))]:
            ttk.Label(row, text=label).pack(side="left")
            ttk.Combobox(row, textvariable=var, values=values, state="readonly", width=16).pack(side="left", padx=(5,16))
        self.web = ttk.Checkbutton(row, text="Online research", variable=self.online, command=self.sync_voice)
        self.web.pack(side="left")
        options = ttk.Frame(panel)
        options.pack(fill="x")
        ttk.Checkbutton(options, text="Speak replies", variable=self.read_aloud).pack(side="left")
        self.cloud_voice = ttk.Checkbutton(options, text="Online neural voice", variable=self.neural)
        self.cloud_voice.pack(side="left", padx=12)
        self.sync_voice()
        ttk.Checkbutton(options, text="Hands-free conversation", variable=self.continuous,
                        command=self.toggle_listen).pack(side="left")
        ttk.Button(options, text="Edit feeds", command=self.edit_feeds).pack(side="right")
        self.feed_label = tk.StringVar()
        ttk.Label(panel, textvariable=self.feed_label).pack(anchor="w")
        self.log = scrolledtext.ScrolledText(panel, wrap="word", bg="#f6f8f6", fg="#142d31",
                            font=("Nirmala UI", 12), padx=12, pady=10, relief="flat", state="disabled")
        self.log.pack(fill="both", expand=True, pady=12)
        self.log.tag_config("speaker", foreground="#17675e", font=("Segoe UI", 11, "bold"))
        self.label = tk.StringVar(value="Ready · Type a question or select Microphone.")
        ttk.Label(panel, textvariable=self.label, wraplength=700).pack(anchor="w")
        compose = ttk.Frame(panel)
        compose.pack(fill="x", pady=(5,0))
        self.input = ttk.Entry(compose, font=("Nirmala UI", 12))
        self.input.pack(side="left", fill="x", expand=True)
        self.input.bind("<Return>", lambda e: self.submit())
        self.send = ttk.Button(compose, text="Send", command=self.submit)
        self.send.pack(side="left", padx=6)
        self.mic = ttk.Button(compose, text="Microphone", command=lambda: self.begin(""))
        self.mic.pack(side="left")
        self.input.focus_set()
        self.links = 0
        root.after(80, self.poll)

    def edit_feeds(self):
        DATA.mkdir(parents=True, exist_ok=True)
        file = DATA / "feeds.txt"
        if not file.exists():
            file.write_text("# One public HTTPS RSS or Atom feed per line. Save and toggle Online research.\n", encoding="utf-8")
        os.startfile(file)

    def sync_voice(self):
        self.feeds.configure(self.online.get())
        if not self.online.get():
            self.neural.set(False)
        self.cloud_voice.configure(state="normal" if self.online.get() else "disabled")

    def toggle_listen(self):
        if self.continuous.get():
            if not self.busy:
                self.begin("")
        else:
            self.cancel.set()

    def append(self, who, text, sources=()):
        self.log.configure(state="normal")
        self.log.insert("end", who + "\n", "speaker")
        self.log.insert("end", text + "\n")
        for i, (title, url, excerpt, stamp) in enumerate(sources, 1):
            self.links += 1
            tag = f"source{self.links}"
            self.log.insert("end", f"[{i}] {title} · {stamp}\n", tag)
            self.log.tag_config(tag, foreground="#126759", underline=1)
            self.log.tag_bind(tag, "<Button-1>", lambda e, address=url: webbrowser.open(address))
        self.log.insert("end", "\n")
        self.log.configure(state="disabled")
        self.log.see("end")

    def submit(self):
        question = self.input.get().strip()
        if question and not self.busy:
            self.input.delete(0,"end")
            self.begin(question)

    def begin(self, question):
        if self.busy:
            return
        self.busy = True
        self.cancel.clear()
        self.mic.configure(state="disabled")
        self.send.configure(state="disabled")
        self.web.configure(state="disabled")
        args = (question, self.language.get(), self.mode.get(), self.online.get(),
                self.read_aloud.get(), self.neural.get(), self.history.copy())
        threading.Thread(target=self.turn, args=args, daemon=True).start()

    def turn(self, question, language, mode, online, aloud, neural, history):
        emit = self.events.put
        try:
            if not question:
                emit(("status", "Listening · Pause after your question."))
                question = listen(self.cancel)
            if not question:
                emit(("idle", "No speech detected. Select Microphone to try again."))
                return
            emit(("user", question))
            selected = language_command(question)
            sources = []
            if selected:
                language = selected
                emit(("language", selected))
                answer = "I’ll speak in English." if selected == "English" else "சரி, இனி தமிழில் பேசுகிறேன்."
                label = "JarvisX"
            elif question.lower().strip(" .!?") in ("stop listening", "நிறுத்து"):
                emit(("idle", "Microphone off."))
                return
            else:
                emit(("status", "Searching public results…" if online else "Thinking locally…"))
                sources, status = sources_for(question, online)
                emit(("status", status + " · Generating reply…"))
                answer = generate(question, history, language, mode, sources, status)
                label = "JarvisX · " + status
            emit(("answer", (question, label, answer, sources)))
            if aloud:
                emit(("status", "Speaking…"))
                speak(answer, language, online and neural)
            emit(("done", "Ready"))
        except Exception as exc:
            emit(("idle", str(exc)))

    def poll(self):
        while not self.events.empty():
            kind, data = self.events.get_nowait()
            if kind == "feed":
                self.feed_label.set(data)
            elif kind == "status":
                self.label.set(data)
            elif kind == "language":
                self.language.set(data)
            elif kind == "user":
                self.append("You", data)
            elif kind == "answer":
                q, label, answer, sources = data
                self.history.extend([{"role":"user","content":q},{"role":"assistant","content":answer}])
                self.history = self.history[-8:]
                self.append(label, answer, sources)
            elif kind in ("done", "idle"):
                self.busy = False
                for control in (self.send, self.mic, self.web):
                    control.configure(state="normal")
                self.label.set(data)
                if kind == "idle":
                    self.continuous.set(False)
                elif self.continuous.get():
                    self.begin("")
        self.root.after(80, self.poll)


if __name__ == "__main__":
    window = tk.Tk()
    Console(window)
    window.mainloop()
