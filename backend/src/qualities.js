const TIERS = [144, 240, 360, 480, 720, 1080, 1440, 2160, 2880, 4320];
const NAMES = { 2160: '4K', 2880: '5K', 4320: '8K' };

// The order in which jobs.js asks yt-dlp to prefer codecs, best first.
const VIDEO_CODECS = [/^(avc|h264)/, /^(hev|hvc|h265)/, /^vp0?9/, /^av0?1/];
const AUDIO_CODECS = [/^(mp4a|aac)/, /^opus/, /^vorbis/];

const rank = (codecs, codec) => {
    const index = codecs.findIndex(pattern => pattern.test(codec || ''));
    return index < 0 ? codecs.length : index;
};

function sizeOf(format, duration) {
    const known = format.filesize || format.filesize_approx;
    if (known) return known;
    const kbps = format.tbr || format.vbr || format.abr;
    return kbps && duration ? kbps * 125 * duration : null;
}

function measure(format) {
    if (!format.height || format.vcodec === 'none') return null;
    const width = format.width || Math.round(format.height * 16 / 9);
    const short = Math.min(width, format.height);
    const long = Math.max(width, format.height);
    const tier = TIERS.find(t => short <= t * 1.02 && long <= t * 16 / 9 * 1.02);
    return tier && { tier, short };
}

function bestAudio(formats) {
    return formats
        .filter(f => f.vcodec === 'none' && f.acodec !== 'none')
        .sort((a, b) =>
            (b.language_preference ?? -1) - (a.language_preference ?? -1) ||
            rank(AUDIO_CODECS, a.acodec) - rank(AUDIO_CODECS, b.acodec) ||
            (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0))[0];
}

// Lists one entry per familiar quality name, with an estimated file size.
// `value` is the short side of the picture, which is what yt-dlp's "res" sorting
// uses, so vertical videos and widescreen films (e.g. 1920x800, sold as 1080p) work.
function listQualities({ formats = [], duration }) {
    const audio = bestAudio(formats);
    const best = new Map(); // tier -> { short, format }

    for (const format of formats) {
        const size = measure(format);
        if (!size) continue;
        const current = best.get(size.tier);
        const better = !current ||
            size.short - current.short ||
            (format.fps || 0) - (current.format.fps || 0) ||
            rank(VIDEO_CODECS, current.format.vcodec) - rank(VIDEO_CODECS, format.vcodec) ||
            (format.tbr || 0) - (current.format.tbr || 0);
        if (better === true || better > 0) best.set(size.tier, { short: size.short, format });
    }

    return [...best].sort((a, b) => a[0] - b[0]).map(([tier, { short, format }]) => {
        const video = sizeOf(format, duration);
        const extra = format.acodec === 'none' && audio ? sizeOf(audio, duration) : 0;
        return {
            value: short,
            label: NAMES[tier] || `${tier}p`,
            size: video && extra !== null ? Math.round(video + extra) : null
        };
    });
}

module.exports = { listQualities };
