"""Serve JarvisX on the same computer as its local models."""
import io
import json
import subprocess
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from assistant import MODES, generate, language_command, sources_for
from voice import espeak, save_neural, transcribe

ASSETS = Path(__file__).with_name("web")
FILES = {"/": ("index.html", "text/html; charset=utf-8"),
         "/app.js": ("app.js", "text/javascript; charset=utf-8"),
         "/app.css": ("app.css", "text/css; charset=utf-8")}
speech_lock = threading.Lock()


def chat(data):
    question = data.get("question")
    language, mode = data.get("language"), data.get("mode")
    history = data.get("history", [])
    if not isinstance(question, str) or not 0 < len(question.strip()) <= 8000:
        raise ValueError("Enter a question of up to 8,000 characters.")
    if language not in ("Tamil", "English") or mode not in MODES:
        raise ValueError("Choose a supported language and coach.")
    if not isinstance(history, list) or len(history) > 8 or any(
        not isinstance(m, dict) or m.get("role") not in ("assistant", "user")
        or not isinstance(m.get("content"), str) or len(m["content"]) > 12000 for m in history
    ):
        raise ValueError("Invalid conversation history.")
    switched = language_command(question)
    if switched:
        return dict(answer="I’ll speak in English." if switched == "English" else "சரி, இனி தமிழில் பேசுகிறேன்.",
                    language=switched, sources=[], status="Language updated")
    rows, status = sources_for(question, data.get("online") is True)
    answer = generate(question, history, language, mode, rows, status)
    return dict(answer=answer, language=language, status=status,
                sources=[dict(title=row[0], url=row[1], retrieved=row[3]) for row in rows])


def render_speech(data):
    text, language = data.get("text"), data.get("language")
    if language not in ("English","Tamil") or not isinstance(text,str) or not 0 < len(text) <= 16000:
        raise ValueError("Invalid speech request.")
    with tempfile.TemporaryDirectory() as folder:
        if data.get("neural") is True:
            try:
                mp3 = Path(folder) / "reply.mp3"
                save_neural(text, language, mp3)
                return "audio/mpeg", mp3.read_bytes()
            except Exception:
                pass
        output = Path(folder) / "reply.wav"
        subprocess.run([espeak(), "-v", "ta" if language == "Tamil" else "en", "-b", "1",
                        "-p", "38", "-s", "155", "-w", str(output), "--stdin"],
                       input=text.encode(), check=True, timeout=60)
        return "audio/wav", output.read_bytes()


class Handler(BaseHTTPRequestHandler):
    def send_data(self, status, mime, data):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def json_reply(self, status, value):
        self.send_data(status, "application/json", json.dumps(value).encode())

    def local_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.local_host() or self.path not in FILES:
            return self.json_reply(404, {"error":"Page unavailable."})
        name, mime = FILES[self.path]
        self.send_data(200, mime, (ASSETS/name).read_bytes())

    def do_POST(self):
        if not self.local_host() or self.headers.get("Origin") != "http://" + self.headers["Host"]:
            return self.json_reply(403, {"error":"Open the local JarvisX page to use this endpoint."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4_000_000:
                return self.json_reply(413, {"error":"Recording or request is too large."})
            body = self.rfile.read(size)
            if self.path == "/api/listen":
                with speech_lock:
                    transcript = transcribe(io.BytesIO(body))
                return self.json_reply(200, {"text":transcript})
            if self.path not in ("/api/chat", "/api/speak"):
                return self.json_reply(404, {"error":"Unknown endpoint."})
            data = json.loads(body)
            if not isinstance(data, dict):
                raise ValueError("Expected a JSON object.")
            if self.path == "/api/chat":
                return self.json_reply(200, chat(data))
            self.send_data(200, *render_speech(data))
        except (ValueError, TypeError) as exc:
            self.json_reply(400, {"error":str(exc)})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            self.json_reply(503, {"error":str(exc) or "Local service unavailable. Run Setup.cmd and retry."})


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"JarvisX is running at {url}\nKeep this window open. Press Ctrl+C to stop.", flush=True)
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
