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
