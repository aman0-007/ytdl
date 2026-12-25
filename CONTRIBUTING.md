# Contributing

Fixes and ideas are welcome.

1. Fork the repository and create a branch.
2. In `backend/`, run `npm install`, then `npm start`.
3. Make your change. For the extension, press reload on `chrome://extensions` to see it.
4. Run `npm test`, and add a test if you changed how the engine behaves.
5. Open a pull request that says what changed and why.

A few things to keep in mind:

- **No build step.** The website and the extension are plain HTML, CSS and JavaScript.
- **Shared parts live once.** Anything both the website and the popup need goes in `ui/extension/shared/`,
  because an extension can only load files from its own folder.
- **Never trust a link.** Only http(s) links reach yt-dlp, always after `--`, so a link can never become an option.
- **No DRM or paywall bypasses.** Such changes will not be merged.
