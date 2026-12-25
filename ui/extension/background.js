// Runs scans and downloads for the popup, in Chrome and Firefox.
import { createEngine, explainError, FINISHED } from './shared/engine.js';

const engine = createEngine('http://127.0.0.1:8080');
const watching = new Set();

// Each page's download lives in session storage under its link. Writing to it
// updates an open popup, and keeps this worker awake while a download runs.
const saveJob = (url, job) => chrome.storage.session.set({ [url]: job });
const loadJob = async url => (await chrome.storage.session.get(url))[url];

async function watch(url, id) {
    if (watching.has(id)) return;
    watching.add(id);
    try {
        const job = await engine.watch(id, async update => {
            // "done" is saved below, once the browser has accepted the file
            if (update.status !== 'done') await saveJob(url, { ...update, id });
        });
        if (job.status === 'done') {
            await chrome.downloads.download({ url: engine.fileUrl(id) });
            await saveJob(url, { ...job, id });
        }
    } catch (err) {
        await saveJob(url, { status: 'error', error: explainError(err), id });
    } finally {
        watching.delete(id);
    }
}

const actions = {
    SCAN: ({ url }) => engine.scan(url),

    async START({ url, format, quality }) {
        const id = await engine.start({ url, format, quality });
        await saveJob(url, { status: 'queued', id });
        watch(url, id);
        return {};
    },

    // Returns the download still running for this page, if there is one.
    async RESUME({ url }) {
        const job = await loadJob(url);
        if (!job || FINISHED.includes(job.status)) return {};
        watch(url, job.id);
        return { job };
    }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const action = Object.hasOwn(actions, message.action) && actions[message.action];
    if (!action) return;
    action(message).then(sendResponse, err => sendResponse({ error: explainError(err) }));
    return true;
});
