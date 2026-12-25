// Lets a link be dropped anywhere on the page.
const overlay = document.getElementById('dropOverlay');

function hasLink(event) {
    const types = event.dataTransfer.types;
    return types.includes('text/uri-list') || types.includes('text/plain');
}

function readLink(data) {
    const text = data.getData('text/uri-list') || data.getData('text/plain');
    return text.split(/\s+/).find(part => /^https?:\/\//i.test(part));
}

export function setUpDrop(onLink) {
    addEventListener('dragover', event => {
        if (!hasLink(event)) return;
        event.preventDefault();
        overlay.hidden = false;
    });
    addEventListener('dragleave', event => {
        // Only when the pointer leaves the window, not when it crosses an element
        if (!event.relatedTarget) overlay.hidden = true;
    });
    addEventListener('drop', event => {
        overlay.hidden = true;
        if (!hasLink(event)) return;
        event.preventDefault();
        const link = readLink(event.dataTransfer);
        if (link) onLink(link);
    });
}
