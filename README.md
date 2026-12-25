<div align="center">

<img src="ui/extension/shared/logo.svg" alt="RawSnatch logo: a claw grabbing a play button" width="130" />

# RawSnatch

**Paste a link. Get the file.**

Saves public videos and audio from YouTube, Dailymotion, Vimeo and many other sites. It runs on your own computer, with no ads and no tracking.

[![Tests](https://github.com/aman0-007/ytdl/actions/workflows/tests.yml/badge.svg)](https://github.com/aman0-007/ytdl/actions/workflows/tests.yml)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22+-111?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Powered by yt-dlp](https://img.shields.io/badge/powered_by-yt--dlp-ff4757)](https://github.com/yt-dlp/yt-dlp)
[![Chrome and Firefox](https://img.shields.io/badge/extension-Chrome_%2B_Firefox-ffeb3b)](ui/extension)
[![License: MIT](https://img.shields.io/badge/license-MIT-5b667a)](LICENSE)

[**Get started**](#run-it) · [See the page](https://aman0-007.github.io/ytdl/) (a preview: downloading needs the engine on your computer)

</div>

![The RawSnatch website and browser extension](ui/website/share.jpg)

- **Every quality on offer:** from 144p to 4K, including Shorts, vertical videos and widescreen films.
- **Quick:** files are fetched in several pieces at once where the site allows it.
- **Audio too:** MP3, or M4A when you want it sooner.
- **Clear about problems:** private, live and protected videos are explained in plain words.

## See it in use

| On the website | In the extension |
|---|---|
| <img src=".github/assets/demo.gif" alt="Pasting a link, choosing 1080p and watching the progress bar" width="430" /> | <img src=".github/assets/extension.png" alt="The extension popup during a download" width="300" /> |
| Paste a link, pick a quality and watch it arrive. | Download the video you are watching. You can close the popup and it keeps going. |

## Run it

You need:

- [Node.js](https://nodejs.org) 22 or newer
- [FFmpeg](https://ffmpeg.org/download.html), available on your PATH
- Python 3.10 or newer, on macOS and Linux only

```bash
git clone https://github.com/aman0-007/ytdl.git
cd ytdl/backend
npm install
npm start
```

Then open **http://localhost:8080**. Installing also downloads yt-dlp and checks it against its published checksum.

### Add the extension

1. Keep the engine running.
2. In Chrome, open `chrome://extensions`, switch on **Developer mode**, choose **Load unpacked** and select `ui/extension`.
   In Firefox, open `about:debugging`, choose **This Firefox**, then **Load Temporary Add-on**, and select `ui/extension/manifest.json`.
3. Use the floating button on YouTube, Dailymotion and Vimeo, or the toolbar icon on any other site.

### Commands

Run these in `backend/`.

| Command | What it does |
|---|---|
| `npm start` | Starts the engine, for this computer only |
| `npm run start:lan` | Also lets phones and other devices on your network use it. Only do this on a network you trust |
| `npm run update-engine` | Updates yt-dlp. Do this first when a site stops working or gets slow |
| `npm test` | Checks the engine, without downloading anything |

### Settings

Set these as environment variables.

| Name | Default | What it changes |
|---|---|---|
| `PORT` | `8080` | The website's port. The extension always uses 8080 |
| `FRAGMENTS` | `4` | Pieces of a file fetched at once. Higher can be faster, but a site may limit you |
| `MAX_JOBS` | `3` | Downloads that run at the same time. The rest wait |

## What it can download

Public videos from [the sites yt-dlp supports](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md), such as
YouTube, Dailymotion, Vimeo, TikTok, Instagram, Facebook, X and SoundCloud. Some of them ask for a login even for public posts, and those links will fail.

It does **not** download from Netflix, Prime Video, Disney+ or other services that protect their videos with DRM, nor
members-only or private videos.

## How it works

1. The page or extension sends your link to the engine on your computer.
2. The engine asks yt-dlp what is available and remembers the answer for 30 minutes.
3. yt-dlp fetches the video and audio, and FFmpeg joins or converts them.
4. Your browser saves the file. The engine's copy is deleted 30 minutes after it was last used.

Other websites cannot use your engine: it answers only its own page and browser extensions.

## Where things are

```
index.html                 The website's page
ui/website/                Its script, layout and share picture
ui/extension/              The browser extension
  background.js            Runs scans and downloads, also while the popup is closed
  content.js               The floating button on video sites
  popup.html, .css, .js    The popup
  shared/                  Used by both the extension and the website: controls, engine client, colours, font, logo
backend/server.js          Starts and stops the engine
backend/src/
  app.js                   The web addresses it answers, and who may call them
  scan.js, qualities.js    Looks a link up and lists its qualities
  jobs.js                  Runs downloads and cleans up after them
  yt-dlp.js                Starts yt-dlp
  errors.js                Turns yt-dlp's errors into plain sentences
  config.js, limiter.js    Settings, and the queue
backend/scripts/           Installs and updates yt-dlp
backend/test/              Tests, with a stand-in for yt-dlp
```

## Contributing

Found a problem? [Open an issue](https://github.com/aman0-007/ytdl/issues/new/choose).
To change something yourself, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Fair use

RawSnatch is for personal use. Download only what you own, what is free to share, or what you have permission to save, and
respect each site's terms. You are responsible for how you use it.

## Licence

[MIT](LICENSE) © 2026 aman0-007. The Space Grotesk font is under the [SIL Open Font License](ui/extension/shared/fonts/LICENSE).
yt-dlp and FFmpeg are separate projects with their own licences.
