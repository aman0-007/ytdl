# ⚡ RAW DOWNLOADER & SNATCHER

**NO BLOAT. NO ADS. JUST THE FILE.**

RAW DOWNLOADER is a high-contrast, Neo-Brutalist utility suite designed to snatch media from the web without pop-ups, trackers, or nonsense. Powered by a private Node.js engine, it bypasses public data center bans to process true high-quality audio and video streams.

---

## 🎨 THE VIBE
Built with strict **Neo-Brutalism** design principles:
* **High Contrast:** Harsh yellows, aggressive reds, and raw canvas backdrops.
* **Thick Outlines:** 4px solid structural black borders on all interactive elements.
* **Hard Shadows:** Zero blur offsets for an intentional, raw digital weight.
* **Typography:** Chunky, geometric alignment using 'Space Grotesk'.

---

## 🚀 THE ECOSYSTEM

### 1. Website UI
The main browser-based downloader interface lives in [ui/website](ui/website). It provides the full standalone web experience.

### 2. Extension UI
The browser extension UI lives in [ui/extension](ui/extension). This includes the popup interface, the floating download button, and the extension manifest.

### 3. Backend
The backend server lives in [backend](backend) and handles download jobs, info requests, and file delivery.

### Project Structure
- [ui/website](ui/website) — standalone website UI
- [ui/extension](ui/extension) — Chrome/Firefox extension UI and content script
- [backend](backend) — server-side logic and Node.js runtime

---

## 🛠️ CORE CAPABILITIES
* **Dynamic Quality Scanning:** Instantly polls links to detect absolute resolution availability, indexing custom options from ultra-low (144p/240p) up to maximum pristine display outputs (1080p/4K).
* **Live Ticketing Progress Indicator:** A real-time asynchronous polling system that pulls precise processing metrics directly from the server stdout, tracking exact percentages and engine state (Downloading, Merging, or Converting).
* **True MP3 & Stitched 4K Video:** Backed by an atomic server-side pipeline using FFmpeg to execute physical file extraction and stitching, avoiding browser lockups or corrupt `.webm` fallbacks.

---

## ⚙️ TECH STACK
* **Frontend Ecosystem:** Vanilla HTML5, CSS3 Custom Variables (Max-Height Transitions), and Javascript Engine (ResizeObservers, Cross-window Messaging).
* **Private Backend Platform:** Node.js, Express Router, `yt-dlp`, and native FFmpeg integration.

---

## 🌍 SUPPORTED SITES
Anything [yt-dlp supports](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md), including YouTube, Dailymotion, Vimeo, TikTok, Instagram, Facebook, X and SoundCloud. Private and login-only videos will not work.

**Not supported:** Amazon Prime Video, Netflix, Disney+, Hulu and other services that protect their videos with DRM. Use the download button in their official apps.

In the extension, the floating button appears on YouTube, Dailymotion and Vimeo. On any other site, click the toolbar icon while the video page is open.

---

## ⚡ FIRING UP THE ENGINE (LOCAL SETUP)

### Prerequisites
1. **Node.js 22 or newer.**
2. **FFmpeg**, added to your system PATH (needed for merging video and converting audio).
3. **Python 3.10 or newer** on macOS and Linux (needed by yt-dlp). Windows does not need it.

### Installation Steps
```bash
git clone https://github.com/aman0-007/ytdl.git
cd ytdl/backend
npm install
npm start
```

*You should see `🔥 RAW ENGINE online on port 8080` in your terminal.*

### Connecting the Frontend
* **Web App:** Open `http://localhost:8080`. Opening `index.html` as a file does not work.
* **Extension:** Go to `chrome://extensions/` (or `about:debugging` in Firefox), turn on **Developer Mode**, click **Load Unpacked**, and select the `ui/extension` folder.

### Using it from your phone
By default only your own computer can connect. To open it to every device on your network, run `npm run start:lan`, then visit `http://<your computer's IP>:8080`. Only do this on a network you trust.

### Keeping it fast
* Run `npm run update-engine` every few weeks. Sites change often, and an old yt-dlp gets slow or stops working.
* Pick **M4A** for audio. It usually skips the MP3 conversion.
* Each file is fetched in 4 parallel pieces where the site allows it. Set the `FRAGMENTS` environment variable to change that (8 can be faster, but sites may limit you). `MAX_JOBS` sets how many downloads run at once (default 3).

### Tests
```bash
npm test
```

---

## ⚖️ DISCLAIMER
This software suite is engineered strictly for **educational and personal archival purposes**. The authors assume zero liability for misuse, copyright infringement, or operations executed in direct violation of external platform Terms of Service. Stream and archive responsibly.

---
**STAY RAW.** ✌️