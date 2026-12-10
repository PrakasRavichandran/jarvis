"""Collect updates from subscribed public RSS/Atom feeds into the offline cache."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from datetime import datetime, timezone
from threading import Event, Thread
from contextlib import closing
import sqlite3

from assistant import DATA


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def feed_rows(address):
    import feedparser
    if urlsplit(address).scheme != "https":
        raise ValueError("Use a public HTTPS feed URL.")
    req = Request(address, headers={"User-Agent":"ArivDesktop/1.0 (RSS reader)"})
    with urlopen(req, timeout=10) as response:
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError("Feed exceeds 2 MB.")
    feed = feedparser.parse(raw)
    if not feed.version:
        raise ValueError("No RSS or Atom feed found.")
    stamp = datetime.now(timezone.utc).isoformat(timespec="minutes")
    rows = []
    for entry in feed.entries[:30]:
        url = urljoin(address, entry.get("link", ""))
        if not entry.get("link") or urlsplit(url).scheme not in ("https", "http"):
            continue
        parser = PlainText()
        parser.feed(entry.get("summary", ""))
        rows.append((entry.get("title",url), url, " ".join(parser.parts)[:1800], stamp))
    return rows


class FeedWatcher:
    def __init__(self, report):
        self.report = report
        self.stop = Event()
        self.worker = None

    def configure(self, enabled):
        self.stop.set()
        if enabled:
            self.stop = Event()
            self.worker = Thread(target=self.run, args=(self.stop,), daemon=True)
            self.worker.start()

    def run(self, stop):
        while not stop.is_set():
            file = DATA / "feeds.txt"
            addresses = file.read_text(encoding="utf-8-sig").splitlines() if file.exists() else []
            count, failed = 0, 0
            for address in dict.fromkeys(line.strip() for line in addresses if line.strip() and not line.startswith("#")):
                if stop.is_set():
                    return
                try:
                    rows = feed_rows(address)
                    if stop.is_set():
                        return
                    with closing(sqlite3.connect(DATA / "research.db")) as db, db:
                        db.execute("CREATE TABLE IF NOT EXISTS sources(title TEXT, url TEXT PRIMARY KEY, excerpt TEXT, retrieved TEXT)")
                        db.executemany("INSERT OR REPLACE INTO sources VALUES(?,?,?,?)", rows)
                    count += len(rows)
                except Exception:
                    failed += 1
            if addresses and not stop.is_set():
                self.report(f"Feeds · {count} entries refreshed, {failed} failed")
            stop.wait(1800)
