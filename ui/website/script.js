import { createEngine, explainError } from '../extension/shared/engine.js';
import { getChoice, hideStatus, setBusy, setQualities, showJob, showStatus } from '../extension/shared/panel.js';

const SCAN_DELAY_MS = 400;

const form = document.getElementById('snatchForm');
const urlInput = document.getElementById('videoUrl');
const offlineNotice = document.getElementById('offlineNotice');
const engine = createEngine('.');

let scanTimer;
let latestScan = 0;
let downloading = false;

// The hosted copy of this page has no engine behind it.
engine.isRunning().then(running => { offlineNotice.hidden = running; });

urlInput.addEventListener('input', () => {
    const url = urlInput.value.trim();
    const scan = ++latestScan; // Lets us ignore answers for older links

    clearTimeout(scanTimer);
    setQualities([]);
    if (!/^https?:\/\/./i.test(url)) {
        if (!downloading) hideStatus();
        return;
    }

    // A download in progress keeps the status box
    const report = (...args) => { if (scan === latestScan && !downloading) showStatus(...args); };
    report('Scanning the link...', 'busy');
    scanTimer = setTimeout(async () => {
        try {
            const { title, qualities } = await engine.scan(url);
            if (scan === latestScan) setQualities(qualities);
            report(title, 'good');
        } catch (err) {
            report(explainError(err), 'bad');
        }
    }, SCAN_DELAY_MS);
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (downloading) return;
    const url = urlInput.value.trim();
    if (!url) {
        showStatus('Paste a link first.', 'bad');
        urlInput.focus();
        return;
    }

    downloading = true;
    setBusy(true);
    showJob({ status: 'starting' });
    try {
        const jobId = await engine.start({ url, ...getChoice() });
        const job = await engine.watch(jobId, showJob);
        if (job.status === 'done') window.location.href = engine.fileUrl(jobId);
    } catch (err) {
        showStatus(explainError(err), 'bad');
    } finally {
        downloading = false;
        setBusy(false);
    }
});
