// Tells you when a download ends while you are looking at something else.
const button = document.getElementById('notifyButton');
const KEY = 'notifications';

// Browsers allow notifications only on this computer or over https
const isSupported = 'Notification' in window && window.isSecureContext;
const isOn = () => isSupported && Notification.permission === 'granted' && localStorage.getItem(KEY) === 'on';

function showState() {
    const blocked = Notification.permission === 'denied';
    button.setAttribute('aria-pressed', isOn());
    button.title = blocked
        ? 'Notifications are blocked in your browser settings'
        : `Notifications are ${isOn() ? 'on' : 'off'}`;
}

export function setUpNotifyButton() {
    button.hidden = !isSupported;
    if (!isSupported) return;
    showState();
    button.addEventListener('click', async () => {
        const turnOn = !isOn();
        if (turnOn) await Notification.requestPermission();
        localStorage.setItem(KEY, turnOn ? 'on' : 'off');
        showState();
    });
}

export function notify(title, body) {
    if (!isOn() || document.hasFocus()) return;
    const icon = new URL('../extension/icons/icon-128.png', import.meta.url).href;
    const notification = new Notification(title, { body, icon });
    notification.addEventListener('click', () => {
        window.focus();
        notification.close();
    });
}
