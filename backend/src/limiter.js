// Limits how many tasks run at once; the rest wait their turn.
function createLimiter(max) {
    let running = 0;
    const waiting = [];
    const next = () => {
        if (running >= max || !waiting.length) return;
        running++;
        waiting.shift()().finally(() => {
            running--;
            next();
        });
    };
    return task => new Promise((resolve, reject) => {
        waiting.push(() => Promise.resolve().then(task).then(resolve, reject));
        next();
    });
}

module.exports = { createLimiter };
