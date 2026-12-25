// Turns numbers into text people read easily.

export function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '';
    const total = Math.round(seconds);
    const pad = n => String(n).padStart(2, '0');
    const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatSize(bytes) {
    if (!bytes) return '';
    const mb = bytes / 1e6;
    if (mb >= 1000) return `${(mb / 1000).toFixed(1)} GB`;
    if (mb >= 10) return `${Math.round(mb)} MB`;
    return mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
}
