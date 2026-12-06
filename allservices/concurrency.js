// Simple semaphore-based concurrency limiter.
// Used to cap how many ffmpeg (or other CPU/RAM heavy) jobs can run at once,
// instead of letting every user request spawn its own process in parallel.

function createLimiter(maxConcurrent) {
    let active = 0;
    const queue = [];

    function next() {
        if (active >= maxConcurrent || queue.length === 0) return;
        active++;
        const { fn, resolve, reject } = queue.shift();
        Promise.resolve()
            .then(fn)
            .then((val) => {
                active--;
                resolve(val);
                next();
            })
            .catch((err) => {
                active--;
                reject(err);
                next();
            });
    }

    function run(fn) {
        return new Promise((resolve, reject) => {
            queue.push({ fn, resolve, reject });
            next();
        });
    }

    return { run, get active() { return active; }, get pending() { return queue.length; } };
}

const ffmpegLimiter = createLimiter(Number(process.env.FFMPEG_CONCURRENCY || 2));

const { exec } = require('child_process');

function execLimited(cmd, callback) {
    ffmpegLimiter.run(() => new Promise((resolve) => {
        exec(cmd, (err, stdout, stderr) => {
            try {
                if (callback) {
                    const maybePromise = callback(err, stdout, stderr);
                    if (maybePromise && typeof maybePromise.then === 'function') {
                        maybePromise.finally(resolve);
                        return;
                    }
                }
            } catch (e) {
            }
            resolve();
        });
    }));
}

module.exports = { createLimiter, ffmpegLimiter, execLimited };
