import { createDownloads } from '../extension/shared/downloads.js';
import { renderDownloads, revealNewest, shrinkPicture } from '../extension/shared/download-list.js';
import { createEngine, explainError } from '../extension/shared/engine.js';
import { getChoice, showStatus, showVideo } from '../extension/shared/panel.js';
import { setUpDrop } from './drop.js';
import { notify, setUpNotifyButton } from './notify.js';
import { createStore } from './store.js';

const SCAN_DELAY_MS = 400;

const form = document.getElementById('snatchForm');
const urlInput = document.getElementById('videoUrl');
const offlineNotice = document.getElementById('offlineNotice');

const engine = createEngine('.');
const store = createStore(items => renderDownloads(items, actions));
const downloads = createDownloads({ engine, store, notify, saveFile });

let scanTimer;
let latestScan = 0;
let video = null; // The scanned video now on screen

function saveFile(url) {
    const link = Object.assign(document.createElement('a'), { href: url, download: '' });
    document.body.append(link);
    link.click();
    link.remove();
}

// --- The link ---
function scanLink() {
    const url = urlInput.value.trim();
    const scan = ++latestScan; // Lets us ignore answers for older links

    clearTimeout(scanTimer);
    video = null;
    showVideo(null);
    if (!/^https?:\/\/./i.test(url)) return showStatus('');

    showStatus('Scanning the link...', 'busy');
    scanTimer = setTimeout(async () => {
        try {
            const info = await engine.scan(url);
            if (scan !== latestScan) return;
            const banner = engine.thumbnailUrl(url);
            showVideo(info, banner);
            showStatus('');
            video = { url, title: info.title, site: info.site, picture: null };
            video.picture = await shrinkPicture(banner);
        } catch (err) {
            if (scan === latestScan) showStatus(explainError(err), 'bad');
        }
    }, SCAN_DELAY_MS);
}

urlInput.addEventListener('input', scanLink);

setUpDrop(url => {
    urlInput.value = url;
    scanLink();
});

// --- Downloads ---
async function attempt(action) {
    try {
        await action();
    } catch (err) {
        showStatus(explainError(err), 'bad');
    }
}

const actions = {
    cancel: id => attempt(() => downloads.cancel(id)),
    again: id => attempt(() => downloads.again(id)),
    remove: id => attempt(() => downloads.remove(id))
};

form.addEventListener('submit', event => {
    event.preventDefault();
    const url = urlInput.value.trim();
    if (!url) {
        showStatus('Paste a link first.', 'bad');
        urlInput.focus();
        return;
    }
    if (!URL.canParse(url)) return showStatus('Paste a full link, starting with https://', 'bad');
    // Before the scan is back, the link itself has to do as a title
    const chosen = video || { url, title: url, site: new URL(url).hostname, picture: null };
    attempt(async () => {
        await downloads.start(chosen, getChoice());
        revealNewest();
    });
});

setUpNotifyButton();
renderDownloads(store.list(), actions);

engine.isRunning().then(running => {
    // The hosted copy of this page has no engine behind it
    offlineNotice.hidden = running;
    if (running) downloads.resume();
});
