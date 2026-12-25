import { FINISHED } from './shared/engine.js';
import { getChoice, setBusy, setQualities, showJob, showStatus } from './shared/panel.js';

const site = document.getElementById('site');

// The floating button passes the page's link in; the toolbar icon does not.
async function getPageUrl() {
    const passedIn = new URLSearchParams(location.search).get('url');
    if (passedIn) return passedIn;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.url || '';
}

// background.js does the work, so downloads continue after this popup closes.
async function ask(action, details) {
    const reply = await chrome.runtime.sendMessage({ action, ...details });
    if (reply.error) throw new Error(reply.error);
    return reply;
}

function showDownload(job) {
    showJob(job);
    setBusy(!FINISHED.includes(job.status));
}

async function start(url) {
    if (!/^https?:\/\//.test(url)) {
        site.textContent = 'No video page';
        showStatus('Open a video first.', 'bad');
        return;
    }
    site.textContent = new URL(url).hostname.replace(/^www\./, '');

    let job;
    chrome.storage.session.onChanged.addListener(changes => {
        if (!changes[url]) return;
        job = changes[url].newValue;
        if (job) showDownload(job);
    });

    document.getElementById('snatchButton').addEventListener('click', async () => {
        showDownload({ status: 'starting' });
        try {
            await ask('START', { url, ...getChoice() });
        } catch (err) {
            showDownload({ status: 'error', error: err.message });
        }
    });

    ({ job } = await ask('RESUME', { url }));
    if (job) showDownload(job);
    else showStatus('Scanning the video...', 'busy');

    try {
        const { title, qualities } = await ask('SCAN', { url });
        setQualities(qualities);
        if (!job) {
            showStatus(title, 'good');
            setBusy(false);
        }
    } catch (err) {
        if (job) return;
        showStatus(err.message, 'bad');
        setBusy(true, 'NOT AVAILABLE');
    }
}

getPageUrl().then(start);

// Tells content.js how tall the popup is, so its frame can fit
new ResizeObserver(() => {
    window.parent.postMessage({ action: 'RESIZE_FRAME', height: document.body.offsetHeight }, '*');
}).observe(document.body);
