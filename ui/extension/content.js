// Adds the floating button to the video sites listed in manifest.json.

if (!document.getElementById('rawsnatch-button')) {
    const button = document.createElement('button');
    button.id = 'rawsnatch-button';
    button.title = 'Download with RawSnatch';
    button.style.cssText = `
        position: fixed;
        right: 30px;
        bottom: 30px;
        z-index: 2147483647;
        width: 64px;
        height: 64px;
        padding: 0;
        border: 0;
        background: url("${chrome.runtime.getURL('shared/logo.svg')}") center / contain no-repeat;
        cursor: pointer;
        transition: transform 0.15s;
    `;
    button.addEventListener('mouseenter', () => { button.style.transform = 'translate(-2px, -2px)'; });
    button.addEventListener('mouseleave', () => { button.style.transform = ''; });

    const frame = document.createElement('iframe');
    frame.id = 'rawsnatch-frame';
    frame.title = 'RawSnatch';
    frame.style.cssText = `
        position: fixed;
        right: 30px;
        bottom: 110px;
        z-index: 2147483647;
        width: 350px;
        height: 150px;
        max-height: calc(100vh - 130px);
        box-sizing: content-box;
        border: 4px solid #111;
        background: ${matchMedia('(prefers-color-scheme: dark)').matches ? '#17171b' : '#f4f0ea'};
        box-shadow: 8px 8px 0 #111;
        visibility: hidden;
        opacity: 0;
        transform: translateY(20px);
        transition: opacity 0.2s, transform 0.2s, visibility 0.2s, height 0.25s ease-out;
    `;

    let isOpen = false;
    function toggle(open) {
        isOpen = open;
        // Loading it on each opening picks up the video now on the page
        if (open) frame.src = chrome.runtime.getURL(`popup.html?url=${encodeURIComponent(location.href)}`);
        frame.style.visibility = open ? 'visible' : 'hidden';
        frame.style.opacity = open ? '1' : '0';
        frame.style.transform = open ? 'none' : 'translateY(20px)';
    }

    button.addEventListener('click', () => toggle(!isOpen));
    document.addEventListener('click', event => {
        if (isOpen && !button.contains(event.target)) toggle(false);
    });

    window.addEventListener('message', event => {
        // Only our own popup may resize the frame, not the page around it
        if (event.source !== frame.contentWindow || event.data?.action !== 'RESIZE_FRAME') return;
        if (Number.isFinite(event.data.height)) frame.style.height = `${event.data.height}px`;
    });

    document.body.append(button, frame);
}
