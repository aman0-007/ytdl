import { renderDownloads, revealNewest, shrinkPicture } from './shared/download-list.js';
import { getChoice, showStatus, showVideo } from './shared/panel.js';
import { onStoreChange, store } from './store.js';

const site = document.getElementById('site');
const snatchButton = document.getElementById('snatchButton');

// The floating button passes the page's link in; the toolbar icon does not.
async function getPageUrl() {
    const passedIn = new URLSearchParams(location.search).get('url');
    if (passedIn) return passedIn;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.url || '';
}

// background.js does the work, so downloads continue after this popup closes.
async function ask(action, details) {
    const { result, error } = await chrome.runtime.sendMessage({ action, ...details });
    if (error) throw new Error(error);
    return result;
}

async function attempt(action, details) {
    try {
        return await ask(action, details);
    } catch (err) {
        showStatus(err.message, 'bad');
    }
}

const actions = {
    cancel: id => attempt('CANCEL', { id }),
    again: id => attempt('AGAIN', { id }),
    remove: id => attempt('REMOVE', { id })
};

async function showPage(url) {
    if (!/^https?:\/\//.test(url)) {
        site.textContent = 'No video page';
        showStatus('Open a video first.', 'bad');
        return;
    }
    site.textContent = new URL(url).hostname.replace(/^www\./, '');
    showStatus('Scanning the video...', 'busy');

    const scan = await attempt('SCAN', { url });
    if (!scan) {
        snatchButton.textContent = 'NOT AVAILABLE';
        return;
    }
    showVideo(scan.video, scan.banner);
    showStatus('');
    snatchButton.textContent = 'SNATCH IT';
    snatchButton.disabled = false;

    const video = {
        url,
        title: scan.video.title,
        site: scan.video.site,
        picture: scan.banner && await shrinkPicture(scan.banner)
    };
    snatchButton.addEventListener('click', async () => {
        await attempt('START', { video, choice: getChoice() });
        renderDownloads(await store.list(), actions);
        revealNewest();
    });
}

onStoreChange(items => renderDownloads(items, actions));
store.list().then(items => renderDownloads(items, actions));
ask('RESUME').catch(() => {});
getPageUrl().then(showPage);

// Tells content.js how tall the popup is, so its frame can fit
new ResizeObserver(() => {
    window.parent.postMessage({ action: 'RESIZE_FRAME', height: document.body.offsetHeight }, '*');
}).observe(document.body);
