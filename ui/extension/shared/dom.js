// Creates an element: el('p', { className: 'title' }, 'Hello', otherElement)
export function el(tag, properties = {}, ...children) {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...children);
    return element;
}

// A video's picture. An empty one shows the play mark from the stylesheet.
export function picture(src, className) {
    const box = el('div', { className: `picture ${className}` });
    if (src) {
        const image = el('img', { alt: '', src });
        image.addEventListener('error', () => image.remove());
        box.append(image);
    }
    return box;
}
