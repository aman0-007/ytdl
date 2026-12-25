const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { MAX_SCANS, SCAN_TIMEOUT_MS, SCAN_TTL_MS, WORK_DIR } = require('./config');
const { UserError, explain } = require('./errors');
const { createLimiter } = require('./limiter');
const { listQualities } = require('./qualities');
const { listSubtitles } = require('./subtitles');
const { loadThumbnail } = require('./thumbnail');
const ytDlp = require('./yt-dlp');

const cache = new Map(); // url -> { file, fastYouTube, video, thumbnail, expires }
const pending = new Map(); // url -> promise of the above
const limitScans = createLimiter(MAX_SCANS);

function dumpInfo(url, fastYouTube) {
    return new Promise((resolve, reject) => {
        const child = ytDlp.run([
            ...ytDlp.commonArgs(fastYouTube),
            '--dump-single-json', '--skip-download', '--playlist-items', '1',
            '--', url
        ]);
        const timer = setTimeout(() => ytDlp.kill(child), SCAN_TIMEOUT_MS);
        const stdout = [];
        let stderr = '';
        child.stdout.on('data', chunk => stdout.push(chunk));
        child.stderr.on('data', chunk => { stderr += chunk; });
        child.on('error', err => {
            clearTimeout(timer);
            console.error('Could not run yt-dlp:', err.message);
            reject(new UserError('yt-dlp is missing. Run "npm run update-engine"'));
        });
        child.on('close', code => {
            clearTimeout(timer);
            if (code !== 0) {
                console.error('Scan failed:', stderr.trim());
                return reject(explain(stderr));
            }
            try {
                let info = JSON.parse(Buffer.concat(stdout).toString('utf8'));
                // Posts with several videos arrive as a playlist: use the first one.
                while (info && info.entries) info = info.entries[0];
                if (!info) throw new Error('no video in the result');
                resolve(info);
            } catch (err) {
                console.error('Unreadable scan result:', err.message);
                reject(new UserError('No video found at this link'));
            }
        });
    });
}

const hasMedia = info => Boolean(info.url || (info.formats && info.formats.length));

function isYouTube(url) {
    return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(new URL(url).hostname);
}

// Cached, and shared between requests that ask for the same link at once.
function scan(url) {
    const cached = cache.get(url);
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached);
    if (!pending.has(url)) {
        pending.set(url, limitScans(() => scanNow(url)).finally(() => pending.delete(url)));
    }
    return pending.get(url);
}

async function scanNow(url) {
    let fastYouTube = isYouTube(url);
    let info;
    try {
        info = await dumpInfo(url, fastYouTube);
    } catch (err) {
        if (!fastYouTube) throw err;
    }
    // Some videos have no format that can be split: scan those the normal way.
    if (fastYouTube && (!info || !listQualities(info).length)) {
        fastYouTube = false;
        info = await dumpInfo(url, false);
    }
    if (info.is_live) throw new UserError('Live streams cannot be downloaded until they end');
    if (!hasMedia(info)) throw new UserError('No video found at this link');

    const file = path.join(WORK_DIR, `info-${crypto.randomUUID()}.json`);
    await fs.promises.writeFile(file, JSON.stringify(info));
    const entry = {
        file,
        fastYouTube,
        video: {
            title: info.title || 'Untitled video',
            channel: info.channel || info.uploader || null,
            site: new URL(url).hostname.replace(/^(www|m)\./, ''),
            duration: info.duration || null,
            qualities: listQualities(info),
            subtitles: listSubtitles(info)
        },
        thumbnail: loadThumbnail(info),
        expires: Date.now() + SCAN_TTL_MS
    };
    cache.set(url, entry);
    return entry;
}

// The banner of a link that was scanned recently.
async function getThumbnail(url) {
    const entry = cache.get(url);
    return entry ? entry.thumbnail : null;
}

function forget(url) {
    const entry = cache.get(url);
    if (!entry) return;
    cache.delete(url);
    fs.rm(entry.file, { force: true }, () => {});
}

// Drops old scans, except those a running job still reads from.
function sweep(urlsInUse) {
    for (const [url, entry] of cache) {
        if (entry.expires <= Date.now() && !urlsInUse.has(url)) forget(url);
    }
}

module.exports = { scan, getThumbnail, forget, sweep };
