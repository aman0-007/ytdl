const MAX_BYTES = 4 * 1024 * 1024;
const MAX_TRIES = 5;
const TIMEOUT_MS = 8000;
const PICTURES = /^image\/(jpeg|png|webp|gif|avif)\b/;

async function fetchPicture(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !PICTURES.test(type)) throw new Error('not a picture');
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
        length += chunk.length;
        if (length > MAX_BYTES) throw new Error('picture too large');
        chunks.push(chunk);
    }
    return { type, body: Buffer.concat(chunks) };
}

// The engine fetches the banner, so the page itself never contacts the video's
// site. Sites list pictures that may not exist, best last: try a few.
async function loadThumbnail(info) {
    const urls = [info.thumbnail, ...(info.thumbnails || []).map(t => t.url).reverse()];
    const candidates = [...new Set(urls)].filter(url => /^https?:\/\//.test(url));
    for (const url of candidates.slice(0, MAX_TRIES)) {
        try {
            return await fetchPicture(url);
        } catch { /* try the next one */ }
    }
    return null;
}

module.exports = { loadThumbnail };
