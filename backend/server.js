const { spawn } = require('child_process');
const fs = require('fs');
const app = require('./src/app');
const { HOST, LAN, PORT, WORK_DIR } = require('./src/config');
const ytDlp = require('./src/yt-dlp');

process.on('exit', () => {
    ytDlp.killAll();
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
    console.log(`🔥 RAWSNATCH online on port ${server.address().port}`);
    console.log(LAN ? 'LAN mode: every device on your network can use it.' : `Open http://localhost:${server.address().port}`);
    checkTool('yt-dlp', ytDlp.resolvePath(), ['--version'], 'Run "npm run update-engine" (macOS/Linux also need Python 3.10+).');
    checkTool('FFmpeg', 'ffmpeg', ['-version'], 'Install it and add it to your PATH.');
});
