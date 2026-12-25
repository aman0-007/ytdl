// The format, quality, button and status controls. Used by the website and the popup.

const qualityGroup = document.getElementById('qualityGroup');
const qualities = document.getElementById('qualities');
const snatchButton = document.getElementById('snatchButton');
const statusBox = document.getElementById('status');
const formats = document.querySelectorAll('input[name="format"]');

const picked = name => document.querySelector(`input[name="${name}"]:checked`)?.value;

export function getChoice() {
    return { format: picked('format'), quality: picked('quality') || '720' };
}

export function setQualities(list) {
    // Start on 720p, or the best one below it
    const usual = list.filter(q => q.label !== '4K' && parseInt(q.label, 10) <= 720).at(-1) || list[0];
    const buttons = list.map(q => qualityButton(q.value, q.label, q === usual));
    if (list.length) buttons.push(qualityButton('max', 'MAX', false));
    qualities.replaceChildren(...buttons);
    updateQualityGroup();
}

function qualityButton(value, text, checked) {
    const label = document.createElement('label');
    label.className = 'choice';
    const input = Object.assign(document.createElement('input'), {
        type: 'radio', name: 'quality', value, checked
    });
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    return label;
}

function updateQualityGroup() {
    qualityGroup.hidden = picked('format') !== 'video' || !qualities.children.length;
}

formats.forEach(input => input.addEventListener('change', updateQualityGroup));

export function setBusy(busy, text = busy ? 'WORKING...' : 'SNATCH IT') {
    snatchButton.disabled = busy;
    snatchButton.textContent = text;
}

// tone: busy, good or bad. progress: 0 to 1, or nothing for a plain message.
export function showStatus(message, tone, progress = 1) {
    statusBox.firstElementChild.textContent = message;
    statusBox.dataset.tone = tone;
    statusBox.style.setProperty('--progress', progress);
    statusBox.hidden = false;
}

export function hideStatus() {
    statusBox.hidden = true;
}

export function showJob(job) {
    switch (job.status) {
        case 'queued': return showStatus('Waiting for another download...', 'busy');
        case 'downloading':
            return showStatus(`Pulling ${job.stage}: ${Math.floor(job.progress)}%`, 'busy', job.progress / 100);
        case 'merging': return showStatus('Stitching the file together...', 'busy');
        case 'converting': return showStatus('Converting the audio...', 'busy');
        case 'done': return showStatus('Done! Check your downloads.', 'good');
        case 'error': return showStatus(job.error, 'bad');
        default: return showStatus('Warming up...', 'busy');
    }
}
