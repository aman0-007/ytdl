const AUTO = 'auto:';
const NOT_SUBTITLES = ['live_chat', 'danmaku', 'comments'];

const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' });

function nameOf(language) {
    try {
        return names.of(language);
    } catch {
        return language; // Not a standard code
    }
}

function list(tracks, prefix) {
    return Object.entries(tracks || {})
        .filter(([language]) => !NOT_SUBTITLES.includes(language))
        .map(([language, files]) => ({
            value: prefix + language,
            label: files.find(file => file.name)?.name || nameOf(language)
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

// Subtitles made by people come first, then the ones the site generates.
function listSubtitles(info) {
    return [...list(info.subtitles, ''), ...list(info.automatic_captions, AUTO)];
}

// Puts the subtitles inside the video, so there is still only one file to save.
function subtitleArgs(value) {
    const isAuto = value.startsWith(AUTO);
    const language = isAuto ? value.slice(AUTO.length) : value;
    return [
        '--embed-subs',
        ...(isAuto ? ['--write-auto-subs'] : []),
        // yt-dlp reads languages as patterns
        '--sub-langs', language.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        '--convert-subs', 'srt',
        '--remux-video', 'webm>mkv'
    ];
}

module.exports = { listSubtitles, subtitleArgs };
