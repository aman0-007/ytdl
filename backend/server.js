const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { resolveYtDlp } = require('./scripts/yt-dlp');

const PORT = Number(process.env.PORT || 8080);
// Only this computer can connect unless LAN mode is requested.
const LAN = process.argv.includes('--lan') || process.env.LAN === '1';
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';
const positiveInt = (value, fallback) => {
    const n = parseInt(value, 10);
    return n > 0 ? n : fallback;
};
// Pieces of one file fetched in parallel. Too many can get you rate-limited.
const FRAGMENTS = positiveInt(process.env.FRAGMENTS, 4);
const MAX_JOBS = positiveInt(process.env.MAX_JOBS, 3);
const MAX_SCANS = 3;
const SCAN_TIMEOUT_MS = 90 * 1000;
const INFO_TTL_MS = 30 * 60 * 1000;
const JOB_TTL_MS = 30 * 60 * 1000;

const ROOT = path.join(__dirname, '..');
const WORK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'raw-downloader-'));
const YT_DLP = resolveYtDlp();

const jobs = new Map();
const infoCache = new Map(); // url -> { file, fastYouTube, title, qualities, expires }
const children = new Set();

class UserError extends Error {}

// ---------- yt-dlp ----------

function runYtDlp(args) {
    const child = spawn(YT_DLP, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    children.add(child);
    child.once('close', () => children.delete(child));
    child.once('error', () => children.delete(child));
    return child;
}

function commonArgs(fastYouTube) {
    const args = ['--no-warnings', '--no-playlist', '--js-runtimes', `node:${process.execPath}`];
    // Has YouTube files listed as 10 MB pieces, which can be fetched in parallel.
    if (fastYouTube) args.push('--extractor-args', 'youtube:formats=dashy');
    return args;
}

function friendlyError(stderr) {
    if (/DRM/i.test(stderr)) {
        return 'This video is DRM-protected (like Prime Video or Netflix) and cannot be downloaded';
    }
    if (/Unsupported URL/i.test(stderr)) return 'This site or link is not supported';
    if (/not a bot|HTTP Error 429/i.test(stderr)) return 'The site is limiting requests. Try again later';
    if (/private video|log ?in|sign in|cookies/i.test(stderr)) return 'This video is private or needs a login';
    if (/ffmpeg|ffprobe/i.test(stderr)) return 'FFmpeg failed or is not installed';
    return 'Could not process this link';
}

// Limits how many tasks run at once; the rest wait their turn.
function createLimiter(max) {
    let running = 0;
    const waiting = [];
    const next = () => {
        if (running >= max || !waiting.length) return;
        running++;
        waiting.shift()().finally(() => {
            running--;
            next();
        });
    };
    return task => new Promise((resolve, reject) => {
        waiting.push(() => Promise.resolve().then(task).then(resolve, reject));
        next();
    });
}

const limitScans = createLimiter(MAX_SCANS);
const limitJobs = createLimiter(MAX_JOBS);

// ---------- Link scanning ----------

function parseUrl(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value.trim());
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function dumpInfo(url, fastYouTube) {
    return new Promise((resolve, reject) => {
        const child = runYtDlp([
            ...commonArgs(fastYouTube),
            '--dump-single-json', '--skip-download', '--playlist-items', '1',
            '--', url
        ]);
        const timer = setTimeout(() => child.kill(), SCAN_TIMEOUT_MS);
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
                return reject(new UserError(friendlyError(stderr)));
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

const TIERS = [144, 240, 360, 480, 720, 1080, 1440, 2160];

// Lists one entry per familiar quality name. `value` is the short side of the
// picture, which is what yt-dlp's "res" sorting uses, so vertical videos and
// widescreen films (e.g. 1920x800, sold as 1080p) both work.
function listQualities(formats) {
    const byTier = new Map();
    for (const f of formats) {
        if (!f.height || f.vcodec === 'none') continue;
        const width = f.width || Math.round(f.height * 16 / 9);
        const short = Math.min(width, f.height);
        const long = Math.max(width, f.height);
        const tier = TIERS.find(t => short <= t * 1.02 && long <= t * 16 / 9 * 1.02);
        if (tier && short > (byTier.get(tier) || 0)) byTier.set(tier, short);
    }
    return [...byTier]
        .sort((a, b) => a[0] - b[0])
        .map(([tier, value]) => ({ value, label: tier === 2160 ? '4K' : `${tier}p` }));
}

const hasMedia = info => Boolean(info.url || (info.formats && info.formats.length));

function isYouTube(url) {
    return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(new URL(url).hostname);
}

const pendingScans = new Map();

// Cached, and shared between requests that ask for the same link at once.
function scan(url) {
    const cached = infoCache.get(url);
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached);
    if (!pendingScans.has(url)) {
        pendingScans.set(url, limitScans(() => scanNow(url)).finally(() => pendingScans.delete(url)));
    }
    return pendingScans.get(url);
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
    if (fastYouTube && (!info || !listQualities(info.formats || []).length)) {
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
        title: info.title || 'video',
        qualities: listQualities(info.formats || []),
        expires: Date.now() + INFO_TTL_MS
    };
    infoCache.set(url, entry);
    return entry;
}

// ---------- Download jobs ----------

function formatArgs(format, quality) {
    if (format === 'm4a') {
        // Usually a straight copy of the original audio, so no slow conversion.
        return ['--format', 'ba[ext=m4a]/ba/b', '--extract-audio', '--audio-format', 'm4a'];
    }
    if (format === 'mp3') {
        return ['--format', 'ba/b', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0'];
    }
    // At equal resolution, prefer the codecs that play everywhere.
    const res = quality === 'max' ? 'res' : `res:${quality}`;
    return [
        '--format', 'bv*+ba/b',
        '--format-sort', `lang,${res},fps,vcodec:h264,acodec:aac`,
        '--merge-output-format', 'mp4/mkv'
    ];
}

function parseOutputLine(job, line) {
    const [tag, first, second] = line.trim().split('|');
    if (tag === 'RAWDL') {
        const percent = parseFloat(first);
        job.status = 'downloading';
        job.stage = second === 'none' ? 'audio' : 'video';
        if (!Number.isNaN(percent)) job.progress = percent.toFixed(1);
    } else if (tag === 'RAWPP') {
        if (first === 'Merger') job.status = 'merging';
        if (first === 'ExtractAudio') job.status = 'converting';
    }
}

async function runJob(job) {
    if (job.cancelled) return;
    job.status = 'starting';
    const info = await scan(job.url);
    if (job.cancelled) return;
    await fs.promises.mkdir(job.dir);

    const suffix = job.isAudio ? '' : '%(width&_{}|)s%(height&x{}|)s';
    const child = runYtDlp([
        ...commonArgs(info.fastYouTube),
        ...formatArgs(job.format, job.quality),
        '--concurrent-fragments', String(FRAGMENTS),
        '--windows-filenames',
        '--output', path.join(job.dir.replace(/%/g, '%%'), `%(title).150B${suffix}.%(ext)s`),
        '--newline',
        '--progress-template', 'download:RAWDL|%(progress._percent)s|%(info.vcodec)s',
        '--progress-template', 'postprocess:RAWPP|%(progress.postprocessor)s',
        // Reuses the scan. yt-dlp falls back to the link if it has gone stale.
        '--load-info-json', info.file
    ]);
    job.child = child;

    readline.createInterface({ input: child.stdout }).on('line', line => parseOutputLine(job, line));
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });

    const code = await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
    });
    job.child = null;
    if (code !== 0) {
        if (!job.cancelled) console.error(`Job ${job.id} failed:`, stderr.trim());
        infoCache.delete(job.url);
        throw new UserError(friendlyError(stderr));
    }

    const files = (await fs.promises.readdir(job.dir)).filter(name => !name.endsWith('.part'));
    if (!files.length) throw new UserError('The download produced no file');
    job.fileName = files[0];
    job.progress = '100';
    job.status = 'done';
    console.log(`Job ${job.id} finished.`);
}

function removeJobFiles(job) {
    fs.rm(job.dir, { recursive: true, force: true, maxRetries: 3 }, err => {
        if (err) console.error(`Could not clean up job ${job.id}:`, err.message);
    });
}

// Deletes jobs nobody has asked about for a while, and expired scans.
function sweep() {
    const now = Date.now();
    for (const [id, job] of jobs) {
        if (job.sending > 0 || now - job.lastSeen < JOB_TTL_MS) continue;
        jobs.delete(id);
        job.cancelled = true;
        if (job.child) {
            job.child.once('close', () => removeJobFiles(job));
            job.child.kill();
        } else {
            removeJobFiles(job);
        }
    }
    const inUse = new Set([...jobs.values()].filter(j => !['done', 'error'].includes(j.status)).map(j => j.url));
    for (const [url, entry] of infoCache) {
        if (entry.expires > now || inUse.has(url)) continue;
        infoCache.delete(url);
        fs.rm(entry.file, { force: true }, () => {});
    }
}
setInterval(sweep, 60 * 1000).unref();

// ---------- HTTP ----------

const app = express();
const EXTENSION_ORIGIN = /^(chrome|moz)-extension:\/\//;

app.use((req, res, next) => {
    // Blocks websites that point their own domain at this computer.
    if (!LAN && !['localhost', '127.0.0.1'].includes(req.hostname)) {
        return res.status(403).json({ error: 'Forbidden host' });
    }
    if (EXTENSION_ORIGIN.test(req.headers.origin || '')) {
        res.header('Access-Control-Allow-Private-Network', 'true');
    }
    next();
});

// Other websites get no CORS access. The endpoints that start work accept only
// JSON POSTs, which browsers will not send across sites without that access.
app.use(cors({ origin: EXTENSION_ORIGIN }));
app.use(express.json());

app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.use('/ui/website', express.static(path.join(ROOT, 'ui', 'website')));

app.post('/info', async (req, res) => {
    const url = parseUrl(req.body && req.body.url);
    if (!url) return res.status(400).json({ error: 'Paste a full http(s) link' });
    try {
        const { title, qualities } = await scan(url);
        res.json({ title, qualities });
    } catch (err) {
        if (!(err instanceof UserError)) console.error(err);
        res.status(502).json({ error: err instanceof UserError ? err.message : 'Could not scan this link' });
    }
});

app.post('/start-snatch', (req, res) => {
    const { format = 'video', quality = 'max' } = req.body || {};
    const url = parseUrl(req.body && req.body.url);
    if (!url) return res.status(400).json({ error: 'Paste a full http(s) link' });
    if (!['video', 'mp3', 'm4a'].includes(format)) return res.status(400).json({ error: 'Unknown format' });
    if (!/^(max|[1-9]\d{0,3})$/.test(String(quality))) return res.status(400).json({ error: 'Unknown quality' });

    const id = crypto.randomUUID();
    const job = {
        id, url, format,
        quality: String(quality),
        isAudio: format !== 'video',
        status: 'queued',
        progress: '0',
        dir: path.join(WORK_DIR, `job-${id}`),
        lastSeen: Date.now(),
        sending: 0
    };
    jobs.set(id, job);
    res.json({ jobId: id });

    limitJobs(() => runJob(job)).catch(err => {
        job.child = null;
        job.status = 'error';
        job.error = err instanceof UserError ? err.message : 'Could not process this link';
        if (!(err instanceof UserError)) console.error(`Job ${id} error:`, err);
        removeJobFiles(job);
    });
});

app.get('/status', (req, res) => {
    const job = jobs.get(req.query.jobId);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    job.lastSeen = Date.now();
    const { status, stage, progress, fileName, error } = job;
    res.json({ status, stage, progress, fileName, error });
});

app.get('/download', (req, res) => {
    const job = jobs.get(req.query.jobId);
    if (!job || job.status !== 'done') return res.status(404).send('File not ready or expired');

    // The file stays until the sweep, so browsers can resume or retry.
    job.lastSeen = Date.now();
    job.sending++;
    res.once('close', () => {
        job.sending--;
        job.lastSeen = Date.now();
    });
    res.download(path.join(job.dir, job.fileName), job.fileName, err => {
        if (err && !res.headersSent) res.status(500).send('Could not send the file');
    });
});

// ---------- Startup and shutdown ----------

process.on('exit', () => {
    for (const child of children) child.kill();
    try {
        fs.rmSync(WORK_DIR, { recursive: true, force: true });
    } catch { /* the system temp cleaner will get it */ }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

function checkTool(name, command, args, fix) {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    const warn = () => console.warn(`⚠️  ${name} is not working. ${fix}`);
    child.on('error', warn);
    child.on('exit', code => { if (code) warn(); });
}

const server = app.listen(PORT, HOST, err => {
    if (err) {
        console.error(`Could not start on port ${PORT}: ${err.message}`);
        process.exit(1);
    }
    console.log(`🔥 RAW ENGINE online on port ${server.address().port}`);
    console.log(LAN ? 'LAN mode: every device on your network can use it.' : `Open http://localhost:${server.address().port}`);
    checkTool('yt-dlp', YT_DLP, ['--version'], 'Run "npm run update-engine" (macOS/Linux also need Python 3.10+).');
    checkTool('FFmpeg', 'ffmpeg', ['-version'], 'Install it and add it to your PATH.');
});
