// Finds yt-dlp, and installs or updates it when run directly.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FILE_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const LOCAL_PATH = path.join(__dirname, '..', 'bin', FILE_NAME);
// Plain release links, because GitHub's API rate-limits anonymous users.
const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';

function resolveYtDlp() {
    if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
    return fs.existsSync(LOCAL_PATH) ? LOCAL_PATH : 'yt-dlp';
}

async function fetchFile(name) {
    const response = await fetch(`${RELEASE}/${name}`);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
}

async function install() {
    const [binary, sums] = await Promise.all([fetchFile(FILE_NAME), fetchFile('SHA2-256SUMS')]);
    const line = sums.toString().split('\n').find(l => l.trim().split(/\s+/)[1] === FILE_NAME);
    const actual = crypto.createHash('sha256').update(binary).digest('hex');
    if (!line || line.trim().split(/\s+/)[0] !== actual) throw new Error('checksum does not match');

    fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
    const temp = `${LOCAL_PATH}.new`;
    fs.writeFileSync(temp, binary, { mode: 0o755 });
    fs.renameSync(temp, LOCAL_PATH);
    console.log('yt-dlp is up to date.');
}

module.exports = { resolveYtDlp };

if (require.main === module) {
    install().catch(err => {
        console.error(`Could not install yt-dlp: ${err.message}`);
        console.error('Run "npm run update-engine" to try again.');
        // A network hiccup should not undo the whole "npm install".
        process.exitCode = process.argv.includes('--optional') ? 0 : 1;
    });
}
