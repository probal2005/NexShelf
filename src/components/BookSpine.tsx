import { NexShelfLogo } from './NexShelfLogo';
import React, { useRef } from 'react';
import type { Book, ReadingProgress } from '../types/library';
import { computeSpineGeometry, extractAuthorSurname } from '../utils/bookHelpers';

export interface HoveredSpinePayload {
  book: Book;
  progress?: ReadingProgress | null;
  rect: DOMRect;
}

interface BookSpineProps {
  book: Book;
  progress?: ReadingProgress | null;
  isBookmarked?: boolean;
  isDragging?: boolean;
  onOpen: (book: Book) => void;
  onHoverChange?: (payload: HoveredSpinePayload | null) => void;
  onDragStartBook?: (bookId: string) => void;
  onDragEndBook?: () => void;
}

export const BookSpine: React.FC<BookSpineProps> = ({
  book,
  progress,
  isBookmarked,
  isDragging = false,
  onOpen,
  onHoverChange,
  onDragStartBook,
  onDragEndBook,
}) => {
  const btnRef = useRef<HTMLDivElement | null>(null);
  const { heightPx, widthPx, bandCount } = computeSpineGeometry(
    book.pageCountEstimate,
    book.id
  );
  const surname = extractAuthorSurname(book.author);
  const accentColor = book.spineAccent || '#FBBF24';

  const percentRead =
    progress && progress.totalPages > 1
      ? Math.min(100, Math.round(((progress.pageIndex + 1) / progress.totalPages) * 100))
      : 0;

  const notifyHover = (entering: boolean) => {
    if (!onHoverChange) return;
    if (entering && btnRef.current) {
      onHoverChange({
        book,
        progress,
        rect: btnRef.current.getBoundingClientRect(),
      });
    } else {
      onHoverChange(null);
    }
  };

  const handleActivate = () => {
    notifyHover(false);
    onOpen(book);
  };

  return (
    <div
      className={`relative flex shrink-0 items-end transition-opacity ${
        isDragging ? 'opacity-45' : 'opacity-100'
      }`}
    >
      <div
        ref={btnRef}
        role="button"
        tabIndex={0}
        draggable
        data-testid={`book-spine-${book.id}`}
        onDragStart={(e) => {
          notifyHover(false);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', book.id);
          onDragStartBook?.(book.id);
        }}
        onDragEnd={() => {
          onDragEndBook?.();
        }}
        onClick={handleActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            handleActivate();
          }
        }}
        onMouseEnter={() => notifyHover(true)}
        onMouseLeave={() => notifyHover(false)}
        onFocus={() => notifyHover(true)}
        onBlur={() => notifyHover(false)}
        aria-label={`Open ${book.title} ${surname}`}
        aria-description={`By ${book.author}`}
        style={{
          height: `${heightPx}px`,
          width: `${widthPx}px`,
          backgroundColor: book.spineColor,
          backgroundImage:
            'linear-gradient(90deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 22%, rgba(0,0,0,0.08) 72%, rgba(0,0,0,0.42) 100%)',
        }}
        className="book-spine-btn group relative flex cursor-grab select-none flex-col items-center justify-between overflow-hidden rounded-t-[3px] rounded-b-[2px] border-x border-t border-white/15 px-1 py-2.5 text-center active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >
        {/* Top bookmark ribbon tip if bookmarked */}
        {isBookmarked && (
          <span
            aria-hidden="true"
            className="absolute top-0 right-1.5 h-3.5 w-1.5 bg-amber-400 shadow-sm"
            style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%)' }}
          />
        )}

        {/* Top raised spine bands */}
        <div className="flex w-full flex-col gap-1 px-0.5" aria-hidden="true">
          <span data-testid="book-spine-mark" className="mr-1.5 self-end rounded-sm bg-slate-950/75 p-0.5">
            <NexShelfLogo className="h-3.5 w-3.5" />
          </span>
          <span
            className="block h-[2px] w-full opacity-75"
            style={{ backgroundColor: accentColor }}
          />
          {bandCount === 3 && (
            <span
              className="block h-[1px] w-full opacity-45"
              style={{ backgroundColor: accentColor }}
            />
          )}
        </div>

        {/* Vertical embossed book title */}
        <div className="my-2 flex flex-1 items-center justify-center overflow-hidden">
          <span
            className="spine-vertical-text font-display max-h-[128px] overflow-hidden text-[11px] font-semibold tracking-wider text-ellipsis whitespace-nowrap drop-shadow-sm"
            style={{ color: accentColor }}
          >
            {book.title}
          </span>
        </div>

        {/* Author surname & bottom bands */}
        <div className="flex w-full flex-col items-center gap-1.5 px-0.5">
          <span className="max-w-full truncate text-[8.5px] font-semibold tracking-tight text-slate-200/90 uppercase">
            {surname}
          </span>
          <span
            aria-hidden="true"
            className="block h-[2px] w-full opacity-75"
            style={{ backgroundColor: accentColor }}
          />
          {percentRead > 0 && (
            <span
              aria-hidden="true"
              className="block h-[2px] w-full bg-emerald-400/90"
            />
          )}
        </div>
      </div>
    </div>
  );
};
