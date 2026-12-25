// Draws the list of downloads. Used by the website and the popup.
import { el, picture } from './dom.js';
import { isFinished, newestFirst } from './downloads.js';
import { formatSize, formatTime } from './format.js';

const section = document.getElementById('downloads');
const list = document.getElementById('downloadList');
const rows = new Map(); // id -> its elements, reused so progress bars move smoothly

function describe(item) {
    switch (item.status) {
        case 'queued': return 'Waiting for another download';
        case 'downloading':
            return [
                `${item.stage === 'audio' ? 'Audio' : 'Video'} ${Math.floor(item.progress)}%`,
                item.speed && `${formatSize(item.speed)}/s`,
                Number.isFinite(item.eta) && `${formatTime(item.eta)} left`
            ].filter(Boolean).join(' · ');
        case 'merging': return 'Joining video and audio';
        case 'converting': return 'Converting the audio';
        case 'done': return 'Saved to your downloads';
        case 'cancelled': return 'Cancelled';
        case 'error': return item.error;
        default: return 'Starting';
    }
}

function createRow(id, actions) {
    const button = (text, action) => {
        const element = el('button', { type: 'button', className: 'small-button' }, text);
        element.addEventListener('click', () => actions[action](id));
        return element;
    };
    const parts = {
        title: el('p', { className: 'download-title' }),
        source: el('p', { className: 'download-source' }),
        state: el('p', { className: 'download-state' }),
        bar: el('div', { className: 'bar' }),
        cancel: button('Cancel', 'cancel'),
        again: button('', 'again'),
        remove: button('Remove', 'remove')
    };
    parts.text = el('div', { className: 'download-text' }, parts.title, parts.source, parts.state);
    parts.buttons = el('div', { className: 'download-buttons' }, parts.cancel, parts.again, parts.remove);
    parts.row = el('li', { className: 'download' }, parts.text, parts.buttons, parts.bar);
    return parts;
}

function updateRow(parts, item) {
    if (!parts.title.textContent) {
        parts.title.textContent = parts.title.title = item.title;
        parts.source.textContent = `${item.choice.label} · ${item.video.site}`;
        parts.row.prepend(picture(item.video.picture, 'thumb'));
    }
    const finished = isFinished(item);
    parts.row.dataset.status = item.status;
    parts.state.textContent = describe(item);
    parts.bar.hidden = finished;
    const progress = { downloading: item.progress / 100, merging: 1, converting: 1 }[item.status] || 0;
    parts.bar.style.setProperty('--progress', progress);
    parts.cancel.hidden = finished;
    parts.again.hidden = parts.remove.hidden = !finished;
    parts.again.textContent = item.status === 'done' ? 'Save again' : 'Try again';
}

export function renderDownloads(items, actions) {
    const ids = new Set(items.map(item => item.id));
    for (const [id, parts] of rows) {
        if (ids.has(id)) continue;
        parts.row.remove();
        rows.delete(id);
    }
    newestFirst([...items]).forEach((item, index) => {
        if (!rows.has(item.id)) rows.set(item.id, createRow(item.id, actions));
        const parts = rows.get(item.id);
        updateRow(parts, item);
        // Moving a row restarts its animation and drops focus, so only move it when needed
        if (list.children[index] !== parts.row) list.insertBefore(parts.row, list.children[index] || null);
    });
    section.hidden = !items.length;
}

// Brings the newest download into view after it was started.
export function revealNewest() {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.firstElementChild?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
}

// A small copy of the banner that is light enough to remember.
export async function shrinkPicture(src) {
    try {
        const image = el('img', { src });
        await image.decode();
        const canvas = el('canvas', { width: 192, height: 108 });
        const scale = Math.max(192 / image.naturalWidth, 108 / image.naturalHeight);
        const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
        canvas.getContext('2d').drawImage(image, (192 - width) / 2, (108 - height) / 2, width, height);
        return canvas.toDataURL('image/jpeg', 0.8);
    } catch {
        return null;
    }
}
