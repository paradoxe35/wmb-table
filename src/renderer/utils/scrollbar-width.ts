/**
 * Publishes the width a thin scrollbar takes as `--scrollbar-width` on the root: 0 for overlay
 * scrollbars (macOS), about 10px for classic ones. Zoom changes it, and zoom fires a resize.
 */
export function trackScrollbarWidth(root: HTMLElement = document.documentElement): () => void {
    const probe = document.createElement('div');
    probe.className = 'scrollbar-probe';
    probe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(probe);

    const measure = () => {
        root.style.setProperty('--scrollbar-width', `${probe.offsetWidth - probe.clientWidth}px`);
    };
    measure();
    window.addEventListener('resize', measure);

    return () => {
        window.removeEventListener('resize', measure);
        probe.remove();
    };
}
