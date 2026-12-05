import { MAX_DOCUMENT_BASE64 } from '../utils/documentSource';
import type {
  Book,
  BookmarkRibbonState,
  DailyReadingLog,
  GoalPeriod,
  LightingSyncPreferences,
  PageNote,
  ReaderPreferences,
  ReadingCollection,
  ReadingGoal,
  ReadingProgress,
  RecentlyReadEntry,
  ShelfCategory,
  ShelfOrganizationState,
  ShelfSortOption,
} from '../types/library';

import {
  clampAtmosphereIntensity,
  clampGoalTargetPages,
  DEFAULT_ATMOSPHERE_INTENSITY,
  DEFAULT_READING_GOAL,
  getWeatherPhaseForHour,
  removePageNoteFromProgress,
  resolveAudioEnvironment,
  resolvePaperTheme,
  resolveShelfTexture,
  resolveShelfWeatherPhase,
  toLocalDateKey,
  upsertPageNoteInProgress,
} from '../utils/bookHelpers';

const PROGRESS_KEY = 'nexshelf_reading_progress_v1';
const BOOKMARKS_KEY = 'nexshelf_bookmarks_v1';
const PREFS_KEY = 'nexshelf_reader_prefs_v1';
const SORT_KEY = 'nexshelf_shelf_sort_v1';
const ATMOSPHERE_KEY = 'nexshelf_atmosphere_intensity_v1';
const LIGHTING_SYNC_KEY = 'nexshelf_lighting_sync_v1';
const GOAL_FALLBACK_KEY = 'nexshelf_reading_goal_fallback_v1';
const DAILY_LOGS_FALLBACK_KEY = 'nexshelf_daily_reading_logs_fallback_v1';
const RIBBON_FALLBACK_KEY = 'nexshelf_bookmark_ribbons_fallback_v1';
const PERSONAL_FALLBACK_KEY = 'nexshelf_personal_books_fallback_v1';
const RECENT_FALLBACK_KEY = 'nexshelf_recently_read_fallback_v1';
const SHELF_ORG_FALLBACK_KEY = 'nexshelf_shelf_org_fallback_v1';
const COLLECTIONS_FALLBACK_KEY = 'nexshelf_collections_fallback_v1';

const DB_NAME = 'nexshelf_library_db';
const DB_VERSION = 9;
const BOOKMARK_STORE = 'bookmarks';
const FULL_BOOK_STORE = 'full_books';
const PERSONAL_STORE = 'personal_books';
const RECENT_STORE = 'recently_read';
const PROGRESS_STORE = 'reading_progress';
const GOALS_STORE = 'reading_goals';
const DAILY_LOGS_STORE = 'daily_reading_logs';
const RIBBON_STORE = 'bookmark_ribbons';
const SHELF_ORG_STORE = 'shelf_organization';
const COLLECTIONS_STORE = 'reading_collections';

const DEFAULT_PREFS: ReaderPreferences = {
  fontSize: 'medium',
  paperTheme: 'parchment',
  soundMuted: false,
  audioEnvironment: 'library-silence',
  shelfTexture: 'ancient-library',
  environment: 'standard',
  speechVoiceURI: '',
  speechRate: 1,
  autoTurnPages: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    window.dispatchEvent(new Event('nexshelf-storage-error'));
    return false;
  }
}

let hydratedProgress: Record<string, ReadingProgress> = {};

export function getAllReadingProgress(): Record<string, ReadingProgress> {
  const local = safeReadJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {});
  for (const [id, row] of Object.entries(hydratedProgress)) {
    if (!local[id] || local[id].updatedAt < row.updatedAt) local[id] = row;
  }
  return local;
}

export function getBookProgress(bookId: string): ReadingProgress | null {
  const all = getAllReadingProgress();
  return all[bookId] || null;
}

export function recordBookPageTurn(bookId: string, from: number, to: number, totalPages: number): void {
  if (to > from) saveBookProgress(bookId, to, totalPages, from);
}

export function saveBookProgress(bookId: string, pageIndex: number, totalPages: number, turnedFrom?: number): ReadingProgress {
  const now = Date.now();
  const all = getAllReadingProgress();
  const previous = all[bookId];
  const deltaPages = turnedFrom === undefined ? 0 :
    Math.max(0, pageIndex - Math.max(turnedFrom, previous?.lastCountedPage ?? 0));
  const entry: ReadingProgress = {
    bookId,
    pageIndex,
    totalPages,
    furthestPage: Math.max(pageIndex, previous?.furthestPage ?? previous?.pageIndex ?? 0),
    pagesActuallyRead: (previous?.pagesActuallyRead ?? 0) + deltaPages,
    lastCountedPage: turnedFrom === undefined ? previous?.lastCountedPage : Math.max(pageIndex, previous?.lastCountedPage ?? 0),
    updatedAt: now,
    ...(previous?.notes && Object.keys(previous.notes).length > 0
      ? { notes: previous.notes }
      : {}),
  };


  all[bookId] = entry;
  hydratedProgress = all;
  safeWriteJson(PROGRESS_KEY, all);
  void persistProgressEntryToDb(entry);

  if (deltaPages > 0) {
    void recordDailyReadingDelta(bookId, deltaPages, now);
  }

  return entry;
}

export function getBookPageNotes(bookId: string): Record<number, PageNote> {
  const progress = getBookProgress(bookId);
  return progress?.notes ? { ...progress.notes } : {};
}

export function saveBookPageNote(
  bookId: string,
  pageIndex: number,
  totalPages: number,
  text: string
): ReadingProgress {
  const all = getAllReadingProgress();
  const existing: ReadingProgress = all[bookId] || {
    bookId,
    pageIndex: 0,
    totalPages: Math.max(1, totalPages),
    updatedAt: Date.now(),
  };
  const updated = upsertPageNoteInProgress(existing, pageIndex, text, Date.now());
  all[bookId] = updated;
  hydratedProgress = all;
  safeWriteJson(PROGRESS_KEY, all);
  void persistProgressEntryToDb(updated);
  return updated;
}

export function deleteBookPageNote(
  bookId: string,
  pageIndex: number
): ReadingProgress | null {
  const all = getAllReadingProgress();
  const existing = all[bookId];
  if (!existing) return null;
  const updated = removePageNoteFromProgress(existing, pageIndex, Date.now());
  all[bookId] = updated;
  hydratedProgress = all;
  safeWriteJson(PROGRESS_KEY, all);
  void persistProgressEntryToDb(updated);
  return updated;
}

async function persistProgressEntryToDb(entry: ReadingProgress): Promise<void> {
  try {
    const db = await openLibraryDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PROGRESS_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore(PROGRESS_STORE);
        const current = store.get(entry.bookId);
        current.onsuccess = () => {
          if (!current.result || current.result.updatedAt <= entry.updatedAt) store.put(entry);
        };
      });
    } finally {
      db.close();
    }
  } catch {
    // The synchronous localStorage write provides the other copy.
  }
}

export async function loadAllReadingProgressFromDb(): Promise<Record<string, ReadingProgress>> {
  const localMap = getAllReadingProgress();
  try {
    const db = await openLibraryDb();
    const rows = await new Promise<ReadingProgress[]>((resolve, reject) => {
      const tx = db.transaction(PROGRESS_STORE, 'readonly');
      const store = tx.objectStore(PROGRESS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as ReadingProgress[]) || []);
      req.onerror = () => reject(req.error);
    });

    const merged: Record<string, ReadingProgress> = { ...localMap, ...getAllReadingProgress() };
    for (const row of rows) {
      if (row && row.bookId) {
        const existing = merged[row.bookId];
        if (!existing || row.updatedAt >= existing.updatedAt) {
          merged[row.bookId] = row;
        }
      }
    }

    // Backfill IndexedDB if localStorage had entries not yet stored in IndexedDB
    const dbIds = new Set(rows.map((r) => r.bookId));
    const missingInDb = Object.values(localMap).filter((item) => !dbIds.has(item.bookId));
    for (const missing of missingInDb) {
      void persistProgressEntryToDb(missing);
    }

    hydratedProgress = merged;
    safeWriteJson(PROGRESS_KEY, merged);
    return merged;
  } catch {
    return localMap;
  }
}

export async function removeBookProgress(bookId: string): Promise<void> {
  const all = getAllReadingProgress();
  if (all[bookId]) {
    delete all[bookId];
    hydratedProgress = all;
    safeWriteJson(PROGRESS_KEY, all);
  }
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROGRESS_STORE, 'readwrite');
      const store = tx.objectStore(PROGRESS_STORE);
      const req = store.delete(bookId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB unavailability
  }
}

let committedBookmarks: Record<string, number[]> = {};

export async function hydrateBookmarks(): Promise<Record<string, number[]>> {
  try {
    const db = await openLibraryDb();
    try {
      const rows = await new Promise<{ id: string; pages: number[] }[]>((resolve, reject) => {
        const request = db.transaction(BOOKMARK_STORE).objectStore(BOOKMARK_STORE).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      committedBookmarks = { ...committedBookmarks, ...Object.fromEntries(rows.map(row => [row.id, row.pages])) };
    } finally {
      db.close();
    }
  } catch {
    // Older local bookmarks remain available when IndexedDB is disabled.
  }
  return getBookBookmarksMap();
}

export function getBookBookmarksMap(): Record<string, number[]> {
  return { ...safeReadJson<Record<string, number[]>>(BOOKMARKS_KEY, {}), ...committedBookmarks };
}

export function getBookBookmarks(bookId: string): number[] {
  const all = getBookBookmarksMap();
  return Array.isArray(all[bookId]) ? all[bookId] : [];
}

export function getAllBookmarkedIds(): Set<string> {
  const all = getBookBookmarksMap();
  const ids = new Set<string>();
  for (const [bookId, pages] of Object.entries(all)) {
    if (Array.isArray(pages) && pages.length > 0) {
      ids.add(bookId);
    }
  }
  return ids;
}

export function toggleBookBookmark(bookId: string, pageIndex: number): number[] {
  const all = getBookBookmarksMap();
  const current = new Set<number>(Array.isArray(all[bookId]) ? all[bookId] : []);
  if (current.has(pageIndex)) {
    current.delete(pageIndex);
  } else {
    current.add(pageIndex);
  }
  const sorted = Array.from(current).sort((a, b) => a - b);
  all[bookId] = sorted;
  committedBookmarks[bookId] = sorted;
  safeWriteJson(BOOKMARKS_KEY, all);
  void updatePersonalStore(store => { store.put({ id: bookId, pages: sorted }); }, BOOKMARK_STORE).catch(() => {});
  return sorted;
}

export function getReaderPreferences(): ReaderPreferences {
  const saved = safeReadJson<Partial<ReaderPreferences>>(PREFS_KEY, {});
  return {
    ...DEFAULT_PREFS,
    ...saved,
    paperTheme: resolvePaperTheme(saved.paperTheme),
    audioEnvironment: resolveAudioEnvironment(saved.audioEnvironment),
    shelfTexture: resolveShelfTexture(saved.shelfTexture),
  };
}

export function saveReaderPreferences(prefs: ReaderPreferences): void {
  safeWriteJson(PREFS_KEY, {
    ...prefs,
    paperTheme: resolvePaperTheme(prefs.paperTheme),
    audioEnvironment: resolveAudioEnvironment(prefs.audioEnvironment),
    shelfTexture: resolveShelfTexture(prefs.shelfTexture),
  });
}

const DEFAULT_SHELF_SORTS: Record<ShelfCategory, ShelfSortOption> = {
  'recently-read': 'recent',
  classics: 'recent',
  science: 'recent',
  philosophy: 'recent',
  personal: 'recent',
};

export function getShelfSortPreferences(): Record<ShelfCategory, ShelfSortOption> {
  return {
    ...DEFAULT_SHELF_SORTS,
    ...safeReadJson<Partial<Record<ShelfCategory, ShelfSortOption>>>(SORT_KEY, {}),
  };
}

export function saveShelfSortPreference(
  category: ShelfCategory,
  sortBy: ShelfSortOption
): Record<ShelfCategory, ShelfSortOption> {
  const next = {
    ...getShelfSortPreferences(),
    [category]: sortBy,
  };
  safeWriteJson(SORT_KEY, next);
  return next;
}

export function getAtmosphereIntensity(): number {
  const saved = safeReadJson<number | null>(ATMOSPHERE_KEY, null);
  return saved === null
    ? DEFAULT_ATMOSPHERE_INTENSITY
    : clampAtmosphereIntensity(Number(saved));
}

export function saveAtmosphereIntensity(intensityPercent: number): number {
  const clamped = clampAtmosphereIntensity(intensityPercent);
  safeWriteJson(ATMOSPHERE_KEY, clamped);
  return clamped;
}

export function getLightingSyncPreferences(
  fallbackHour = 12
): LightingSyncPreferences {
  const defaultPhase = getWeatherPhaseForHour(fallbackHour);
  const saved = safeReadJson<Partial<LightingSyncPreferences> | null>(
    LIGHTING_SYNC_KEY,
    null
  );
  if (!saved || typeof saved !== 'object') {
    return {
      autoClockSync: true,
      manualPhase: defaultPhase,
      hasCustomManualPhase: false,
    };
  }
  return {
    autoClockSync:
      typeof saved.autoClockSync === 'boolean' ? saved.autoClockSync : true,
    manualPhase: resolveShelfWeatherPhase(saved.manualPhase, defaultPhase),
    hasCustomManualPhase: Boolean(saved.hasCustomManualPhase),
  };
}

export function saveLightingSyncPreferences(
  prefs: LightingSyncPreferences
): LightingSyncPreferences {
  const normalized: LightingSyncPreferences = {
    autoClockSync: Boolean(prefs.autoClockSync),
    manualPhase: resolveShelfWeatherPhase(prefs.manualPhase),
    hasCustomManualPhase: Boolean(prefs.hasCustomManualPhase),
  };
  safeWriteJson(LIGHTING_SYNC_KEY, normalized);
  return normalized;
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKMARK_STORE)) {
        db.createObjectStore(BOOKMARK_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(FULL_BOOK_STORE)) {
        db.createObjectStore(FULL_BOOK_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PERSONAL_STORE)) {
        db.createObjectStore(PERSONAL_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RECENT_STORE)) {
        db.createObjectStore(RECENT_STORE, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(PROGRESS_STORE)) {
        db.createObjectStore(PROGRESS_STORE, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(GOALS_STORE)) {
        db.createObjectStore(GOALS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DAILY_LOGS_STORE)) {
        db.createObjectStore(DAILY_LOGS_STORE, { keyPath: 'dateKey' });
      }
      if (!db.objectStoreNames.contains(RIBBON_STORE)) {
        db.createObjectStore(RIBBON_STORE, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(SHELF_ORG_STORE)) {
        db.createObjectStore(SHELF_ORG_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(COLLECTIONS_STORE)) {
        db.createObjectStore(COLLECTIONS_STORE, { keyPath: 'id' });
      }
    };
    request.onblocked = () => reject(new Error('Close other NexShelf tabs to update storage.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error('IndexedDB open error'));
  });
}

async function updatePersonalStore(update: (store: IDBObjectStore) => void, storeName = PERSONAL_STORE): Promise<void> {
  const db = await openLibraryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Book storage transaction failed.'));
      try {
        update(tx.objectStore(storeName));
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export async function loadPersonalBooks(): Promise<Book[]> {
  const fallback = safeReadJson<Book[]>(PERSONAL_FALLBACK_KEY, []);
  let rows = fallback;
  try {
    const db = await openLibraryDb();
    try {
      const stored = await new Promise<Book[]>((resolve, reject) => {
        const req = db.transaction(PERSONAL_STORE).objectStore(PERSONAL_STORE).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      rows = Array.from(new Map([...fallback, ...stored].map(book => [book.id, book])).values());
    } finally {
      db.close();
    }
  } catch {
    // Books saved while IndexedDB was unavailable remain readable.
  }
  return rows.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
}

export async function savePersonalBook(book: Book): Promise<void> {
  try {
    await updatePersonalStore(store => { store.put(book); });
  } catch {
    const current = safeReadJson<Book[]>(PERSONAL_FALLBACK_KEY, []);
    if (!safeWriteJson(PERSONAL_FALLBACK_KEY, [book, ...current.filter(row => row.id !== book.id)])) {
      throw new Error('Could not save this book. Free browser storage or enable site storage and retry.');
    }
  }
}

export async function deletePersonalBook(bookId: string): Promise<void> {
  const fallback = safeReadJson<Book[]>(PERSONAL_FALLBACK_KEY, []);
  if (fallback.some(row => row.id === bookId) &&
      !safeWriteJson(PERSONAL_FALLBACK_KEY, fallback.filter(row => row.id !== bookId))) {
    throw new Error('Could not delete the local copy of this book.');
  }
  try {
    await updatePersonalStore(store => { store.delete(bookId); });
  } catch (error) {
    if (!fallback.some(row => row.id === bookId)) throw error;
  }
}

export async function saveDownloadedBook(book: Book): Promise<void> {
  await updatePersonalStore(store => { store.put(book); }, FULL_BOOK_STORE);
}

export async function loadDownloadedBooks(): Promise<Book[]> {
  try {
    const db = await openLibraryDb();
    try {
      return await new Promise<Book[]>((resolve, reject) => {
        const request = db.transaction(FULL_BOOK_STORE).objectStore(FULL_BOOK_STORE).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function exportLibraryBackup(includeDownloads = true): Promise<string> {
  const backup = JSON.stringify({
    format: 'nexshelf-library',
    version: 2,
    books: await loadPersonalBooks(),
    downloadedBooks: includeDownloads ? await loadDownloadedBooks() : [],
    progress: await loadAllReadingProgressFromDb(),
    bookmarks: await hydrateBookmarks(),
    ribbons: await loadAllBookmarkRibbons(),
    collections: await loadReadingCollections(),
  });
  if (new Blob([backup]).size > 100 * 1024 * 1024) {
    throw new Error('This backup exceeds 100 MB. Turn off downloaded editions and try again.');
  }
  return backup;
}

function isBackupBook(value: unknown): value is Book {
  if (!value || typeof value !== 'object') return false;
  const book = value as Partial<Book>;
  return typeof book.id === 'string' && book.id.startsWith('personal-') &&
    book.isPersonal === true &&
    typeof book.title === 'string' && typeof book.author === 'string' &&
    typeof book.content === 'string' && typeof book.pageCountEstimate === 'number' &&
    typeof book.spineColor === 'string' && typeof book.spineAccent === 'string' &&
    ['classics', 'science', 'philosophy', 'personal'].includes(book.category ?? '') &&
    typeof book.summary === 'string' && book.source === 'Personal Shelf' &&
    typeof book.fallbackArt === 'string' &&
    (book.originalDocument === undefined || (
      book.originalDocument && typeof book.originalDocument.name === 'string' &&
      book.originalDocument.name.length > 0 && book.originalDocument.name.length <= 1024 &&
      typeof book.originalDocument.format === 'string' && book.originalDocument.format.length <= 100 &&
      typeof book.originalDocument.base64 === 'string' && book.originalDocument.base64.length > 0 &&
      book.originalDocument.base64.length <= MAX_DOCUMENT_BASE64 &&
      (book.originalDocument.pageCount === undefined || (
        Number.isInteger(book.originalDocument.pageCount) &&
        book.originalDocument.pageCount >= 1 && book.originalDocument.pageCount <= 1000
      ))
    )) &&
    (book.originalPdf === undefined || (
      book.originalPdf && typeof book.originalPdf.base64 === 'string' &&
      book.originalPdf.base64.length > 0 && book.originalPdf.base64.length <= 27_962_028 &&
      Number.isInteger(book.originalPdf.pageCount) &&
      book.originalPdf.pageCount >= 1 && book.originalPdf.pageCount <= 800
    ));
}

export async function importLibraryBackup(file: File): Promise<void> {
  if (file.size > 100 * 1024 * 1024) throw new Error('Backups must be 100 MB or smaller.');
  const data = JSON.parse(await file.text());
  if (data?.format !== 'nexshelf-library' || ![1, 2].includes(data.version) ||
      !Array.isArray(data.books) || !data.books.every(isBackupBook) ||
      !data.progress || typeof data.progress !== 'object' || Array.isArray(data.progress) ||
      !data.bookmarks || typeof data.bookmarks !== 'object' || Array.isArray(data.bookmarks)) {
    throw new Error('Choose a valid NexShelf backup.');
  }

  const incomingCollections: unknown = data.collections ?? [];
  if (!Array.isArray(incomingCollections) || !incomingCollections.every((entry): entry is ReadingCollection =>
    entry && typeof entry.id === 'string' && entry.id.startsWith('col-') &&
    typeof entry.name === 'string' && entry.name.trim().length > 0 &&
    Number.isFinite(entry.createdAt) && Number.isFinite(entry.updatedAt) &&
    Array.isArray(entry.bookIds) && entry.bookIds.every((id: unknown) => typeof id === 'string')
  )) {
    throw new Error('The backup contains invalid collections.');
  }

  const downloaded: unknown = data.downloadedBooks ?? [];
  if (!Array.isArray(downloaded) || !downloaded.every((book): book is Book =>
    book && typeof book.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,180}$/i.test(book.id) &&
    typeof book.title === 'string' && typeof book.author === 'string' &&
    typeof book.content === 'string' && typeof book.fallbackArt === 'string' &&
    typeof book.textUrl === 'string' && book.isFullTextLoaded === true && !book.isPersonal &&
    typeof book.spineColor === 'string' && typeof book.summary === 'string' &&
    Number.isFinite(book.pageCountEstimate) && ['classics', 'science', 'philosophy', 'personal'].includes(book.category)
  )) throw new Error('The backup contains invalid downloaded books.');

  const localProgress = getAllReadingProgress();
  const localBookmarks = getBookBookmarksMap();
  const validId = (id: string) => /^[a-z0-9][a-z0-9_-]{0,180}$/i.test(id) &&
    !Object.hasOwn(Object.prototype, id);
  for (const [id, value] of Object.entries(data.progress)) {
    const entry = value as ReadingProgress | null;
    if (!validId(id) || entry?.bookId !== id || !Number.isFinite(entry.updatedAt) ||
        !Number.isInteger(entry.pageIndex) || entry.pageIndex < 0 ||
        !Number.isInteger(entry.totalPages) || entry.totalPages < 1 ||
        (entry.notes && Object.values(entry.notes).some(note =>
          !note || typeof note.text !== 'string' || !Number.isInteger(note.pageIndex)))) {
      throw new Error('The backup contains invalid reading progress.');
    }

  }
  for (const [id, pages] of Object.entries(data.bookmarks)) {
    if (!validId(id) || !Array.isArray(pages) || pages.some(page => !Number.isInteger(page) || page < 0)) {
      throw new Error('The backup contains invalid bookmarks.');
    }

  }

  const incomingRibbons: [string, BookmarkRibbonState][] = [];
  for (const [id, value] of Object.entries(data.ribbons ?? {})) {
    const ribbon = value as BookmarkRibbonState | null;
    if (!validId(id) || ribbon?.bookId !== id || !Number.isFinite(ribbon.updatedAt) ||
        !Number.isFinite(ribbon.horizontalPercent) || !Number.isFinite(ribbon.dropPx) ||
        !(ribbon.markedPageIndex === null || (Number.isInteger(ribbon.markedPageIndex) && ribbon.markedPageIndex >= 0))) {
      throw new Error('The backup contains invalid bookmark ribbons.');
    }
    incomingRibbons.push([id, ribbon]);
  }

  const existingPersonalIds = new Set(safeReadJson<Book[]>(PERSONAL_FALLBACK_KEY, []).map(book => book.id));
  const legacyCollections = safeReadJson<ReadingCollection[]>(COLLECTIONS_FALLBACK_KEY, []);
  const legacyRibbons = safeReadJson<Record<string, BookmarkRibbonState>>(RIBBON_FALLBACK_KEY, {});
  const db = await openLibraryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PERSONAL_STORE, FULL_BOOK_STORE, PROGRESS_STORE, BOOKMARK_STORE, RIBBON_STORE, COLLECTIONS_STORE], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('The restore was rolled back.'));
      const merge = <T>(storeName: string, key: string, apply: (current: T | undefined) => T | undefined) => {
        const store = tx.objectStore(storeName);
        const request = store.get(key);
        request.onsuccess = () => {
          try {
            const next = apply(request.result);
            if (next !== undefined) store.put(next);
          } catch {
            tx.abort();
          }
        };
      };
      for (const book of data.books as Book[]) {
        if (!existingPersonalIds.has(book.id)) merge<Book>(PERSONAL_STORE, book.id, current => current ? undefined : book);
      }
      for (const book of downloaded) merge<Book>(FULL_BOOK_STORE, book.id, current => current ? undefined : book);
      for (const [id, incoming] of Object.entries(data.progress as Record<string, ReadingProgress>)) {
        merge<ReadingProgress>(PROGRESS_STORE, id, stored => {
          const local = localProgress[id];
          const current = !stored || (local && local.updatedAt > stored.updatedAt) ? local : stored;
          return current && current.updatedAt >= incoming.updatedAt ? current : incoming;
        });
      }
      for (const [id, pages] of Object.entries(data.bookmarks as Record<string, number[]>)) {
        merge<{ id: string; pages: number[] }>(BOOKMARK_STORE, id, current => ({
          id,
          pages: [...new Set([...(current?.pages ?? localBookmarks[id] ?? []), ...pages])].sort((a, b) => a - b),
        }));
      }
      for (const [id, ribbon] of incomingRibbons) {
        merge<BookmarkRibbonState>(RIBBON_STORE, id, current => {
          const previous = current ?? legacyRibbons[id];
          return previous && previous.updatedAt >= ribbon.updatedAt ? previous : ribbon;
        });
      }
      if (incomingCollections.length) {
        merge<StoredCollectionsRow>(COLLECTIONS_STORE, 'active', current => {
          const collections = new Map((current?.collections ?? legacyCollections).map(item => [item.id, item]));
          for (const incoming of incomingCollections) {
            const local = collections.get(incoming.id);
            collections.set(incoming.id, local ? {
              ...(local.updatedAt >= incoming.updatedAt ? local : incoming),
              bookIds: [...new Set([...local.bookIds, ...incoming.bookIds])],
            } : incoming);
          }
          return { id: 'active', collections: [...collections.values()], updatedAt: Date.now() };
        });
      }
    });
  } finally {
    db.close();
  }
  await Promise.all([hydrateBookmarks(), loadAllReadingProgressFromDb()]);
  if (incomingCollections.length) notifyCollectionsChanged();

}

export async function loadRecentlyRead(): Promise<RecentlyReadEntry[]> {
  try {
    const db = await openLibraryDb();
    return await new Promise<RecentlyReadEntry[]>((resolve, reject) => {
      const tx = db.transaction(RECENT_STORE, 'readonly');
      const store = tx.objectStore(RECENT_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as RecentlyReadEntry[]) || [];
        rows.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const fallback = safeReadJson<RecentlyReadEntry[]>(RECENT_FALLBACK_KEY, []);
    return [...fallback].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }
}

export async function recordBookOpened(
  book: Book,
  timestamp = Date.now()
): Promise<RecentlyReadEntry[]> {
  const entry: RecentlyReadEntry = {
    bookId: book.id,
    lastOpenedAt: timestamp,
    bookSnapshot: book,
  };

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECENT_STORE, 'readwrite');
      const store = tx.objectStore(RECENT_STORE);
      const req = store.put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return await loadRecentlyRead();
  } catch {
    const current = safeReadJson<RecentlyReadEntry[]>(RECENT_FALLBACK_KEY, []);
    const next = [entry, ...current.filter((r) => r.bookId !== book.id)].sort(
      (a, b) => b.lastOpenedAt - a.lastOpenedAt
    );
    safeWriteJson(RECENT_FALLBACK_KEY, next);
    return next;
  }
}

export async function removeRecentlyRead(bookId: string): Promise<RecentlyReadEntry[]> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECENT_STORE, 'readwrite');
      const store = tx.objectStore(RECENT_STORE);
      const req = store.delete(bookId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return await loadRecentlyRead();
  } catch {
    const current = safeReadJson<RecentlyReadEntry[]>(RECENT_FALLBACK_KEY, []);
    const next = current.filter((r) => r.bookId !== bookId);
    safeWriteJson(RECENT_FALLBACK_KEY, next);
    return next;
  }
}

interface StoredReadingGoalRow extends ReadingGoal {
  id: 'active';
}

export async function loadReadingGoal(): Promise<ReadingGoal> {
  const fallback = safeReadJson<ReadingGoal>(GOAL_FALLBACK_KEY, DEFAULT_READING_GOAL);
  try {
    const db = await openLibraryDb();
    const row = await new Promise<StoredReadingGoalRow | undefined>((resolve, reject) => {
      const tx = db.transaction(GOALS_STORE, 'readonly');
      const store = tx.objectStore(GOALS_STORE);
      const req = store.get('active');
      req.onsuccess = () => resolve(req.result as StoredReadingGoalRow | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!row) {
      return {
        period: fallback.period === 'weekly' ? 'weekly' : 'daily',
        targetPages: clampGoalTargetPages(fallback.targetPages),
        updatedAt: fallback.updatedAt || 0,
      };
    }
    return {
      period: row.period === 'weekly' ? 'weekly' : 'daily',
      targetPages: clampGoalTargetPages(row.targetPages),
      updatedAt: row.updatedAt || 0,
    };
  } catch {
    return {
      period: fallback.period === 'weekly' ? 'weekly' : 'daily',
      targetPages: clampGoalTargetPages(fallback.targetPages),
      updatedAt: fallback.updatedAt || 0,
    };
  }
}

export async function saveReadingGoal(
  period: GoalPeriod,
  targetPages: number
): Promise<ReadingGoal> {
  const normalized: ReadingGoal = {
    period: period === 'weekly' ? 'weekly' : 'daily',
    targetPages: clampGoalTargetPages(targetPages),
    updatedAt: Date.now(),
  };
  safeWriteJson(GOAL_FALLBACK_KEY, normalized);

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(GOALS_STORE, 'readwrite');
      const store = tx.objectStore(GOALS_STORE);
      const req = store.put({ id: 'active', ...normalized } satisfies StoredReadingGoalRow);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already written to localStorage
  }

  return normalized;
}

function readDailyLogsFallbackMap(): Record<string, DailyReadingLog> {
  return safeReadJson<Record<string, DailyReadingLog>>(DAILY_LOGS_FALLBACK_KEY, {});
}

async function recordDailyReadingDelta(
  bookId: string,
  deltaPages: number,
  timestamp = Date.now()
): Promise<void> {
  if (deltaPages <= 0) return;
  const dateKey = toLocalDateKey(timestamp);
  const fallbackMap = readDailyLogsFallbackMap();
  const existingFallback = fallbackMap[dateKey];
  const mergedBookIds = new Set<string>(existingFallback?.bookIds || []);
  mergedBookIds.add(bookId);

  const nextFallback: DailyReadingLog = {
    dateKey,
    pagesRead: (existingFallback?.pagesRead || 0) + deltaPages,
    durationSeconds: existingFallback?.durationSeconds || 0,
    bookIds: Array.from(mergedBookIds),
    updatedAt: timestamp,
  };
  fallbackMap[dateKey] = nextFallback;
  safeWriteJson(DAILY_LOGS_FALLBACK_KEY, fallbackMap);

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DAILY_LOGS_STORE, 'readwrite');
      const store = tx.objectStore(DAILY_LOGS_STORE);
      const getReq = store.get(dateKey);
      getReq.onsuccess = () => {
        const current = getReq.result as DailyReadingLog | undefined;
        const dbBookIds = new Set<string>(current?.bookIds || []);
        dbBookIds.add(bookId);
        const updated: DailyReadingLog = {
          dateKey,
          pagesRead: (current?.pagesRead || 0) + deltaPages,
          durationSeconds: current?.durationSeconds || 0,
          bookIds: Array.from(dbBookIds),
          updatedAt: timestamp,
        };
        const putReq = store.put(updated);
        putReq.onsuccess = () => resolve();
        putReq.onerror = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  } catch {
    // Fallback already persisted in localStorage
  }
}

export async function recordDailyReadingDuration(
  bookId: string,
  deltaSeconds: number,
  timestamp = Date.now()
): Promise<void> {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
  const safeDelta = Math.max(1, Math.round(deltaSeconds));
  const dateKey = toLocalDateKey(timestamp);
  const fallbackMap = readDailyLogsFallbackMap();
  const existingFallback = fallbackMap[dateKey];
  const mergedBookIds = new Set<string>(existingFallback?.bookIds || []);
  mergedBookIds.add(bookId);

  const nextFallback: DailyReadingLog = {
    dateKey,
    pagesRead: existingFallback?.pagesRead || 0,
    durationSeconds: (existingFallback?.durationSeconds || 0) + safeDelta,
    bookIds: Array.from(mergedBookIds),
    updatedAt: timestamp,
  };
  fallbackMap[dateKey] = nextFallback;
  safeWriteJson(DAILY_LOGS_FALLBACK_KEY, fallbackMap);

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DAILY_LOGS_STORE, 'readwrite');
      const store = tx.objectStore(DAILY_LOGS_STORE);
      const getReq = store.get(dateKey);
      getReq.onsuccess = () => {
        const current = getReq.result as DailyReadingLog | undefined;
        const dbBookIds = new Set<string>(current?.bookIds || []);
        dbBookIds.add(bookId);
        const updated: DailyReadingLog = {
          dateKey,
          pagesRead: current?.pagesRead || 0,
          durationSeconds: (current?.durationSeconds || 0) + safeDelta,
          bookIds: Array.from(dbBookIds),
          updatedAt: timestamp,
        };
        const putReq = store.put(updated);
        putReq.onsuccess = () => resolve();
        putReq.onerror = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  } catch {
    // Fallback already persisted in localStorage
  }
}

export async function loadDailyReadingLogs(): Promise<DailyReadingLog[]> {
  const fallbackRows = Object.values(readDailyLogsFallbackMap());
  try {
    const db = await openLibraryDb();
    const rows = await new Promise<DailyReadingLog[]>((resolve, reject) => {
      const tx = db.transaction(DAILY_LOGS_STORE, 'readonly');
      const store = tx.objectStore(DAILY_LOGS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as DailyReadingLog[]) || []);
      req.onerror = () => reject(req.error);
    });

    const merged = new Map<string, DailyReadingLog>();
    for (const row of fallbackRows) {
      if (row && row.dateKey) merged.set(row.dateKey, row);
    }
    for (const row of rows) {
      if (!row || !row.dateKey) continue;
      const prev = merged.get(row.dateKey);
      if (!prev || row.updatedAt >= prev.updatedAt) {
        merged.set(row.dateKey, row);
      }
    }

    // Backfill IndexedDB if localStorage fallback had entries missing from IndexedDB
    const dbKeys = new Set(rows.map((r) => r.dateKey));
    const missingInDb = fallbackRows.filter((row) => !dbKeys.has(row.dateKey));
    if (missingInDb.length > 0) {
      try {
        const tx = db.transaction(DAILY_LOGS_STORE, 'readwrite');
        const store = tx.objectStore(DAILY_LOGS_STORE);
        for (const item of missingInDb) {
          store.put(item);
        }
      } catch {
        // Ignore backfill errors
      }
    }

    return Array.from(merged.values()).sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey)
    );
  } catch {
    return fallbackRows.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }
}

export async function loadBookmarkRibbon(
  bookId: string
): Promise<BookmarkRibbonState | null> {
  const fallbackMap = safeReadJson<Record<string, BookmarkRibbonState>>(
    RIBBON_FALLBACK_KEY,
    {}
  );
  const fallback = fallbackMap[bookId] || null;
  try {
    const db = await openLibraryDb();
    const row = await new Promise<BookmarkRibbonState | undefined>((resolve, reject) => {
      const tx = db.transaction(RIBBON_STORE, 'readonly');
      const store = tx.objectStore(RIBBON_STORE);
      const req = store.get(bookId);
      req.onsuccess = () => resolve(req.result as BookmarkRibbonState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!row) return fallback;
    if (!fallback || row.updatedAt >= fallback.updatedAt) {
      return row;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export async function saveBookmarkRibbon(
  state: BookmarkRibbonState
): Promise<BookmarkRibbonState> {
  const normalized: BookmarkRibbonState = {
    ...state,
    updatedAt: state.updatedAt || Date.now(),
  };
  const fallbackMap = safeReadJson<Record<string, BookmarkRibbonState>>(
    RIBBON_FALLBACK_KEY,
    {}
  );
  fallbackMap[normalized.bookId] = normalized;
  safeWriteJson(RIBBON_FALLBACK_KEY, fallbackMap);

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RIBBON_STORE, 'readwrite');
      const store = tx.objectStore(RIBBON_STORE);
      const req = store.put(normalized);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already written to localStorage
  }

  return normalized;
}

const DEFAULT_SHELF_ORGANIZATION: ShelfOrganizationState = {
  customShelfTitles: {},
  bookCategoryOverrides: {},
  updatedAt: 0,
};

interface StoredShelfOrganizationRow extends ShelfOrganizationState {
  id: 'active';
}

export async function loadShelfOrganization(): Promise<ShelfOrganizationState> {
  const fallback = safeReadJson<ShelfOrganizationState>(
    SHELF_ORG_FALLBACK_KEY,
    DEFAULT_SHELF_ORGANIZATION
  );
  try {
    const db = await openLibraryDb();
    const row = await new Promise<StoredShelfOrganizationRow | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(SHELF_ORG_STORE, 'readonly');
        const store = tx.objectStore(SHELF_ORG_STORE);
        const req = store.get('active');
        req.onsuccess = () =>
          resolve(req.result as StoredShelfOrganizationRow | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    const source =
      row && row.updatedAt >= (fallback.updatedAt || 0) ? row : fallback;
    return {
      customShelfTitles: source.customShelfTitles || {},
      bookCategoryOverrides: source.bookCategoryOverrides || {},
      updatedAt: source.updatedAt || 0,
    };
  } catch {
    return {
      customShelfTitles: fallback.customShelfTitles || {},
      bookCategoryOverrides: fallback.bookCategoryOverrides || {},
      updatedAt: fallback.updatedAt || 0,
    };
  }
}

export async function saveShelfOrganization(
  state: ShelfOrganizationState
): Promise<ShelfOrganizationState> {
  const normalized: ShelfOrganizationState = {
    customShelfTitles: { ...(state.customShelfTitles || {}) },
    bookCategoryOverrides: { ...(state.bookCategoryOverrides || {}) },
    updatedAt: state.updatedAt || Date.now(),
  };
  safeWriteJson(SHELF_ORG_FALLBACK_KEY, normalized);

  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SHELF_ORG_STORE, 'readwrite');
      const store = tx.objectStore(SHELF_ORG_STORE);
      const req = store.put({
        id: 'active',
        ...normalized,
      } satisfies StoredShelfOrganizationRow);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already saved in localStorage
  }

  return normalized;
}

export async function loadAllBookmarkRibbons(): Promise<
  Record<string, BookmarkRibbonState>
> {
  const fallbackMap = safeReadJson<Record<string, BookmarkRibbonState>>(
    RIBBON_FALLBACK_KEY,
    {}
  );
  try {
    const db = await openLibraryDb();
    const rows = await new Promise<BookmarkRibbonState[]>((resolve, reject) => {
      const tx = db.transaction(RIBBON_STORE, 'readonly');
      const store = tx.objectStore(RIBBON_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as BookmarkRibbonState[]) || []);
      req.onerror = () => reject(req.error);
    });
    const merged: Record<string, BookmarkRibbonState> = { ...fallbackMap };
    for (const row of rows) {
      if (!row || !row.bookId) continue;
      const prev = merged[row.bookId];
      if (!prev || row.updatedAt >= prev.updatedAt) {
        merged[row.bookId] = row;
      }
    }
    return merged;
  } catch {
    return fallbackMap;
  }
}

interface StoredCollectionsRow {
  id: 'active';
  collections: ReadingCollection[];
  updatedAt: number;
}

export async function loadReadingCollections(): Promise<ReadingCollection[]> {
  const fallback = safeReadJson<ReadingCollection[]>(COLLECTIONS_FALLBACK_KEY, []);
  try {
    const db = await openLibraryDb();
    const row = await new Promise<StoredCollectionsRow | undefined>((resolve, reject) => {
      const tx = db.transaction(COLLECTIONS_STORE, 'readonly');
      const store = tx.objectStore(COLLECTIONS_STORE);
      const req = store.get('active');
      req.onsuccess = () => resolve(req.result as StoredCollectionsRow | undefined);
      req.onerror = () => reject(req.error);
    });
    if (row && Array.isArray(row.collections)) {
      return row.collections;
    }
    return Array.isArray(fallback) ? fallback : [];
  } catch {
    return Array.isArray(fallback) ? fallback : [];
  }
}

const collectionEvents = typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('nexshelf-collections');

function notifyCollectionsChanged(): void {
  collectionEvents?.postMessage('updated');
}

export function subscribeToCollections(listener: () => void): () => void {
  collectionEvents?.addEventListener('message', listener);
  return () => collectionEvents?.removeEventListener('message', listener);
}

export async function updateReadingCollections(
  update: (collections: ReadingCollection[]) => ReadingCollection[],
): Promise<ReadingCollection[]> {
  const fallback = safeReadJson<ReadingCollection[]>(COLLECTIONS_FALLBACK_KEY, []);
  const db = await openLibraryDb();
  try {
    const next = await new Promise<ReadingCollection[]>((resolve, reject) => {
      const tx = db.transaction(COLLECTIONS_STORE, 'readwrite');
      const store = tx.objectStore(COLLECTIONS_STORE);
      const request = store.get('active');
      let collections: ReadingCollection[];
      tx.oncomplete = () => resolve(collections);
      tx.onabort = () => reject(tx.error ?? new Error('Could not save the collection change.'));
      request.onsuccess = () => {
        try {
          collections = update(request.result?.collections ?? fallback);
          store.put({ id: 'active', collections, updatedAt: Date.now() } satisfies StoredCollectionsRow);
        } catch {
          tx.abort();
        }
      };
    });
    notifyCollectionsChanged();
    return next;
  } finally {
    db.close();
  }
}
