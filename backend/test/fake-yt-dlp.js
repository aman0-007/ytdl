#!/usr/bin/env node
// Stands in for yt-dlp in tests. The video link picks the behaviour.
const fs = require('fs');
const args = process.argv.slice(2);
if (args.includes('--version')) process.exit(0);
const fail = message => { console.error(`ERROR: ${message}`); process.exit(1); };

if (args.includes('--dump-single-json')) {
    const url = args[args.indexOf('--') + 1];
    if (url.includes('drm')) fail('The requested site is known to use DRM protection.');
    if (url.includes('live')) { console.log(JSON.stringify({ title: 'L', is_live: true, formats: [{}] })); return; }
    const sizes = url.includes('short') ? [[360, 640], [1080, 1920]] : [[256, 144], [1280, 720], [1920, 800]];
    const formats = sizes.map(([width, height]) => ({ width, height, vcodec: 'avc1' }));
    const video = { title: 'Test', webpage_url: url, formats };
    console.log(JSON.stringify(url.includes('carousel') ? { entries: [video] } : video));
} else {
    const info = JSON.parse(fs.readFileSync(args[args.indexOf('--load-info-json') + 1], 'utf8'));
    if (info.webpage_url.includes('broken')) fail('HTTP Error 403');
    console.log('RAWDL|50.0|avc1');
    const output = args[args.indexOf('--output') + 1];
    // The file holds the arguments, so tests can check them
    fs.writeFileSync(output.replace(/%\(title\).*$/, 'Test.mp4'), JSON.stringify(args));
}
