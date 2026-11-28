import React, { useMemo, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import type { BookmarkRibbonState } from '../types/library';
import {
  clampRibbonCoords,
  getRibbonDisplayHorizontalPercent,
  isRibbonVisibleOnSpread,
  resolveRibbonDropTarget,
  RIBBON_MIN_DROP_PX,
} from '../utils/bookHelpers';

interface BookmarkRibbonProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  ribbonState: BookmarkRibbonState;
  currentIndex: number;
  totalPages: number;
  isMobile: boolean;
  onCommitRibbon: (next: {
    markedPageIndex: number | null;
    horizontalPercent: number;
    dropPx: number;
  }) => void;
  onJumpToPage: (pageIndex: number) => void;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  startPct: number;
  startDropPx: number;
  moved: boolean;
}

export const BookmarkRibbon: React.FC<BookmarkRibbonProps> = ({
  containerRef,
  ribbonState,
  currentIndex,
  totalPages,
  isMobile,
  onCommitRibbon,
  onJumpToPage,
}) => {
  const [dragCoords, setDragCoords] = useState<{
    horizontalPercent: number;
    dropPx: number;
    tiltDeg: number;
  } | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const dragRef = useRef<DragSession | null>(null);

  const isVisibleOnCurrentSpread = isRibbonVisibleOnSpread(
    ribbonState.markedPageIndex,
    currentIndex,
    isMobile
  );

  const restingHorizontalPct = useMemo(() => {
    if (ribbonState.markedPageIndex === null) return 50;
    if (!isVisibleOnCurrentSpread) {
      return clampRibbonCoords(ribbonState.horizontalPercent, RIBBON_MIN_DROP_PX)
        .horizontalPercent;
    }
    return getRibbonDisplayHorizontalPercent(
      ribbonState.markedPageIndex,
      ribbonState.horizontalPercent,
      currentIndex,
      isMobile
    );
  }, [
    ribbonState.markedPageIndex,
    ribbonState.horizontalPercent,
    isVisibleOnCurrentSpread,
    currentIndex,
    isMobile,
  ]);

  const restingDropPx = useMemo(() => {
    if (ribbonState.markedPageIndex === null) {
      return isHovered ? 60 : RIBBON_MIN_DROP_PX;
    }
    if (!isVisibleOnCurrentSpread) {
      return isHovered ? 56 : 44;
    }
    return Math.max(88, ribbonState.dropPx);
  }, [ribbonState.markedPageIndex, ribbonState.dropPx, isVisibleOnCurrentSpread, isHovered]);

  const activePct = dragCoords ? dragCoords.horizontalPercent : restingHorizontalPct;
  const activeDropPx = dragCoords ? dragCoords.dropPx : restingDropPx;
  const activeTiltDeg = dragCoords ? dragCoords.tiltDeg : isHovered && !isVisibleOnCurrentSpread ? -1.5 : 0;

  const dragPreview = useMemo(() => {
    if (!dragCoords) return null;
    return resolveRibbonDropTarget({
      horizontalPercent: dragCoords.horizontalPercent,
      dropPx: dragCoords.dropPx,
      currentIndex,
      totalPages,
      isMobile,
    });
  }, [dragCoords, currentIndex, totalPages, isMobile]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    e.currentTarget.setPointerCapture(e.pointerId);
    const startDrop = isVisibleOnCurrentSpread ? restingDropPx : 56;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      startPct: restingHorizontalPct,
      startDropPx: startDrop,
      moved: false,
    };

    setDragCoords({
      horizontalPercent: restingHorizontalPct,
      dropPx: startDrop,
      tiltDeg: 0,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const dxTotal = e.clientX - session.startX;
    const dyTotal = e.clientY - session.startY;
    if (!session.moved && Math.hypot(dxTotal, dyTotal) > 5) {
      session.moved = true;
    }

    const containerWidth = containerRef.current?.getBoundingClientRect().width || 960;
    const rawPct = session.startPct + (dxTotal / containerWidth) * 100;
    const rawDrop = session.startDropPx + dyTotal;
    const clamped = clampRibbonCoords(rawPct, rawDrop);

    const dxStep = e.clientX - session.lastX;
    session.lastX = e.clientX;
    const tiltDeg = Math.max(-8, Math.min(8, dxStep * 0.55));

    setDragCoords({
      horizontalPercent: clamped.horizontalPercent,
      dropPx: clamped.dropPx,
      tiltDeg,
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const currentDrag = dragCoords;
    setDragCoords(null);

    if (cancelled) return;

    if (!session.moved) {
      // Tap/click behavior:
      if (ribbonState.markedPageIndex !== null && !isVisibleOnCurrentSpread) {
        onJumpToPage(ribbonState.markedPageIndex);
        return;
      }
      if (ribbonState.markedPageIndex === null) {
        const defaultPct = isMobile ? 76 : 80;
        const resolved = resolveRibbonDropTarget({
          horizontalPercent: defaultPct,
          dropPx: 128,
          currentIndex,
          totalPages,
          isMobile,
        });
        onCommitRibbon(resolved);
      }
      return;
    }

    if (currentDrag) {
      const resolved = resolveRibbonDropTarget({
        horizontalPercent: currentDrag.horizontalPercent,
        dropPx: currentDrag.dropPx,
        currentIndex,
        totalPages,
        isMobile,
      });
      onCommitRibbon(resolved);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (ribbonState.markedPageIndex !== null && !isVisibleOnCurrentSpread) {
        onJumpToPage(ribbonState.markedPageIndex);
        return;
      }
      if (ribbonState.markedPageIndex === null) {
        const resolved = resolveRibbonDropTarget({
          horizontalPercent: isMobile ? 76 : 80,
          dropPx: 128,
          currentIndex,
          totalPages,
          isMobile,
        });
        onCommitRibbon(resolved);
      } else {
        onCommitRibbon({
          markedPageIndex: null,
          horizontalPercent: 50,
          dropPx: RIBBON_MIN_DROP_PX,
        });
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onCommitRibbon({
        markedPageIndex: null,
        horizontalPercent: 50,
        dropPx: RIBBON_MIN_DROP_PX,
      });
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isMobile) {
      e.preventDefault();
      const targetPct = e.key === 'ArrowLeft' ? 26 : 78;
      const resolved = resolveRibbonDropTarget({
        horizontalPercent: targetPct,
        dropPx: Math.max(116, ribbonState.dropPx),
        currentIndex,
        totalPages,
        isMobile,
      });
      onCommitRibbon(resolved);
    }
  };

  const isDragging = dragCoords !== null;
  const isMarked = ribbonState.markedPageIndex !== null;
  const isTuckedAway = isMarked && !isVisibleOnCurrentSpread && !isDragging;

  const ariaLabel = isTuckedAway
    ? `Bookmark ribbon marking Page ${ribbonState.markedPageIndex}. Click to jump to Page ${ribbonState.markedPageIndex} or drag onto this spread.`
    : isMarked
      ? `Bookmark ribbon marking Page ${ribbonState.markedPageIndex}. Drag horizontally or vertically to reposition, or drag up to tuck.`
      : 'Bookmark ribbon at spine. Drag down onto a page to mark it.';

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="bookmark-ribbon"
      data-marked-page={
        ribbonState.markedPageIndex !== null ? String(ribbonState.markedPageIndex) : ''
      }
      data-dragging={isDragging ? 'true' : 'false'}
      aria-label={ariaLabel}
      title={
        isTuckedAway
          ? `Marked: Page ${ribbonState.markedPageIndex} (click to jump, or drag)`
          : isMarked
            ? `Marking Page ${ribbonState.markedPageIndex} · Drag to move or pull up to clear`
            : 'Drag ribbon onto a page to bookmark'
      }
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onKeyDown={handleKeyDown}
      className={`group absolute -top-1 z-30 flex -translate-x-1/2 flex-col items-center touch-none select-none focus-visible:outline-2 focus-visible:outline-amber-400 ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        left: `${activePct}%`,
        transition: isDragging
          ? 'none'
          : 'left 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms ease',
        transform: `rotate(${activeTiltDeg}deg) scale(${isDragging ? 1.04 : 1})`,
        transformOrigin: 'top center',
      }}
    >
      {/* Brass headband anchor clasp */}
      <div
        aria-hidden="true"
        className="h-2 w-8 rounded-t-sm border border-amber-300/40 bg-gradient-to-b from-amber-300/80 via-amber-500/75 to-amber-700/85 shadow-sm"
      />

      {/* Woven silk ribbon body with swallowtail V-cut */}
      <div
        className="relative flex w-7 flex-col items-center justify-end pb-4"
        style={{
          height: `${activeDropPx}px`,
          transition: isDragging
            ? 'none'
            : 'height 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
          clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 12px), 0 100%)',
          backgroundImage: [
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 3px)',
            'linear-gradient(90deg, #5C0B22 0%, #9F1239 24%, #E11D48 48%, #9F1239 76%, #50091D 100%)',
          ].join(', '),
          opacity: isTuckedAway ? 0.85 : 1,
          filter: isDragging
            ? 'drop-shadow(0 14px 16px rgba(0, 0, 0, 0.55))'
            : 'drop-shadow(0 6px 8px rgba(0, 0, 0, 0.42))',
        }}
      >
        {/* Gold-thread woven selvedge stitching along both edges */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-[2px] w-px bg-amber-300/45"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-[2px] w-px bg-amber-300/45"
        />

        {/* Foil bookmark emblem & page number near tail */}
        <div className="relative z-10 flex flex-col items-center gap-0.5 text-amber-200/95">
          <Bookmark className="h-3 w-3 drop-shadow" aria-hidden="true" />
          {((isDragging && dragPreview?.markedPageIndex != null) ||
            (!isDragging && ribbonState.markedPageIndex !== null)) && (
            <span className="text-[9px] font-bold tracking-tight text-amber-100 tabular-nums drop-shadow">
              {isDragging
                ? `p.${dragPreview?.markedPageIndex}`
                : `p.${ribbonState.markedPageIndex}`}
            </span>
          )}
        </div>
      </div>

      {/* Live drag feedback badge */}
      {isDragging && dragPreview && (
        <div
          aria-live="polite"
          className="pointer-events-none mt-1.5 rounded-md border border-amber-400/45 bg-slate-950/90 px-2 py-0.5 text-[11px] font-semibold text-amber-200 whitespace-nowrap shadow-lg backdrop-blur-sm tabular-nums"
        >
          {dragPreview.markedPageIndex !== null
            ? dragPreview.markedPageIndex === 0
              ? 'Mark Title Page'
              : `Mark Page ${dragPreview.markedPageIndex}`
            : 'Tuck Ribbon'}
        </div>
      )}

      {/* Subtle hover hint when ribbon is parked at spine */}
      {!isDragging && !isMarked && isHovered && (
        <div className="pointer-events-none mt-1 rounded-md border border-white/15 bg-slate-950/85 px-2 py-0.5 text-[10px] font-medium text-slate-200 whitespace-nowrap shadow-md">
          Drag onto page
        </div>
      )}
    </div>
  );
};
