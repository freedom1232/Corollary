import { useEffect } from 'react';

/** Scrolls a section into view when a workspace evidence link uses ?focus=<id>. */
export function useHashFocus() {
  useEffect(() => {
    let timer: number | undefined;
    const focus = () => {
      const query = window.location.hash.split('?')[1];
      const target = query ? new URLSearchParams(query).get('focus') : null;
      window.clearTimeout(timer);
      if (!target) return;
      timer = window.setTimeout(() => {
        const element = document.getElementById(target);
        if (!element) return;
        element.scrollIntoView({ block: 'center' });
        if (element instanceof HTMLElement) element.focus({ preventScroll: true });
      }, 160);
    };
    focus();
    window.addEventListener('hashchange', focus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', focus);
    };
  }, []);
}
