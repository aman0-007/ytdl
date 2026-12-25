// An error whose message is meant for the person using the app.
class UserError extends Error {}

const REASONS = [
    [/DRM/i, 'This video is DRM-protected (like Prime Video or Netflix) and cannot be downloaded'],
    [/Unsupported URL/i, 'This site or link is not supported'],
    [/video subtitles/i, 'The subtitles could not be downloaded. Try again without them'],
    [/not a bot|HTTP Error 429/i, 'The site is limiting requests. Try again later'],
    [/private video|log ?in|sign in|cookies/i, 'This video is private or needs a login'],
    [/ffmpeg|ffprobe/i, 'FFmpeg failed or is not installed']
];

// Turns yt-dlp's error output into one plain sentence.
function explain(stderr) {
    const reason = REASONS.find(([pattern]) => pattern.test(stderr));
    return new UserError(reason ? reason[1] : 'Could not process this link');
}

module.exports = { UserError, explain };
