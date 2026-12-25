// Talks to the local RawSnatch engine. Used by the website and the extension.

const CHECK_EVERY_MS = 1000;
const MAX_FAILED_CHECKS = 10;

// The engine answered, and its message explains what went wrong.
export class EngineError extends Error {}

export const FINISHED = ['done', 'error', 'cancelled'];

export function createEngine(baseUrl) {
    async function request(path, body) {
        const response = await fetch(baseUrl + path, body && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        if (!response.ok) throw new EngineError(data.error || 'Something went wrong');
        return data;
    }

    return {
        isRunning: () => request('/health').then(data => data.app === 'rawsnatch', () => false),
        scan: url => request('/info', { url }),
        start: choice => request('/start-snatch', choice).then(data => data.jobId),
        cancel: jobId => request('/cancel', { jobId }),
        hasFile: jobId => request(`/status?jobId=${jobId}`).then(job => job.status === 'done', () => false),
        thumbnailUrl: url => `${baseUrl}/thumbnail?url=${encodeURIComponent(url)}`,
        fileUrl: jobId => `${baseUrl}/download?jobId=${jobId}`,

        // Reports every change until the job ends, and returns its final state.
        async watch(jobId, onUpdate) {
            let failedChecks = 0;
            while (true) {
                try {
                    const job = await request(`/status?jobId=${jobId}`);
                    failedChecks = 0;
                    await onUpdate(job);
                    if (FINISHED.includes(job.status)) return job;
                } catch (err) {
                    if (err instanceof EngineError || ++failedChecks >= MAX_FAILED_CHECKS) throw err;
                }
                await new Promise(resolve => setTimeout(resolve, CHECK_EVERY_MS));
            }
        }
    };
}

export function explainError(err) {
    return err instanceof EngineError ? err.message : 'Could not reach the engine. Is it running?';
}
