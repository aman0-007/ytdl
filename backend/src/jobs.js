const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { FRAGMENTS, JOB_TTL_MS, MAX_JOBS, WORK_DIR } = require('./config');
const { UserError, explain } = require('./errors');
const { createLimiter } = require('./limiter');
const { scan, forget, sweep: sweepScans } = require('./scan');
const { subtitleArgs } = require('./subtitles');
const ytDlp = require('./yt-dlp');

const FINISHED = ['done', 'error', 'cancelled'];
const jobs = new Map();
// Finished videos and audio, as opposed to leftover pieces, pictures and subtitles
const RESULT = /\.(mp4|mkv|webm|mov|flv|avi|3gp|ts|mp3|m4a)$/i;
const limitJobs = createLimiter(MAX_JOBS);

// Adds the banner as cover art, and the title and artist, for music players.
const TAG_ARGS = ['--embed-thumbnail', '--convert-thumbnails', 'jpg', '--embed-metadata'];

function formatArgs({ format, quality, subtitles }) {
    if (format === 'm4a') {
        // Usually a straight copy of the original audio, so no slow conversion.
        return ['--format', 'ba[ext=m4a]/ba/b', '--extract-audio', '--audio-format', 'm4a', ...TAG_ARGS];
    }
    if (format === 'mp3') {
        return ['--format', 'ba/b', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0', ...TAG_ARGS];
    }
    // At equal resolution, prefer the codecs that play everywhere.
    const res = quality === 'max' ? 'res' : `res:${quality}`;
    return [
        '--format', 'bv*+ba/b',
        '--format-sort', `lang,${res},fps,vcodec:h264,acodec:aac`,
        '--merge-output-format', 'mp4/mkv',
        ...(subtitles ? subtitleArgs(subtitles) : [])
    ];
}

const toNumber = text => Number.isFinite(parseFloat(text)) ? parseFloat(text) : null;

// yt-dlp gives no estimate for videos made of many segments, so use the pace so far.
function estimateTimeLeft(job, stage) {
    const now = Date.now();
    if (job.stage !== stage || !job.stageStart) job.stageStart = { time: now, progress: job.progress };
    const seconds = (now - job.stageStart.time) / 1000;
    const gained = job.progress - job.stageStart.progress;
    if (seconds < 1 || gained <= 0) return null;
    return Math.round((100 - job.progress) * seconds / gained);
}

function parseOutputLine(job, line) {
    if (job.cancelled) return;
    const [tag, first, codec, speed, eta] = line.trim().split('|');
    if (tag === 'RAWDL') {
        const stage = codec === 'none' ? 'audio' : 'video';
        job.status = 'downloading';
        job.progress = toNumber(first) ?? job.progress;
        job.speed = toNumber(speed);
        job.eta = toNumber(eta) ?? estimateTimeLeft(job, stage);
        job.stage = stage;
    } else if (tag === 'RAWPP') {
        if (first === 'Merger') job.status = 'merging';
        if (first === 'ExtractAudio') job.status = 'converting';
    }
}

async function runJob(job) {
    if (job.cancelled) return;
    job.status = 'starting';
    const info = await scan(job.url);
    await fs.promises.mkdir(job.dir);
    if (job.cancelled) return removeJobFiles(job);

    const suffix = job.isAudio ? '' : '%(width&_{}|)s%(height&x{}|)s';
    const child = ytDlp.run([
        ...ytDlp.commonArgs(info.fastYouTube),
        ...formatArgs(job),
        '--concurrent-fragments', String(FRAGMENTS),
        '--windows-filenames',
        '--output', path.join(job.dir.replace(/%/g, '%%'), `%(title).150B${suffix}.%(ext)s`),
        '--newline',
        '--progress-template', 'download:RAWDL|%(progress._percent)s|%(info.vcodec)s|%(progress.speed)s|%(progress.eta)s',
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
    if (job.cancelled) return removeJobFiles(job);

    const files = (await fs.promises.readdir(job.dir)).filter(name => RESULT.test(name));
    // Audio is still good when only its cover art failed
    const onlyCoverFailed = job.isAudio && files.length > 0 && /thumbnail/i.test(stderr);
    if (code !== 0 && !onlyCoverFailed) {
        console.error(`Job ${job.id} failed:`, stderr.trim());
        forget(job.url);
        throw explain(stderr);
    }
    if (!files.length) throw new UserError('The download produced no file');
    job.fileName = files[0];
    job.progress = 100;
    job.status = 'done';
    console.log(`Job ${job.id} finished.`);
}

function removeJobFiles(job) {
    fs.rm(job.dir, { recursive: true, force: true, maxRetries: 3 }, err => {
        if (err) console.error(`Could not clean up job ${job.id}:`, err.message);
    });
}

// Stops a job that is waiting or running. Finished jobs keep their result.
function cancel(job) {
    if (FINISHED.includes(job.status)) return;
    job.cancelled = true;
    job.status = 'cancelled';
    if (job.child) ytDlp.kill(job.child);
}

// Deletes jobs nobody has asked about for a while, and expired scans.
function sweep() {
    const now = Date.now();
    for (const [id, job] of jobs) {
        if (job.sending > 0 || now - job.lastSeen < JOB_TTL_MS) continue;
        jobs.delete(id);
        cancel(job);
        removeJobFiles(job);
    }
    const running = [...jobs.values()].filter(job => !FINISHED.includes(job.status));
    sweepScans(new Set(running.map(job => job.url)));
}
setInterval(sweep, 60 * 1000).unref();

function startJob({ url, format, quality, subtitles }) {
    const id = crypto.randomUUID();
    const job = {
        id, url, format, quality, subtitles,
        isAudio: format !== 'video',
        status: 'queued',
        progress: 0,
        dir: path.join(WORK_DIR, `job-${id}`),
        lastSeen: Date.now(),
        sending: 0
    };
    jobs.set(id, job);

    limitJobs(() => runJob(job)).catch(err => {
        job.child = null;
        if (job.cancelled) return;
        job.status = 'error';
        job.error = err instanceof UserError ? err.message : 'Could not process this link';
        if (!(err instanceof UserError)) console.error(`Job ${id} error:`, err);
        removeJobFiles(job);
    });
    return job;
}

// Looking a job up also keeps it from being swept.
function getJob(id) {
    const job = jobs.get(id);
    if (job) job.lastSeen = Date.now();
    return job;
}

module.exports = { startJob, getJob, cancel };
