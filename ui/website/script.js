const downloadBtn = document.getElementById('downloadBtn');
const videoUrlInput = document.getElementById('videoUrl');
const statusArea = document.getElementById('statusArea');
const qualityGroup = document.getElementById('qualityGroup');
const dynamicQualityGrid = document.getElementById('dynamicQualityGrid');
const formatRadios = document.querySelectorAll('input[name="format"]');

const YELLOW = ['#ffeb3b', '#111'];
const GREEN = ['#00e676', '#111'];
const RED = ['#ff4757', '#fff'];
const MAX_FAILED_CHECKS = 10;

class EngineError extends Error {}

// Rejects with EngineError when the server answered with a reason.
async function api(path, body) {
    const response = await fetch(path, body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new EngineError(data.error || 'Server error');
    return data;
}

// --- LINK SCANNING ---
let fetchTimeout;
let scanId = 0;

videoUrlInput.addEventListener('input', () => {
    const url = videoUrlInput.value.trim();
    const thisScan = ++scanId; // Lets us ignore answers for older links

    clearTimeout(fetchTimeout);
    dynamicQualityGrid.replaceChildren();
    updateQualityVisibility();

    if (!/^https?:\/\//i.test(url)) return;

    showStatus('SCANNING LINK FOR QUALITIES...', YELLOW);
    fetchTimeout = setTimeout(async () => {
        try {
            const data = await api('/info', { url });
            if (thisScan !== scanId) return;
            renderQualities(data.qualities);
            if (!downloading) showStatus(`FOUND: ${shorten(data.title, 30)}`, GREEN);
        } catch (err) {
            if (thisScan !== scanId || downloading) return;
            showStatus(err instanceof EngineError ? err.message : 'COULD NOT REACH ENGINE.', RED);
        }
    }, 500);
});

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

// --- DOWNLOADING ---
let downloading = false;

downloadBtn.addEventListener('click', async () => {
    if (downloading) return;
    const url = videoUrlInput.value.trim();
    if (!url) {
        showStatus('BRUH. PASTE A LINK FIRST.', RED);
        return;
    }

    const qualityEl = document.querySelector('input[name="quality"]:checked');
    setDownloading(true);
    showStatus('WARMING UP ENGINE...', YELLOW);

    try {
        const { jobId } = await api('/start-snatch', {
            url,
            format: selectedFormat(),
            quality: qualityEl ? qualityEl.value : '720'
        });
        await waitForJob(jobId);
        window.location.href = `/download?jobId=${jobId}`;
        showStatus('DONE! CHECK YOUR DOWNLOADS.', GREEN);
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
        case 'merging': return 'STITCHING FILE TOGETHER... (Almost done)';
        case 'converting': return 'CONVERTING AUDIO... (Almost done)';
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
