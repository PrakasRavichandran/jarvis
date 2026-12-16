# Voice engine update

Silero v5 local speech detection (vad-web 0.0.29 and ONNX 1.22.0), one microphone stream, WAV speech segments, Puter transcription and automatic rearming after each answer. First connect AI with Puter. GitHub OAuth allows only the configured owner numeric ID; other accounts remain guests. Production OAuth variables are JARVISX_OAUTH_ID, JARVISX_OAUTH_SECRET and JARVISX_SESSION_SECRET. Voice is foreground-only. Model assets load from jsDelivr. Browser compatibility and service configuration require live verification.

# JarvisX — voice-first Mark II

Open the console to request microphone permission. After saying “Hello Jarvis”, subsequent turns are hands-free while the page is visible. The microphone stops in the background or if disabled in Workspace. Some browsers require one interaction to unlock sound playback. If the first wake phrase is not heard, allow microphone access and use the console in Chrome or Edge. Puter sign-in may be required for AI replies and multilingual audio transcription.

The separate /workspace.html page contains account, conversation history, reminders, voice settings and owner device controls. Language and assistant role are inferred each turn. The authenticated owner has automatic encrypted GitHub backups enabled by default when storage is configured; other signed-in users may opt in, and all users may disable sync in Workspace. No private chats are stored in the public source repository. The browser remains the fallback when cloud sync is unavailable. Reminders run while JarvisX is open, not when the site is closed.

Voice recording uses a bounded adaptive turn detector and browser recognition fallback. The app is turn-based, not a full-duplex background assistant.

## Previous setup documentation

# JarvisX — Mark II voice console

The hosted app is in `hosted/`. Start a voice session explicitly to grant mic access. The browser automatically resumes listening after replies while the tab remains visible. Text chat remains usable without the microphone. The voice state HUD uses the same original layered vector artwork as the portfolio. Real microphone volume drives input motion when recording; blob-backed neural voice output uses Web Audio amplitude when available; remote audio and browser speech use playback-clock or speech-event animation.

Use the existing Puter account for AI (including optional neural TTS); usage is subject to Puter limits. The browser voice fallback prefers available female-sounding voices, which depend on OS/browser. Tamil/English/Tanglish use natural mixed-language prompting. Health mode provides information, not medical diagnosis.

GitHub sign-in is a separate account identity. Guests store chats locally. Signed-in users can opt in to encrypted backups in a separate private repository; the owner/admin ID is checked on the server. The account API never accepts an arbitrary account ID from the browser. The project does not publish chat contents in the public code repository. No background microphone listening is enabled when hidden.

Device actions: say "play [song] on YouTube" to open a confirmed search; direct YouTube video URLs can open the video. Owner-only "call [name]" opens the contact picker when supported or a manually entered number, then asks for confirmation to open the OS dialer. No background calling, arbitrary shell commands, remote desktop control or contact syncing is provided. Full system automation requires a separately installed authenticated, permission-scoped companion, not GitHub OAuth alone. Existing Windows local assistant remains in `desktop/`.

## Existing deployment and setup instructions

# JarvisX

The hosted app lives in `hosted/` and the local Windows edition in `desktop/`. The root Vercel configuration publishes `hosted/` for the existing JarvisX production site on `main`. In the hosted app, enable microphone access, then say “Hey Jarvis”, “Hello Jarvis” or “Hi Jarvis”. Cloud answers use Puter. The browser can suspend voice input when the tab is inactive.

**Browser app:** Run `desktop/Setup.cmd` once, then open `desktop/Start-Web.cmd` for Tamil and English voice or text chat in your browser. [Browser setup](desktop/README.md#browser-app)

For Windows setup, offline Tamil and English voice chat, and public web research, open the [desktop assistant](desktop/README.md).

## Personal history and reminders

Chats and reminders persist in the current browser. Reminders display and can be spoken while this site is open and active. Voice input starts by requesting the browser's microphone permission. After the wake phrase, each pause completes a turn and JarvisX automatically listens again. Browser speech recognition handles wake-up, then Puter transcribes multilingual audio once signed in.

### GitHub accounts and private chat history

Register a GitHub OAuth App with homepage `https://jarvisx.vercel.app` and callback `https://jarvisx.vercel.app/api/account?action=callback`. Set `JARVISX_OAUTH_ID`, `JARVISX_OAUTH_SECRET` and a random `JARVISX_SESSION_SECRET` of at least 32 characters in Vercel's production environment. GitHub account ID 85834102 is the owner/admin. Every other authenticated account has the User role and can read and write only its own data through the site.

Create a separate initialized **private** GitHub repository and a fine-grained token scoped to that repo with Contents read/write. Set `JARVISX_GITHUB_REPO`, `JARVISX_GITHUB_TOKEN` and an independent random `JARVISX_HISTORY_KEY` of at least 32 characters. Keep the history key available to decrypt existing history and redeploy after setting the environment variables. Signed-in visitors can opt in from **History**. JarvisX stores encrypted history per GitHub account. Guest history stays in the browser. Existing browser-only chats remain accessible in guest mode. Previous passphrase backups, if any, remain in the original repository file.

# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.\
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).
