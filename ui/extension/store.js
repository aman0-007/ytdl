// Remembers downloads in the extension's storage. background.js writes them, and
// each write also keeps it awake while a download runs.
const PREFIX = 'download:';
const storage = chrome.storage.local;

export const store = {
    async list() {
        const all = await storage.get(null);
        return Object.keys(all).filter(key => key.startsWith(PREFIX)).map(key => all[key]);
    },
    get: async id => (await storage.get(PREFIX + id))[PREFIX + id],
    save: item => storage.set({ [PREFIX + item.id]: item }),
    remove: id => storage.remove(PREFIX + id)
};

export function onStoreChange(listener) {
    storage.onChanged.addListener(async () => listener(await store.list()));
}
