import type { OriginalDocument } from '../utils/documentSource';

export type ShelfCategory =
  | 'recently-read'
  | 'classics'
  | 'science'
  | 'philosophy'
  | 'personal';

export type BookSource =
  | 'Project Gutenberg'
  | 'Open Library'
  | 'Internet Archive'
  | 'Standard Ebooks'
  | 'Google Books'
  | 'Personal Shelf';

export type FontSizeOption = 'small' | 'medium' | 'large';

export type PaperTheme = 'parchment' | 'sepia' | 'midnight' | 'high-contrast';

export type ShelfSortOption = 'recent' | 'alphabetical' | 'progress';

export interface Book {
  id: string;
  title: string;
  author: string;
  category: ShelfCategory;
  source: BookSource;
  year?: string;
  pageCountEstimate: number;
  summary: string;
  coverImage?: string;
  fallbackArt: string;
  spineColor: string;
  spineAccent?: string;
  textUrl?: string;
  epubUrl?: string;
  archiveUrl?: string;
  previewUrl?: string;
  isbn?: string;
  gutenbergId?: number;
  openLibraryKey?: string;
  subjects?: string[];
  /** Built-in offline text or previously cached/uploaded text */
  content: string;
  sampleContent?: string;
  originalPdf?: { base64: string; pageCount: number };
  originalDocument?: OriginalDocument;
  /** True once full unabridged text has been downloaded or if local */
  isFullTextLoaded?: boolean;
  isPersonal?: boolean;
  addedAt?: number;
}

export interface BookChapter {
  id: string;
  title: string;
  pageIndex: number;
}

export interface BookPage {
  pageNumber: number;
  kind: 'frontispiece' | 'body';
  chapterTitle: string;
  paragraphs: string[];
  isChapterStart: boolean;
}

export interface PageNote {
  pageIndex: number;
  text: string;
  updatedAt: number;
}

export interface ReadingProgress {
  bookId: string;
  pageIndex: number;
  totalPages: number;
  furthestPage?: number;
  lastCountedPage?: number;
  pagesActuallyRead?: number;
  updatedAt: number;
  notes?: Record<number, PageNote>;
}

export interface RecentlyReadEntry {
  bookId: string;
  lastOpenedAt: number;
  bookSnapshot?: Book;
}

export type ReaderEnvironment =
  | 'standard'
  | 'dusty-archive'
  | 'rainy-window'
  | 'candlelit-vault'
  | 'botanical-conservatory';

export type AudioEnvironment =
  | 'library-silence'
  | 'rainstorm'
  | 'cafe'
  | 'fireplace'
  | 'night-study';

export type ShelfTextureTheme =
  | 'ancient-library'
  | 'cozy-cabin'
  | 'midnight-observatory'
  | 'botanical-conservatory'
  | 'smoked-walnut';

export interface ReaderPreferences {
  fontSize: FontSizeOption;
  paperTheme: PaperTheme;
  soundMuted: boolean;
  audioEnvironment?: AudioEnvironment;
  shelfTexture?: ShelfTextureTheme;
  environment?: ReaderEnvironment;
  speechVoiceURI?: string;
  speechRate?: number;
  autoTurnPages?: boolean;
}

export interface LiteraryQuote {
  text: string;
  author: string;
  source: string;
}

export interface ShelfOrganizationState {
  customShelfTitles: Partial<Record<ShelfCategory, string>>;
  bookCategoryOverrides: Record<string, ShelfCategory>;
  updatedAt: number;
}

export interface ShelfDefinition {
  id: ShelfCategory;
  title: string;
  sourceLabel: string;
  description: string;
}

export type GoalPeriod = 'daily' | 'weekly';

export interface ReadingGoal {
  period: GoalPeriod;
  targetPages: number;
  updatedAt: number;
}

export interface ReadingGoalSummary {
  period: GoalPeriod;
  pagesRead: number;
  targetPages: number;
  percent: number;
  remainingPages: number;
  activeBooksCount: number;
}

export interface DailyReadingLog {
  dateKey: string; // YYYY-MM-DD in local calendar time
  pagesRead: number;
  durationSeconds?: number;
  bookIds?: string[];
  updatedAt: number;
}

export interface DailyReadingAnalyticsPoint {
  dateKey: string;
  dayLabel: string;
  fullDateLabel: string;
  pagesRead: number;
  booksCount: number;
  isToday: boolean;
}

export interface MonthlyReadingAnalyticsPoint {
  dateKey: string;
  shortDateLabel: string;
  fullDateLabel: string;
  weekdayIndex: number;
  pagesRead: number;
  durationSeconds: number;
  durationMinutes: number;
  booksCount: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
}

export interface MonthlyAnalyticsOverview {
  totalPages: number;
  totalDurationMinutes: number;
  averagePagesPerDay: number;
  averageMinutesPerDay: number;
  activeDays: number;
  currentStreakDays: number;
  longestStreakDays: number;
}

export interface BookmarkRibbonState {
  bookId: string;
  markedPageIndex: number | null;
  horizontalPercent: number;
  dropPx: number;
  updatedAt: number;
}

export interface ReadingCollection {
  id: string;
  name: string;
  bookIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkedBookItem {
  book: Book;
  bookmarkedPages: number[];
  ribbonPage: number | null;
  sampleMarks?: { book: Book; pages: number[]; ribbonPage: number | null };
}

export type ShelfWeatherPhase =
  | 'dawn'
  | 'morning'
  | 'afternoon'
  | 'golden-hour'
  | 'evening'
  | 'midnight';

export type ShelfWeatherMode = 'auto' | ShelfWeatherPhase;

export interface LightingSyncPreferences {
  autoClockSync: boolean;
  manualPhase: ShelfWeatherPhase;
  hasCustomManualPhase?: boolean;
}

export interface ShelfWeatherProfile {
  phase: ShelfWeatherPhase;
  label: string;
  kelvinLabel: string;
  particleLabel: string;
  primaryRgb: string;
  secondaryRgb: string;
  lampRgb: string;
  particleRgb: string;
  particleDensity: number;
  driftSpeed: number;
}

export interface TimeOfDayLighting {
  phase: ShelfWeatherPhase;
  fractionalHour: number;
  daylightFactor: number;
  warmthFactor: number;
  shelfLampOpacity: number;
  shelfLampRgb: string;
  hallPrimaryRgb: string;
  hallSecondaryRgb: string;
  hallOpacityTop: number;
  hallOpacityLeft: number;
  hallOpacityRight: number;
  shelfAmbientBrightness: number;
  shelfWarmthRgb: string;
  shelfWarmthAlpha: number;
  particleRgb: string;
  kelvinLabel: string;
}

export interface DictionaryDefinition {
  definition: string;
  example?: string;
  synonyms: string[];
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
  synonyms: string[];
}

export interface DictionaryEntry {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: DictionaryMeaning[];
  sourceUrl?: string;
}

export type DictionaryLookupResult =
  | { status: 'found'; entry: DictionaryEntry }
  | { status: 'not-found'; word: string; message: string }
  | { status: 'error'; word: string; message: string };
