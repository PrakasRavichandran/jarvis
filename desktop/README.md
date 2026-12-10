# JarvisX personal assistant

JarvisX is a Windows desktop voice and text assistant. Tamil is the initial reply language. General chat, gym coaching, spoken-English practice and electrical engineering help all use a local Ollama model. The desktop app runs independently of the React project.

## First start

1. On a Windows 10/11 x64 PC with Windows Package Manager, download the repository ZIP from GitHub and extract it, or clone it. Open the `desktop` folder.
2. With internet connected, double-click **Setup.cmd**. It installs Python 3.12, Ollama, eSpeak NG and Python packages as needed, then downloads Gemma 3 4B and multilingual Whisper small. Allow several GB of storage and time for both downloads. Accept Windows installer prompts if shown.
3. Open **Start.cmd**. Keep Ollama running. Offline mode is the default.
4. Type a question or select **Microphone** and speak after the listening indicator appears. Pause to finish. The first transcription and reply can take longer while models load. Replies appear as text and play aloud.

## Everyday controls

| Control | Example |
|---|---|
| Reply language | Say or type “Speak in English”, “Speak in Tamil” or “தமிழில் பேசு” as a standalone command. The setting applies to subsequent turns. |
| Hands-free conversation | Select once, then ask follow-up questions after each reply. Say “stop listening” at your turn or clear the checkbox. Silence times out. |
| Spoken English | “Role-play a vendor call about a delayed control panel. Correct one sentence after every turn.” |
| Electrical | “Show the calculation for the round-trip resistance of a 100 m copper pair when each conductor measures 1.95 ohms.” |
| Gym | “Help me start a three-day routine. Ask about my equipment and experience first.” |
| Online research | Enable to send each question to web search and display clickable, dated search excerpts alongside the local model's answer. Ask for LinkedIn, Reddit or YouTube to scope a search to that domain. |
| Online neural voice | With research enabled, select this option for the Tamil male Valluvar voice or English male Prabhat voice. Reply text goes to the online speech service. If generation fails, playback falls back to eSpeak NG. |
| Edit feeds | Enter public HTTPS RSS or Atom feed URLs, one per line. Save and toggle Online research on. While the app is open and online research is enabled, feeds refresh immediately and every 30 minutes. |
| Offline | Disable Online research. New conversations and speech use local models, with relevant saved excerpts available for lookup. An already-started feed HTTP request may finish. |

## Data and limits

Conversation history stays in process memory and clears when the app closes. Search excerpts and subscribed feed entries stay in `%LOCALAPPDATA%\ArivAssistant\research.db`. Feed subscriptions and Whisper weights also live in that directory. Delete the database with the app closed to clear saved research. Microphone samples are processed locally. English and Tamil recognition quality depends on the microphone, background noise and the local model.

Web retrieval uses indexed public results and publisher-supplied feed excerpts. Private profiles, logged-in timelines, complete social histories and exhaustive platform collection are outside its coverage. Saved excerpts carry their retrieval date. Search availability depends on the upstream provider. The synthetic voices are original service voices. The film recording and actor's likeness are not bundled.

For electrical work, verify equipment-specific details and safety decisions against the manufacturer's documentation and qualified review. Gym coaching covers general training. Model answers can contain errors in either language.

## Troubleshooting and checks

- If the model is unavailable, open Ollama, run `ollama list` and verify `gemma3:4b` is installed. Rerun Setup.cmd if a download was interrupted.
- If the microphone is silent, enable Windows microphone access for desktop apps and choose your input device in Windows Sound settings. Speak close to the microphone.
- A neural voice needs internet. For entirely local playback use the default eSpeak voice. For text only, clear Speak replies.
- Run `py -m unittest discover -s desktop -p "test_*.py"` from the repository root for the standard-library regression checks. An end-to-end hardware check is to disconnect Wi-Fi after setup, say “Speak in English”, then ask a follow-up and listen for playback.

## Browser app

After the one-time Windows setup above, double-click **Start-Web.cmd**. The launcher opens JarvisX in your default browser and prints its local URL. Keep its console and Ollama running. Use Ctrl+C in the console to stop the server. The desktop window is optional.

Use **Microphone**, allow browser microphone access, then select **Finish recording** to send your question. Recording ends automatically after 30 seconds. Whisper transcribes on the PC. Replies appear in the conversation and play through the browser. Choose **Online research** for public search, and optionally **Online neural voice** to send reply text to the speech service. The local voice works offline. You can switch language by voice or text. Conversation history is per tab and clears on refresh. The browser reads the same local research cache as the desktop app.

The server runs on this PC's loopback address. No website account, hosting provider or public deployment is required. Opening the HTML directly or on GitHub Pages alone does not start the model backend.
