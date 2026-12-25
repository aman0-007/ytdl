const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { FRAGMENTS, JOB_TTL_MS, MAX_JOBS, WORK_DIR } = require('./config');
const { UserError, explain } = require('./errors');
const { createLimiter } = require('./limiter');
const { scan, forget, sweep: sweepScans } = require('./scan');
const ytDlp = require('./yt-dlp');

const jobs = new Map();
const limitJobs = createLimiter(MAX_JOBS);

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
    const child = ytDlp.run([
        ...ytDlp.commonArgs(info.fastYouTube),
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
        forget(job.url);
        throw explain(stderr);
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
    const running = [...jobs.values()].filter(job => !['done', 'error'].includes(job.status));
    sweepScans(new Set(running.map(job => job.url)));
}
setInterval(sweep, 60 * 1000).unref();

function startJob({ url, format, quality }) {
    const id = crypto.randomUUID();
    const job = {
        id, url, format, quality,
        isAudio: format !== 'video',
        status: 'queued',
        progress: '0',
        dir: path.join(WORK_DIR, `job-${id}`),
        lastSeen: Date.now(),
        sending: 0
    };
    jobs.set(id, job);

    limitJobs(() => runJob(job)).catch(err => {
        job.child = null;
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

module.exports = { startJob, getJob };
