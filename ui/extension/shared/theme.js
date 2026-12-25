// Light or dark. Runs before the page is drawn, so it never flashes the wrong one.
(() => {
    const root = document.documentElement;
    const system = matchMedia('(prefers-color-scheme: dark)');
    const saved = () => localStorage.getItem('theme');
    const apply = () => { root.dataset.theme = saved() || (system.matches ? 'dark' : 'light'); };

    apply();
    system.addEventListener('change', apply);
    addEventListener('storage', apply);

    addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('themeButton');
        const describe = () => {
            button.setAttribute('aria-label', `Switch to ${root.dataset.theme === 'dark' ? 'light' : 'dark'} mode`);
            button.title = button.getAttribute('aria-label');
        };
        describe();
        button.addEventListener('click', () => {
            localStorage.setItem('theme', root.dataset.theme === 'dark' ? 'light' : 'dark');
            apply();
            describe();
        });
    });
})();
