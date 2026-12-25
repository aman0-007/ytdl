// Runs scans and downloads for the popup, in Chrome and Firefox.
import { createDownloads } from './shared/downloads.js';
import { createEngine, explainError } from './shared/engine.js';
import { store } from './store.js';

const engine = createEngine('http://127.0.0.1:8080');

const downloads = createDownloads({
    engine,
    store,
    saveFile: url => chrome.downloads.download({ url }),
    notify: (title, message) => chrome.notifications.create({
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title,
        message
    })
});

// Sent as text, because the popup may sit inside a website that cannot load it.
async function loadBanner(url) {
    const response = await fetch(engine.thumbnailUrl(url));
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `data:${response.headers.get('content-type')};base64,${btoa(binary)}`;
}

const actions = {
    async SCAN({ url }) {
        const video = await engine.scan(url);
        return { video, banner: await loadBanner(url).catch(() => null) };
    },
    START: ({ video, choice }) => downloads.start(video, choice),
    CANCEL: ({ id }) => downloads.cancel(id),
    AGAIN: ({ id }) => downloads.again(id),
    REMOVE: ({ id }) => downloads.remove(id),
    RESUME: () => downloads.resume()
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const action = Object.hasOwn(actions, message.action) && actions[message.action];
    if (!action) return;
    action(message).then(
        result => sendResponse({ result }),
        err => sendResponse({ error: explainError(err) })
    );
    return true;
});
