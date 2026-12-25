// background.js - Works in Chrome and Firefox

const BACKEND_URL = 'http://127.0.0.1:8080/';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (typeof message.url !== 'string' || !message.url.startsWith(BACKEND_URL)) return;

    // 1. Handle Network Requests
    if (message.action === 'PROXY_FETCH') {
        fetch(message.url, message.options)
            .then(async response => {
                const data = await response.json();
                if (response.ok) {
                    sendResponse({ success: true, data });
                } else {
                    // The engine answered, so pass on its explanation
                    sendResponse({ success: false, fromEngine: true, error: data.error });
                }
            })
            .catch(error => sendResponse({ success: false, error: error.message }));

        return true;
    }

    // 2. Handle Secure Downloads
    if (message.action === 'TRIGGER_DOWNLOAD') {
        chrome.downloads.download({ url: message.url }, (downloadId) => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: chrome.runtime.lastError.message });
            } else {
                sendResponse({ success: true, id: downloadId });
            }
        });

        return true;
    }
});
