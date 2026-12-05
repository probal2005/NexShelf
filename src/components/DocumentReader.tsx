import { useDocumentScroll } from '../utils/useDocumentScroll';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, Download, Minus, Plus, StickyNote, Trash2, X } from 'lucide-react';
import type { Book, ReadingCollection } from '../types/library';
import { getBookBookmarks, getBookPageNotes, getBookProgress, recordBookPageTurn, saveBookPageNote, saveBookProgress, toggleBookBookmark } from '../services/storageService';
import { isolatedDocument, prepareDocumentLayout, type DocumentLayout } from '../utils/documentLayout';
import { downloadDocument } from '../utils/documentSource';
import { useLocale } from '../utils/locale';
import { useModalFocus } from '../utils/useModalFocus';
import { NexShelfLogo } from './NexShelfLogo';

interface Props {
  book: Book;
  initialPage?: number;
  collections: ReadingCollection[];
  onToggleCollection: (collectionId: string, bookId: string) => void;
  onClose: () => void;
  onProgressChange: () => void;
  onDelete: (id: string) => Promise<void>;
}

export default function DocumentReader({ book, initialPage, collections, onToggleCollection, onClose, onProgressChange, onDelete }: Props) {
  const { t, language } = useLocale();
  const modal = useModalFocus();
  const source = book.originalDocument!;
  const [layout, setLayout] = useState<DocumentLayout>();
  const [page, setPage] = useState(() => initialPage ?? getBookProgress(book.id)?.pageIndex ?? 0);
  const [notesOpen, setNotesOpen] = useState(false);
  const [note, setNote] = useState('');
  const [bookmarks, setBookmarks] = useState(() => getBookBookmarks(book.id));
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const pageCount = layout?.pages.length ?? 1;
  const current = Math.max(0, Math.min(page, pageCount - 1));
  const epub = layout?.kind === 'epub' ? layout : undefined;
  const rtl = Boolean(epub?.rtl);
  const [zoom, setZoom] = useState(1);
  const pendingFragment = useRef('');
  const restoreFrameFocus = useRef(false);

  function goTo(target: number, countTurn = false) {
    const next = Math.max(0, Math.min(target, pageCount - 1));
    if (countTurn && next > current) recordBookPageTurn(book.id, current, next, pageCount);
    setPage(next);
  }

  function navigateByKey(event: KeyboardEvent | React.KeyboardEvent) {
    if (!epub || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if ((event.target as Element | null)?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
    const next = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    if (zoom > 1 && (event.target as Element | null)?.closest?.('[data-epub-stage]')) return;
    event.preventDefault();
    const targetPage = current + (next ? 1 : -1);
    if (targetPage >= 0 && targetPage < pageCount && (event.target as Node | null)?.ownerDocument !== document) {
      restoreFrameFocus.current = true;
    }
    goTo(targetPage, next);
  }
  const trackScroll = useDocumentScroll(book.id, current, onClose, (target, fragment) => {
    if (target >= 0 && target < pageCount && target !== current) {
      pendingFragment.current = fragment;
      goTo(target);
    }
  }, navigateByKey);
  const stage = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const size = epub?.sizes[current];
  const PreviousIcon = rtl ? ChevronRight : ChevronLeft;
  const NextIcon = rtl ? ChevronLeft : ChevronRight;
  const scale = size && viewport.width > 0 && viewport.height > 0
    ? Math.min(1, viewport.width / size.width, viewport.height / size.height) * zoom : zoom;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setViewport({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [size]);
  const sourceRef = useCallback((element: HTMLDivElement | null) => {
    if (element) trackScroll(element);
  }, [trackScroll]);
  const content = layout?.pages[current] ?? '';
  const frame = useMemo(() => layout?.kind === 'epub' ? content : layout?.kind === 'html' ? isolatedDocument(content) : '', [layout?.kind, content]);
  const number = new Intl.NumberFormat(language);

  useEffect(() => {
    let cancelled = false;
    void prepareDocumentLayout(source, book.content).then(prepared => {
      if (!cancelled) setLayout(prepared);
    }, () => {
      if (!cancelled) setLayout({ kind: 'extract', pages: [book.content] });
    });
    return () => { cancelled = true; };
  }, [source, book.content]);

  useEffect(() => {
    if (!layout) return;
    saveBookProgress(book.id, current, pageCount);
    onProgressChange();
  }, [book.id, current, layout, onProgressChange, pageCount]);

  useEffect(() => { setNote(getBookPageNotes(book.id)[current]?.text ?? ''); }, [book.id, current]);

  const button = 'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/15 p-2 text-slate-100 hover:bg-white/10 disabled:opacity-40';
  const mode = layout?.kind === 'epub' ? 'Original EPUB layout' : layout?.kind === 'html' ? 'Formatted preview' : layout?.kind === 'source' ? 'Source view' : 'Extracted text';

  return (
    <div ref={modal} tabIndex={-1} role="dialog" aria-modal="true" aria-label={book.title}
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-[#0B0F19] text-slate-100"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        } else {
          navigateByKey(event);
        }
      }}>
      <header className="flex shrink-0 items-center gap-2 border-b border-white/15 px-3 py-2 sm:px-5">
        <NexShelfLogo className="h-7 w-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="truncate text-base font-semibold">{book.title}</h2>
          <p className="truncate text-xs text-slate-300">{source.format.slice(1).toUpperCase()} {layout && `· ${t(mode)}`}</p>
        </div>
        <button type="button" className={button} aria-label={t('Download original file')} onClick={() => downloadDocument(source)}>
          <Download className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={button} aria-label={t('Remove document')} disabled={deleting} onClick={async () => {
          if (!window.confirm(`${t('Remove document')} “${book.title}”?`)) return;
          setDeleting(true);
          try { await onDelete(book.id); onClose(); }
          catch (reason) { setError(reason instanceof Error ? reason.message : t('Remove document')); }
          finally { setDeleting(false); }
        }}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={button} aria-label={t('Close reader')} onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>
      {layout && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/15 px-3 py-1 sm:px-5">
          <button type="button" className={button} aria-pressed={bookmarks.includes(current)}
            aria-label={t(bookmarks.includes(current) ? 'Remove bookmark' : 'Bookmark current page')} onClick={() => {
              setBookmarks(toggleBookBookmark(book.id, current));
              onProgressChange();
            }}>
            <Bookmark className={`size-4 ${bookmarks.includes(current) ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden="true" />
          </button>
          <button type="button" className={button} aria-expanded={notesOpen} aria-label={t('Page note')} onClick={() => setNotesOpen(value => !value)}>
            <StickyNote className="size-4" aria-hidden="true" />
          </button>
          {collections.length > 0 && (
            <select className="max-w-full rounded border border-white/15 bg-slate-950 p-2 text-sm"
              aria-label={t('Add or remove from collection')} value=""
              onChange={event => onToggleCollection(event.target.value, book.id)}>
              <option value="" disabled>{t('Collections')}</option>
              {collections.map(collection => <option value={collection.id} key={collection.id}>
                {collection.bookIds.includes(book.id) ? '−' : '+'} {collection.name}
              </option>)}
            </select>
          )}
        </div>
      )}
      {notesOpen && (
        <form className="flex shrink-0 items-end gap-2 border-b border-white/15 px-3 py-2" onSubmit={event => {
          event.preventDefault();
          saveBookPageNote(book.id, current, pageCount, note);
          onProgressChange();
          setNotesOpen(false);
        }}>
          <label className="w-full max-w-xl text-sm">
            {t('Page note')}
            <textarea dir="auto" rows={2} value={note} maxLength={600} onChange={event => setNote(event.target.value)}
              className="block w-full rounded border border-white/15 bg-slate-950 p-2" />
          </label>
          <button className={button} type="submit">{t('Save note')}</button>
        </form>
      )}
      {error && <p role="alert" className="p-3 text-rose-200">{error}</p>}
      {(pageCount > 1 || size) && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-white/15 py-1">
          {pageCount > 1 && <>
            <button type="button" className={button} aria-label={t('Previous page')} disabled={current === 0} onClick={() => goTo(current - 1)}>
              <PreviousIcon className="size-4" aria-hidden="true" />
            </button>
            <span aria-live="polite">{number.format(current + 1)} / {number.format(pageCount)}</span>
            <button type="button" className={button} aria-label={t('Next page')} disabled={current === pageCount - 1} onClick={() => goTo(current + 1, true)}>
              <NextIcon className="size-4" aria-hidden="true" />
            </button>
          </>}
          {size && <>
            <button type="button" className={button} aria-label={t('Zoom out')} disabled={zoom <= 1}
              onClick={() => setZoom(value => Math.max(1, value - 0.25))}><Minus className="size-4" aria-hidden="true" /></button>
            <button type="button" className={button} aria-label={t('Zoom in')} disabled={zoom >= 3}
              onClick={() => setZoom(value => Math.min(3, value + 0.25))}><Plus className="size-4" aria-hidden="true" /></button>
          </>}
        </div>
      )}
      {!layout ? <p className="p-4" role="status">{t('Opening document…')}</p> : frame ? (
        <div ref={stage} data-epub-stage={size ? true : undefined} tabIndex={size && zoom > 1 ? 0 : undefined} aria-label={size ? t('Original EPUB layout') : undefined}
          className={size ? 'min-h-0 flex-1 overflow-auto' : 'flex min-h-0 flex-1'}>
          <div className={size ? 'relative mx-auto shrink-0 overflow-hidden' : 'flex min-h-0 min-w-0 flex-1'}
            style={size ? { width: size.width * scale, height: size.height * scale } : undefined}>
            <iframe key={current} title={t(layout?.kind === 'epub' ? 'Original EPUB layout' : 'Formatted preview')}
              srcDoc={frame} sandbox="allow-same-origin" tabIndex={0}
              style={size ? { width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: 'top left' } : undefined}
              onLoad={event => {
                const { contentWindow, contentDocument } = event.currentTarget;
                if (!contentWindow || !contentDocument) return;
                trackScroll(contentWindow, contentDocument);
                if (restoreFrameFocus.current) {
                  restoreFrameFocus.current = false;
                  event.currentTarget.focus({ preventScroll: true });
                }
                const fragment = pendingFragment.current;
                pendingFragment.current = '';
                if (fragment) {
                  let id = fragment;
                  try { id = decodeURIComponent(fragment); } catch { /* Use the literal fragment. */ }
                  contentDocument.getElementById(id)?.scrollIntoView();
                }
              }}
              className={size ? 'absolute top-0 left-0 border-0 bg-white' : 'min-h-0 w-full flex-1 border-0 bg-white'} />
          </div>
        </div>
      ) : (
        <div key={current} ref={sourceRef} className="min-h-0 flex-1 overflow-auto p-4 sm:p-6" tabIndex={0} aria-label={t(mode)}>
          {layout.kind === 'extract' && <p className="mb-4 text-sm text-amber-200">{t(content ? 'This format is best viewed in its original app.' : 'No in-browser preview is available for this file.')}</p>}
          {content && <pre dir="auto" className={`text-base leading-relaxed document-source [tab-size:4] ${layout.kind === 'source' ? 'min-w-max whitespace-pre' : 'whitespace-pre-wrap break-words'}`}>{content}</pre>}
        </div>
      )}
    </div>
  );
}
