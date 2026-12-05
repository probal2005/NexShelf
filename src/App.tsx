import { ReaderErrorBoundary } from './components/ReaderErrorBoundary';
import { useLocale } from './utils/locale';
import { NexShelfLogo } from './components/NexShelfLogo';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AudioEnvironment,
  Book,
  BookmarkRibbonState,
  DailyReadingLog,
  GoalPeriod,
  LightingSyncPreferences,
  LiteraryQuote,
  ReaderPreferences,
  ReadingCollection,
  ReadingGoal,
  ReadingProgress,
  RecentlyReadEntry,
  ShelfCategory,
  ShelfOrganizationState,
  ShelfSortOption,
  ShelfTextureTheme,
  ShelfWeatherPhase,
} from './types/library';
import { SEED_BOOKS, SHELF_DEFINITIONS } from './data/seedBooks';
import { fetchGutendexBooks } from './services/gutendexApi';
import { fetchOpenLibraryBooks } from './services/openLibraryApi';
import { fetchInternetArchiveBooks } from './services/internetArchiveApi';
import { fetchGoogleBooks, GoogleBooksRateLimitError } from './services/googleBooksApi';
import { fetchRandomLiteraryQuote } from './services/literaryQuoteApi';
import {
  deletePersonalBook,
  getAllBookmarkedIds,
  getAllReadingProgress,
  getAtmosphereIntensity,
  getBookBookmarksMap,
  getLightingSyncPreferences,
  getReaderPreferences,
  getShelfSortPreferences,
  loadAllBookmarkRibbons,
  loadAllReadingProgressFromDb,
  loadDailyReadingLogs,
  loadPersonalBooks,
  loadDownloadedBooks,
  saveDownloadedBook,
  loadReadingCollections,
  loadReadingGoal,
  loadRecentlyRead,
  loadShelfOrganization,
  recordBookOpened,
  removeRecentlyRead,
  saveAtmosphereIntensity,
  saveLightingSyncPreferences,
  savePersonalBook,
  saveReaderPreferences,
  updateReadingCollections,
  subscribeToCollections,
  hydrateBookmarks,
  saveReadingGoal,
  saveShelfOrganization,
  saveShelfSortPreference,
} from './services/storageService';
import {
  applyShelfOrganization,
  buildBookmarkedItemsList,
  buildRecentlyReadBooks,
  computeReadingGoalSummary,
  computeTimeOfDayLighting,
  createReadingCollection,
  DEFAULT_READING_GOAL,
  deleteReadingCollection,
  filterBooksByQuery,
  formatLocalTimeLabel,
  getFractionalHour,
  getNextShelfWeatherMode,
  getShelfWeatherProfile,
  isOrganizationalShelf,
  mergeUniqueBooks,
  normalizePointerPosition,
  renameReadingCollection,
  resolveAudioEnvironment,
  resolveShelfTexture,
  resolveShelfTitle,
  resolveShelfWeatherPhase,
  resolveWeatherModeFromSync,
  sanitizeShelfTitle,
  sortBooksForShelf,
  toggleBookInCollection,
  toggleClockSyncLighting,
} from './utils/bookHelpers';
import { stopAmbientAudio, syncAmbientAudio } from './utils/soundSynthesizer';
import { Navbar } from './components/Navbar';
import { WorkspaceBar } from './components/WorkspaceBar';
import { LibraryShelf } from './components/LibraryShelf';
import { ReadmeModal } from './components/ReadmeModal';
import { KeyboardShortcutsOverlay } from './components/KeyboardShortcutsOverlay';
import { ShelfAtmosphereParticles } from './components/ShelfAtmosphereParticles';
import { CollectionsModal } from './components/CollectionsModal';

const DocumentReader = lazy(() => import('./components/DocumentReader'));
const OriginalPdfReader = lazy(() => import('./components/OriginalPdfReader'));
const BookReaderModal = lazy(() => import('./components/BookReaderModal').then(module => ({ default: module.BookReaderModal })));

const UploadModal = lazy(() => import('./components/UploadModal').then(module => ({ default: module.UploadModal })));

const ReadingGoalsModal = lazy(() => import('./components/ReadingGoalsModal').then(module => ({ default: module.ReadingGoalsModal })));

export default function App() {
  const { t, language } = useLocale();
  const [books, setBooks] = useState<Book[]>(SEED_BOOKS);
  const [listView, setListView] = useState(() => {
    try { return localStorage.getItem('nexshelf-list-view') === 'true'; } catch { return false; }
  });
  const [pendingUpdate, setPendingUpdate] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    try { localStorage.setItem('nexshelf-list-view', String(listView)); } catch { /* Session preference remains active. */ }
  }, [listView]);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    let closed = false;
    const showUpdate = () => {
      if (!closed && navigator.serviceWorker.controller && registration?.waiting) setPendingUpdate(registration.waiting);
    };
    const watchUpdate = () => {
      installing?.removeEventListener('statechange', showUpdate);
      installing = registration?.installing ?? null;
      installing?.addEventListener('statechange', showUpdate);
      showUpdate();
    };
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(value => {
      if (closed) return;
      registration = value;
      registration.addEventListener('updatefound', watchUpdate);
      watchUpdate();
    }).catch(error => console.error('NexShelf offline setup failed:', error));
    return () => {
      closed = true;
      registration?.removeEventListener('updatefound', watchUpdate);
      installing?.removeEventListener('statechange', showUpdate);
    };
  }, []);

  const [activeSection, setActiveSection] = useState<ShelfCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [isHydratingLive, setIsHydratingLive] = useState(true);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [searchNotice, setSearchNotice] = useState<
    { offline: true } | { offline: false; unavailable: string[]; limited: boolean } | null
  >(null);
  const searchVersion = useRef(0);
  const [removedBook, setRemovedBook] = useState<Book | null>(null);
  const [storageNotice, setStorageNotice] = useState('');

  useEffect(() => {
    const showError = () => setStorageNotice('Browser storage is unavailable or full. Some changes may not be saved.');
    window.addEventListener('nexshelf-storage-error', showError);
    return () => window.removeEventListener('nexshelf-storage-error', showError);
  }, []);
  const [lampWarmth, setLampWarmth] = useState(true);
  const [atmosphereIntensity, setAtmosphereIntensity] = useState<number>(() =>
    getAtmosphereIntensity()
  );
  const [localFractionalHour, setLocalFractionalHour] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const hourParam = new URLSearchParams(window.location.search).get('hour');
      if (hourParam !== null) {
        const parsed = Number(hourParam);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 24) {
          return parsed % 24;
        }
      }
    }
    return getFractionalHour(new Date());
  });
  const [lightingSync, setLightingSync] = useState<LightingSyncPreferences>(() =>
    getLightingSyncPreferences(localFractionalHour)
  );
  const weatherMode = resolveWeatherModeFromSync(
    lightingSync.autoClockSync,
    lightingSync.manualPhase
  );

  const [preferences, setPreferences] = useState<ReaderPreferences>(() =>
    getReaderPreferences()
  );
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    getAllReadingProgress()
  );
  const [bookmarksMap, setBookmarksMap] = useState<Record<string, number[]>>(() =>
    getBookBookmarksMap()
  );
  const [ribbonsMap, setRibbonsMap] = useState<Record<string, BookmarkRibbonState>>({});
  const [collections, setCollections] = useState<ReadingCollection[]>([]);
  const [shelfSortMap, setShelfSortMap] = useState<Record<ShelfCategory, ShelfSortOption>>(
    () => getShelfSortPreferences()
  );
  const [recentEntries, setRecentEntries] = useState<RecentlyReadEntry[]>([]);
  const [readingGoal, setReadingGoal] = useState<ReadingGoal>(DEFAULT_READING_GOAL);
  const [dailyLogs, setDailyLogs] = useState<DailyReadingLog[]>([]);
  const [shelfOrg, setShelfOrg] = useState<ShelfOrganizationState>({
    customShelfTitles: {},
    bookCategoryOverrides: {},
    updatedAt: 0,
  });
  const shelfOverridesRef = useRef<Record<string, ShelfCategory>>({});
  const [draggedBookId, setDraggedBookId] = useState<string | null>(null);
  const [literaryQuote, setLiteraryQuote] = useState<LiteraryQuote | null>(null);
  const [isLoadingQuote, setIsLoadingQuote] = useState<boolean>(true);

  const [activeBook, setActiveBook] = useState<Book | null>(null);
  const [activeBookInitialPage, setActiveBookInitialPage] = useState<number | undefined>(
    undefined
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showReadmeModal, setShowReadmeModal] = useState(false);
  const [showGoalsModal, setShowGoalsModal] = useState(false);
  const [showShortcutsOverlay, setShowShortcutsOverlay] = useState(false);
  const [showCollectionsModal, setShowCollectionsModal] = useState(false);
  const [showAnalyticsDashboard, setShowAnalyticsDashboard] = useState(false);

  const hallRef = useRef<HTMLDivElement | null>(null);
  const parallaxTargetRef = useRef({ nx: 0, ny: 0 });
  const parallaxCurrentRef = useRef({ nx: 0, ny: 0 });
  const parallaxRafRef = useRef<number | null>(null);

  useEffect(() => {
    shelfOverridesRef.current = shelfOrg.bookCategoryOverrides;
  }, [shelfOrg.bookCategoryOverrides]);

  useEffect(() => {
    const hasPinnedHour =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('hour');
    if (hasPinnedHour || !lightingSync.autoClockSync) return;

    const syncClock = () => {
      setLocalFractionalHour(getFractionalHour(new Date()));
    };
    syncClock();
    const timerId = window.setInterval(syncClock, 30_000);
    return () => {
      window.clearInterval(timerId);
    };
  }, [lightingSync.autoClockSync]);

  useEffect(() => {
    return () => {
      if (parallaxRafRef.current !== null) {
        window.cancelAnimationFrame(parallaxRafRef.current);
      }
    };
  }, []);

  const scheduleParallaxLoop = useCallback(() => {
    if (parallaxRafRef.current !== null) return;

    const tick = () => {
      const target = parallaxTargetRef.current;
      const curr = parallaxCurrentRef.current;
      curr.nx += (target.nx - curr.nx) * 0.14;
      curr.ny += (target.ny - curr.ny) * 0.14;

      if (hallRef.current) {
        hallRef.current.style.setProperty('--parallax-x', curr.nx.toFixed(4));
        hallRef.current.style.setProperty('--parallax-y', curr.ny.toFixed(4));
      }

      if (
        Math.abs(target.nx - curr.nx) > 0.002 ||
        Math.abs(target.ny - curr.ny) > 0.002
      ) {
        parallaxRafRef.current = window.requestAnimationFrame(tick);
      } else {
        curr.nx = target.nx;
        curr.ny = target.ny;
        if (hallRef.current) {
          hallRef.current.style.setProperty('--parallax-x', curr.nx.toFixed(4));
          hallRef.current.style.setProperty('--parallax-y', curr.ny.toFixed(4));
        }
        parallaxRafRef.current = null;
      }
    };

    parallaxRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const handleHallMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      parallaxTargetRef.current = normalizePointerPosition(
        e.clientX,
        e.clientY,
        window.innerWidth,
        window.innerHeight
      );
      scheduleParallaxLoop();
    },
    [scheduleParallaxLoop]
  );

  const handleHallMouseLeave = useCallback(() => {
    parallaxTargetRef.current = { nx: 0, ny: 0 };
    scheduleParallaxLoop();
  }, [scheduleParallaxLoop]);

  const refreshMetadataMaps = useCallback(() => {
    setProgressMap(getAllReadingProgress());
    setBookmarksMap(getBookBookmarksMap());
    void loadAllBookmarkRibbons().then((ribbons) => {
      setRibbonsMap(ribbons);
    });
    void loadDailyReadingLogs().then((logs) => {
      setDailyLogs(logs);
    });
  }, []);

  // Load literary quote on initial mount / page reload
  useEffect(() => {
    let cancelled = false;
    setIsLoadingQuote(true);
    void fetchRandomLiteraryQuote().then((q) => {
      if (!cancelled) {
        setLiteraryQuote(q);
        setIsLoadingQuote(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshQuote = useCallback(async () => {
    setIsLoadingQuote(true);
    const next = await fetchRandomLiteraryQuote(literaryQuote?.text);
    setLiteraryQuote(next);
    setIsLoadingQuote(false);
  }, [literaryQuote?.text]);

  // Global library keyboard shortcuts: Space / '/' focus search, '?' opens shortcuts overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const anyModalOpen =
        Boolean(activeBook) ||
        settingsOpen ||
        showUploadModal ||
        showReadmeModal ||
        showGoalsModal ||
        showShortcutsOverlay ||
        showCollectionsModal;
      if (anyModalOpen || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isFormOrButton =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        Boolean(target?.isContentEditable) ||
        target?.getAttribute('role') === 'button' ||
        target?.getAttribute('role') === 'slider';

      if (e.key === ' ' && !isFormOrButton) {
        e.preventDefault();
        const searchEl = document.getElementById(
          'library-search-input'
        ) as HTMLInputElement | null;
        searchEl?.focus();
        searchEl?.select();
      } else if (
        e.key === '/' &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        tag !== 'SELECT' &&
        !target?.isContentEditable
      ) {
        e.preventDefault();
        const searchEl = document.getElementById(
          'library-search-input'
        ) as HTMLInputElement | null;
        searchEl?.focus();
      } else if (
        e.key === '?' &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        tag !== 'SELECT' &&
        !target?.isContentEditable
      ) {
        e.preventDefault();
        setShowShortcutsOverlay(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBook,
    settingsOpen,
    showUploadModal,
    showReadmeModal,
    showGoalsModal,
    showShortcutsOverlay,
    showCollectionsModal,
  ]);

  // Load local IndexedDB books & hydrate live public archives
  useEffect(() => {
    let cancelled = false;

    async function bootstrapLibrary() {
      const [
        localBooks,
        recent,
        dbProgress,
        savedGoal,
        savedDailyLogs,
        savedShelfOrg,
        savedRibbons,
        savedCollections,
        downloadedBooks,
        savedBookmarks,
      ] = await Promise.all([
        loadPersonalBooks(),
        loadRecentlyRead(),
        loadAllReadingProgressFromDb(),
        loadReadingGoal(),
        loadDailyReadingLogs(),
        loadShelfOrganization(),
        loadAllBookmarkRibbons(),
        loadReadingCollections(),
        loadDownloadedBooks(),
        hydrateBookmarks(),
      ]);
      if (!cancelled) {
        shelfOverridesRef.current = savedShelfOrg.bookCategoryOverrides;
        setShelfOrg(savedShelfOrg);
        setRibbonsMap(savedRibbons);
        setCollections(savedCollections);
        setBookmarksMap(savedBookmarks);
        setBooks((prev) =>
          applyShelfOrganization(
            mergeUniqueBooks(mergeUniqueBooks(downloadedBooks.map(book => ({ ...book, sampleContent: book.sampleContent ?? prev.find(item => item.id === book.id)?.content })), prev), localBooks),
            savedShelfOrg.bookCategoryOverrides
          )
        );
        setActiveBook(previous => {
          const cached = downloadedBooks.find(book => book.id === previous?.id);
          return previous && !previous.isFullTextLoaded && cached
            ? { ...previous, sampleContent: cached.sampleContent ?? previous.content, content: cached.content, isFullTextLoaded: true }
            : previous;
        });
        if (recent.length > 0) {
          setRecentEntries(recent);
        }
        setProgressMap(dbProgress);
        setReadingGoal(savedGoal);
        setDailyLogs(savedDailyLogs);
      }

      const [
        gutenbergClassics,
        openLibScience,
        gutenbergPhilosophy,
        archiveManuscripts,
        googleDiscovery,
      ] = await Promise.all([
        fetchGutendexBooks({ topic: 'fiction', category: 'classics', limit: 6 }),
        fetchOpenLibraryBooks({ query: 'computer science physics mathematics', category: 'science', limit: 5 }),
        fetchGutendexBooks({ topic: 'philosophy', category: 'philosophy', limit: 5 }),
        fetchInternetArchiveBooks({ query: 'history philosophy manuscript', category: 'philosophy', limit: 4 }),
        fetchGoogleBooks({ query: 'classic literature astronomy science', limit: 4 }),
      ]);

      if (!cancelled) {
        setBooks((prev) =>
          applyShelfOrganization(
            mergeUniqueBooks(prev, [
              ...gutenbergClassics,
              ...openLibScience,
              ...gutenbergPhilosophy,
              ...archiveManuscripts,
              ...googleDiscovery,
            ]),
            shelfOverridesRef.current
          )
        );
        setIsHydratingLive(false);
      }
    }

    bootstrapLibrary();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    syncAmbientAudio(preferences.audioEnvironment, preferences.soundMuted);
  }, [preferences.audioEnvironment, preferences.soundMuted]);

  useEffect(() => {
    return () => {
      stopAmbientAudio();
    };
  }, []);

  const handleUpdatePreferences = (next: ReaderPreferences) => {
    setPreferences(next);
    saveReaderPreferences(next);
  };

  const handleAudioEnvironmentChange = (nextEnv: AudioEnvironment) => {
    const resolved = resolveAudioEnvironment(nextEnv);
    const nextPrefs: ReaderPreferences = {
      ...preferences,
      audioEnvironment: resolved,
    };
    syncAmbientAudio(resolved, nextPrefs.soundMuted);
    handleUpdatePreferences(nextPrefs);
  };

  const handleShelfTextureChange = (nextTexture: ShelfTextureTheme) => {
    const resolved = resolveShelfTexture(nextTexture);
    handleUpdatePreferences({
      ...preferences,
      shelfTexture: resolved,
    });
  };

  const handleSearchChange = (value: string) => {
    searchVersion.current += 1;
    setIsSearchingRemote(false);
    setSearchNotice(null);
    setSearchQuery(value);
    setAppliedQuery(value);
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setAppliedQuery(q);
    if (!q) return;
    if (!navigator.onLine) {
      setSearchNotice({ offline: true });
      return;
    }

    const version = ++searchVersion.current;
    setSearchNotice(null);
    setIsSearchingRemote(true);
    const providers = ['Project Gutenberg', 'Open Library', 'Internet Archive', 'Google Books'];
    const results = await Promise.allSettled([
      fetchGutendexBooks({ search: q, limit: 6, reportErrors: true }),
      fetchOpenLibraryBooks({ query: q, category: 'science', limit: 4, reportErrors: true }),
      fetchInternetArchiveBooks({ query: q, limit: 4, reportErrors: true }),
      fetchGoogleBooks({ query: q, limit: 4, reportErrors: true }),
    ]);
    if (version !== searchVersion.current) return;
    const rateLimited = (result: PromiseSettledResult<Book[]>) =>
      result.status === 'rejected' && result.reason instanceof GoogleBooksRateLimitError;
    const limited = results.some(rateLimited);
    const unavailable = providers.filter((_, index) => results[index].status === 'rejected' && !rateLimited(results[index]));
    const hits = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    setSearchNotice(unavailable.length || limited ? { offline: false, unavailable, limited } : null);

    setBooks((prev) =>
      applyShelfOrganization(
        mergeUniqueBooks(prev, hits),
        shelfOverridesRef.current
      )
    );
    setIsSearchingRemote(false);
  };

  const handleClearSearch = () => {
    searchVersion.current += 1;
    setSearchNotice(null);
    setIsSearchingRemote(false);
    setSearchQuery('');
    setAppliedQuery('');
  };

  const handleAddPersonalBook = async (newBook: Book) => {
    await savePersonalBook(newBook);
    setBooks((prev) => [newBook, ...prev]);
    setActiveSection('all');
  };

  const handleDeletePersonalBook = async (bookId: string) => {
    const book = books.find(item => item.id === bookId);
    await deletePersonalBook(bookId);
    const updatedRecent = await removeRecentlyRead(bookId);
    setRecentEntries(updatedRecent);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    if (book) setRemovedBook(book);
    refreshMetadataMaps();
  };

  const handleOpenBookAtPage = useCallback((book: Book, initialPage?: number) => {
    setActiveBookInitialPage(initialPage);
    setActiveBook(book);
    const openedAt = Date.now();
    setRecentEntries((prev) => [
      { bookId: book.id, lastOpenedAt: openedAt, bookSnapshot: book },
      ...prev.filter((r) => r.bookId !== book.id),
    ]);
    void recordBookOpened(book, openedAt).then((persisted) => {
      setRecentEntries(persisted);
    });
  }, []);

  const handleOpenBook = useCallback(
    (book: Book) => {
      handleOpenBookAtPage(book, undefined);
    },
    [handleOpenBookAtPage]
  );

  const handleBookContentLoaded = async (book: Book, fullText: string) => {
    const downloaded = { ...book, sampleContent: book.sampleContent ?? book.content, content: fullText, isFullTextLoaded: true };
    await saveDownloadedBook(downloaded);
    setBooks(previous => previous.map(item => item.id === book.id ? { ...item, sampleContent: downloaded.sampleContent, content: fullText, isFullTextLoaded: true } : item));
    setActiveBook(previous => previous?.id === book.id ? { ...previous, sampleContent: downloaded.sampleContent, content: fullText, isFullTextLoaded: true } : previous);
    setActiveBookInitialPage(undefined);
  };

  const handleCloseReader = () => {
    setActiveBook(null);
    setActiveBookInitialPage(undefined);
    refreshMetadataMaps();
  };

  const handleShelfSortChange = (category: ShelfCategory, sortBy: ShelfSortOption) => {
    setShelfSortMap(saveShelfSortPreference(category, sortBy));
  };

  const handleAtmosphereChange = (nextIntensity: number) => {
    setAtmosphereIntensity(saveAtmosphereIntensity(nextIntensity));
  };

  const handleSaveGoal = async (period: GoalPeriod, targetPages: number) => {
    const saved = await saveReadingGoal(period, targetPages);
    setReadingGoal(saved);
  };

  useEffect(() => subscribeToCollections(() => {
    void loadReadingCollections().then(setCollections);
  }), []);

  const changeCollections = useCallback((update: (items: ReadingCollection[]) => ReadingCollection[]) => {
    void updateReadingCollections(update).then(setCollections).catch(() => {
      setStorageNotice('Could not save the collection change. Check browser storage and retry.');
    });
  }, []);

  const handleCreateCollection = (name: string) =>
    changeCollections(items => createReadingCollection(name, items));
  const handleRenameCollection = (id: string, name: string) =>
    changeCollections(items => renameReadingCollection(items, id, name));
  const handleDeleteCollection = (id: string) =>
    changeCollections(items => deleteReadingCollection(items, id));
  const handleToggleBookInCollection = (id: string, bookId: string) =>
    changeCollections(items => toggleBookInCollection(items, id, bookId));

  const handleRenameShelf = useCallback(
    (category: ShelfCategory, nextRawTitle: string) => {
      const def = SHELF_DEFINITIONS.find((s) => s.id === category);
      const fallback = def?.title || category;
      const sanitized = sanitizeShelfTitle(nextRawTitle, fallback);

      setShelfOrg((prev) => {
        const nextTitles = { ...prev.customShelfTitles };
        if (sanitized === fallback) {
          delete nextTitles[category];
        } else {
          nextTitles[category] = sanitized;
        }
        const nextState: ShelfOrganizationState = {
          customShelfTitles: nextTitles,
          bookCategoryOverrides: { ...prev.bookCategoryOverrides },
          updatedAt: Date.now(),
        };
        void saveShelfOrganization(nextState);
        return nextState;
      });
    },
    []
  );

  const handleMoveBookToShelf = useCallback(
    (bookId: string, targetCategory: ShelfCategory) => {
      if (!isOrganizationalShelf(targetCategory)) return;

      const movedBook = books.find((b) => b.id === bookId);
      if (movedBook && movedBook.isPersonal) {
        void savePersonalBook({ ...movedBook, category: targetCategory });
      }

      setShelfOrg((prev) => {
        const nextOverrides = {
          ...prev.bookCategoryOverrides,
          [bookId]: targetCategory,
        };
        shelfOverridesRef.current = nextOverrides;
        const nextState: ShelfOrganizationState = {
          customShelfTitles: { ...prev.customShelfTitles },
          bookCategoryOverrides: nextOverrides,
          updatedAt: Date.now(),
        };
        void saveShelfOrganization(nextState);
        return nextState;
      });

      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId ? { ...b, category: targetCategory } : b
        )
      );
      setRecentEntries((prev) =>
        prev.map((entry) =>
          entry.bookId === bookId && entry.bookSnapshot
            ? {
                ...entry,
                bookSnapshot: { ...entry.bookSnapshot, category: targetCategory },
              }
            : entry
        )
      );
    },
    [books]
  );

  const filteredBooksByShelf = useMemo(() => {
    const map: Record<ShelfCategory, Book[]> = {
      'recently-read': [],
      classics: [],
      science: [],
      philosophy: [],
      personal: [],
    };
    const recentlyReadBooks = buildRecentlyReadBooks(books, recentEntries);
    for (const shelf of SHELF_DEFINITIONS) {
      const filtered =
        shelf.id === 'recently-read'
          ? filterBooksByQuery(recentlyReadBooks, appliedQuery)
          : filterBooksByQuery(books, appliedQuery, shelf.id);
      map[shelf.id] = sortBooksForShelf(filtered, shelfSortMap[shelf.id], progressMap);
    }
    return map;
  }, [books, recentEntries, appliedQuery, shelfSortMap, progressMap]);

  const visibleShelves = useMemo(() => {
    if (activeSection !== 'all') return SHELF_DEFINITIONS.filter(shelf => shelf.id === activeSection);
    return SHELF_DEFINITIONS.filter(shelf => {
      if (shelf.id === 'recently-read') return !appliedQuery.trim() && filteredBooksByShelf[shelf.id].length > 0;
      return !appliedQuery.trim() || filteredBooksByShelf[shelf.id].length > 0;
    });
  }, [activeSection, appliedQuery, filteredBooksByShelf]);

  const totalMatchingBooks = useMemo(
    () =>
      visibleShelves.reduce(
        (sum, shelf) => sum + filteredBooksByShelf[shelf.id].length,
        0
      ),
    [visibleShelves, filteredBooksByShelf]
  );

  const bookmarkedItems = useMemo(
    () => buildBookmarkedItemsList(books, bookmarksMap, ribbonsMap),
    [books, bookmarksMap, ribbonsMap]
  );

  const bookmarkedIds = useMemo(() => {
    const ids = getAllBookmarkedIds();
    for (const item of bookmarkedItems) {
      ids.add(item.book.id);
    }
    return ids;
  }, [bookmarkedItems]);

  const goalSummary = useMemo(
    () => computeReadingGoalSummary(Object.values(progressMap), readingGoal),
    [progressMap, readingGoal]
  );

  const timeLighting = useMemo(
    () =>
      computeTimeOfDayLighting(
        localFractionalHour,
        weatherMode,
        atmosphereIntensity,
        lampWarmth
      ),
    [localFractionalHour, weatherMode, atmosphereIntensity, lampWarmth]
  );

  const weatherProfile = useMemo(() => {
    const base = getShelfWeatherProfile(Math.floor(localFractionalHour), weatherMode);
    return {
      ...base,
      primaryRgb: timeLighting.hallPrimaryRgb,
      secondaryRgb: timeLighting.hallSecondaryRgb,
      lampRgb: timeLighting.shelfLampRgb,
      particleRgb: timeLighting.particleRgb,
    };
  }, [localFractionalHour, weatherMode, timeLighting]);

  const localTimeLabel = useMemo(
    () => formatLocalTimeLabel(localFractionalHour, language),
    [language, localFractionalHour]
  );

  const hallStyle = useMemo(() => {
    return {
      '--hall-primary-rgb': timeLighting.hallPrimaryRgb,
      '--hall-secondary-rgb': timeLighting.hallSecondaryRgb,
      '--shelf-lamp-rgb': timeLighting.shelfLampRgb,
      '--shelf-lamp-opacity': String(timeLighting.shelfLampOpacity),
      '--hall-opacity-top': String(timeLighting.hallOpacityTop),
      '--hall-opacity-left': String(timeLighting.hallOpacityLeft),
      '--hall-opacity-right': String(timeLighting.hallOpacityRight),
      '--shelf-ambient-brightness': String(timeLighting.shelfAmbientBrightness),
      '--shelf-warmth-rgb': timeLighting.shelfWarmthRgb,
      '--shelf-warmth-alpha': String(timeLighting.shelfWarmthAlpha),
    } as React.CSSProperties;
  }, [timeLighting]);

  const handleToggleAutoClockSync = useCallback(() => {
    setLightingSync((prev) =>
      saveLightingSyncPreferences(toggleClockSyncLighting(prev, localFractionalHour))
    );
  }, [localFractionalHour]);

  const handleManualPhaseChange = useCallback((nextPhase: ShelfWeatherPhase) => {
    const resolved = resolveShelfWeatherPhase(nextPhase);
    setLightingSync(
      saveLightingSyncPreferences({
        autoClockSync: false,
        manualPhase: resolved,
        hasCustomManualPhase: true,
      })
    );
  }, []);

  const handleCycleWeatherMode = useCallback(() => {
    setLightingSync((prev) => {
      const currentMode = resolveWeatherModeFromSync(
        prev.autoClockSync,
        prev.manualPhase
      );
      const nextMode = getNextShelfWeatherMode(currentMode);
      if (nextMode === 'auto') {
        return saveLightingSyncPreferences({
          autoClockSync: true,
          manualPhase: prev.manualPhase,
          hasCustomManualPhase: prev.hasCustomManualPhase,
        });
      }
      return saveLightingSyncPreferences({
        autoClockSync: false,
        manualPhase: nextMode,
        hasCustomManualPhase: true,
      });
    });
  }, []);

  return (
    <div
      ref={hallRef}
      onMouseMove={handleHallMouseMove}
      onMouseLeave={handleHallMouseLeave}
      className="library-hall-bg nexshelf-watermark nexshelf-hall-watermark relative flex min-h-screen flex-col text-slate-100"
      style={hallStyle}
      data-atmosphere-intensity={atmosphereIntensity}
      data-weather-phase={weatherProfile.phase}
      data-weather-mode={weatherMode}
      data-clock-sync={lightingSync.autoClockSync ? 'on' : 'off'}
      data-daylight-factor={timeLighting.daylightFactor}
      data-warmth-factor={timeLighting.warmthFactor}
    >
      <ShelfAtmosphereParticles
        weather={weatherProfile}
        atmosphereIntensity={atmosphereIntensity}
        lampWarmth={lampWarmth}
      />

      <Navbar
        onOpenLibrary={() => {
          handleClearSearch();
          setActiveSection('all');
          window.scrollTo(0, 0);
        }}
        onOpenCollections={() => {
          refreshMetadataMaps();
          setShowCollectionsModal(true);
        }}
        collectionsCount={collections.length}
        onOpenUpload={() => setShowUploadModal(true)}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="relative z-10 flex-1 pb-16">
        <WorkspaceBar
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onSearchSubmit={handleSearchSubmit}
          onClearSearch={handleClearSearch}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          totalVolumes={books.length}
          listView={listView}
          onToggleListView={() => setListView(previous => !previous)}
          isSearchingRemote={isSearchingRemote}
          soundMuted={preferences.soundMuted}
          onToggleSound={() => {
            const nextMuted = !preferences.soundMuted;
            syncAmbientAudio(preferences.audioEnvironment, nextMuted);
            handleUpdatePreferences({
              ...preferences,
              soundMuted: nextMuted,
            });
          }}
          audioEnvironment={resolveAudioEnvironment(preferences.audioEnvironment)}
          onAudioEnvironmentChange={handleAudioEnvironmentChange}
          shelfTexture={resolveShelfTexture(preferences.shelfTexture)}
          onShelfTextureChange={handleShelfTextureChange}
          lampWarmth={lampWarmth}
          onToggleLamp={() => setLampWarmth((v) => !v)}
          atmosphereIntensity={atmosphereIntensity}
          onAtmosphereChange={handleAtmosphereChange}
          weatherProfile={weatherProfile}
          weatherMode={weatherMode}
          autoClockSync={lightingSync.autoClockSync}
          onToggleAutoClockSync={handleToggleAutoClockSync}
          manualPhase={lightingSync.manualPhase}
          onManualPhaseChange={handleManualPhaseChange}
          localTimeLabel={localTimeLabel}
          onCycleWeatherMode={handleCycleWeatherMode}
          goalSummary={goalSummary}
          onOpenReadingGoals={() => setShowGoalsModal(true)}
          analyticsOpen={showAnalyticsDashboard}
          onToggleAnalytics={() => {
            setShowAnalyticsDashboard((prev) => {
              const next = !prev;
              if (next) refreshMetadataMaps();
              return next;
            });
          }}
          dailyLogs={dailyLogs}
          progressRecords={Object.values(progressMap)}
          onOpenGuide={() => setShowReadmeModal(true)}
          onLibraryRestored={async () => {
            const [restored, downloads] = await Promise.all([loadPersonalBooks(), loadDownloadedBooks()]);
            setBooks(previous => applyShelfOrganization(mergeUniqueBooks(mergeUniqueBooks(downloads, previous), restored), shelfOverridesRef.current));
            setCollections(await loadReadingCollections());
            refreshMetadataMaps();
          }}
          onOpenShortcuts={() => setShowShortcutsOverlay(true)}
          settingsOpen={settingsOpen}
          onCloseSettings={() => setSettingsOpen(false)}
          quote={literaryQuote}
          isLoadingQuote={isLoadingQuote}
          onRefreshQuote={handleRefreshQuote}
          customShelfTitles={shelfOrg.customShelfTitles}
        />

        {appliedQuery.trim() && (
          <div className="mx-auto mb-5 library-container px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span>
                {language === 'bn' ? <>
                  “{appliedQuery.trim()}” অনুসন্ধানে <strong className="tabular-nums">{totalMatchingBooks.toLocaleString(language)}</strong>টি বই পাওয়া গেছে
                </> : <>
                  Showing <strong className="tabular-nums">{totalMatchingBooks}</strong> matching{' '}
                  {totalMatchingBooks === 1 ? 'volume' : 'volumes'} for &ldquo;{appliedQuery.trim()}&rdquo;
                </>}
              </span>
              <button
                type="button"
                onClick={handleClearSearch}
                className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200"
              >
                {t("Clear search")}
              </button>
              {activeSection !== 'all' && (
                <button type="button" className="font-semibold text-amber-300 underline" onClick={() => setActiveSection('all')}>
                  {t("Search all shelves")}
                </button>
              )}
              {searchNotice && (
                <p role="status" className="w-full">
                  {searchNotice.offline ? t('You are offline. Search is limited to books on this device.') : <>
                    {searchNotice.limited && `${t('Google Books is temporarily rate-limited.')} `}
                    {searchNotice.unavailable.length > 0 && <>{t('Unavailable sources')} · {searchNotice.unavailable.join(', ')}. </>}
                    {t('Other available results are shown.')}
                  </>}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="mx-auto library-container space-y-10 px-4 pt-1 sm:px-6 lg:px-8">
          {visibleShelves.map((shelf, index) => (
            <LibraryShelf
              key={shelf.id}
              shelf={shelf}
              displayTitle={shelfOrg.customShelfTitles[shelf.id] || t(resolveShelfTitle(shelf, shelfOrg.customShelfTitles))}
              shelfIndex={index}
              listView={listView}
              books={filteredBooksByShelf[shelf.id]}
              progressMap={progressMap}
              bookmarkedIds={bookmarkedIds}
              sortBy={shelfSortMap[shelf.id]}
              onSortChange={(nextSort) => handleShelfSortChange(shelf.id, nextSort)}
              isLoading={isHydratingLive && shelf.id !== 'personal' && shelf.id !== 'recently-read'}
              lampWarmth={lampWarmth}
              shelfTexture={resolveShelfTexture(preferences.shelfTexture)}
              draggedBookId={draggedBookId}
              onDragStartBook={setDraggedBookId}
              onDragEndBook={() => setDraggedBookId(null)}
              onRenameShelf={handleRenameShelf}
              onMoveBookToShelf={handleMoveBookToShelf}
              onOpenBook={handleOpenBook}
              onOpenUpload={() => setShowUploadModal(true)}
            />
          ))}
        </div>
      </main>

      <footer className="border-t border-white/10 bg-[#080B13]/90 py-6">
        <div className="mx-auto flex library-container flex-col items-start justify-between gap-3 px-4 text-xs text-slate-400 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p className="flex items-center gap-2">
            <NexShelfLogo className="h-6 w-6 shrink-0" />
            <span>{t('NexShelf Digital Library · Catalogs powered by Project Gutenberg, Open Library, Internet Archive, and Google Books.')}</span>
          </p>
        </div>
      </footer>

      {pendingUpdate && !activeBook && (
        <div role="status" className="fixed bottom-3 left-3 z-40 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-slate-950 p-3 text-sm text-slate-100">
          <span>{t("A NexShelf update is ready.")}</span>
          <button type="button" className="font-semibold text-amber-200 underline" onClick={() => {
            if (pendingUpdate.state === 'activated') {
              window.location.reload();
              return;
            }
            navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
            pendingUpdate.postMessage('activate-update');
            setPendingUpdate(null);
          }}>{t("Update and reload")}</button>
        </div>
      )}

      {removedBook && (
        <div role="status" className="fixed inset-x-3 bottom-3 z-50 ml-auto flex max-w-md flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-slate-950 p-3 text-sm shadow-xl">
          <span className="min-w-0 flex-1 break-words">Removed {removedBook.title}.</span>
          <button type="button" className="font-semibold text-amber-200 underline" onClick={async () => {
            try {
              await savePersonalBook(removedBook);
              setBooks(previous => mergeUniqueBooks(previous, [removedBook]));
              setRemovedBook(null);
            } catch (error) {
              setStorageNotice(error instanceof Error ? error.message : 'Could not restore this book.');
            }
          }}>{t("Undo")}</button>
          <button type="button" className="underline" onClick={() => setRemovedBook(null)}>{t("Dismiss")}</button>
        </div>
      )}
      {storageNotice && (
        <div role="alert" className="fixed right-4 top-16 z-[60] max-w-sm rounded-lg bg-rose-950 px-4 py-3 text-sm text-white">
          {storageNotice}
          <button type="button" className="ml-2 underline" onClick={() => setStorageNotice('')}>{t("Dismiss")}</button>
        </div>
      )}
      <Suspense fallback={<p role="status" className="fixed inset-x-0 bottom-4 z-50 text-center">{t("Loading…")}</p>}>
        {activeBook && (
          <ReaderErrorBoundary key={activeBook.id} onClose={handleCloseReader}
            message={t('The reader could not load. Reconnect and try opening the book again.')} closeLabel={t('Close reader')}>
            {activeBook.originalPdf ? (
              <OriginalPdfReader
                key={activeBook.id}
                book={activeBook}
                initialPage={activeBookInitialPage}
                onClose={handleCloseReader}
                onProgressChange={refreshMetadataMaps}
                onDelete={handleDeletePersonalBook}
                collections={collections}
                onToggleCollection={handleToggleBookInCollection}
              />
            ) : activeBook.originalDocument ? (
              <DocumentReader
                key={activeBook.id}
                book={activeBook}
                initialPage={activeBookInitialPage}
                onClose={handleCloseReader}
                onProgressChange={refreshMetadataMaps}
                onDelete={handleDeletePersonalBook}
                collections={collections}
                onToggleCollection={handleToggleBookInCollection}
              />
            ) : (
              <BookReaderModal
                key={`${activeBook.id}-${activeBook.isFullTextLoaded ? 'full' : 'preview'}`}
                book={activeBook}
                initialPage={activeBookInitialPage}
                preferences={preferences}
                collections={collections}
                onToggleBookInCollection={handleToggleBookInCollection}
                onUpdatePreferences={handleUpdatePreferences}
                onBookContentLoaded={handleBookContentLoaded}
                onProgressChange={refreshMetadataMaps}
                onDeletePersonalBook={handleDeletePersonalBook}
                onClose={handleCloseReader}
              />
            )}
          </ReaderErrorBoundary>
        )}

        {showCollectionsModal && (
          <CollectionsModal
            collections={collections}
            bookmarkedItems={bookmarkedItems}
            onCreateCollection={handleCreateCollection}
            onRenameCollection={handleRenameCollection}
            onDeleteCollection={handleDeleteCollection}
            onToggleBookInCollection={handleToggleBookInCollection}
            onOpenBookAtPage={handleOpenBookAtPage}
            onClose={() => setShowCollectionsModal(false)}
          />
        )}

        {showUploadModal && (
          <UploadModal
            onAddBook={handleAddPersonalBook}
            onClose={() => setShowUploadModal(false)}
          />
        )}

        {showGoalsModal && (
          <ReadingGoalsModal
            goal={readingGoal}
            progressMap={progressMap}
            dailyLogs={dailyLogs}
            books={books}
            onSaveGoal={handleSaveGoal}
            onClose={() => setShowGoalsModal(false)}
          />
        )}

        {showReadmeModal && (
          <ReadmeModal
            onClose={() => setShowReadmeModal(false)}
            onOpenShortcuts={() => {
              setShowReadmeModal(false);
              setShowShortcutsOverlay(true);
            }}
          />
        )}

      </Suspense>

      {showShortcutsOverlay && (
        <KeyboardShortcutsOverlay onClose={() => setShowShortcutsOverlay(false)} />
      )}
    </div>
  );
}
