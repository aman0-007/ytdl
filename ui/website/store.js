// Remembers downloads in this browser. Each has its own entry, so several open
// tabs can update theirs without overwriting each other's.
const PREFIX = 'download:';

export function createStore(onChange) {
    const read = key => JSON.parse(localStorage.getItem(key));

    const store = {
        list: () => Object.keys(localStorage).filter(key => key.startsWith(PREFIX)).map(read),
        get: id => read(PREFIX + id),
        save(item) {
            localStorage.setItem(PREFIX + item.id, JSON.stringify(item));
            onChange(store.list());
        },
        remove(id) {
            localStorage.removeItem(PREFIX + id);
            onChange(store.list());
        }
    };

    // Changes made by other tabs
    addEventListener('storage', () => onChange(store.list()));
    return store;
}
