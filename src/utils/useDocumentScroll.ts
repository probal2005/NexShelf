import { useCallback, useEffect, useRef } from 'react';

export function useDocumentScroll(bookId: string, page: number, onClose: () => void, onPageLink?: (page: number, fragment: string) => void, onNavigateKey?: (event: KeyboardEvent) => void) {
  const cleanup = useRef<() => void>(undefined);
  const close = useRef(onClose);
  close.current = onClose;
  const pageLink = useRef(onPageLink);
  pageLink.current = onPageLink;
  const navigateKey = useRef(onNavigateKey);
  navigateKey.current = onNavigateKey;

  const attach = useCallback((target: Window | HTMLElement, keyboard?: Document) => {
    cleanup.current?.();
    const key = `nexshelf-document-position:${bookId}:${page}`;
    const readPosition = () => 'scrollY' in target ? target.scrollY : target.scrollTop;
    let position = 0;
    try { position = Number(localStorage.getItem(key)) || 0; } catch { /* Storage is optional. */ }
    if (position > 0) target.scrollTo({ top: position, behavior: 'instant' });
    let last = readPosition();
    let timer: number | undefined;
    const save = () => {
      window.clearTimeout(timer);
      timer = undefined;
      try { localStorage.setItem(key, String(last)); } catch { /* Storage is optional. */ }
    };
    const handleScroll = () => {
      last = readPosition();
      if (timer === undefined) timer = window.setTimeout(save, 250);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
      } else {
        navigateKey.current?.(event);
      }
    };
    const followFragment = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]');
      if (!anchor || !keyboard) return;
      event.preventDefault();
      const fragment = anchor.getAttribute('href')!.slice(1);
      const pageIndex = anchor.getAttribute('data-nexshelf-page');
      if (pageIndex !== null && /^\d+$/.test(pageIndex) && pageLink.current) {
        pageLink.current(Number(pageIndex), fragment);
        return;
      }
      let id = fragment;
      try { id = decodeURIComponent(fragment); } catch { /* Keep the literal fragment. */ }
      if (id) {
        const destination = keyboard.getElementById(id) ?? keyboard.getElementsByName(id)[0];
        destination?.scrollIntoView();
        if (destination && typeof (destination as HTMLElement).focus === 'function') {
          if (!destination.hasAttribute('tabindex')) destination.setAttribute('tabindex', '-1');
          (destination as HTMLElement).focus({ preventScroll: true });
        }
      } else {
        target.scrollTo({ top: 0 });
      }
    };
    target.addEventListener('scroll', handleScroll, { passive: true });
    keyboard?.addEventListener('keydown', handleKey);
    keyboard?.addEventListener('click', followFragment);
    window.addEventListener('pagehide', save);
    cleanup.current = () => {
      save();
      target.removeEventListener('scroll', handleScroll);
      keyboard?.removeEventListener('keydown', handleKey);
      keyboard?.removeEventListener('click', followFragment);
      window.removeEventListener('pagehide', save);
      cleanup.current = undefined;
    };
  }, [bookId, page]);

  useEffect(() => () => cleanup.current?.(), []);
  return attach;
}
