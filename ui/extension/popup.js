// popup.js
const downloadBtn = document.getElementById('downloadBtn');
const urlDisplay = document.getElementById('urlDisplay');
const statusArea = document.getElementById('statusArea');
const qualityGroup = document.getElementById('qualityGroup');
const dynamicQualityGrid = document.getElementById('dynamicQualityGrid');
const formatRadios = document.querySelectorAll('input[name="format"]');

const BACKEND_URL = 'http://127.0.0.1:8080';
const YELLOW = ['#ffeb3b', '#111'];
const GREEN = ['#00e676', '#111'];
const RED = ['#ff4757', '#fff'];
const MAX_FAILED_CHECKS = 10;

let activeVideoUrl = '';
let downloading = false;

class EngineError extends Error {}

// 1. SMART URL DETECTION (Handles both Toolbar click AND Floating Button click)
const injectedUrl = new URLSearchParams(window.location.search).get('url');

if (injectedUrl) {
    // A: The user clicked the floating button on the webpage
    initRawSnatch(injectedUrl);
} else {
    // B: The user clicked the puzzle piece icon in the browser toolbar
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        initRawSnatch((tabs[0] && tabs[0].url) || '');
    });
}

function initRawSnatch(currentUrl) {
    if (/^https?:\/\//.test(currentUrl)) {
        activeVideoUrl = currentUrl;
        urlDisplay.innerText = new URL(currentUrl).hostname.replace(/^www\./, '').toUpperCase();
        urlDisplay.style.color = '#00e676';
        scanVideo();
    } else {
        urlDisplay.innerText = 'NO VIDEO PAGE';
        urlDisplay.style.color = '#ff4757';
        showStatus('PLEASE OPEN A VIDEO FIRST.', RED);
    }
}

// 2. Talk to the engine through background.js
function sendMessage(message) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(message, response => {
            if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
            if (response && response.success) return resolve(response);
            const error = (response && response.error) || 'Unknown error';
            reject(response && response.fromEngine ? new EngineError(error) : new Error(error));
        });
    });
}

async function api(path, body) {
    const options = body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    };
    const { data } = await sendMessage({ action: 'PROXY_FETCH', url: BACKEND_URL + path, options });
    return data;
}

async function scanVideo() {
    showStatus('SCANNING VIDEO...', YELLOW);
    try {
        const data = await api('/info', { url: activeVideoUrl });
        renderQualities(data.qualities);
        setDownloading(false);
        showStatus(`READY: ${shorten(data.title, 25)}`, GREEN);
    } catch (err) {
        showStatus(err instanceof EngineError ? err.message : 'IS BACKEND RUNNING? COULD NOT CONNECT.', RED);
    }
}

function renderQualities(qualities) {
    dynamicQualityGrid.replaceChildren();
    if (qualities.length) {
        // Start on 720p, or the best one below it
        const upTo720 = qualities.filter(q => parseInt(q.label, 10) >= 144 && parseInt(q.label, 10) <= 720);
        const preferred = upTo720.length ? upTo720[upTo720.length - 1] : qualities[0];
        qualities.forEach(q => addQuality(q.value, q.label, q === preferred));
        addQuality('max', 'MAX', false);
    }
    updateQualityVisibility();
}

function addQuality(value, text, checked) {
    const label = document.createElement('label');
    label.className = 'radio-btn';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'quality';
    input.value = value;
    input.checked = checked;
    const span = document.createElement('span');
    span.className = 'custom-radio';
    span.textContent = text;
    label.append(input, span);
    dynamicQualityGrid.append(label);
}

function selectedFormat() {
    return document.querySelector('input[name="format"]:checked').value;
}

function updateQualityVisibility() {
    const show = selectedFormat() === 'video' && dynamicQualityGrid.children.length > 0;
    qualityGroup.classList.toggle('hidden', !show);
}

formatRadios.forEach(radio => radio.addEventListener('change', updateQualityVisibility));

// 3. Downloading
downloadBtn.addEventListener('click', async () => {
    if (!activeVideoUrl || downloading) return;

    const qualityEl = document.querySelector('input[name="quality"]:checked');
    setDownloading(true);
    showStatus('WARMING UP ENGINE...', YELLOW);

    try {
        const { jobId } = await api('/start-snatch', {
            url: activeVideoUrl,
            format: selectedFormat(),
            quality: qualityEl ? qualityEl.value : '720'
        });
        await waitForJob(jobId);
        await sendMessage({ action: 'TRIGGER_DOWNLOAD', url: `${BACKEND_URL}/download?jobId=${jobId}` });
        showStatus('DOWNLOADING TO BROWSER...', GREEN);
    } catch (err) {
        showStatus(err instanceof EngineError ? err.message : 'LOST CONNECTION TO ENGINE.', RED);
    } finally {
        setDownloading(false);
    }
});

async function waitForJob(jobId) {
    let failedChecks = 0;
    while (true) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        let job;
        try {
            job = await api(`/status?jobId=${jobId}`);
            failedChecks = 0;
        } catch (err) {
            if (err instanceof EngineError || ++failedChecks >= MAX_FAILED_CHECKS) throw err;
            continue;
        }
        if (job.status === 'done') return;
        if (job.status === 'error') throw new EngineError(job.error);
        showStatus(describe(job), YELLOW);
    }
}

function describe(job) {
    switch (job.status) {
        case 'queued': return 'WAITING FOR ANOTHER DOWNLOAD...';
        case 'downloading': return `PULLING ${job.stage.toUpperCase()}: ${job.progress}%`;
        case 'merging': return "STITCHING FILE... DON'T CLOSE";
        case 'converting': return "CONVERTING... DON'T CLOSE";
        default: return 'WARMING UP ENGINE...';
    }
}

function setDownloading(value) {
    downloading = value;
    downloadBtn.disabled = value;
    downloadBtn.innerText = value ? 'WORKING...' : 'SNATCH IT';
}

function shorten(text, length) {
    return text.length > length ? `${text.substring(0, length)}...` : text;
}

function showStatus(message, [bgColor, textColor]) {
    statusArea.textContent = message;
    statusArea.style.backgroundColor = bgColor;
    statusArea.style.color = textColor;
    statusArea.classList.remove('hidden');
}

// --- NEW: DYNAMIC HEIGHT SENDER ---
const resizeObserver = new ResizeObserver(() => {
    // We add 30px to account for the padding inside the popup
    const newHeight = document.body.offsetHeight + 30;
    
    // Send the height command up to the parent window (YouTube)
    window.parent.postMessage({ 
        action: 'RESIZE_FRAME', 
        height: newHeight 
    }, '*');
});

// Start watching the body for size changes
resizeObserver.observe(document.body);
