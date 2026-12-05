import { useLocale } from '../utils/locale';
import { useModalFocus } from '../utils/useModalFocus';
import { NexShelfLogo } from './NexShelfLogo';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  DownloadCloud,
  ExternalLink,
  Folder,
  List,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Speech,
  Square,
  StickyNote,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  Book,
  BookmarkRibbonState,
  FontSizeOption,
  PageNote,
  PaperTheme,
  ReaderEnvironment,
  ReaderPreferences,
  ReadingCollection,
} from '../types/library';
import {
  extractSpreadSpeechText,
  formatFocusDuration,
  listSortedPageNotes,
  MAX_PAGE_NOTE_LENGTH,
  PAPER_THEME_LIST,
  PAPER_THEMES,
  READER_ENVIRONMENT_LIST,
  READER_ENVIRONMENTS,
  resolvePaperTheme,
  resolveReaderEnvironment,
  RIBBON_MIN_DROP_PX,
} from '../utils/bookHelpers';
import {
  clampPageIndex,
  paginateText,
  stepPageIndex,
} from '../utils/paginationEngine';
import { fetchRemoteBookText } from '../services/gutendexApi';
import {
  deleteBookPageNote,
  getBookBookmarks,
  getBookPageNotes,
  getBookProgress,
  loadAllReadingProgressFromDb,
  loadBookmarkRibbon,
  recordDailyReadingDuration,
  saveBookmarkRibbon,
  saveBookPageNote,
  saveBookProgress,
  recordBookPageTurn,
  toggleBookBookmark,
} from '../services/storageService';
import {
  playBookCloseSound,
  playBookOpenSound,
  playPageFlipSound,
} from '../utils/soundSynthesizer';
import { FlipBookCanvas } from './FlipBookCanvas';
import {
  type AnchorRect,
  lookupWordDefinition,
} from '../services/dictionaryApi';
import {
  DictionaryPopover,
  type DictionarySessionState,
} from './DictionaryPopover';

interface BookReaderModalProps {
  book: Book;
  initialPage?: number;
  preferences: ReaderPreferences;
  collections?: ReadingCollection[];
  onToggleBookInCollection?: (collectionId: string, bookId: string) => void;
  onUpdatePreferences: (next: ReaderPreferences) => void;
  onBookContentLoaded: (book: Book, fullText: string) => Promise<void>;
  onProgressChange?: () => void;
  onDeletePersonalBook?: (bookId: string) => Promise<void>;
  onClose: () => void;
}

export const BookReaderModal: React.FC<BookReaderModalProps> = ({
  book,
  initialPage,
  preferences,
  collections = [],
  onToggleBookInCollection,
  onUpdatePreferences,
  onBookContentLoaded,
  onProgressChange,
  onDeletePersonalBook,
  onClose,
}) => {
  const { t } = useLocale();
  const modalRef = useModalFocus();
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const [tocOpen, setTocOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [isFetchingFull, setIsFetchingFull] = useState(false);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);
  const [deletingBook, setDeletingBook] = useState(false);

  const previewEdition = Boolean(book.textUrl && !book.isFullTextLoaded);
  const positionId = previewEdition ? `${book.id}-preview-edition` : book.id;
  const [bookmarks, setBookmarks] = useState<number[]>(() => getBookBookmarks(positionId));
  const [pageNotes, setPageNotes] = useState<Record<number, PageNote>>(() =>
    getBookPageNotes(positionId)
  );
  const [ribbonState, setRibbonState] = useState<BookmarkRibbonState>(() => ({
    bookId: positionId,
    markedPageIndex: null,
    horizontalPercent: 50,
    dropPx: RIBBON_MIN_DROP_PX,
    updatedAt: 0,
  }));
  const [focusElapsedMs, setFocusElapsedMs] = useState<number>(0);
  const [focusRunning, setFocusRunning] = useState<boolean>(true);

  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speechStatus, setSpeechStatus] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [dictionarySession, setDictionarySession] =
    useState<DictionarySessionState | null>(null);
  const dictionaryAbortRef = useRef<AbortController | null>(null);
  const speechSessionRef = useRef(0);
  const autoTurnRef = useRef(Boolean(preferences.autoTurnPages));
  const speechRateRef = useRef(preferences.speechRate ?? 1);
  const speechVoiceUriRef = useRef(preferences.speechVoiceURI || '');
  const lastFlushedSecondsRef = useRef(0);
  const latestFocusElapsedMsRef = useRef(0);
  const onProgressChangeRef = useRef(onProgressChange);

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange;
  }, [onProgressChange]);

  useEffect(() => {
    autoTurnRef.current = Boolean(preferences.autoTurnPages);
    speechRateRef.current = preferences.speechRate ?? 1;
    speechVoiceUriRef.current = preferences.speechVoiceURI || '';
  }, [preferences.autoTurnPages, preferences.speechRate, preferences.speechVoiceURI]);

  // Track responsive viewport width for 2-page vs 1-page pagination
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Use the same page boundaries for every viewport and font preference.
  const paginated = useMemo(
    () =>
      paginateText(book.content, {
        fontSize: 'medium',
        isMobile: false,
        bookTitle: book.title,
      }),
    [book.content, book.title]
  );

  const [pageIndex, setPageIndex] = useState<number>(() => {
    if (typeof initialPage === 'number' && Number.isFinite(initialPage)) {
      return clampPageIndex(initialPage, paginated.pages.length, isMobile);
    }
    const legacy = getBookProgress(book.id);
    const saved = previewEdition
      ? getBookProgress(positionId) ?? (legacy?.totalPages === paginated.pages.length ? legacy : null)
      : (!book.isFullTextLoaded || book.isPersonal || !book.textUrl ||
          legacy?.totalPages === paginated.pages.length ? legacy : null);
    if (!saved) return 0;
    return clampPageIndex(saved.pageIndex, paginated.pages.length, isMobile);
  });
  const [noteTargetPage, setNoteTargetPage] = useState<number>(pageIndex);
  const [noteDraft, setNoteDraft] = useState<string>(() => pageNotes[pageIndex]?.text || '');

  // Clamp current page when font size or mobile mode changes page count
  useEffect(() => {
    setPageIndex((prev) => clampPageIndex(prev, paginated.pages.length, isMobile));
  }, [paginated.pages.length, isMobile]);

  // Hydrate page notes from ReadingProgress metadata (including IndexedDB) when book opens
  useEffect(() => {
    let cancelled = false;
    setPageNotes(getBookPageNotes(positionId));
    void loadAllReadingProgressFromDb().then((allProgress) => {
      if (cancelled) return;
      const dbNotes = allProgress[positionId]?.notes;
      if (dbNotes) {
        setPageNotes({ ...dbNotes });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [positionId]);

  // Keep noteTargetPage aligned to visible spread when turning pages
  useEffect(() => {
    const visibleMax = isMobile ? pageIndex : Math.min(paginated.pages.length - 1, pageIndex + 1);
    if (noteTargetPage < pageIndex || noteTargetPage > visibleMax) {
      setNoteTargetPage(pageIndex);
    }
  }, [pageIndex, isMobile, paginated.pages.length, noteTargetPage]);

  // Sync editor draft with saved note for the targeted page
  useEffect(() => {
    setNoteDraft(pageNotes[noteTargetPage]?.text || '');
  }, [noteTargetPage, pageNotes]);

  // Play soft opening sound on mount
  useEffect(() => {
    playBookOpenSound(preferences.soundMuted);
  }, []);

  // Persist reading progress
  useEffect(() => {
    saveBookProgress(positionId, pageIndex, paginated.pages.length);
    onProgressChange?.();
  }, [positionId, pageIndex, paginated.pages.length, onProgressChange]);

  // Load saved silk bookmark ribbon state from IndexedDB for this book
  useEffect(() => {
    let cancelled = false;
    setRibbonState({
      bookId: positionId,
      markedPageIndex: null,
      horizontalPercent: 50,
      dropPx: RIBBON_MIN_DROP_PX,
      updatedAt: 0,
    });
    void loadBookmarkRibbon(positionId).then((saved) => {
      if (cancelled || !saved) return;
      setRibbonState(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [positionId]);

  // Reset Focus Session elapsed time when switching books and flush remainder on unmount
  useEffect(() => {
    lastFlushedSecondsRef.current = 0;
    latestFocusElapsedMsRef.current = 0;
    setFocusElapsedMs(0);
    setFocusRunning(true);

    const activeId = book.id;
    return () => {
      const totalSeconds = Math.floor(latestFocusElapsedMsRef.current / 1000);
      const delta = totalSeconds - lastFlushedSecondsRef.current;
      if (delta >= 1) {
        lastFlushedSecondsRef.current = totalSeconds;
        void recordDailyReadingDuration(activeId, delta).then(() => {
          onProgressChangeRef.current?.();
        });
      }
    };
  }, [book.id]);

  // Persist active reading duration periodically every 5s
  useEffect(() => {
    latestFocusElapsedMsRef.current = focusElapsedMs;
    const totalSeconds = Math.floor(focusElapsedMs / 1000);
    const delta = totalSeconds - lastFlushedSecondsRef.current;
    if (delta >= 5) {
      lastFlushedSecondsRef.current = totalSeconds;
      void recordDailyReadingDuration(book.id, delta).then(() => {
        onProgressChangeRef.current?.();
      });
    }
  }, [focusElapsedMs, book.id]);

  // Track Focus Session elapsed reading time for the active book while visible and running
  useEffect(() => {
    if (!focusRunning) return;

    let lastTick = Date.now();
    const intervalId = window.setInterval(() => {
      const now = Date.now();
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setFocusElapsedMs((prev) => prev + Math.max(0, now - lastTick));
      }
      lastTick = now;
    }, 500);

    const onVisibilityChange = () => {
      lastTick = Date.now();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [focusRunning, book.id]);

  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  // Populate Web Speech API voices
  useEffect(() => {
    if (!speechSupported) return;
    const synth = window.speechSynthesis;
    const syncVoices = () => {
      const voices = synth.getVoices();
      setAvailableVoices(voices);
    };
    syncVoices();
    synth.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [speechSupported]);

  const stopSpeech = useCallback(() => {
    speechSessionRef.current += 1;
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeechStatus('idle');
  }, [speechSupported]);

  const closeDictionary = useCallback(() => {
    dictionaryAbortRef.current?.abort();
    dictionaryAbortRef.current = null;
    setDictionarySession(null);
  }, []);

  // Cancel any active speech synthesis or dictionary lookup when switching books or unmounting
  useEffect(() => {
    setDictionarySession(null);
    return () => {
      speechSessionRef.current += 1;
      dictionaryAbortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [book.id]);

  const handleClose = () => {
    const totalSeconds = Math.floor(latestFocusElapsedMsRef.current / 1000);
    const delta = totalSeconds - lastFlushedSecondsRef.current;
    if (delta >= 1) {
      lastFlushedSecondsRef.current = totalSeconds;
      void recordDailyReadingDuration(book.id, delta).then(() => {
        onProgressChangeRef.current?.();
      });
    }
    stopSpeech();
    closeDictionary();
    playBookCloseSound(preferences.soundMuted);
    onClose();
  };

  const handleTurnPage = (direction: 'next' | 'prev') => {
    const nextIdx = stepPageIndex(pageIndex, direction, paginated.pages.length, isMobile);
    if (nextIdx === pageIndex) return;

    closeDictionary();
    if (speechStatus !== 'idle') {
      stopSpeech();
    }
    playPageFlipSound(preferences.soundMuted);
    setFlipDirection(direction);
    recordBookPageTurn(positionId, pageIndex, nextIdx, paginated.pages.length);
    setPageIndex(nextIdx);

    window.setTimeout(() => {
      setFlipDirection(null);
    }, 440);
  };

  const handleWordSelection = useCallback(
    (selection: { word: string; anchorRect: AnchorRect } | null) => {
      if (!selection) {
        closeDictionary();
        return;
      }
      dictionaryAbortRef.current?.abort();
      dictionaryAbortRef.current = null;
      setDictionarySession({
        word: selection.word,
        anchorRect: selection.anchorRect,
        mode: 'trigger',
        isLoading: false,
        result: null,
      });
    },
    [closeDictionary]
  );

  const runDictionaryLookup = useCallback(
    async (word: string, anchorRect: AnchorRect) => {
      dictionaryAbortRef.current?.abort();
      const controller = new AbortController();
      dictionaryAbortRef.current = controller;

      setDictionarySession({
        word,
        anchorRect,
        mode: 'lookup',
        isLoading: true,
        result: null,
      });

      try {
        const result = await lookupWordDefinition(word, controller.signal);
        if (controller.signal.aborted) return;
        setDictionarySession((prev) =>
          prev && prev.word === word
            ? { ...prev, mode: 'lookup', isLoading: false, result }
            : prev
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setDictionarySession((prev) =>
          prev && prev.word === word
            ? {
                ...prev,
                mode: 'lookup',
                isLoading: false,
                result: {
                  status: 'error',
                  word,
                  message: 'Unable to reach the Free Dictionary API right now.',
                },
              }
            : prev
        );
      }
    },
    []
  );

  const speakPageAtIndex = useCallback(
    (targetIdx: number) => {
      if (!speechSupported) {
        setSpeechNotice('Web Speech synthesis is unavailable in this browser.');
        return;
      }

      const text = extractSpreadSpeechText(
        paginated.pages,
        targetIdx,
        isMobile,
        book.title
      );
      if (!text) {
        setSpeechStatus('idle');
        return;
      }

      const synth = window.speechSynthesis;
      synth.cancel();
      const sessionId = ++speechSessionRef.current;

      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.rate = Math.min(2, Math.max(0.5, speechRateRef.current || 1));

      const chosenVoiceURI = speechVoiceUriRef.current;
      if (chosenVoiceURI) {
        const voices = synth.getVoices();
        const match = voices.find((v) => v.voiceURI === chosenVoiceURI);
        if (match) {
          utterance.voice = match;
        }
      }

      utterance.onstart = () => {
        if (speechSessionRef.current !== sessionId) return;
        setSpeechStatus('speaking');
        setSpeechNotice(null);
      };

      utterance.onpause = () => {
        if (speechSessionRef.current !== sessionId) return;
        setSpeechStatus('paused');
      };

      utterance.onresume = () => {
        if (speechSessionRef.current !== sessionId) return;
        setSpeechStatus('speaking');
      };

      utterance.onerror = () => {
        if (speechSessionRef.current !== sessionId) return;
        setSpeechStatus('idle');
      };

      utterance.onend = () => {
        if (speechSessionRef.current !== sessionId) return;
        const nextIdx = stepPageIndex(
          targetIdx,
          'next',
          paginated.pages.length,
          isMobile
        );
        if (autoTurnRef.current && nextIdx !== targetIdx) {
          playPageFlipSound(preferences.soundMuted);
          setFlipDirection('next');
          recordBookPageTurn(positionId, targetIdx, nextIdx, paginated.pages.length);
          setPageIndex(nextIdx);
          window.setTimeout(() => {
            setFlipDirection(null);
            if (speechSessionRef.current === sessionId) {
              speakPageAtIndex(nextIdx);
            }
          }, 420);
        } else {
          setSpeechStatus('idle');
        }
      };

      setSpeechStatus('speaking');
      setSpeechNotice(null);
      synth.speak(utterance);
    },
    [
      speechSupported,
      paginated.pages,
      isMobile,
      book.title,
      preferences.soundMuted,
    ]
  );

  const handleToggleSpeech = () => {
    if (!speechSupported) {
      setSpeechNotice('Web Speech synthesis is unavailable in this browser.');
      return;
    }
    const synth = window.speechSynthesis;
    if (speechStatus === 'speaking') {
      synth.pause();
      setSpeechStatus('paused');
      return;
    }
    if (speechStatus === 'paused') {
      synth.resume();
      setSpeechStatus('speaking');
      return;
    }
    speakPageAtIndex(pageIndex);
  };

  // Keyboard navigation (H/L, ArrowLeft/ArrowRight, B for bookmark, Esc to close drawers or reader)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dictionarySession) {
          closeDictionary();
          return;
        }
        if (notesOpen) {
          setNotesOpen(false);
          return;
        }
        if (prefsOpen) {
          setPrefsOpen(false);
          return;
        }
        if (tocOpen) {
          setTocOpen(false);
          return;
        }
        handleClose();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        handleTurnPage('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleTurnPage('prev');
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        handleToggleBookmark();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleToggleBookmark = () => {
    const updated = toggleBookBookmark(positionId, bookmarkedPageOnSpread ?? pageIndex);
    setBookmarks(updated);
    onProgressChange?.();
  };

  const handleCommitRibbon = (next: {
    markedPageIndex: number | null;
    horizontalPercent: number;
    dropPx: number;
  }) => {
    playPageFlipSound(preferences.soundMuted);
    const updated: BookmarkRibbonState = {
      bookId: positionId,
      markedPageIndex: next.markedPageIndex,
      horizontalPercent: next.horizontalPercent,
      dropPx: next.dropPx,
      updatedAt: Date.now(),
    };
    setRibbonState(updated);
    void saveBookmarkRibbon(updated).then(() => {
      onProgressChange?.();
    });
  };

  const handleJumpToPage = (targetPage: number) => {
    closeDictionary();
    playPageFlipSound(preferences.soundMuted);
    setPageIndex(clampPageIndex(targetPage, totalPages, isMobile));
  };

  const handleLoadFullText = async () => {
    if (!book.textUrl || isFetchingFull) return;
    setIsFetchingFull(true);
    setFetchNotice(null);

    try {
      const text = await fetchRemoteBookText(book.textUrl);
      await onBookContentLoaded(book, text);
    } catch (error) {
      setFetchNotice(error instanceof Error ? error.message : 'Could not load text. Showing the offline edition.');
    } finally {
      setIsFetchingFull(false);
    }
  };

  const handleOpenPageNote = useCallback(
    (targetPage?: number) => {
      const nextTarget =
        typeof targetPage === 'number'
          ? Math.max(0, Math.min(paginated.pages.length - 1, targetPage))
          : pageIndex;
      setNoteTargetPage(nextTarget);
      setNoteDraft(pageNotes[nextTarget]?.text || '');
      setNotesOpen(true);
      setTocOpen(false);
      setPrefsOpen(false);
    },
    [pageIndex, pageNotes, paginated.pages.length]
  );

  const handleSavePageNote = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = saveBookPageNote(
      positionId,
      noteTargetPage,
      paginated.pages.length,
      noteDraft
    );
    setPageNotes(updated.notes ? { ...updated.notes } : {});
    onProgressChange?.();
  };

  const handleDeletePageNote = (targetPage: number) => {
    const updated = deleteBookPageNote(positionId, targetPage);
    setPageNotes(updated?.notes ? { ...updated.notes } : {});
    if (targetPage === noteTargetPage) {
      setNoteDraft('');
    }
    onProgressChange?.();
  };

  const sortedNotes = useMemo(
    () =>
      listSortedPageNotes({
        bookId: positionId,
        pageIndex,
        totalPages: paginated.pages.length,
        updatedAt: 0,
        notes: pageNotes,
      }),
    [positionId, pageIndex, pageNotes, paginated.pages.length]
  );

  const hasNoteOnVisibleSpread =
    Boolean(pageNotes[pageIndex]) ||
    (!isMobile && Boolean(pageNotes[pageIndex + 1]));

  const bookmarkedPageOnSpread = bookmarks.includes(pageIndex) ? pageIndex :
    !isMobile && bookmarks.includes(pageIndex + 1) ? pageIndex + 1 : null;
  const isCurrentBookmarked = bookmarkedPageOnSpread !== null;

  const totalPages = paginated.pages.length;
  const maxSpreadStart = isMobile
    ? totalPages - 1
    : totalPages % 2 === 0
      ? totalPages - 2
      : totalPages - 1;

  const progressPct =
    totalPages > 1 ? Math.round((pageIndex / Math.max(1, maxSpreadStart)) * 100) : 100;

  const activeEnvironment = resolveReaderEnvironment(preferences.environment);
  const environmentPreset = READER_ENVIRONMENTS[activeEnvironment];
  const activePaperTheme = resolvePaperTheme(preferences.paperTheme);
  const paperThemePreset = PAPER_THEMES[activePaperTheme];

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Reading ${book.title}`}
      data-reader-environment={activeEnvironment}
      data-paper-theme={activePaperTheme}
      onMouseDown={() => {
        if (dictionarySession) closeDictionary();
      }}
      style={{ backgroundColor: environmentPreset.backdropColor }}
      className="reader-dialog nexshelf-watermark fixed inset-0 z-50 flex h-dvh flex-col overflow-clip backdrop-blur-md transition-[background-color] duration-700"
    >
      {/* Environment Ambient Color Wash */}
      <div
        aria-hidden="true"
        style={{ background: environmentPreset.ambientWash }}
        className="pointer-events-none absolute inset-0 transition-all duration-700"
      />
      {/* Top Reader Toolbar */}
      <header className="reader-toolbar relative z-20 shrink-0 border-b border-white/10 bg-[#0B0F19]/90 px-3 py-2 sm:px-6">
        <div className="reader-toolbar-layout mx-auto flex reader-desktop-width min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="reader-heading flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTocOpen((v) => !v);
                setPrefsOpen(false);
                setNotesOpen(false);
              }}
              aria-expanded={tocOpen}
              aria-label={t("Toggle Table of Contents")}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tocOpen
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Contents</span>
            </button>

            <NexShelfLogo className="h-6 w-6 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display truncate text-sm font-semibold text-slate-100 sm:text-base">
                {book.title}
              </h2>
              <p className="truncate text-xs text-slate-400">
                {book.author} · {book.source}
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t("Close reader")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>

          {/* Reader Controls */}
          <div className="reader-toolbar-controls flex min-w-0 flex-wrap items-center gap-1.5">
            {book.textUrl && book.isFullTextLoaded && (
              <span className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-xs text-emerald-200">Saved offline</span>
            )}
            {book.textUrl && !book.isFullTextLoaded && (
              <button
                type="button"
                onClick={handleLoadFullText}
                disabled={isFetchingFull}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap transition-colors hover:bg-emerald-500/25 disabled:opacity-60"
              >
                <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                {isFetchingFull ? 'Loading Edition...' : 'Load Unabridged Text'}
              </button>
            )}

            {(book.previewUrl || book.archiveUrl) &&
              /^https?:\/\//i.test(book.previewUrl || book.archiveUrl || '') && (
                <a
                  href={book.previewUrl || book.archiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {book.previewUrl ? 'Open Preview' : 'View Archive'}
                </a>
              )}

            {/* Focus Session Timer */}
            {(() => {
              const focusSeconds = Math.floor(focusElapsedMs / 1000);
              return (
                <div
                  role="group"
                  aria-label={`Focus Session timer for ${book.title}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors ${
                    focusRunning
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  <Timer
                    className={`h-3.5 w-3.5 shrink-0 ${
                      focusRunning ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline font-medium text-slate-300">
                    Focus
                  </span>
                  <span
                    data-testid="focus-session-timer"
                    className="font-mono font-semibold tabular-nums"
                  >
                    {formatFocusDuration(focusSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFocusRunning((r) => !r)}
                    aria-label={
                      focusRunning
                        ? 'Pause focus session timer'
                        : 'Resume focus session timer'
                    }
                    title={
                      focusRunning ? 'Pause focus session' : 'Resume focus session'
                    }
                    className="rounded p-0.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    {focusRunning ? (
                      <Pause className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Play className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                  {focusSeconds > 0 && (
                    <button
                      type="button"
                      onClick={() => setFocusElapsedMs(0)}
                      aria-label="Reset focus session timer"
                      title="Reset focus session timer"
                      className="rounded p-0.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Font Size Segmented Control */}
            <div
              role="group"
              aria-label={t("Font size")}
              className="reader-quick-style flex items-center rounded-lg border border-white/10 bg-slate-900 p-0.5 text-xs"
            >
              {(['small', 'medium', 'large'] as FontSizeOption[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onUpdatePreferences({ ...preferences, fontSize: sz })}
                  aria-label={`Font size ${sz}`}
                  className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                    preferences.fontSize === sz
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {sz === 'small' ? 'A-' : sz === 'medium' ? 'A' : 'A+'}
                </button>
              ))}
            </div>

            {/* Paper Theme Switcher */}
            <div
              role="group"
              aria-label={t("Paper theme")}
              className="reader-quick-style flex flex-wrap items-center rounded-lg border border-white/10 bg-slate-900 p-0.5 text-xs"
            >
              {PAPER_THEME_LIST.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ ...preferences, paperTheme: t.id })}
                  className={`rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                    activePaperTheme === t.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Quick Read-Aloud Toggle */}
            <button
              type="button"
              onClick={
                speechStatus === 'speaking'
                  ? stopSpeech
                  : speechStatus === 'paused'
                    ? handleToggleSpeech
                    : handleToggleSpeech
              }
              data-testid="reader-speech-toggle"
              data-speech-status={speechStatus}
              aria-pressed={speechStatus !== 'idle'}
              aria-label={
                speechStatus === 'speaking'
                  ? 'Stop reading page aloud'
                  : 'Read current page aloud'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                speechStatus !== 'idle'
                  ? 'border-emerald-500/55 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              {speechStatus === 'speaking' ? (
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Speech className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              )}
              <span className="hidden md:inline">
                {speechStatus === 'speaking'
                  ? 'Stop Voice'
                  : speechStatus === 'paused'
                    ? 'Resume Voice'
                    : 'Read Aloud'}
              </span>
            </button>

            {/* Reading Preferences Drawer Toggle */}
            <button
              type="button"
              onClick={() => {
                setPrefsOpen((v) => !v);
                setTocOpen(false);
                setNotesOpen(false);
              }}
              aria-expanded={prefsOpen}
              data-testid="reader-preferences-toggle"
              aria-label={t("Open reading preferences drawer")}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                prefsOpen
                  ? 'border-amber-500/55 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Preferences</span>
            </button>

            {/* Page Notes Drawer Toggle */}
            <button
              type="button"
              onClick={() => {
                if (notesOpen) {
                  setNotesOpen(false);
                } else {
                  handleOpenPageNote(pageIndex);
                }
              }}
              aria-expanded={notesOpen}
              data-testid="reader-notes-toggle"
              aria-label={`Open page notes (${sortedNotes.length} saved)`}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                notesOpen || hasNoteOnVisibleSpread
                  ? 'border-amber-500/55 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span className="hidden sm:inline">{t("Notes")}</span>
              {sortedNotes.length > 0 && (
                <span className="rounded bg-white/10 px-1.5 py-0.2 text-[11px] tabular-nums text-amber-200">
                  {sortedNotes.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-pressed={isCurrentBookmarked}
              aria-label={isCurrentBookmarked ? t("Remove bookmark") : t("Bookmark current page")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isCurrentBookmarked
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">
                {isCurrentBookmarked ? 'Bookmarked' : 'Bookmark'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({
                  ...preferences,
                  soundMuted: !preferences.soundMuted,
                })
              }
              aria-label={preferences.soundMuted ? 'Unmute page-flip audio' : 'Mute page-flip audio'}
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 transition-colors hover:bg-white/10"
            >
              {preferences.soundMuted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              )}
            </button>

            {book.isPersonal && onDeletePersonalBook && (
              <button
                type="button"
                disabled={deletingBook}
                onClick={async () => {
                  if (!window.confirm(`Remove “${book.title}” from your library?`)) return;
                  setDeletingBook(true);
                  try {
                    await onDeletePersonalBook(book.id);
                    handleClose();
                  } catch {
                    setFetchNotice('Could not remove this book from browser storage.');
                  } finally {
                    setDeletingBook(false);
                  }
                }}
                aria-label={`Remove ${book.title} from personal shelf`}
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 transition-colors hover:bg-rose-500/20"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}


          </div>
        </div>

        {(fetchNotice || speechNotice) && (
          <div className="mx-auto mt-2 reader-desktop-width text-xs text-emerald-300">
            {speechNotice || fetchNotice}
          </div>
        )}
      </header>

      {/* Main Reader Stage */}
      <div
        style={{ filter: environmentPreset.stageFilter }}
        className="relative z-10 mx-auto flex min-h-0 w-full reader-desktop-width flex-1 items-center justify-center gap-4 overflow-hidden px-2 py-2 transition-[filter] duration-700 sm:px-6"
      >
        {/* Table of Contents & Bookmarks Drawer */}
        {tocOpen && (
          <aside
            aria-label={t("Table of contents and bookmarks")}
            className="absolute top-3 left-3 bottom-3 z-40 flex w-72 max-w-[calc(100%-1.5rem)] shrink-0 flex-col rounded-xl border border-white/15 bg-[#0B0F19]/95 p-4 shadow-2xl backdrop-blur-xl xl:static xl:h-full xl:max-h-[1050px]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                {t("Table of Contents")}
              </h3>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                aria-label={t("Close Table of Contents")}
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex-1 space-y-1 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  setPageIndex(0);
                  setTocOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-white/10"
              >
                <span className="truncate">Title Page & Frontispiece</span>
                <span className="text-slate-400 tabular-nums">0</span>
              </button>

              {paginated.chapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setPageIndex(clampPageIndex(ch.pageIndex, totalPages, isMobile));
                    setTocOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-white/10"
                >
                  <span className="truncate">{ch.title}</span>
                  <span className="shrink-0 text-slate-400 tabular-nums">{ch.pageIndex}</span>
                </button>
              ))}

              {(bookmarks.length > 0 || ribbonState.markedPageIndex !== null) && (
                <div className="mt-4 border-t border-white/10 pt-3">
                  <p className="mb-1.5 px-2 text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                    Saved Bookmarks
                  </p>
                  {ribbonState.markedPageIndex !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        handleJumpToPage(ribbonState.markedPageIndex as number);
                        setTocOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-rose-200 hover:bg-rose-500/15"
                    >
                      <span>Silk Ribbon</span>
                      <span className="tabular-nums">Page {ribbonState.markedPageIndex}</span>
                    </button>
                  )}
                  {bookmarks.map((bm) => (
                    <button
                      key={`bm-${bm}`}
                      type="button"
                      onClick={() => {
                        setPageIndex(clampPageIndex(bm, totalPages, isMobile));
                        setTocOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-amber-200 hover:bg-amber-500/10"
                    >
                      <span>Bookmark</span>
                      <span className="tabular-nums">Page {bm}</span>
                    </button>
                  ))}

                  {collections.length > 0 && onToggleBookInCollection && (
                    <div className="mt-3 border-t border-white/10 pt-2.5">
                      <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        <Folder className="h-3 w-3 text-amber-400" aria-hidden="true" />
                        Add to Collection
                      </p>
                      <div className="flex flex-wrap gap-1.5 px-2">
                        {collections.map((col) => {
                          const assigned = col.bookIds.includes(book.id);
                          return (
                            <button
                              key={`toc-col-${col.id}`}
                              type="button"
                              onClick={() => onToggleBookInCollection(col.id, book.id)}
                              aria-pressed={assigned}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                assigned
                                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                                  : 'border-white/15 bg-white/5 text-slate-300 hover:border-amber-400/40 hover:text-amber-200'
                              }`}
                            >
                              {assigned ? (
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                              ) : (
                                <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                              )}
                              <span>{col.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        <FlipBookCanvas
          book={book}
          pages={paginated.pages}
          currentIndex={pageIndex}
          isMobile={isMobile}
          fontSize={preferences.fontSize}
          paperTheme={activePaperTheme}
          ribbonState={ribbonState}
          flipDirection={flipDirection}
          onTurnPage={handleTurnPage}
          onCommitRibbon={handleCommitRibbon}
          onJumpToPage={handleJumpToPage}
          pageNotes={pageNotes}
          onOpenPageNote={(pg) => handleOpenPageNote(pg)}
          onWordSelection={handleWordSelection}
        />

        {/* Page Notes Drawer */}
        {notesOpen && (
          <aside
            aria-label="Page notes editor and saved notes"
            data-testid="page-notes-drawer"
            className="absolute top-3 right-3 bottom-3 z-40 flex w-[calc(100%-1.5rem)] max-w-[344px] shrink-0 flex-col overflow-y-auto rounded-xl border border-white/15 bg-[#0B0F19]/95 p-4 shadow-2xl backdrop-blur-xl xl:static xl:h-full xl:max-h-[1050px] xl:w-[344px]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <StickyNote className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {t("Page Notes")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNotesOpen(false)}
                aria-label={t("Close Page Notes")}
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-1 flex-col gap-4 text-xs">
              {/* Target Page Selector for 2-page spread */}
              <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">Select Page</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    Editing p. {noteTargetPage}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={t("Choose visible page to annotate")}
                  className="grid grid-cols-2 gap-2"
                >
                  {[pageIndex, ...(isMobile || pageIndex + 1 >= totalPages ? [] : [pageIndex + 1])].map(
                    (pg) => {
                      const active = noteTargetPage === pg;
                      const hasSaved = Boolean(pageNotes[pg]);
                      return (
                        <button
                          key={`note-target-${pg}`}
                          type="button"
                          onClick={() => setNoteTargetPage(pg)}
                          data-testid={`note-target-page-${pg}`}
                          aria-pressed={active}
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                            active
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-white/10 bg-slate-900/75 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span className="tabular-nums">
                            {pg === 0 ? 'Page 0 (Title)' : `Page ${pg}`}
                          </span>
                          {hasSaved && (
                            <span
                              aria-label="Has saved note"
                              className="h-2 w-2 rounded-full bg-amber-400"
                            />
                          )}
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Note Textarea Form */}
                <form onSubmit={handleSavePageNote} className="mt-3 space-y-2.5">
                  <label
                    htmlFor="page-note-textarea"
                    className="block font-medium text-slate-300"
                  >
                    Margin Note for Page {noteTargetPage}
                  </label>
                  <textarea
                    id="page-note-textarea"
                    data-testid="page-note-textarea"
                    rows={4}
                    maxLength={MAX_PAGE_NOTE_LENGTH}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Write a margin note, quote reflection, or study reminder for this page..."
                    className="w-full resize-none rounded-lg border border-white/15 bg-slate-900/90 p-2.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {noteDraft.length}/{MAX_PAGE_NOTE_LENGTH}
                    </span>
                    <div className="flex items-center gap-2">
                      {pageNotes[noteTargetPage] && (
                        <button
                          type="button"
                          onClick={() => handleDeletePageNote(noteTargetPage)}
                          data-testid="delete-page-note-btn"
                          className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20"
                        >
                          Delete
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={!noteDraft.trim() && !pageNotes[noteTargetPage]}
                        data-testid="save-page-note-btn"
                        className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              {/* Saved Notes Index for This Volume */}
              <div className="flex-1 space-y-2 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                  Saved Notes ({sortedNotes.length})
                </p>

                {sortedNotes.length === 0 ? (
                  <p
                    data-testid="page-notes-empty"
                    className="rounded-lg border border-dashed border-white/15 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400"
                  >
                    No notes on this book yet. Save a note above to mark a page and keep it with your reading progress.
                  </p>
                ) : (
                  <ul data-testid="saved-page-notes-list" className="space-y-2">
                    {sortedNotes.map((note) => {
                      const isCurrentTarget = note.pageIndex === noteTargetPage;
                      return (
                        <li
                          key={`saved-note-${note.pageIndex}`}
                          data-testid={`saved-note-item-${note.pageIndex}`}
                          className={`rounded-lg border p-2.5 transition-colors ${
                            isCurrentTarget
                              ? 'border-amber-500/45 bg-amber-500/10'
                              : 'border-white/10 bg-slate-900/65 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleJumpToPage(note.pageIndex);
                                setNoteTargetPage(note.pageIndex);
                              }}
                              className="inline-flex items-center gap-1.5 text-left font-semibold text-amber-300 hover:underline"
                            >
                              <StickyNote className="h-3 w-3" aria-hidden="true" />
                              <span className="tabular-nums">Page {note.pageIndex}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePageNote(note.pageIndex)}
                              aria-label={`Delete note on page ${note.pageIndex}`}
                              className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                          <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-slate-200">
                            {note.text}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Reading Preferences & Web Speech Drawer */}
        {prefsOpen && (
          <aside
            aria-label="Reading preferences and read aloud controls"
            data-testid="reading-preferences-drawer"
            className="absolute top-3 right-3 bottom-3 z-40 flex w-[calc(100%-1.5rem)] max-w-[344px] shrink-0 flex-col overflow-y-auto rounded-xl border border-white/15 bg-[#0B0F19]/95 p-4 shadow-2xl backdrop-blur-xl xl:static xl:h-full xl:max-h-[1050px] xl:w-[344px]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {t("Reading Preferences")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPrefsOpen(false)}
                aria-label={t("Close Reading Preferences")}
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <label className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 p-3.5 font-semibold text-slate-100">
                Text size
                <select
                  value={preferences.fontSize}
                  onChange={(event) => onUpdatePreferences({ ...preferences, fontSize: event.target.value as FontSizeOption })}
                  className="rounded-md border border-white/15 bg-slate-900 px-2 py-1.5 text-slate-100"
                >
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
                </select>
              </label>
              {/* Page Color Theme Toggle */}
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">Page Theme</span>
                  <span className="text-[11px] font-medium text-amber-300">
                    {paperThemePreset.label}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={t("Reader page theme")}
                  data-testid="drawer-paper-theme-group"
                  className="grid grid-cols-2 gap-2"
                >
                  {PAPER_THEME_LIST.map((themeOption) => {
                    const isActive = activePaperTheme === themeOption.id;
                    return (
                      <button
                        key={themeOption.id}
                        type="button"
                        data-testid={`drawer-theme-btn-${themeOption.id}`}
                        aria-pressed={isActive}
                        onClick={() =>
                          onUpdatePreferences({
                            ...preferences,
                            paperTheme: themeOption.id,
                          })
                        }
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : 'border-white/10 bg-slate-900/75 text-slate-200 hover:border-white/25 hover:bg-slate-900'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            backgroundColor: themeOption.pageBg,
                            color: themeOption.pageText,
                            borderColor: themeOption.pageBorder,
                          }}
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[9px] font-bold"
                        >
                          Aa
                        </span>
                        <span className="whitespace-nowrap font-medium">{themeOption.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {paperThemePreset.description}
                </p>
              </div>

              {/* Library Environment Visual Effect */}
              <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/60 p-3.5">
                <label
                  htmlFor="reader-environment-select"
                  className="flex items-center gap-1.5 font-semibold text-slate-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  Library Environment
                </label>
                <select
                  id="reader-environment-select"
                  data-testid="reader-environment-select"
                  value={activeEnvironment}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      environment: resolveReaderEnvironment(e.target.value),
                    })
                  }
                  className="w-full cursor-pointer rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 focus:border-amber-400 focus:outline-none"
                >
                  {READER_ENVIRONMENT_LIST.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {environmentPreset.description}
                </p>
              </div>

              {/* Web Speech Read Aloud Controls */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                    <Speech className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    Read Aloud (Web Speech)
                  </span>
                  <span className="text-[11px] text-slate-400 capitalize">
                    {speechStatus === 'idle' ? 'Ready' : speechStatus}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSpeech}
                    data-testid="speech-play-pause-btn"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    {speechStatus === 'speaking' ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        Pause
                      </>
                    ) : speechStatus === 'paused' ? (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Read Page
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeech}
                    disabled={speechStatus === 'idle'}
                    data-testid="speech-stop-btn"
                    aria-label={t("Stop reading aloud")}
                    className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="speech-voice-select"
                    className="block font-medium text-slate-300"
                  >
                    Narrator Voice
                  </label>
                  <select
                    id="speech-voice-select"
                    data-testid="speech-voice-select"
                    value={preferences.speechVoiceURI || ''}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        speechVoiceURI: e.target.value,
                      })
                    }
                    className="w-full cursor-pointer rounded-lg border border-white/15 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="">System Default Voice</option>
                    {availableVoices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="speech-rate-select"
                      className="font-medium text-slate-300"
                    >
                      Reading Speed
                    </label>
                    <span className="font-mono text-amber-300 tabular-nums">
                      {(preferences.speechRate ?? 1).toFixed(2).replace(/\.00$/, '.0')}x
                    </span>
                  </div>
                  <select
                    id="speech-rate-select"
                    data-testid="speech-rate-select"
                    value={String(preferences.speechRate ?? 1)}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        speechRate: Number(e.target.value),
                      })
                    }
                    className="w-full cursor-pointer rounded-lg border border-white/15 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="0.75">0.75x — Measured</option>
                    <option value="1">1.0x — Natural</option>
                    <option value="1.25">1.25x — Brisk</option>
                    <option value="1.5">1.5x — Rapid</option>
                    <option value="1.75">1.75x — Study Scan</option>
                  </select>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2.5">
                  <div>
                    <span className="block font-medium text-slate-200">
                      Auto-turn pages
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Advance spread automatically when narration finishes
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="speech-autoturn-toggle"
                    checked={Boolean(preferences.autoTurnPages)}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        autoTurnPages: e.target.checked,
                      })
                    }
                    className="h-4 w-4 cursor-pointer accent-amber-500"
                  />
                </label>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Progress & Spread Navigation Footer */}
      <footer className="reader-navigation relative z-20 shrink-0 border-t border-white/10 bg-[#0B0F19]/90 px-2 py-2 sm:px-6">
        <div className="mx-auto flex reader-spread-width items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => handleTurnPage('prev')}
            aria-label={t("Previous")}
            disabled={pageIndex <= 0}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden min-[400px]:inline">{t("Previous")}</span>
          </button>

          <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex items-center gap-2 text-xs whitespace-nowrap text-slate-300 tabular-nums">
              <span>
                {isMobile
                  ? `Page ${pageIndex} of ${totalPages - 1}`
                  : `Pages ${pageIndex}–${Math.min(pageIndex + 1, totalPages - 1)} of ${totalPages - 1}`}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-amber-400">{progressPct}%</span>
            </div>
            <input
              type="range"
              aria-label={t("Reading progress page scrubber")}
              min={0}
              max={Math.max(0, maxSpreadStart)}
              step={isMobile ? 1 : 2}
              value={Math.min(pageIndex, maxSpreadStart)}
              onChange={(e) =>
                setPageIndex(clampPageIndex(Number(e.target.value), totalPages, isMobile))
              }
              className="h-1.5 w-full max-w-md cursor-pointer accent-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={() => handleTurnPage('next')}
            aria-label={t("Next")}
            disabled={
              isMobile ? pageIndex >= totalPages - 1 : pageIndex + 2 >= totalPages
            }
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 whitespace-nowrap transition-colors hover:bg-amber-500/25 disabled:opacity-40"
          >
            <span className="hidden min-[400px]:inline">{t("Next")}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </footer>

      {dictionarySession && (
        <DictionaryPopover
          session={dictionarySession}
          onTriggerLookup={() =>
            void runDictionaryLookup(
              dictionarySession.word,
              dictionarySession.anchorRect
            )
          }
          onRetryLookup={() =>
            void runDictionaryLookup(
              dictionarySession.word,
              dictionarySession.anchorRect
            )
          }
          onClose={closeDictionary}
        />
      )}
    </div>
  );
};
