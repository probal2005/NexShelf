import { downloadDocument } from '../utils/documentSource';
import { useLocale } from '../utils/locale';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { BookOpen, File, Bookmark, List, Maximize, Minimize, ChevronLeft, ChevronRight, Download, Minus, Plus, Search, StickyNote, Volume2, VolumeX, Trash2, X } from 'lucide-react';
import type { Book, ReadingCollection } from '../types/library';
import { deleteBookPageNote, getBookBookmarks, getBookPageNotes, getBookProgress, recordBookPageTurn, saveBookPageNote, saveBookProgress, toggleBookBookmark } from '../services/storageService';
import { openPdf } from '../utils/pdfDocument';
import { useModalFocus } from '../utils/useModalFocus';
import { NexShelfLogo } from './NexShelfLogo';
import { PdfBookPage } from './PdfBookPage';
import { capturePdfTurn, PdfPageTurn, type PdfTurnSnapshot } from './PdfPageTurn';
import { PdfReaderNavigation } from './PdfReaderNavigation';
import { usePdfReadAloud } from '../utils/usePdfReadAloud';

interface Props {
  book: Book;
  initialPage?: number;
  collections: ReadingCollection[];
  onToggleCollection: (id: string, bookId: string) => void;
  onClose: () => void;
  onProgressChange: () => void;
  onDelete: (id: string) => Promise<void>;
}

export default function OriginalPdfReader({ book, initialPage, collections, onToggleCollection, onClose, onProgressChange, onDelete }: Props) {
  const { t, language } = useLocale();
  const original = book.originalPdf!;
  const modal = useModalFocus();
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const navigationButton = useRef<HTMLButtonElement>(null);
  const turnSequence = useRef(0);
  const [snapshot, setSnapshot] = useState<PdfTurnSnapshot>();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlNotice, setControlNotice] = useState('');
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
  const [{ width, height, frameWidth }, setViewportSize] = useState({ width: 0, height: 0, frameWidth: 0 });
  const [zoom, setZoom] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [note, setNote] = useState('');
  const [savedNotes, setSavedNotes] = useState(() => getBookPageNotes(book.id));
  const [deleting, setDeleting] = useState(false);
  const [layout, setLayout] = useState<'single' | 'spread'>();
  const [leaves, setLeaves] = useState<{ forPage: number; spread: boolean; pages: PDFPageProxy[] }>();
  const pageCount = pdf?.numPages ?? original.pageCount;
  const activePage = Math.min(page, pageCount - 1);
  const voice = usePdfReadAloud(pdf, activePage);
  const spread = pageCount > 1 && (layout === 'spread' || (layout === undefined && frameWidth >= 900));
  const start = spread ? activePage - activePage % 2 : activePage;
  const end = Math.min(start + (spread ? 1 : 0), pageCount - 1);
  const pages = leaves?.forPage === start && leaves.spread === spread ? leaves.pages : [];
  const naturalSizes = pages.map(leaf => leaf.getViewport({ scale: 1 }));
  const blankLeaf = spread && pages.length === 1;
  const naturalWidth = naturalSizes.reduce((sum, size) => sum + size.width, 0) +
    (blankLeaf ? naturalSizes[0].width : 0);
  const naturalHeight = Math.max(0, ...naturalSizes.map(size => size.height));
  const fitWidth = Math.max(1, Math.min(width - 34, spread ? 1440 : 1000) - (spread ? 8 : 0));
  const scale = naturalWidth > 0
    ? Math.min(fitWidth / naturalWidth, spread && height > 160 ? (height - 100) / naturalHeight : Infinity) * zoom
    : 1;
  const number = new Intl.NumberFormat(language);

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
    const observer = new ResizeObserver(([entry]) => setViewportSize({
      width: entry.contentRect.width,
      height: entry.contentRect.height,
      frameWidth: element.parentElement?.clientWidth ?? entry.contentRect.width,
    }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!pdf) return;
    let disposed = false;
    setError('');
    const indices = start === end ? [start] : [start, end];
    void Promise.all(indices.map(index => pdf.getPage(index + 1))).then(loaded => {
      if (!disposed) setLeaves({ forPage: start, spread, pages: loaded });
    }, reason => {
      if (!disposed) setError(reason instanceof Error ? reason.message : t('Could not display this PDF page.'));
    });
    return () => { disposed = true; };
  }, [pdf, start, end, spread]);

  useEffect(() => {
    if (!pdf) return;
    saveBookProgress(book.id, activePage, pdf.numPages);
    onProgressChange();
  }, [book.id, activePage, pdf, onProgressChange]);

  useEffect(() => { setNote(savedNotes[activePage]?.text ?? ''); }, [savedNotes, activePage]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === modal.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [modal]);

  async function toggleFullscreen() {
    if (!modal.current) return;
    setControlNotice('');
    try {
      if (document.fullscreenElement === modal.current) await document.exitFullscreen();
      else await modal.current.requestFullscreen();
    } catch {
      setControlNotice(t('Full screen is unavailable.'));
    }
  }

  function bookmarkPage(index: number) {
    setBookmarks(toggleBookBookmark(book.id, index));
    onProgressChange();
  }

  function goTo(next: number, countTurn = false) {
    const target = Math.min(pageCount - 1, Math.max(0, next));
    if (countTurn) recordBookPageTurn(book.id, start, target, pageCount);
    if (target < start || target > end) viewport.current?.scrollTo({ top: 0, left: 0 });
    setPage(target);
  }

  function turn(direction: -1 | 1) {
    if (direction < 0 && start === 0 || direction > 0 && end >= pageCount - 1) return;
    setSnapshot(stage.current ? capturePdfTurn(stage.current, direction, ++turnSequence.current) : undefined);
    goTo(direction > 0 ? end + 1 : start - (spread ? 2 : 1), direction > 0);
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
    const searchStart = foundPage === activePage ? activePage + 1 : activePage;
    try {
      let hasText = false;
      for (let offset = 0; offset < pdf.numPages; offset++) {
        const index = (searchStart + offset) % pdf.numPages;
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

  const arrowClass = 'inline-flex size-10 items-center justify-center rounded-full border border-amber-200/30 bg-slate-950/90 text-amber-100 shadow-lg hover:border-amber-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-35 sm:size-11';
  const buttonClass = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-2.5 text-sm text-slate-100 hover:bg-white/10 disabled:opacity-40';
  return (
    <div ref={modal} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Reading ${book.title}`}
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-[#0B0F19] text-slate-100"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          if (fullscreen) void toggleFullscreen();
          else if (navigationOpen) {
            setNavigationOpen(false);
            navigationButton.current?.focus();
          }
          else onClose();
          return;
        }
        if ((event.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]') ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          turn(event.key === 'ArrowRight' ? 1 : -1);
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
        {document.fullscreenEnabled && (
          <button type="button" className={buttonClass} aria-label={t(fullscreen ? 'Exit full screen' : 'Full screen')}
            aria-pressed={fullscreen} onClick={() => void toggleFullscreen()}>
            {fullscreen ? <Minimize className="size-4" aria-hidden="true" /> : <Maximize className="size-4" aria-hidden="true" />}
          </button>
        )}
        <button type="button" className={buttonClass} onClick={onClose} aria-label={t("Close reader")}><X className="h-4 w-4" aria-hidden="true" /></button>
      </header>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-white/10 px-2 py-2">
        <span className="text-xs tabular-nums" aria-live="polite">
          {t(start === end ? 'Page' : 'Pages')} {number.format(start + 1)}{start !== end && `–${number.format(end + 1)}`} / {number.format(pageCount)}
        </span>
        <input type="range" min={1} max={pageCount} value={activePage + 1} onChange={event => goTo(Number(event.target.value) - 1)} aria-label={t('Jump to PDF page')} className="w-18 accent-amber-400 sm:w-32" />
        {pageCount > 1 && (
          <button type="button" className={buttonClass} aria-pressed={spread} aria-label={t('Two-page book view')}
            onClick={() => setLayout(spread ? 'single' : 'spread')}>
            {spread ? <BookOpen className="size-4" aria-hidden="true" /> : <File className="size-4" aria-hidden="true" />}
          </button>
        )}
        <button type="button" className={buttonClass} aria-label={t("Zoom out")} disabled={zoom <= 1} onClick={() => setZoom(value => Math.max(1, value - 0.25))}><Minus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-label={t("Zoom in")} disabled={zoom >= 2.5} onClick={() => setZoom(value => Math.min(2.5, value + 0.25))}><Plus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-pressed={bookmarks.includes(activePage)}
          aria-label={bookmarks.includes(activePage) ? t('Remove bookmark') : t('Bookmark current page')}
          onClick={() => bookmarkPage(activePage)}><Bookmark className={`h-4 w-4 ${bookmarks.includes(activePage) ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden="true" /></button>
        <button type="button" ref={navigationButton} className={buttonClass} aria-label={t('Contents and saved pages')}
          aria-expanded={navigationOpen} aria-controls={navigationOpen ? 'pdf-reader-navigation' : undefined}
          onClick={() => setNavigationOpen(value => !value)}><List className="size-4" aria-hidden="true" /></button>
        {voice.supported && (
          <button type="button" className={buttonClass} disabled={!pdf}
            aria-label={t(voice.reading ? 'Stop reading aloud' : 'Read PDF page aloud')}
            aria-pressed={voice.reading} onClick={() => void voice.toggle()}>
            {voice.reading ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
          </button>
        )}
        <button type="button" className={buttonClass} aria-expanded={notesOpen} aria-label={t("Page note")} onClick={() => setNotesOpen(value => !value)}><StickyNote className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      {navigationOpen && (
        <PdfReaderNavigation pdf={pdf} pageCount={pageCount} bookmarks={bookmarks} notes={Object.values(savedNotes)}
          collections={collections} bookId={book.id} onToggleCollection={onToggleCollection}
          onJump={(index, editNote) => {
            goTo(index);
            setNavigationOpen(false);
            if (editNote) setNotesOpen(true);
            else navigationButton.current?.focus();
          }} />
      )}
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
          saveBookPageNote(book.id, activePage, pageCount, note);
          setSavedNotes(getBookPageNotes(book.id));
          onProgressChange();
          setNotesOpen(false);
        }}>
          <label className="w-full max-w-xl text-xs text-slate-300">
            {t('Note for page')} {number.format(activePage + 1)}
            <textarea autoFocus value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={600}
              className="mt-1 block w-full rounded border border-white/15 bg-slate-950 p-2 text-sm text-slate-100" />
          </label>
          {savedNotes[activePage] && (
            <button type="button" className={buttonClass} onClick={() => {
              deleteBookPageNote(book.id, activePage);
              setSavedNotes(getBookPageNotes(book.id));
              onProgressChange();
              setNotesOpen(false);
            }}>{t('Delete note')}</button>
          )}
          <button type="submit" className={buttonClass}>{t('Save note')}</button>
        </form>
      )}
      {(voice.notice || controlNotice) && <p role="status" className="px-4 py-2 text-sm text-amber-200">{voice.notice ? t(voice.notice) : controlNotice}</p>}
      {error && <p role="alert" className="px-4 py-2 text-sm text-rose-200">{error}</p>}
      <div className="flex min-h-0 flex-1 justify-center bg-gradient-to-b from-[#171b26] to-[#090c14]">
        <div className="flex min-h-0 w-full max-w-[100rem]">
          <div className="grid w-11 shrink-0 place-items-center sm:w-16">
            <button type="button" className={arrowClass} onClick={() => turn(-1)} disabled={!pdf || start === 0}
              aria-label={t('Previous page')} title={t('Previous page')}>
              <ChevronLeft className="size-6" aria-hidden="true" />
            </button>
          </div>
          <div ref={viewport} className="min-h-0 min-w-0 flex-1 overflow-auto">
            <div ref={stage} className="relative mx-auto w-max min-w-full px-3 py-6"
              style={!pages.length && snapshot ? { minHeight: snapshot.top + snapshot.height } : undefined}>
              {!pages.length && !error && <p role="status" className="text-center text-sm text-slate-300">{t('Rendering PDF page…')}</p>}
              {pages.length > 0 && (
                <div data-testid="pdf-book" data-layout={spread ? 'spread' : 'single'}
                  className="nexshelf-pdf-book mx-auto flex w-max items-start">
                  {pages.map(leaf => (
                    <div className="relative min-w-0" key={leaf.pageNumber}>
                      {bookmarks.includes(leaf.pageNumber - 1) && (
                        <span aria-hidden="true" className="absolute right-3 bottom-full grid h-6 w-5 place-items-center rounded-t-sm bg-amber-400 text-[#39251e] shadow">
                          <Bookmark className="size-3.5 fill-current" />
                        </span>
                      )}
                      <PdfBookPage page={leaf} pageCount={pageCount} scale={scale} />
                      {spread && (
                        <div className="flex items-center justify-center gap-1 bg-[#39251e] px-1 py-1">
                          <button type="button" aria-pressed={leaf.pageNumber === activePage + 1}
                            aria-label={`${t('Select PDF page for notes and bookmarks')} ${number.format(leaf.pageNumber)}`}
                            onClick={() => goTo(leaf.pageNumber - 1)}
                            className="min-h-8 min-w-10 rounded-md px-2 text-xs tabular-nums text-amber-50 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-300 aria-pressed:bg-amber-200 aria-pressed:text-slate-950">
                            {number.format(leaf.pageNumber)}
                          </button>
                          <button type="button" aria-pressed={bookmarks.includes(leaf.pageNumber - 1)}
                            aria-label={`${t('Toggle bookmark on page')} ${number.format(leaf.pageNumber)}`}
                            className="grid size-8 place-items-center rounded-md text-amber-200 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-300"
                            onClick={() => bookmarkPage(leaf.pageNumber - 1)}>
                            <Bookmark className={`size-4 ${bookmarks.includes(leaf.pageNumber - 1) ? 'fill-current' : ''}`} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {blankLeaf && (
                    <div aria-hidden="true" className="bg-[#f5efe2]" style={{ width: naturalSizes[0].width * scale,
                      height: pages[0].getViewport({ scale }).height }} />
                  )}
                </div>
              )}
              {snapshot && <PdfPageTurn key={snapshot.id} snapshot={snapshot}
                onFinish={() => setSnapshot(current => current?.id === snapshot.id ? undefined : current)} />}
            </div>
          </div>
          <div className="grid w-11 shrink-0 place-items-center sm:w-16">
            <button type="button" className={arrowClass} onClick={() => turn(1)} disabled={!pdf || end >= pageCount - 1}
              aria-label={t('Next page')} title={t('Next page')}>
              <ChevronRight className="size-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
