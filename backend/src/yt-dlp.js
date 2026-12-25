const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const FILE_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const LOCAL_PATH = path.join(__dirname, '..', 'bin', FILE_NAME);

const children = new Set();

function resolvePath() {
    if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
    return fs.existsSync(LOCAL_PATH) ? LOCAL_PATH : 'yt-dlp';
}

function run(args) {
    const child = spawn(resolvePath(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    children.add(child);
    child.once('close', () => children.delete(child));
    child.once('error', () => children.delete(child));
    return child;
}

function killAll() {
    for (const child of children) child.kill();
}

function commonArgs(fastYouTube) {
    const args = ['--no-warnings', '--no-playlist', '--js-runtimes', `node:${process.execPath}`];
    // Has YouTube files listed as 10 MB pieces, which can be fetched in parallel.
    if (fastYouTube) args.push('--extractor-args', 'youtube:formats=dashy');
    return args;
}

module.exports = { FILE_NAME, LOCAL_PATH, resolvePath, run, killAll, commonArgs };
