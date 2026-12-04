import { NexShelfLogo } from './NexShelfLogo';
import React, { useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, StickyNote } from 'lucide-react';
import type {
  Book,
  BookmarkRibbonState,
  BookPage,
  FontSizeOption,
  PageNote,
  PaperTheme,
} from '../types/library';
import { BookmarkRibbon } from './BookmarkRibbon';
import { PAPER_THEMES, resolvePaperTheme } from '../utils/bookHelpers';
import { type AnchorRect, extractLookupWord } from '../services/dictionaryApi';

interface FlipBookCanvasProps {
  book: Book;
  pages: BookPage[];
  currentIndex: number;
  isMobile: boolean;
  fontSize: FontSizeOption;
  paperTheme: PaperTheme;
  ribbonState: BookmarkRibbonState;
  flipDirection: 'next' | 'prev' | null;
  onTurnPage: (direction: 'next' | 'prev') => void;
  onCommitRibbon: (next: {
    markedPageIndex: number | null;
    horizontalPercent: number;
    dropPx: number;
  }) => void;
  onJumpToPage: (pageIndex: number) => void;
  pageNotes?: Record<number, PageNote>;
  onOpenPageNote?: (pageIndex: number) => void;
  onWordSelection?: (selection: { word: string; anchorRect: AnchorRect } | null) => void;
}

const THEME_CLASSES = {
  surface: 'bg-[var(--book-page-bg)] transition-colors duration-300',
  text: 'text-[var(--book-page-text)] transition-colors duration-300',
  muted: 'text-[var(--book-page-muted)] transition-colors duration-300',
  border: 'border-[var(--book-page-border)] transition-colors duration-300',
  coverBg: 'bg-[var(--book-cover-bg)] transition-colors duration-300',
};

const FONT_SIZE_CLASSES: Record<FontSizeOption, string> = {
  small: 'reader-text-small leading-[1.7]',
  medium: 'reader-text-medium leading-[1.78]',
  large: 'reader-text-large leading-[1.82]',
};

export const FlipBookCanvas: React.FC<FlipBookCanvasProps> = ({
  book,
  pages,
  currentIndex,
  isMobile,
  fontSize,
  paperTheme,
  ribbonState,
  flipDirection,
  onTurnPage,
  onCommitRibbon,
  onJumpToPage,
  pageNotes = {},
  onOpenPageNote,
  onWordSelection,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const touchStartX = React.useRef<number | null>(null);
  const spreadRef = useRef<HTMLDivElement | null>(null);

  const resolvedTheme = resolvePaperTheme(paperTheme);
  const themePreset = PAPER_THEMES[resolvedTheme];
  const theme = THEME_CLASSES;
  const fontClass = FONT_SIZE_CLASSES[fontSize];
  const bookThemeVars = {
    '--book-page-bg': themePreset.pageBg,
    '--book-page-text': themePreset.pageText,
    '--book-page-muted': themePreset.pageMuted,
    '--book-page-border': themePreset.pageBorder,
    '--book-cover-bg': themePreset.coverBg,
  } as React.CSSProperties;

  const leftPage = pages[currentIndex];
  const rightPage = !isMobile ? pages[currentIndex + 1] : undefined;

  const canGoPrev = currentIndex > 0;
  const canGoNext = isMobile
    ? currentIndex < pages.length - 1
    : currentIndex + 2 < pages.length;

  const coverSrc = !imgFailed && book.coverImage ? book.coverImage : book.fallbackArt;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current !== null) {
      const dx = e.changedTouches[0].clientX - touchStartX.current;
      touchStartX.current = null;
      if (Math.abs(dx) > 48) {
        if (dx < 0 && canGoNext) onTurnPage('next');
        if (dx > 0 && canGoPrev) onTurnPage('prev');
        return;
      }
    }
    inspectWordSelection();
  };

  const inspectWordSelection = () => {
    if (!onWordSelection || typeof window === 'undefined') return;
    window.setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        onWordSelection(null);
        return;
      }

      const anchorEl =
        sel.anchorNode instanceof Element
          ? sel.anchorNode
          : sel.anchorNode?.parentElement;
      if (!anchorEl || !anchorEl.closest('[data-book-text="true"]')) {
        onWordSelection(null);
        return;
      }

      const word = extractLookupWord(sel.toString());
      if (!word) {
        onWordSelection(null);
        return;
      }

      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        onWordSelection(null);
        return;
      }

      onWordSelection({
        word,
        anchorRect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
        },
      });
    }, 10);
  };

  const renderPageContent = (page: BookPage | undefined, side: 'left' | 'right') => {
    if (!page) {
      return (
        <div
          className={`flex h-full flex-col items-center justify-center p-8 text-center ${theme.surface} ${theme.muted}`}
        >
          <BookOpen className="mb-3 h-7 w-7 opacity-40" aria-hidden="true" />
          <p className="font-display text-sm tracking-wide">End of Volume</p>
          <p className="mt-1 text-xs opacity-80">{book.title}</p>
        </div>
      );
    }

    const pageNote = pageNotes[page.pageNumber];
    const cornerMark = (
      <span data-testid="book-page-mark" className="pointer-events-none absolute right-2 top-1.5 z-10 rounded bg-slate-950/90 p-1 shadow-sm">
        <NexShelfLogo className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
      </span>
    );

    if (page.kind === 'frontispiece') {
      return (
        <div
          className={`reader-frontispiece relative flex h-full flex-col items-center gap-3 overflow-y-auto p-4 text-center sm:p-6 ${theme.surface} ${theme.text}`}
        >
          {cornerMark}
          {pageNote && (
            <button
              type="button"
              onClick={() => onOpenPageNote?.(page.pageNumber)}
              data-testid={`page-note-marker-${page.pageNumber}`}
              aria-label={`View or edit note on page ${page.pageNumber}: ${pageNote.text}`}
              title={pageNote.text}
              className="absolute top-0 right-11 z-20 inline-flex items-center gap-1 rounded-b-md border border-t-0 border-amber-600/45 bg-amber-400 px-2 py-1 text-[10px] font-bold tracking-wide text-slate-950 shadow-sm transition-transform hover:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-amber-500"
            >
              <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Note</span>
            </button>
          )}
          <div className="w-full px-6">
            <p className={`text-[11px] font-medium tracking-widest uppercase ${theme.muted}`}>
              {book.source}
              {book.year ? ` · ${book.year}` : ''}
            </p>
          </div>

          <div className="my-auto flex shrink-0 flex-col items-center">
            <div
              className={`relative aspect-[3/4] w-[clamp(5rem,26dvh,12rem)] overflow-hidden rounded border shadow-md ${theme.border}`}
            >
              <img
                src={coverSrc}
                alt={`Frontispiece illustration for ${book.title}`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            </div>

            <div
              data-book-text="true"
              className="select-text cursor-text"
            >
              <h2 className="font-display mt-5 max-w-xs text-xl font-bold leading-snug text-balance sm:text-2xl">
                {book.title}
              </h2>
              <p className={`mt-1.5 text-sm font-medium ${theme.muted}`}>{book.author}</p>
              <p className={`mt-3 max-w-xs text-xs leading-relaxed ${theme.muted}`}>
                {book.summary}
              </p>
            </div>
          </div>

          <div className={`w-full border-t pt-3 text-[11px] ${theme.border} ${theme.muted}`}>
            {pageNote ? (
              <button
                type="button"
                onClick={() => onOpenPageNote?.(page.pageNumber)}
                className="mx-auto inline-flex max-w-full items-center gap-1.5 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
              >
                <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{pageNote.text}</span>
              </button>
            ) : isMobile ? (
              'Tap Next or swipe to begin reading'
            ) : (
              'Turn to page 1 on the right to begin'
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className={`reader-stamped-page relative flex h-full min-h-0 flex-col justify-between px-5 py-3 sm:px-9 sm:py-5 ${theme.surface} ${theme.text}`}
      >
        {cornerMark}

        {/* Running header */}
        <div
          className={`reader-page-running-header flex items-center justify-between gap-2 border-b pb-2.5 pr-6 sm:pr-1 text-[11px] tracking-wider uppercase select-none ${theme.border} ${theme.muted}`}
        >
          <span className="min-w-0 truncate font-medium">
            {side === 'left' ? book.title : page.chapterTitle}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {pageNote && (
              <button
                type="button"
                onClick={() => onOpenPageNote?.(page.pageNumber)}
                data-testid={`page-note-marker-${page.pageNumber}`}
                aria-label={`View or edit note on page ${page.pageNumber}: ${pageNote.text}`}
                title={pageNote.text}
                className="inline-flex items-center gap-1 rounded border border-amber-600/45 bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-950 normal-case shadow-sm transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-amber-500"
              >
                <StickyNote className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span>Note</span>
              </button>
            )}
            <span className="tabular-nums">p. {page.pageNumber}</span>
          </div>
        </div>

        {/* Prose column */}
        <div
          data-book-text="true"
          data-testid={`flipbook-page-prose-${side}`}
          className={`font-reader my-2 min-h-0 flex-1 overflow-y-auto sm:my-4 pr-1 select-text cursor-text ${fontClass}`}
        >
          {page.isChapterStart && (
            <h3 className="reader-page-chapter font-display mx-auto mb-3.5 max-w-[58ch] text-base font-semibold tracking-wide sm:text-lg">
              {page.chapterTitle}
            </h3>
          )}

          <div className="mx-auto max-w-[66ch] space-y-3.5">
            {page.paragraphs.map((para, idx) => {
              const applyDropCap = page.isChapterStart && idx === 0 && para.length > 40;
              return (
                <p
                  key={`${page.pageNumber}-p-${idx}`}
                  className={
                    applyDropCap
                      ? 'first-letter:font-display first-letter:float-left first-letter:mr-2.5 first-letter:mt-1 first-letter:text-4xl first-letter:font-bold first-letter:leading-none'
                      : ''
                  }
                >
                  {para}
                </p>
              );
            })}
          </div>
        </div>

        {/* Optional Margin Note Preview Strip */}
        {pageNote && (
          <button
            type="button"
            onClick={() => onOpenPageNote?.(page.pageNumber)}
            data-testid={`page-note-excerpt-${page.pageNumber}`}
            title={pageNote.text}
            className={`mb-2 flex w-full items-center gap-1.5 rounded border px-2 py-1 text-left text-[11px] transition-colors ${theme.border} bg-amber-500/12 hover:bg-amber-500/20`}
          >
            <StickyNote className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
            <span className="min-w-0 truncate">{pageNote.text}</span>
          </button>
        )}

        {/* Running footer */}
        <div
          className={`reader-page-running-footer flex items-center justify-between border-t pt-2 text-[11px] ${theme.border} ${theme.muted}`}
        >
          <span>{book.author}</span>
          <span className="tabular-nums">
            {page.pageNumber} / {Math.max(1, pages.length - 1)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`flipbook-stage relative mx-auto flex h-full max-h-[1050px] w-full min-w-0 items-center justify-center ${isMobile ? 'max-w-[740px]' : 'reader-spread-width'}`}
      onMouseUp={inspectWordSelection}
      onKeyUp={inspectWordSelection}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      data-testid="flipbook-canvas"
      data-page-index={currentIndex}
      data-paper-theme={resolvedTheme}
      style={bookThemeVars}
    >
      {/* Hardcover outer casing */}
      <div
        ref={spreadRef}
        className={`flipbook-spread relative flex h-full w-full min-w-0 rounded-xl p-1.5 sm:p-3 ${theme.coverBg}`}
      >
        {/* Physical Interactive Silk Bookmark Ribbon */}
        <BookmarkRibbon
          containerRef={spreadRef}
          ribbonState={ribbonState}
          currentIndex={currentIndex}
          totalPages={pages.length}
          isMobile={isMobile}
          onCommitRibbon={onCommitRibbon}
          onJumpToPage={onJumpToPage}
        />

        <div
          className={`relative grid h-full w-full min-w-0 overflow-hidden rounded-lg ${
            isMobile ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {/* Left Page (or single active page on mobile) */}
          <div className="relative h-full min-h-0 min-w-0 overflow-hidden">
            {renderPageContent(leftPage, 'left')}
            {!isMobile && (
              <div
                aria-hidden="true"
                className="book-gutter-left pointer-events-none absolute inset-0"
              />
            )}
            {/* Clickable previous-page edge zone */}
            {canGoPrev && (
              <button
                type="button"
                onClick={() => onTurnPage('prev')}
                aria-label="Previous page"
                className="group select-none absolute inset-y-0 left-0 z-20 flex w-8 sm:w-10 items-center justify-start pl-1.5 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/65 text-amber-300 shadow-md backdrop-blur-sm">
                  <ChevronLeft className="h-4 w-4" />
                </span>
              </button>
            )}
          </div>

          {/* Right Page (Desktop 2-page spread) */}
          {!isMobile && (
            <div className={`relative h-full min-h-0 min-w-0 overflow-hidden border-l ${theme.border}`}>
              {renderPageContent(rightPage, 'right')}
              <div
                aria-hidden="true"
                className="book-gutter-right pointer-events-none absolute inset-0"
              />
              {/* Clickable next-page edge zone */}
              {canGoNext && (
                <button
                  type="button"
                  onClick={() => onTurnPage('next')}
                  aria-label="Next page"
                  className="group select-none absolute inset-y-0 right-0 z-20 flex w-8 sm:w-10 items-center justify-end pr-1.5 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/65 text-amber-300 shadow-md backdrop-blur-sm">
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Animated 3D Turning Page Leaf */}
          {flipDirection === 'next' && !isMobile && (
            <div
              aria-hidden="true"
              className={`flip-leaf-next pointer-events-none absolute inset-y-0 right-0 z-30 w-1/2 border-l ${theme.border} ${theme.surface} opacity-95`}
            />
          )}
          {flipDirection === 'prev' && !isMobile && (
            <div
              aria-hidden="true"
              className={`flip-leaf-prev pointer-events-none absolute inset-y-0 left-0 z-30 w-1/2 border-r ${theme.border} ${theme.surface} opacity-95`}
            />
          )}

          {/* Mobile corner navigation overlay */}
          {isMobile && canGoNext && (
            <button
              type="button"
              onClick={() => onTurnPage('next')}
              aria-label="Next page"
              className="absolute inset-y-0 right-0 z-20 flex w-12 items-center justify-end pr-2 opacity-75"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/60 text-amber-300">
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
