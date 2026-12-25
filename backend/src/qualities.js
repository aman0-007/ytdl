const TIERS = [144, 240, 360, 480, 720, 1080, 1440, 2160];

// Lists one entry per familiar quality name. `value` is the short side of the
// picture, which is what yt-dlp's "res" sorting uses, so vertical videos and
// widescreen films (e.g. 1920x800, sold as 1080p) both work.
function listQualities(formats) {
    const byTier = new Map();
    for (const f of formats) {
        if (!f.height || f.vcodec === 'none') continue;
        const width = f.width || Math.round(f.height * 16 / 9);
        const short = Math.min(width, f.height);
        const long = Math.max(width, f.height);
        const tier = TIERS.find(t => short <= t * 1.02 && long <= t * 16 / 9 * 1.02);
        if (tier && short > (byTier.get(tier) || 0)) byTier.set(tier, short);
    }
    return [...byTier]
        .sort((a, b) => a[0] - b[0])
        .map(([tier, value]) => ({ value, label: tier === 2160 ? '4K' : `${tier}p` }));
}

module.exports = { listQualities };
