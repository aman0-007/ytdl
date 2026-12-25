const cors = require('cors');
const express = require('express');
const path = require('path');
const { LAN } = require('./config');
const { UserError } = require('./errors');
const { cancel, getJob, startJob } = require('./jobs');
const { getThumbnail, scan } = require('./scan');

const ROOT = path.join(__dirname, '..', '..');

function parseUrl(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value.trim());
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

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
for (const folder of ['ui/website', 'ui/extension/shared']) {
    app.use(`/${folder}`, express.static(path.join(ROOT, folder)));
}

// Lets the page tell a running engine from a plain copy of the website.
app.get('/health', (req, res) => res.json({ app: 'rawsnatch' }));

app.post('/info', async (req, res) => {
    const url = parseUrl(req.body && req.body.url);
    if (!url) return res.status(400).json({ error: 'Paste a full http(s) link' });
    try {
        const { video } = await scan(url);
        res.json(video);
    } catch (err) {
        if (!(err instanceof UserError)) console.error(err);
        res.status(502).json({ error: err instanceof UserError ? err.message : 'Could not scan this link' });
    }
});

app.get('/thumbnail', async (req, res) => {
    const url = parseUrl(req.query.url);
    const picture = url && await getThumbnail(url);
    if (!picture) return res.sendStatus(404);
    res.set({ 'Cache-Control': 'private, max-age=1800', 'X-Content-Type-Options': 'nosniff' });
    res.type(picture.type).send(picture.body);
});

app.post('/start-snatch', (req, res) => {
    const { format = 'video', quality = 'max', subtitles = '' } = req.body || {};
    const url = parseUrl(req.body && req.body.url);
    if (!url) return res.status(400).json({ error: 'Paste a full http(s) link' });
    if (!['video', 'mp3', 'm4a'].includes(format)) return res.status(400).json({ error: 'Unknown format' });
    if (!/^(max|[1-9]\d{0,3})$/.test(String(quality))) return res.status(400).json({ error: 'Unknown quality' });

    if (typeof subtitles !== 'string' || !/^(auto:)?[\w.-]*$/.test(subtitles) || subtitles.startsWith('-')) {
        return res.status(400).json({ error: 'Unknown subtitles' });
    }

    const job = startJob({ url, format, quality: String(quality), subtitles });
    res.json({ jobId: job.id });
});

app.get('/status', (req, res) => {
    const job = getJob(req.query.jobId);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    const { status, stage, progress, speed, eta, error } = job;
    res.json({ status, stage, progress, speed, eta, error });
});

app.post('/cancel', (req, res) => {
    const job = getJob(req.body && req.body.jobId);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    cancel(job);
    res.json({ status: job.status });
});

app.get('/download', (req, res) => {
    const job = getJob(req.query.jobId);
    if (!job || job.status !== 'done') return res.status(404).send('File not ready or expired');

    // The file stays until the sweep, so browsers can resume or retry.
    job.sending++;
    res.once('close', () => {
        job.sending--;
        job.lastSeen = Date.now();
    });
    res.download(path.join(job.dir, job.fileName), job.fileName, err => {
        if (err && !res.headersSent) res.status(500).send('Could not send the file');
    });
});

module.exports = app;
