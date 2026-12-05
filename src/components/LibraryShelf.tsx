import { useLocale } from '../utils/locale';
import { NexShelfLogo } from './NexShelfLogo';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import type {
  Book,
  ReadingProgress,
  ShelfCategory,
  ShelfDefinition,
  ShelfSortOption,
  ShelfTextureTheme,
} from '../types/library';
import {
  isOrganizationalShelf,
  resolveShelfTexture,
  SHELF_TEXTURES,
} from '../utils/bookHelpers';
import { BookSpine, type HoveredSpinePayload } from './BookSpine';

interface LibraryShelfProps {
  shelf: ShelfDefinition;
  displayTitle: string;
  shelfIndex?: number;
  listView: boolean;
  books: Book[];
  progressMap: Record<string, ReadingProgress>;
  bookmarkedIds: Set<string>;
  sortBy: ShelfSortOption;
  onSortChange: (sortBy: ShelfSortOption) => void;
  isLoading?: boolean;
  lampWarmth: boolean;
  shelfTexture?: ShelfTextureTheme;
  draggedBookId: string | null;
  onDragStartBook: (bookId: string) => void;
  onDragEndBook: () => void;
  onRenameShelf: (category: ShelfCategory, nextTitle: string) => void;
  onMoveBookToShelf: (bookId: string, targetCategory: ShelfCategory) => void;
  onOpenBook: (book: Book) => void;
  onOpenUpload?: () => void;
}

export const LibraryShelf: React.FC<LibraryShelfProps> = ({
  shelf,
  displayTitle,
  shelfIndex = 0,
  listView,
  books,
  progressMap,
  bookmarkedIds,
  sortBy,
  onSortChange,
  isLoading = false,
  lampWarmth,
  shelfTexture,
  draggedBookId,
  onDragStartBook,
  onDragEndBook,
  onRenameShelf,
  onMoveBookToShelf,
  onOpenBook,
  onOpenUpload,
}) => {
  const { t, language } = useLocale();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const [hoveredSpine, setHoveredSpine] = useState<HoveredSpinePayload | null>(null);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(displayTitle);
  const [isDragOver, setIsDragOver] = useState(false);

  const canDropHere = isOrganizationalShelf(shelf.id);
  const activeTexture = resolveShelfTexture(shelfTexture);
  const texturePreset = SHELF_TEXTURES[activeTexture];

  useEffect(() => {
    setDraftTitle(displayTitle);
  }, [displayTitle]);

  useEffect(() => {
    if (isEditingTitle) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isEditingTitle]);

  const scrollShelf = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const offset = direction === 'left' ? -320 : 320;
    scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const handleCommitRename = () => {
    onRenameShelf(shelf.id, draftTitle);
    setIsEditingTitle(false);
  };

  const handleCancelRename = () => {
    setDraftTitle(displayTitle);
    setIsEditingTitle(false);
  };

  const handleShelfDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDropHere) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleShelfDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDropHere) return;
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) {
      return;
    }
    setIsDragOver(false);
  };

  const handleShelfDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDropHere) return;
    e.preventDefault();
    setIsDragOver(false);
    const droppedId = draggedBookId || e.dataTransfer.getData('text/plain').trim();
    onDragEndBook();
    if (droppedId) {
      onMoveBookToShelf(droppedId, shelf.id);
    }
  };

  const renderFloatingTooltip = () => {
    if (!hoveredSpine) return null;
    const { book, progress, rect } = hoveredSpine;
    const percentRead =
      progress && progress.totalPages > 1
        ? Math.min(100, Math.round(((progress.pageIndex + 1) / progress.totalPages) * 100))
        : 0;

    // Clamp horizontally inside viewport so left-edge or right-edge spines never clip
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const tooltipWidth = 264;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      12,
      Math.min(centerX - tooltipWidth / 2, viewportW - tooltipWidth - 12)
    );
    const topPos = Math.max(12, rect.top - 12);

    return (
      <div
        role="tooltip"
        style={{
          left: `${clampedLeft}px`,
          top: `${topPos}px`,
          width: `${tooltipWidth}px`,
          transform: 'translateY(-100%)',
        }}
        className="pointer-events-none fixed z-50 rounded-xl border border-amber-500/35 bg-[#0B0F19]/95 p-3.5 text-left shadow-2xl backdrop-blur-xl"
      >
        <h4 className="font-display text-sm font-semibold leading-snug text-slate-50 line-clamp-2">
          {book.title}
        </h4>
        <p className="mt-1 text-xs font-medium text-amber-300/95">{book.author}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300 line-clamp-2">
          {book.summary}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2 text-[11px] text-slate-400">
          <span>{book.source}</span>
          {book.year && (
            <>
              <span aria-hidden="true">·</span>
              <span>{book.year}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {book.originalDocument?.format === '.epub' && !book.originalDocument.pageCount
              ? 'EPUB' : `${book.pageCountEstimate} pp`}
          </span>
          {percentRead > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 tabular-nums">{percentRead}% read</span>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-labelledby={`shelf-heading-${shelf.id}`}
      data-testid={`library-shelf-${shelf.id}`}
      data-shelf-texture={activeTexture}
      className="relative"
    >
      {renderFloatingTooltip()}

      {/* Shelf Header */}
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {isEditingTitle ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCommitRename();
                }}
                className="flex items-center gap-1.5"
              >
                <label htmlFor={`rename-input-${shelf.id}`} className="sr-only">
                  Rename {displayTitle} shelf
                </label>
                <input
                  id={`rename-input-${shelf.id}`}
                  ref={renameInputRef}
                  type="text"
                  maxLength={48}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      handleCancelRename();
                    }
                  }}
                  data-testid={`rename-shelf-input-${shelf.id}`}
                  className="font-display rounded-md border border-amber-400/60 bg-slate-900 px-2.5 py-1 text-base font-semibold text-slate-100 focus:outline-none sm:text-lg"
                />
                <button
                  type="submit"
                  data-testid={`save-shelf-name-${shelf.id}`}
                  aria-label={`Save name for ${displayTitle}`}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/15 p-1.5 text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleCancelRename}
                  aria-label={t("Cancel shelf rename")}
                  className="rounded-md border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-1.5">
                <h2
                  id={`shelf-heading-${shelf.id}`}
                  data-testid={`shelf-title-${shelf.id}`}
                  className="font-display text-lg font-semibold tracking-wide text-slate-100 sm:text-xl"
                >
                  {displayTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  data-testid={`rename-shelf-${shelf.id}`}
                  aria-label={`Rename ${displayTitle} shelf`}
                  title={`Rename ${displayTitle} shelf`}
                  className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <span className="text-xs text-slate-400">
              {t(shelf.sourceLabel)}
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span className="tabular-nums">{books.length.toLocaleString(language)}</span>{' '}
              {t(books.length === 1 ? 'volume' : 'volumes')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">{t(shelf.description)}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <ArrowUpDown
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-amber-400/80"
              aria-hidden="true"
            />
            <label htmlFor={`sort-shelf-${shelf.id}`} className="sr-only">
              Sort {displayTitle}
            </label>
            <select
              id={`sort-shelf-${shelf.id}`}
              aria-label={`Sort ${displayTitle}`}
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as ShelfSortOption)}
              className="cursor-pointer rounded-md border border-white/10 bg-slate-900/80 py-1.5 pr-7 pl-8 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <option value="recent">{t("Recently Added")}</option>
              <option value="alphabetical">{t("Alphabetical")}</option>
              <option value="progress">{t("Progress")}</option>
            </select>
          </div>

          {books.length > 0 && (
            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={() => scrollShelf('left')}
                aria-label={`Scroll ${displayTitle} left`}
                className="rounded-md border border-white/10 bg-slate-900/70 p-1.5 text-slate-300 transition-colors hover:border-amber-500/40 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollShelf('right')}
                aria-label={`Scroll ${displayTitle} right`}
                className="rounded-md border border-white/10 bg-slate-900/70 p-1.5 text-slate-300 transition-colors hover:border-amber-500/40 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tactile Shelf Cabinet */}
      <div
        className="shelf-cabinet-stage"
        onDragOver={handleShelfDragOver}
        onDragLeave={handleShelfDragLeave}
        onDrop={handleShelfDrop}
        data-testid={`shelf-dropzone-${shelf.id}`}
        data-drop-active={isDragOver ? 'true' : 'false'}
      >
        <div
          style={
            {
            } as React.CSSProperties
          }
          className={`relative rounded-t-xl border border-b-0 transition-all ${
            isDragOver
              ? 'border-amber-400/80 ring-2 ring-amber-400/45 shadow-[0_0_28px_rgba(245,158,11,0.22)]'
              : 'border-white/10'
          }`}
        >
          {/* Smoked glass & wood recess */}
          <div
            className={`shelf-recess relative overflow-hidden rounded-t-xl px-4 pb-0 sm:px-6 ${
              shelf.id === 'recently-read' && books.length === 0
                ? 'min-h-[120px] pt-5'
                : 'min-h-[268px] pt-10'
            }`}
          >
            {/* Generated Custom Atmospheric Shelf Background Texture */}
            {texturePreset.imagePath && (
              <img
                src={texturePreset.imagePath}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                data-testid={`shelf-texture-img-${shelf.id}`}
                className="shelf-texture-layer pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center opacity-80"
              />
            )}
            <div
              aria-hidden="true"
              style={{ background: texturePreset.overlayGradient }}
              className="pointer-events-none absolute inset-0 z-0 transition-all duration-500"
            />

            {/* Time-of-day nocturnal warmth / daylight balance wash */}
            <div
              aria-hidden="true"
              className="shelf-warmth-wash pointer-events-none absolute inset-0 z-[1]"
            />

            <div aria-hidden="true" className="nexshelf-shelf-watermark pointer-events-none absolute inset-0 z-[2]" />

            {/* Top-down ambient reading lamp illumination */}
            <div
              aria-hidden="true"
              className={`shelf-lamp-glow shelf-lamp-parallax pointer-events-none absolute -inset-4 z-[2] ${
                lampWarmth ? 'opacity-100' : 'opacity-30'
              }`}
            />

            {isDragOver && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute top-3 right-4 z-30 rounded-md border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur-sm"
              >
                Drop to move to {displayTitle}
              </div>
            )}

          {/* Subtle brass lamp fixture bar at top center */}
          <div
            aria-hidden="true"
            className={`relative z-10 mx-auto mb-2 h-1 w-32 rounded-full transition-opacity ${
              lampWarmth
                ? 'bg-gradient-to-r from-transparent via-amber-400/75 to-transparent shadow-[0_2px_18px_rgba(245,158,11,0.55)]'
                : 'bg-white/10'
            }`}
          />

          {books.length === 0 && !isLoading ? (
            <div
              className={`relative z-10 flex flex-col items-center justify-center text-center ${
                shelf.id === 'recently-read' ? 'min-h-[82px] py-3' : 'min-h-[205px] py-6'
              }`}
            >
              <div className="rounded-xl border border-white/10 bg-[#080B12]/75 px-5 py-3 shadow-lg backdrop-blur-xs">
                <p className="text-sm font-medium text-slate-200">
                  {shelf.id === 'personal'
                    ? `${displayTitle} is waiting for its first volume.`
                    : shelf.id === 'recently-read'
                      ? t("No books opened yet.")
                      : t("No volumes match this filter on this shelf.")}
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-300/90">
                  {shelf.id === 'personal'
                    ? 'Import a .txt, .md, or .html manuscript or drag any spine onto this shelf.'
                    : shelf.id === 'recently-read'
                      ? 'Select any spine from the library shelves below to track your reading history here.'
                      : 'Try clearing the search query or dragging a book spine onto this shelf.'}
                </p>
                {shelf.id === 'personal' && onOpenUpload && (
                  <button
                    type="button"
                    onClick={onOpenUpload}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Manuscript
                  </button>
                )}
              </div>
            </div>
          ) : listView ? (
            <ul className="relative z-10 grid gap-2 pb-5 sm:grid-cols-2 xl:grid-cols-3">
              {books.map(book => (
                <li key={book.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="flex w-full items-start gap-3 rounded-lg border border-white/10 bg-slate-950/85 px-3 py-2.5 text-left hover:border-amber-400/50 focus-visible:outline-2 focus-visible:outline-amber-300"
                  >
                    <NexShelfLogo className="mt-0.5 h-5 w-5 shrink-0" />
                    <span className="min-w-0 break-words">
                      <span className="block text-sm font-semibold text-slate-100">{book.title}</span>
                      <span className="block text-xs text-slate-300">{book.author} · {book.source}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div
              ref={scrollRef}
              onScroll={() => setHoveredSpine(null)}
              className="shelf-scroll shelf-perspective relative z-10 flex items-end overflow-x-auto pt-6 pb-0"
            >
              <div className="flex items-end gap-2 sm:gap-2.5">
                {books.map((book) => (
                  <BookSpine
                    key={book.id}
                    book={book}
                    progress={progressMap[book.id]}
                    isBookmarked={bookmarkedIds.has(book.id)}
                    isDragging={draggedBookId === book.id}
                    onOpen={onOpenBook}
                    onHoverChange={setHoveredSpine}
                    onDragStartBook={onDragStartBook}
                    onDragEndBook={onDragEndBook}
                  />
                ))}

                {/* Subtle skeleton spines while live API hydrates */}
                {isLoading &&
                  Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={`skel-${idx}`}
                      aria-hidden="true"
                      style={{ height: `${206 + (idx % 3) * 14}px`, width: '44px' }}
                      className="shrink-0 rounded-t-[3px] border-x border-t border-white/10 bg-slate-800/55"
                    />
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Smoked Walnut Plank & Beveled Lip */}
        <div aria-hidden="true" className="walnut-plank h-3.5 w-full" />
        <div aria-hidden="true" className="walnut-lip h-2.5 w-full rounded-b-lg" />
        </div>
      </div>
    </section>
  );
};
