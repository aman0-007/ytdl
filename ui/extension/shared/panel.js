// The preview, format, quality and subtitle controls. Used by the website and the popup.
import { el, picture } from './dom.js';
import { formatSize, formatTime } from './format.js';

const preview = document.getElementById('preview');
const qualityGroup = document.getElementById('qualityGroup');
const qualities = document.getElementById('qualities');
const subtitleGroup = document.getElementById('subtitleGroup');
const subtitles = document.getElementById('subtitles');
const statusBox = document.getElementById('status');
const formats = document.querySelectorAll('input[name="format"]');

const picked = name => document.querySelector(`input[name="${name}"]:checked`);

export function getChoice() {
    const format = picked('format').value;
    if (format !== 'video') return { format, label: format.toUpperCase() };
    const quality = picked('quality');
    return {
        format,
        quality: quality?.value || '720',
        subtitles: subtitles.value,
        label: quality?.dataset.label || '720p'
    };
}

// Shows a scanned video and what it offers, or clears everything when there is none.
export function showVideo(video, banner) {
    preview.hidden = !video;
    preview.replaceChildren(...(video ? previewParts(video, banner) : []));
    showQualities(video?.qualities || []);
    showSubtitles(video?.subtitles || []);
    updateGroups();
}

function previewParts({ title, channel, site, duration }, banner) {
    const box = picture(banner, 'banner');
    if (duration) box.append(el('span', { className: 'duration' }, formatTime(duration)));
    return [
        box,
        el('h2', { className: 'preview-title', title }, title),
        el('p', { className: 'preview-source' }, [channel, site].filter(Boolean).join(' · '))
    ];
}

function showQualities(list) {
    // Start on 720p, or the best one below it
    const usual = list.filter(q => q.label !== '4K' && parseInt(q.label, 10) <= 720).at(-1) || list[0];
    const buttons = list.map(q => qualityButton(q, q === usual));
    if (list.length) buttons.push(qualityButton({ value: 'max', label: 'MAX' }, false));
    qualities.replaceChildren(...buttons);
    qualities.classList.toggle('with-sizes', list.some(q => q.size));
}

function qualityButton({ value, label, size }, checked) {
    const input = el('input', { type: 'radio', name: 'quality', value, checked });
    input.dataset.label = label;
    const hint = value === 'max' ? 'best there is' : formatSize(size);
    return el('label', { className: 'choice' }, input, el('span', {}, label, el('small', {}, hint)));
}

function showSubtitles(list) {
    const isAuto = item => item.value.startsWith('auto:');
    const group = (label, items) =>
        items.length ? [el('optgroup', { label }, ...items.map(i => new Option(i.label, i.value)))] : [];
    subtitles.replaceChildren(
        new Option('No subtitles', ''),
        ...group('Subtitles', list.filter(item => !isAuto(item))),
        ...group('Automatic', list.filter(isAuto))
    );
}

function updateGroups() {
    const isVideo = picked('format').value === 'video';
    qualityGroup.hidden = !isVideo || !qualities.children.length;
    subtitleGroup.hidden = !isVideo || subtitles.length < 2;
}

formats.forEach(input => input.addEventListener('change', updateGroups));

// tone: busy or bad. Without a message, the box goes away.
export function showStatus(message, tone) {
    statusBox.hidden = !message;
    statusBox.textContent = message || '';
    statusBox.dataset.tone = tone;
}
