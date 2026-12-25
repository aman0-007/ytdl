const fs = require('fs');
const os = require('os');
const path = require('path');

function positiveInt(value, fallback) {
    const n = parseInt(value, 10);
    return n > 0 ? n : fallback;
}

const LAN = process.argv.includes('--lan') || process.env.LAN === '1';

module.exports = {
    PORT: Number(process.env.PORT || 8080),
    // Only this computer can connect unless LAN mode is requested.
    LAN,
    HOST: LAN ? '0.0.0.0' : '127.0.0.1',
    // Pieces of one file fetched in parallel. Too many can get you rate-limited.
    FRAGMENTS: positiveInt(process.env.FRAGMENTS, 4),
    MAX_JOBS: positiveInt(process.env.MAX_JOBS, 3),
    MAX_SCANS: 3,
    SCAN_TIMEOUT_MS: 90 * 1000,
    SCAN_TTL_MS: 30 * 60 * 1000,
    JOB_TTL_MS: 30 * 60 * 1000,
    // Holds every scan and download, and is deleted when the server stops.
    WORK_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'rawsnatch-'))
};
