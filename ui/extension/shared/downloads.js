// Runs downloads and remembers recent ones. The website keeps them in
// localStorage and the extension in its own storage, both through `store`:
//   list() -> items, get(id), save(item), remove(id)
import { explainError, FINISHED } from './engine.js';

const MAX_REMEMBERED = 20;

export const isFinished = item => FINISHED.includes(item.status);
export const newestFirst = items => items.sort((a, b) => b.time - a.time);

export function createDownloads({ engine, store, saveFile, notify }) {
    const watching = new Set();

    async function watch(item) {
        const { id } = item;
        if (watching.has(id)) return;
        watching.add(id);
        try {
            const job = await engine.watch(id, async update => {
                // "done" is saved below, once the browser has been given the file
                if (update.status !== 'done') await store.save({ ...item, ...update });
            });
            if (job.status === 'done' && !(await store.get(id))?.given) {
                await store.save({ ...item, ...job, given: true });
                await saveFile(engine.fileUrl(id));
                notify('Download finished', item.title);
            }
            if (job.status === 'error') notify('Download failed', item.title);
        } catch (err) {
            await store.save({ ...item, status: 'error', error: explainError(err) });
            notify('Download failed', item.title);
        } finally {
            watching.delete(id);
        }
    }

    async function forgetOldest() {
        const old = newestFirst(await store.list()).slice(MAX_REMEMBERED).filter(isFinished);
        for (const item of old) await store.remove(item.id);
    }

    // video: { url, title, site, picture }. choice comes from panel.js.
    async function start(video, choice) {
        const id = await engine.start({ url: video.url, ...choice });
        const item = { id, video, choice, title: video.title, time: Date.now(), status: 'queued' };
        await store.save(item);
        await forgetOldest();
        watch(item);
    }

    return {
        start,

        // Picks up downloads that were running when the page or browser closed.
        async resume() {
            for (const item of await store.list()) if (!isFinished(item)) watch(item);
        },

        cancel: id => engine.cancel(id),

        remove: id => store.remove(id),

        // Saves the file again while the engine still has it, or downloads it anew.
        async again(id) {
            const item = await store.get(id);
            if (item.status === 'done' && await engine.hasFile(id)) return saveFile(engine.fileUrl(id));
            await start(item.video, item.choice);
            await store.remove(id);
        }
    };
}
