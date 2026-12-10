import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import assistant
import voice


class AssistantTests(unittest.TestCase):
    def test_language_switch(self):
        self.assertEqual(assistant.language_command("Speak in English!"), "English")
        self.assertEqual(assistant.language_command("தமிழில் பேசு"), "Tamil")
        self.assertIsNone(assistant.language_command("How do I speak in English fluently?"))

    def test_live_cache_offline_and_provider_failure(self):
        result = [("Siemens PLC", "https://example.org/plc", "Compact controller", "2026-01-01")]
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            with patch("assistant.search_web", return_value=result):
                self.assertEqual(assistant.sources_for("PLC", True, folder)[0], result)
            with patch("assistant.search_web") as provider:
                rows, status = assistant.sources_for("PLC", False, folder)
                self.assertEqual(rows, result)
                self.assertIn("Saved", status)
                provider.assert_not_called()
            with patch("assistant.search_web", side_effect=TimeoutError):
                self.assertEqual(assistant.sources_for("PLC", True, folder)[0], result)
                self.assertFalse(assistant.sources_for("gym", True, folder)[0])

    def test_chat_endpoint_and_language(self):
        opener = Mock()
        opener.open.return_value = io.BytesIO(b'{"message":{"content":"Test reply"}}')
        with patch("assistant.request.build_opener", return_value=opener):
            self.assertEqual(assistant.generate("hello", [], "Tamil","Gym", [], "offline"), "Test reply")
        req = opener.open.call_args.args[0]
        self.assertEqual(req.full_url, "http://127.0.0.1:11434/api/chat")
        self.assertIn("Tamil", json.loads(req.data)["messages"][0]["content"])

    def test_offline_speech_and_neural_fallback(self):
        with patch("voice.neural", side_effect=TimeoutError) as neural, patch("voice.espeak", return_value="speech"), patch("voice.subprocess.run") as run:
            voice.speak("வணக்கம்", "Tamil", False)
            neural.assert_not_called()
            self.assertIn("ta", run.call_args.args[0])
            self.assertEqual(run.call_args.kwargs["input"].decode(), "வணக்கம்")
            voice.speak("Hello", "English", True)
            neural.assert_called_once()
            self.assertIn("en", run.call_args.args[0])
