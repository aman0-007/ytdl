const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const WINDOWS = process.platform === 'win32';
const FILE_NAME = WINDOWS ? 'yt-dlp.exe' : 'yt-dlp';
const LOCAL_PATH = path.join(__dirname, '..', 'bin', FILE_NAME);

const children = new Set();

function resolvePath() {
    if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
    return fs.existsSync(LOCAL_PATH) ? LOCAL_PATH : 'yt-dlp';
}

function run(args) {
    const child = spawn(resolvePath(), args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        // Gives yt-dlp and the FFmpeg it starts a group of their own, so both can be stopped
        detached: !WINDOWS
    });
    children.add(child);
    child.once('close', () => children.delete(child));
    child.once('error', () => children.delete(child));
    return child;
}

// Stops yt-dlp together with everything it started.
function kill(child) {
    if (!child.pid || !children.has(child)) return;
    if (WINDOWS) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
        return;
    }
    try {
        process.kill(-child.pid);
    } catch { /* it has just ended */ }
}

function killAll() {
    for (const child of children) kill(child);
}

function commonArgs(fastYouTube) {
    const args = ['--no-warnings', '--no-playlist', '--js-runtimes', `node:${process.execPath}`];
    // Has YouTube files listed as 10 MB pieces, which can be fetched in parallel.
    if (fastYouTube) args.push('--extractor-args', 'youtube:formats=dashy');
    return args;
}

module.exports = { FILE_NAME, LOCAL_PATH, resolvePath, run, kill, killAll, commonArgs };
