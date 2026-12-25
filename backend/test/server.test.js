const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

let server;
let port;
let pictures;

before(async () => {
    pictures = http.createServer((req, res) => {
        res.writeHead(req.url === '/banner' ? 200 : 404, { 'Content-Type': 'image/png' });
        res.end('picture');
    });
    await new Promise(resolve => pictures.listen(0, '127.0.0.1', resolve));
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
        env: {
            ...process.env,
            PORT: '0',
            YTDLP_PATH: path.join(__dirname, 'fake-yt-dlp.js'),
            TEST_PICTURE: `http://127.0.0.1:${pictures.address().port}/banner`
        },
        stdio: ['ignore', 'pipe', 'ignore']
    });
    port = await new Promise(resolve => {
        server.stdout.on('data', chunk => {
            const match = /on port (\d+)/.exec(chunk);
            if (match) resolve(match[1]);
        });
    });
});
after(() => {
    server.kill();
    pictures.close();
});

const get = (p, options) => fetch(`http://127.0.0.1:${port}${p}`, options);
const post = (p, body, headers = { 'Content-Type': 'application/json' }) =>
    get(p, { method: 'POST', headers, body: JSON.stringify(body) });
const video = name => `https://example.com/${name}`;

async function run(body) {
    const { jobId } = await (await post('/start-snatch', body)).json();
    while (true) {
        const job = await (await get(`/status?jobId=${jobId}`)).json();
        if (['done', 'error'].includes(job.status)) return { jobId, ...job };
        await new Promise(resolve => setTimeout(resolve, 50));
    }
}

test('a failed download reports an error and the server survives', async () => {
    assert.equal((await run({ url: video('broken') })).status, 'error');
    assert.equal((await run({ url: video('ok') })).status, 'done');
});

test('only http(s) links are accepted', async () => {
    for (const url of ['--version', '--update-to=x/y', 'file:///etc/passwd', '', ['https://a.b', '--exec'], undefined]) {
        assert.equal((await post('/info', { url })).status, 400);
        assert.equal((await post('/start-snatch', { url })).status, 400);
    }
    assert.equal((await post('/start-snatch', { url: video('ok'), quality: '720,ext' })).status, 400);
});

test('project files are private and the website is served', async () => {
    assert.equal((await get('/backend/server.js')).status, 404);
    assert.equal((await get('/README.md')).status, 404);
    assert.equal((await get('/')).status, 200);
    assert.equal((await get('/ui/website/script.js')).status, 200);
    assert.equal((await get('/ui/extension/manifest.json')).status, 404);
    assert.equal((await (await get('/health')).json()).app, 'rawsnatch');
});

test('other websites cannot start work', async () => {
    const simple = await post('/info', { url: video('ok') }, { 'Content-Type': 'text/plain' });
    assert.equal(simple.status, 400);
    const site = await get('/', { headers: { Origin: 'https://evil.example' } });
    assert.equal(site.headers.get('access-control-allow-origin'), null);
    const extension = await get('/', { headers: { Origin: 'chrome-extension://abc' } });
    assert.equal(extension.headers.get('access-control-allow-origin'), 'chrome-extension://abc');
    const rebound = await new Promise(resolve =>
        http.get({ port, host: '127.0.0.1', headers: { Host: 'evil.example' } }, resolve));
    rebound.resume();
    assert.equal(rebound.statusCode, 403);
});

test('qualities cover widescreen, vertical and multi-video links', async () => {
    const labels = async name =>
        (await (await post('/info', { url: video(name) })).json()).qualities.map(q => `${q.label}=${q.value}`);
    assert.deepEqual(await labels('wide'), ['144p=144', '720p=720', '1080p=800']);
    assert.deepEqual(await labels('short'), ['360p=360', '1080p=1080']);
    assert.deepEqual(await labels('huge'), ['4K=2160', '5K=2880', '8K=4320']);
    assert.deepEqual(await labels('carousel'), ['144p=144', '720p=720', '1080p=800']);
});

test('DRM and live links get a clear message', async () => {
    assert.match((await (await post('/info', { url: video('drm') })).json()).error, /DRM/);
    assert.match((await (await post('/info', { url: video('live') })).json()).error, /Live/);
});

test('a file can be fetched again after a partial request', async () => {
    const { jobId } = await run({ url: video('ok') });
    const partial = await get(`/download?jobId=${jobId}`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(partial.status, 206);
    await partial.arrayBuffer();
    assert.equal((await get(`/download?jobId=${jobId}`)).status, 200);
});

test('the chosen quality limits the resolution, and no choice means the best', async () => {
    const sort = async quality => {
        const { jobId } = await run({ url: video('ok'), quality });
        const args = await (await get(`/download?jobId=${jobId}`)).json();
        return args[args.indexOf('--format-sort') + 1];
    };
    assert.match(await sort(undefined), /,res,/);
    assert.match(await sort('480'), /,res:480,/);
});

test('a scan describes the video, with sizes and subtitles', async () => {
    const info = await (await post('/info', { url: video('wide') })).json();
    assert.equal(info.channel, 'Tester');
    assert.equal(info.site, 'example.com');
    assert.equal(info.duration, 90);
    assert.equal(info.qualities[1].size, 720 * 1000 + 500); // video plus audio
    assert.deepEqual(info.subtitles, [{ value: 'en', label: 'English' }, { value: 'auto:hi', label: 'Hindi' }]);
});

test('the banner is served by the engine, only for scanned links', async () => {
    await post('/info', { url: video('banner') });
    const banner = await get(`/thumbnail?url=${encodeURIComponent(video('banner'))}`);
    assert.equal(banner.headers.get('content-type'), 'image/png');
    assert.equal(await banner.text(), 'picture');
    assert.equal((await get(`/thumbnail?url=${encodeURIComponent(video('never-scanned'))}`)).status, 404);
});

test('a running download shows its speed and can be cancelled', async () => {
    const { jobId } = await (await post('/start-snatch', { url: video('slow') })).json();
    const status = async () => (await get(`/status?jobId=${jobId}`)).json();
    let job;
    do job = await status(); while (job.status !== 'downloading');
    assert.equal(job.speed, 2048);
    assert.equal(job.eta, 7);
    await post('/cancel', { jobId });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal((await status()).status, 'cancelled');
});

test('subtitles and cover art are requested when they apply', async () => {
    const argsFor = async body => {
        const { jobId } = await run({ url: video('ok'), ...body });
        return (await get(`/download?jobId=${jobId}`)).json();
    };
    const withSubtitles = await argsFor({ subtitles: 'auto:hi' });
    assert.equal(withSubtitles[withSubtitles.indexOf('--sub-langs') + 1], 'hi');
    assert.ok(withSubtitles.includes('--write-auto-subs'));
    assert.ok((await argsFor({ format: 'mp3' })).includes('--embed-thumbnail'));
    assert.ok(!(await argsFor({})).includes('--embed-subs'));
    for (const subtitles of ['all,en', '-en', ['en']]) {
        assert.equal((await post('/start-snatch', { url: video('ok'), subtitles })).status, 400);
    }
});
