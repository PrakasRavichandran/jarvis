"""On-device microphone and speech, with optional neural voice online."""
import asyncio
import os
import queue
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from assistant import DATA

_recognizer = None


def espeak():
    path = shutil.which("espeak-ng") or str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "eSpeak NG" / "espeak-ng.exe")
    if not Path(path).is_file():
        raise RuntimeError("Install eSpeak NG with Setup.cmd to enable offline speech.")
    return path


def listen(stopped):
    import numpy as np
    import sounddevice as sd
    blocks = queue.Queue()
    def capture(indata, frames, timing, status):
        blocks.put(indata[:, 0].copy())
    captured = []
    started = time.monotonic()
    last_voice = None
    with sd.InputStream(samplerate=16000, channels=1, dtype="float32", blocksize=1600, callback=capture):
        while not stopped.is_set() and time.monotonic() - started < 25:
            try:
                chunk = blocks.get(timeout=0.25)
            except queue.Empty:
                continue
            captured.append(chunk)
            now = time.monotonic()
            if np.sqrt(np.mean(chunk * chunk)) > 0.009:
                last_voice = now
            if (last_voice and now-last_voice > 1.5) or (not last_voice and now-started > 8):
                break
    if stopped.is_set() or last_voice is None:
        return ""
    return transcribe(np.concatenate(captured))


def transcribe(audio):
    from faster_whisper import WhisperModel
    global _recognizer
    if _recognizer is None:
        _recognizer = WhisperModel(str(DATA / "whisper-small"), device="cpu", compute_type="int8", local_files_only=True)
    segments, _ = _recognizer.transcribe(audio, beam_size=2, vad_filter=True)
    return " ".join(s.text.strip() for s in segments).strip()


def neural(text, language):
    import pygame
    with tempfile.TemporaryDirectory() as folder:
        audio = str(Path(folder) / "answer.mp3")
        save_neural(text, language, audio)
        pygame.mixer.init()
        try:
            pygame.mixer.music.load(audio)
            pygame.mixer.music.play()
            while pygame.mixer.music.get_busy():
                time.sleep(.1)
        finally:
            pygame.mixer.quit()


def speak(text, language, online_voice):
    if online_voice:
        try:
            neural(text, language)
            return
        except Exception:
            pass
    subprocess.run([espeak(), "-b", "1", "-v", "ta" if language == "Tamil" else "en",
                    "-p", "38", "-s", "155", "--stdin"], input=text.encode("utf-8"), check=True)

def save_neural(text, language, path):
    import edge_tts
    voice = "ta-IN-ValluvarNeural" if language == "Tamil" else "en-IN-PrabhatNeural"

    async def render():
        await asyncio.wait_for(edge_tts.Communicate(text, voice, rate="-6%").save(str(path)), timeout=40)

    asyncio.run(render())
