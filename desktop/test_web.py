import http.client
import json
import threading
import unittest
from unittest.mock import patch

from web_server import Handler, ThreadingHTTPServer


class WebTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.conn = http.client.HTTPConnection(*self.server.server_address)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.conn.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def post(self, path, data, origin=None):
        self.conn.request("POST", path, json.dumps(data), {"Origin":origin or self.origin})
        response = self.conn.getresponse()
        return response.status, response.read()

    def test_assets_and_language_command(self):
        for path in ("/","/app.css","/app.js"):
            self.conn.request("GET", path)
            response = self.conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertTrue(response.read())
        status, raw = self.post("/api/chat", {"question":"Speak in English","language":"Tamil","mode":"Gym"})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)["language"], "English")

    def test_local_chat_and_voice_routes(self):
        with patch("web_server.sources_for", return_value=([], "Local model knowledge")) as lookup, \
             patch("web_server.generate", return_value="Answer"):
            status, raw = self.post("/api/chat", {"question":"Help me practise","mode":"Spoken English","language":"English"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(raw)["answer"], "Answer")
            lookup.assert_called_once_with("Help me practise", False)
        with patch("web_server.render_speech", return_value=("audio/wav",b"voice")):
            self.assertEqual(self.post("/api/speak", {"text":"Answer","language":"English"}), (200,b"voice"))
        with patch("web_server.transcribe", return_value="hello"):
            self.assertEqual(json.loads(self.post("/api/listen","recording")[1])["text"],"hello")

    def test_reject_bad_origin_and_settings(self):
        self.assertEqual(self.post("/api/chat", {}, "https://example.com")[0],403)
        self.assertEqual(self.post("/api/chat", {"question":"Hi","mode":"invalid"})[0],400)
