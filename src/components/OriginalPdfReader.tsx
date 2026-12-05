import { downloadDocument } from '../utils/documentSource';
import { useLocale } from '../utils/locale';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask, TextLayer } from 'pdfjs-dist';
import { Bookmark, ChevronLeft, ChevronRight, Download, Minus, Plus, Search, StickyNote, Trash2, X } from 'lucide-react';
import type { Book } from '../types/library';
import { getBookBookmarks, getBookPageNotes, getBookProgress, recordBookPageTurn, saveBookPageNote, saveBookProgress, toggleBookBookmark } from '../services/storageService';
import { openPdf } from '../utils/pdfDocument';
import { useModalFocus } from '../utils/useModalFocus';
import { NexShelfLogo } from './NexShelfLogo';

interface Props {
  book: Book;
  initialPage?: number;
  onClose: () => void;
  onProgressChange: () => void;
  onDelete: (id: string) => Promise<void>;
}

export default function OriginalPdfReader({ book, initialPage, onClose, onProgressChange, onDelete }: Props) {
  const { t } = useLocale();
  const original = book.originalPdf!;
  const modal = useModalFocus();
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const searchVersion = useRef(0);
  const pageText = useRef(new Map<number, string>());
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState('');
  const [foundPage, setFoundPage] = useState<number>();
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [page, setPage] = useState(() => Math.max(0, Math.min(original.pageCount - 1,
    initialPage ?? getBookProgress(book.id)?.pageIndex ?? 0)));
  const [bookmarks, setBookmarks] = useState(() => getBookBookmarks(book.id));
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [note, setNote] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [rendering, setRendering] = useState(true);
  const pageCount = pdf?.numPages ?? original.pageCount;

  useEffect(() => {
    let disposed = false;
    let task: Awaited<ReturnType<typeof openPdf>> | undefined;
    void (async () => {
      try {
        task = await openPdf(Uint8Array.from(atob(original.base64), char => char.charCodeAt(0)));
        if (disposed) {
          await task.destroy();
          return;
        }
        const opened = await task.promise;
        if (!disposed) setPdf(opened);
      } catch (reason) {
        if (!disposed) setError(reason instanceof Error ? reason.message : 'Could not open this PDF.');
      }
    })();
    return () => {
      disposed = true;
      if (task) void task.destroy().catch(() => {});
    };
  }, [original.base64]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!pdf || width <= 0) return;
    let disposed = false;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    const textContainer = textLayer.current;
    textContainer?.replaceChildren();
    setRendering(true);
    setError('');
    void (async () => {
      try {
        const sourcePage = await pdf.getPage(page + 1);
        const element = canvas.current;
        if (disposed || !element) return;
        const natural = sourcePage.getViewport({ scale: 1 });
        const scale = Math.max(1, Math.min(width - 20, 1000)) / natural.width * zoom;
        const display = sourcePage.getViewport({ scale });
        const ratio = Math.min(window.devicePixelRatio || 1, 2,
          Math.sqrt(8_000_000 / (display.width * display.height)));
        element.width = Math.max(1, Math.floor(display.width * ratio));
        element.height = Math.max(1, Math.floor(display.height * ratio));
        element.style.width = `${display.width}px`;
        element.style.height = `${display.height}px`;
        task = sourcePage.render({ canvas: element, viewport: display, transform: [ratio, 0, 0, ratio, 0, 0] });
        await task.promise;
        if (!disposed) setRendering(false);
        if (!disposed && textContainer) {
          try {
            const { TextLayer } = await import('pdfjs-dist/legacy/build/pdf.mjs');
            if (!disposed) {
              textContainer.style.setProperty('--total-scale-factor', String(display.scale * display.userUnit));
              layer = new TextLayer({ textContentSource: sourcePage.streamTextContent({ includeMarkedContent: true }), container: textContainer, viewport: display });
              await layer.render();
            }
          } catch {
            // The original canvas remains available if the text overlay cannot render.
          }
        }
      } catch (reason) {
        if (!disposed) setError(reason instanceof Error ? reason.message : 'Could not display this PDF page.');
      } finally {
        if (!disposed) setRendering(false);
      }
    })();
    return () => { disposed = true; task?.cancel(); layer?.cancel(); };
  }, [pdf, page, width, zoom]);

  useEffect(() => {
    if (!pdf) return;
    saveBookProgress(book.id, page, pdf.numPages);
    onProgressChange();
  }, [book.id, page, pdf, onProgressChange]);

  useEffect(() => { setNote(getBookPageNotes(book.id)[page]?.text ?? ''); }, [book.id, page]);

  function goTo(next: number, countTurn = false) {
    const target = Math.min(pageCount - 1, Math.max(0, next));
    if (countTurn && target > page) recordBookPageTurn(book.id, page, target, pageCount);
    setPage(target);
    viewport.current?.scrollTo({ top: 0 });
  }

  useEffect(() => () => { searchVersion.current += 1; }, []);

  function clearSearchResult() {
    searchVersion.current += 1;
    setSearching(false);
    setSearchNotice('');
    setFoundPage(undefined);
  }

  async function findNext() {
    const value = query.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!pdf || !value) return;
    const version = ++searchVersion.current;
    setSearching(true);
    setSearchNotice('');
    const start = foundPage === page ? page + 1 : page;
    try {
      let hasText = false;
      for (let offset = 0; offset < pdf.numPages; offset++) {
        const index = (start + offset) % pdf.numPages;
        let text = pageText.current.get(index);
        if (text === undefined) {
          const source = await pdf.getPage(index + 1);
          const content = await source.getTextContent();
          if (version !== searchVersion.current) return;
          text = content.items.flatMap(item => 'str' in item ? [item.str] : []).join(' ')
            .normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
          pageText.current.set(index, text);
        }
        if (text) hasText = true;
        if (text.includes(value)) {
          goTo(index);
          setFoundPage(index);
          return;
        }
      }
      setFoundPage(undefined);
      setSearchNotice(hasText ? 'No matches in this PDF.' : 'This PDF has no searchable text.');
    } catch {
      if (version === searchVersion.current) setSearchNotice('Could not search this PDF.');
    } finally {
      if (version === searchVersion.current) setSearching(false);
    }
  }

  const buttonClass = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-2.5 text-sm text-slate-100 hover:bg-white/10 disabled:opacity-40';
  return (
    <div ref={modal} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Reading ${book.title}`}
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-[#0B0F19] text-slate-100"
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          goTo(page + (event.key === 'ArrowRight' ? 1 : -1), true);
        }
      }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2 sm:px-5">
        <NexShelfLogo className="h-7 w-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold sm:text-base">{book.title}</h2>
          <p className="truncate text-xs text-slate-400">{t(book.originalDocument ? 'Formatted preview' : 'Original PDF')} · {book.author}</p>
        </div>
        <button type="button" className={buttonClass} aria-label={t(book.originalDocument ? "Download original file" : "Download original PDF")} onClick={() => {
          if (book.originalDocument) { downloadDocument(book.originalDocument); return; }
          const bytes = Uint8Array.from(atob(original.base64), char => char.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = `${book.title}.pdf`;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}><Download className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} disabled={deleting} aria-label={t(book.originalDocument ? "Remove document" : "Remove PDF from personal shelf")} onClick={async () => {
          if (!window.confirm(`Remove “${book.title}” from your library?`)) return;
          setDeleting(true);
          try { await onDelete(book.id); onClose(); }
          catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove this PDF.'); }
          finally { setDeleting(false); }
        }}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} disabled={!pdf} aria-label={t('Find in PDF')} aria-expanded={searchOpen}
          onClick={() => { clearSearchResult(); setSearchOpen(value => !value); }}><Search className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} onClick={onClose} aria-label={t("Close reader")}><X className="h-4 w-4" aria-hidden="true" /></button>
      </header>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-white/10 px-2 py-2">
        <button type="button" className={buttonClass} onClick={() => goTo(page - 1)} disabled={page === 0} aria-label={t("Previous page")}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
        <span className="text-xs tabular-nums">Page {page + 1} of {pageCount}</span>
        <button type="button" className={buttonClass} onClick={() => goTo(page + 1, true)} disabled={page >= pageCount - 1} aria-label={t("Next page")}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
        <input type="range" min={1} max={pageCount} value={page + 1} onChange={event => goTo(Number(event.target.value) - 1)} aria-label={t("Jump to PDF page")} className="w-18 accent-amber-400 sm:w-32" />
        <button type="button" className={buttonClass} aria-label={t("Zoom out")} disabled={zoom <= 1} onClick={() => setZoom(value => Math.max(1, value - 0.25))}><Minus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-label={t("Zoom in")} disabled={zoom >= 2.5} onClick={() => setZoom(value => Math.min(2.5, value + 0.25))}><Plus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-pressed={bookmarks.includes(page)} aria-label={bookmarks.includes(page) ? t("Remove bookmark") : t("Bookmark current page")} onClick={() => {
          setBookmarks(toggleBookBookmark(book.id, page));
          onProgressChange();
        }}><Bookmark className={`h-4 w-4 ${bookmarks.includes(page) ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-expanded={notesOpen} aria-label={t("Page note")} onClick={() => setNotesOpen(value => !value)}><StickyNote className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      {searchOpen && (
        <form className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-white/10 px-3 py-2"
          onSubmit={event => { event.preventDefault(); void findNext(); }}>
          <input type="search" aria-label={t('Search PDF text')} placeholder={t('Find in PDF')} value={query} autoFocus
            onChange={event => { clearSearchResult(); setQuery(event.target.value); }}
            className="min-h-9 min-w-28 rounded-lg border border-white/15 bg-slate-950 px-2 text-sm" />
          <button type="submit" className={buttonClass} disabled={!query.trim() || searching}>{t(searching ? 'Searching…' : 'Find next')}</button>
          <span role="status" className="text-xs text-slate-300">
            {searchNotice ? t(searchNotice) : foundPage !== undefined ? `${t('Match on page')} ${foundPage + 1}` : ''}
          </span>
        </form>
      )}
      {notesOpen && (
        <form className="flex shrink-0 items-end justify-center gap-2 border-b border-white/10 px-3 py-2" onSubmit={event => {
          event.preventDefault();
          saveBookPageNote(book.id, page, pageCount, note);
          onProgressChange();
          setNotesOpen(false);
        }}>
          <label className="w-full max-w-xl text-xs text-slate-300">
            Note for page {page + 1}
            <textarea value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={600}
              className="mt-1 block w-full rounded border border-white/15 bg-slate-950 p-2 text-sm text-slate-100" />
          </label>
          <button type="submit" className={buttonClass}>{t("Save note")}</button>
        </form>
      )}
      {error && <p role="alert" className="px-4 py-2 text-sm text-rose-200">{error}</p>}
      {rendering && !error && <p role="status" className="py-2 text-center text-sm text-slate-300">{t("Rendering PDF page…")}</p>}
      <div ref={viewport} className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-max min-w-full p-2.5">
          <div className="relative mx-auto w-max">
            <canvas ref={canvas} role="img" aria-label={`Original PDF page ${page + 1} of ${pageCount}`} className={`block bg-white ${rendering || error ? 'invisible' : ''}`} />
            <div ref={textLayer} className={`textLayer nexshelf-pdf-text-layer ${rendering || error ? 'invisible' : ''}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
