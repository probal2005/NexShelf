import type {
  AudioEnvironment,
  Book,
  BookmarkedBookItem,
  BookmarkRibbonState,
  BookPage,
  DailyReadingAnalyticsPoint,
  DailyReadingLog,
  GoalPeriod,
  MonthlyAnalyticsOverview,
  MonthlyReadingAnalyticsPoint,
  PageNote,
  PaperTheme,
  ReaderEnvironment,
  ReadingCollection,
  ReadingGoal,
  ReadingGoalSummary,
  ReadingProgress,
  RecentlyReadEntry,
  ShelfCategory,
  ShelfDefinition,
  ShelfSortOption,
  ShelfTextureTheme,
  ShelfWeatherMode,
  ShelfWeatherPhase,
  ShelfWeatherProfile,
} from '../types/library';

export interface SpineGeometry {
  heightPx: number;
  widthPx: number;
  tiltDeg: number;
  bandCount: 2 | 3;
}

const SPINE_PALETTES = [
  { bg: '#4C1D24', accent: '#FBBF24' }, // Burgundy leather & gold
  { bg: '#163A32', accent: '#F59E0B' }, // Hunter emerald & amber
  { bg: '#1B2A4A', accent: '#E2E8F0' }, // Midnight navy & silver
  { bg: '#3E2723', accent: '#FCD34D' }, // Espresso calfskin & brass
  { bg: '#2F2544', accent: '#FDE68A' }, // Plum cloth & pale gold
  { bg: '#1F363D', accent: '#F59E0B' }, // Deep slate teal & gold
  { bg: '#4A2C1D', accent: '#FDBA74' }, // Saddle tan & copper
  { bg: '#222938', accent: '#CBD5E1' }, // Charcoal buckram & pewter
];

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getSpinePalette(seed: string): { bg: string; accent: string } {
  const idx = hashString(seed) % SPINE_PALETTES.length;
  return SPINE_PALETTES[idx];
}

export function computeSpineGeometry(pageCountEstimate: number, id: string): SpineGeometry {
  const hash = hashString(id);
  const clampedPages = Math.max(80, Math.min(pageCountEstimate || 220, 720));

  // Spine thickness scales smoothly with page count (42px to 60px)
  const widthPx = Math.round(42 + ((clampedPages - 80) / 640) * 18);
  // Spine height varies naturally across shelf volumes (204px to 246px)
  const heightPx = 204 + (hash % 43);
  const bandCount: 2 | 3 = hash % 2 === 0 ? 3 : 2;
  const tiltDeg = ((hash % 3) - 1) * 0.4;

  return { heightPx, widthPx, tiltDeg, bandCount };
}

export function extractAuthorSurname(author: string): string {
  const cleaned = author.trim();
  if (!cleaned) return 'Unknown';
  const parts = cleaned.split(/\s+/);
  return parts[parts.length - 1];
}

export function filterBooksByQuery(books: Book[], query: string, category?: ShelfCategory | 'all'): Book[] {
  const normalizedQuery = query.trim().toLowerCase();

  return books.filter((book) => {
    if (category && category !== 'all' && book.category !== category) {
      return false;
    }
    if (!normalizedQuery) return true;

    const haystack = [
      book.title,
      book.author,
      book.source,
      book.summary,
      ...(book.subjects || []),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

export function mergeUniqueBooks(existing: Book[], incoming: Book[]): Book[] {
  const seenIds = new Set(existing.map((b) => b.id));
  const seenTitleAuthor = new Set(
    existing.filter(book => !book.isPersonal).map((b) => `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`)
  );

  const merged = [...existing];
  for (const book of incoming) {
    const key = `${book.title.trim().toLowerCase()}::${book.author.trim().toLowerCase()}`;
    if (!seenIds.has(book.id) && (book.isPersonal || !seenTitleAuthor.has(key))) {
      seenIds.add(book.id);
      if (!book.isPersonal) seenTitleAuthor.add(key);
      merged.push(book);
    }
  }
  return merged;
}

export function getBookProgressPercent(progress?: ReadingProgress | null): number {
  if (!progress || progress.totalPages <= 1) return 0;
  return Math.min(100, Math.round(((progress.pageIndex + 1) / progress.totalPages) * 100));
}

export function sortBooksForShelf(
  books: Book[],
  sortBy: ShelfSortOption,
  progressMap: Record<string, ReadingProgress>
): Book[] {
  const indexed = books.map((book, index) => ({ book, index }));

  indexed.sort((a, b) => {
    if (sortBy === 'alphabetical') {
      const titleCmp = a.book.title.localeCompare(b.book.title, undefined, {
        sensitivity: 'base',
      });
      return titleCmp !== 0 ? titleCmp : a.index - b.index;
    }

    if (sortBy === 'progress') {
      const progA = getBookProgressPercent(progressMap[a.book.id]);
      const progB = getBookProgressPercent(progressMap[b.book.id]);
      if (progB !== progA) return progB - progA;
      return a.book.title.localeCompare(b.book.title, undefined, { sensitivity: 'base' });
    }

    // 'recent': books with explicit addedAt timestamps appear newest-first,
    // followed by remaining books in their catalog arrival order
    const timeA = a.book.addedAt ?? 0;
    const timeB = b.book.addedAt ?? 0;
    if (timeA !== timeB) return timeB - timeA;
    return a.index - b.index;
  });

  return indexed.map((entry) => entry.book);
}

export function buildRecentlyReadBooks(
  books: Book[],
  recentEntries: RecentlyReadEntry[]
): Book[] {
  const byId = new Map(books.map((b) => [b.id, b]));
  const sortedEntries = [...recentEntries].sort(
    (a, b) => b.lastOpenedAt - a.lastOpenedAt
  );

  const seen = new Set<string>();
  const resolved: Book[] = [];

  for (const entry of sortedEntries) {
    if (seen.has(entry.bookId)) continue;
    const match = byId.get(entry.bookId) ?? entry.bookSnapshot;
    if (!match) continue;
    seen.add(entry.bookId);
    resolved.push({
      ...match,
      addedAt: entry.lastOpenedAt,
    });
  }

  return resolved;
}

export const DEFAULT_ATMOSPHERE_INTENSITY = 100;
export const MIN_ATMOSPHERE_INTENSITY = 0;
export const MAX_ATMOSPHERE_INTENSITY = 200;

export function clampAtmosphereIntensity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ATMOSPHERE_INTENSITY;
  return Math.min(
    MAX_ATMOSPHERE_INTENSITY,
    Math.max(MIN_ATMOSPHERE_INTENSITY, Math.round(value))
  );
}

export interface HallGradientOpacities {
  top: number;
  left: number;
  right: number;
}

export function computeHallGradientOpacities(
  intensityPercent: number
): HallGradientOpacities {
  const clamped = clampAtmosphereIntensity(intensityPercent);
  const scale = clamped / 100;
  return {
    top: Number((0.11 * scale).toFixed(4)),
    left: Number((0.05 * scale).toFixed(4)),
    right: Number((0.06 * scale).toFixed(4)),
  };
}

export interface NormalizedPointer {
  nx: number;
  ny: number;
}

export function normalizePointerPosition(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number
): NormalizedPointer {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { nx: 0, ny: 0 };
  }
  const rawX = (clientX / viewportWidth) * 2 - 1;
  const rawY = (clientY / viewportHeight) * 2 - 1;
  return {
    nx: Number(Math.max(-1, Math.min(1, rawX)).toFixed(4)),
    ny: Number(Math.max(-1, Math.min(1, rawY)).toFixed(4)),
  };
}

export interface ShelfParallaxOffsets {
  rotateXDeg: number;
  rotateYDeg: number;
  backdropXpx: number;
  backdropYpx: number;
  spinesXpx: number;
  spinesYpx: number;
}

export function computeShelfParallax(
  nx: number,
  ny: number,
  shelfIndex: number
): ShelfParallaxOffsets {
  const clampedX = Math.max(-1, Math.min(1, Number.isFinite(nx) ? nx : 0));
  const clampedY = Math.max(-1, Math.min(1, Number.isFinite(ny) ? ny : 0));
  const tierFactor = 3.5 + (Math.max(0, shelfIndex) % 3) * 0.9;

  return {
    rotateXDeg: Number((-clampedY * 1.1).toFixed(3)),
    rotateYDeg: Number((clampedX * 1.5).toFixed(3)),
    backdropXpx: Number((clampedX * -10).toFixed(2)),
    backdropYpx: Number((clampedY * -6).toFixed(2)),
    spinesXpx: Number((clampedX * tierFactor).toFixed(2)),
    spinesYpx: Number((clampedY * 1.5).toFixed(2)),
  };
}

export const MIN_GOAL_PAGES = 5;
export const MAX_GOAL_PAGES = 500;

export const DEFAULT_READING_GOAL: ReadingGoal = {
  period: 'daily',
  targetPages: 20,
  updatedAt: 0,
};

export function clampGoalTargetPages(pages: number): number {
  if (!Number.isFinite(pages)) return DEFAULT_READING_GOAL.targetPages;
  return Math.min(MAX_GOAL_PAGES, Math.max(MIN_GOAL_PAGES, Math.round(pages)));
}

export function isTimestampInGoalWindow(
  timestamp: number,
  period: GoalPeriod,
  nowMs = Date.now()
): boolean {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  const nowDate = new Date(nowMs);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();

  const windowStart =
    period === 'daily'
      ? startOfToday
      : startOfToday - 6 * 24 * 60 * 60 * 1000;

  return timestamp >= windowStart;
}

export function getPagesReadFromProgress(progress: ReadingProgress): number {
  if (!progress || progress.totalPages <= 1) return 0;
  return Math.max(0, Math.min(progress.pagesActuallyRead ?? progress.pageIndex, progress.totalPages - 1));
}

export function computeReadingGoalSummary(
  progressRecords: ReadingProgress[],
  goal: ReadingGoal,
  nowMs = Date.now()
): ReadingGoalSummary {
  const targetPages = clampGoalTargetPages(goal.targetPages);
  let pagesRead = 0;
  let activeBooksCount = 0;

  for (const record of progressRecords) {
    if (!isTimestampInGoalWindow(record.updatedAt, goal.period, nowMs)) {
      continue;
    }
    const pages = getPagesReadFromProgress(record);
    if (pages > 0) {
      pagesRead += pages;
      activeBooksCount += 1;
    }
  }

  const percent =
    targetPages > 0 ? Math.min(100, Math.round((pagesRead / targetPages) * 100)) : 0;

  return {
    period: goal.period,
    pagesRead,
    targetPages,
    percent,
    remainingPages: Math.max(0, targetPages - pagesRead),
    activeBooksCount,
  };
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function toLocalDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildLastSevenDaysAnalytics(
  dailyLogs: DailyReadingLog[],
  progressRecords: ReadingProgress[],
  nowMs = Date.now()
): DailyReadingAnalyticsPoint[] {
  const logByDate = new Map<string, DailyReadingLog>();
  for (const log of dailyLogs) {
    if (!log || !log.dateKey) continue;
    const existing = logByDate.get(log.dateKey);
    if (!existing || log.updatedAt >= existing.updatedAt) {
      logByDate.set(log.dateKey, log);
    }
  }

  // Group reading_progress fallback pages by local calendar dateKey for any book/day
  // not already accounted for in daily_reading_logs
  const progressByDate = new Map<
    string,
    { pages: number; bookIds: Set<string> }
  >();
  for (const record of progressRecords) {
    if (!record || !Number.isFinite(record.updatedAt) || record.updatedAt <= 0) {
      continue;
    }
    const pages = getPagesReadFromProgress(record);
    if (pages <= 0) continue;
    const key = toLocalDateKey(record.updatedAt);
    const bucket = progressByDate.get(key) || {
      pages: 0,
      bookIds: new Set<string>(),
    };
    bucket.pages += pages;
    bucket.bookIds.add(record.bookId);
    progressByDate.set(key, bucket);
  }

  const nowDate = new Date(nowMs);
  const todayStart = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );

  const points: DailyReadingAnalyticsPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dayDate = new Date(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate() - offset
    );
    const dateKey = toLocalDateKey(dayDate.getTime());
    const log = logByDate.get(dateKey);
    const progressBucket = progressByDate.get(dateKey);

    let pagesRead = log ? Math.max(0, Math.round(log.pagesRead)) : 0;
    const bookIds = new Set<string>(log?.bookIds || []);

    if (progressBucket) {
      if (!log) {
        pagesRead = progressBucket.pages;
        for (const id of progressBucket.bookIds) bookIds.add(id);
      } else {
        // Include any progress records written on this day for books not yet logged in daily_reading_logs
        for (const record of progressRecords) {
          if (
            record.updatedAt > 0 &&
            toLocalDateKey(record.updatedAt) === dateKey &&
            !bookIds.has(record.bookId)
          ) {
            const extraPages = getPagesReadFromProgress(record);
            if (extraPages > 0) {
              pagesRead += extraPages;
              bookIds.add(record.bookId);
            }
          }
        }
      }
    }

    const isToday = offset === 0;
    const dayLabel = isToday ? 'Today' : SHORT_WEEKDAYS[dayDate.getDay()];
    const fullDateLabel = `${SHORT_WEEKDAYS[dayDate.getDay()]}, ${SHORT_MONTHS[dayDate.getMonth()]} ${dayDate.getDate()}`;

    points.push({
      dateKey,
      dayLabel,
      fullDateLabel,
      pagesRead,
      booksCount: bookIds.size,
      isToday,
    });
  }

  return points;
}

export interface WeeklyAnalyticsOverview {
  totalPages: number;
  averagePerDay: number;
  peakPages: number;
  activeDays: number;
}

export function computeAnalyticsOverview(
  series: DailyReadingAnalyticsPoint[]
): WeeklyAnalyticsOverview {
  if (series.length === 0) {
    return { totalPages: 0, averagePerDay: 0, peakPages: 0, activeDays: 0 };
  }
  const totalPages = series.reduce((sum, pt) => sum + pt.pagesRead, 0);
  const peakPages = series.reduce((max, pt) => Math.max(max, pt.pagesRead), 0);
  const activeDays = series.filter((pt) => pt.pagesRead > 0).length;
  const averagePerDay = Math.round((totalPages / series.length) * 10) / 10;
  return { totalPages, averagePerDay, peakPages, activeDays };
}

export function formatFocusDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00';
  }
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatDurationSummary(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
    return '0m';
  }
  const roundedMinutes = Math.round(totalMinutes);
  if (roundedMinutes === 0) {
    return '<1m';
  }
  if (roundedMinutes < 60) {
    return `${roundedMinutes}m`;
  }
  const hours = Math.floor(roundedMinutes / 60);
  const mins = roundedMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function computeReadingHeatmapIntensity(
  pagesRead: number,
  durationMinutes: number,
  maxActivityScore: number
): 0 | 1 | 2 | 3 | 4 {
  const safePages = Number.isFinite(pagesRead) ? Math.max(0, pagesRead) : 0;
  const safeMinutes = Number.isFinite(durationMinutes) ? Math.max(0, durationMinutes) : 0;
  const score = safePages + safeMinutes * 0.5;
  if (score <= 0 || !Number.isFinite(maxActivityScore) || maxActivityScore <= 0) {
    return 0;
  }
  const ratio = score / maxActivityScore;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export function buildMonthlyReadingAnalytics(
  dailyLogs: DailyReadingLog[],
  progressRecords: ReadingProgress[],
  days = 30,
  nowMs = Date.now()
): MonthlyReadingAnalyticsPoint[] {
  const safeDays = Math.max(1, Math.min(90, Math.round(days)));

  const logByDate = new Map<string, DailyReadingLog>();
  for (const log of dailyLogs) {
    if (!log || !log.dateKey) continue;
    const existing = logByDate.get(log.dateKey);
    if (!existing || log.updatedAt >= existing.updatedAt) {
      logByDate.set(log.dateKey, log);
    }
  }

  const progressByDate = new Map<
    string,
    { pages: number; bookIds: Set<string> }
  >();
  for (const record of progressRecords) {
    if (!record || !Number.isFinite(record.updatedAt) || record.updatedAt <= 0) {
      continue;
    }
    const pages = getPagesReadFromProgress(record);
    if (pages <= 0) continue;
    const key = toLocalDateKey(record.updatedAt);
    const bucket = progressByDate.get(key) || {
      pages: 0,
      bookIds: new Set<string>(),
    };
    bucket.pages += pages;
    bucket.bookIds.add(record.bookId);
    progressByDate.set(key, bucket);
  }

  const nowDate = new Date(nowMs);
  const todayStart = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );

  const rawPoints: Array<Omit<MonthlyReadingAnalyticsPoint, 'intensityLevel'>> = [];
  let maxActivityScore = 0;

  for (let offset = safeDays - 1; offset >= 0; offset--) {
    const dayDate = new Date(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate() - offset
    );
    const dateKey = toLocalDateKey(dayDate.getTime());
    const log = logByDate.get(dateKey);
    const progressBucket = progressByDate.get(dateKey);

    let pagesRead = log ? Math.max(0, Math.round(log.pagesRead)) : 0;
    const durationSeconds = log && Number.isFinite(log.durationSeconds)
      ? Math.max(0, Math.round(log.durationSeconds || 0))
      : 0;
    const durationMinutes = Math.round((durationSeconds / 60) * 10) / 10;
    const bookIds = new Set<string>(log?.bookIds || []);

    if (progressBucket) {
      if (!log) {
        pagesRead = progressBucket.pages;
        for (const id of progressBucket.bookIds) bookIds.add(id);
      } else {
        for (const record of progressRecords) {
          if (
            record.updatedAt > 0 &&
            toLocalDateKey(record.updatedAt) === dateKey &&
            !bookIds.has(record.bookId)
          ) {
            const extraPages = getPagesReadFromProgress(record);
            if (extraPages > 0) {
              pagesRead += extraPages;
              bookIds.add(record.bookId);
            }
          }
        }
      }
    }

    const activityScore = pagesRead + durationMinutes * 0.5;
    if (activityScore > maxActivityScore) {
      maxActivityScore = activityScore;
    }

    const monthShort = SHORT_MONTHS[dayDate.getMonth()];
    const dayNum = dayDate.getDate();

    rawPoints.push({
      dateKey,
      shortDateLabel: `${monthShort} ${dayNum}`,
      fullDateLabel: `${SHORT_WEEKDAYS[dayDate.getDay()]}, ${monthShort} ${dayNum}`,
      weekdayIndex: dayDate.getDay(),
      pagesRead,
      durationSeconds,
      durationMinutes,
      booksCount: bookIds.size,
      isToday: offset === 0,
    });
  }

  return rawPoints.map((pt) => ({
    ...pt,
    intensityLevel: computeReadingHeatmapIntensity(
      pt.pagesRead,
      pt.durationMinutes,
      maxActivityScore
    ),
  }));
}

export function computeMonthlyAnalyticsOverview(
  series: MonthlyReadingAnalyticsPoint[]
): MonthlyAnalyticsOverview {
  if (series.length === 0) {
    return {
      totalPages: 0,
      totalDurationMinutes: 0,
      averagePagesPerDay: 0,
      averageMinutesPerDay: 0,
      activeDays: 0,
      currentStreakDays: 0,
      longestStreakDays: 0,
    };
  }

  const totalPages = series.reduce((sum, pt) => sum + pt.pagesRead, 0);
  const totalSeconds = series.reduce((sum, pt) => sum + pt.durationSeconds, 0);
  const totalDurationMinutes = Math.round((totalSeconds / 60) * 10) / 10;
  const isPointActive = (pt: MonthlyReadingAnalyticsPoint) =>
    pt.pagesRead > 0 || pt.durationSeconds > 0;

  const activeDays = series.filter(isPointActive).length;
  const averagePagesPerDay = Math.round((totalPages / series.length) * 10) / 10;
  const averageMinutesPerDay =
    Math.round((totalDurationMinutes / series.length) * 10) / 10;

  let longestStreakDays = 0;
  let running = 0;
  for (const pt of series) {
    if (isPointActive(pt)) {
      running += 1;
      if (running > longestStreakDays) longestStreakDays = running;
    } else {
      running = 0;
    }
  }

  let currentStreakDays = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    if (isPointActive(series[i])) {
      currentStreakDays += 1;
    } else {
      break;
    }
  }

  return {
    totalPages,
    totalDurationMinutes,
    averagePagesPerDay,
    averageMinutesPerDay,
    activeDays,
    currentStreakDays,
    longestStreakDays,
  };
}

export function buildHeatmapWeeks(
  series: MonthlyReadingAnalyticsPoint[]
): Array<Array<MonthlyReadingAnalyticsPoint | null>> {
  if (series.length === 0) return [];
  const weeks: Array<Array<MonthlyReadingAnalyticsPoint | null>> = [];
  let currentWeek: Array<MonthlyReadingAnalyticsPoint | null> = Array.from(
    { length: series[0].weekdayIndex },
    () => null
  );

  for (const pt of series) {
    currentWeek.push(pt);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push(null);
    }
    weeks.push(currentWeek);
  }

  return weeks;
}

export const RIBBON_MIN_X_PCT = 8;
export const RIBBON_MAX_X_PCT = 92;
export const RIBBON_MIN_DROP_PX = 48;
export const RIBBON_MAX_DROP_PX = 240;
export const RIBBON_MARK_THRESHOLD_PX = 68;

export function clampRibbonCoords(
  horizontalPercent: number,
  dropPx: number
): { horizontalPercent: number; dropPx: number } {
  const x = Number.isFinite(horizontalPercent)
    ? Math.min(RIBBON_MAX_X_PCT, Math.max(RIBBON_MIN_X_PCT, Math.round(horizontalPercent * 10) / 10))
    : 50;
  const y = Number.isFinite(dropPx)
    ? Math.min(RIBBON_MAX_DROP_PX, Math.max(RIBBON_MIN_DROP_PX, Math.round(dropPx)))
    : RIBBON_MIN_DROP_PX;
  return { horizontalPercent: x, dropPx: y };
}

export function resolveRibbonDropTarget(params: {
  horizontalPercent: number;
  dropPx: number;
  currentIndex: number;
  totalPages: number;
  isMobile: boolean;
}): {
  markedPageIndex: number | null;
  horizontalPercent: number;
  dropPx: number;
} {
  const { horizontalPercent, dropPx } = clampRibbonCoords(
    params.horizontalPercent,
    params.dropPx
  );

  if (dropPx < RIBBON_MARK_THRESHOLD_PX) {
    return {
      markedPageIndex: null,
      horizontalPercent: 50,
      dropPx: RIBBON_MIN_DROP_PX,
    };
  }

  const hasRightPage =
    !params.isMobile && params.currentIndex + 1 < params.totalPages;
  const markedPageIndex =
    hasRightPage && horizontalPercent >= 50
      ? params.currentIndex + 1
      : params.currentIndex;

  return {
    markedPageIndex,
    horizontalPercent,
    dropPx,
  };
}

export function isRibbonVisibleOnSpread(
  markedPageIndex: number | null,
  currentIndex: number,
  isMobile: boolean
): boolean {
  if (markedPageIndex === null) return false;
  if (markedPageIndex === currentIndex) return true;
  if (!isMobile && markedPageIndex === currentIndex + 1) return true;
  return false;
}

export function getRibbonDisplayHorizontalPercent(
  markedPageIndex: number | null,
  savedPercent: number,
  currentIndex: number,
  isMobile: boolean
): number {
  const { horizontalPercent } = clampRibbonCoords(savedPercent, RIBBON_MIN_DROP_PX);
  if (markedPageIndex === null || isMobile) {
    return horizontalPercent;
  }
  if (markedPageIndex === currentIndex) {
    return Math.min(44, horizontalPercent);
  }
  if (markedPageIndex === currentIndex + 1) {
    return Math.max(56, horizontalPercent);
  }
  return horizontalPercent;
}

export const SHELF_WEATHER_PROFILES: Record<ShelfWeatherPhase, ShelfWeatherProfile> = {
  dawn: {
    phase: 'dawn',
    label: 'Early Dawn',
    kelvinLabel: '3600K Rose Mist',
    particleLabel: 'Morning Mist Motes',
    primaryRgb: '251, 146, 60',
    secondaryRgb: '129, 140, 248',
    lampRgb: '253, 186, 116',
    particleRgb: '254, 215, 170',
    particleDensity: 0.85,
    driftSpeed: 0.85,
  },
  morning: {
    phase: 'morning',
    label: 'Morning Sunbeam',
    kelvinLabel: '5200K Daylight',
    particleLabel: 'Sunlit Dust Motes',
    primaryRgb: '253, 218, 130',
    secondaryRgb: '56, 189, 248',
    lampRgb: '251, 191, 36',
    particleRgb: '254, 243, 199',
    particleDensity: 1.0,
    driftSpeed: 1.0,
  },
  afternoon: {
    phase: 'afternoon',
    label: 'Sunlit Atrium',
    kelvinLabel: '4800K Warm Sun',
    particleLabel: 'Dancing Dust Motes',
    primaryRgb: '245, 196, 107',
    secondaryRgb: '16, 185, 129',
    lampRgb: '245, 178, 62',
    particleRgb: '253, 230, 138',
    particleDensity: 1.15,
    driftSpeed: 1.05,
  },
  'golden-hour': {
    phase: 'golden-hour',
    label: 'Golden Hour',
    kelvinLabel: '3000K Amber Dusk',
    particleLabel: 'Amber Dust Motes',
    primaryRgb: '245, 158, 11',
    secondaryRgb: '234, 88, 12',
    lampRgb: '251, 146, 60',
    particleRgb: '252, 211, 77',
    particleDensity: 1.3,
    driftSpeed: 0.9,
  },
  evening: {
    phase: 'evening',
    label: 'Candlelit Study',
    kelvinLabel: '2400K Warm Hearth',
    particleLabel: 'Lamp-Lit Embers',
    primaryRgb: '217, 119, 6',
    secondaryRgb: '16, 185, 129',
    lampRgb: '245, 158, 11',
    particleRgb: '251, 191, 36',
    particleDensity: 1.1,
    driftSpeed: 0.78,
  },
  midnight: {
    phase: 'midnight',
    label: 'Midnight Folio',
    kelvinLabel: '2200K Hearth Glow',
    particleLabel: 'Warm Hearth Motes',
    primaryRgb: '194, 108, 36',
    secondaryRgb: '120, 72, 138',
    lampRgb: '238, 122, 24',
    particleRgb: '253, 186, 116',
    particleDensity: 0.9,
    driftSpeed: 0.68,
  },
};

export const SHELF_WEATHER_PHASE_LIST: ShelfWeatherProfile[] = [
  SHELF_WEATHER_PROFILES.dawn,
  SHELF_WEATHER_PROFILES.morning,
  SHELF_WEATHER_PROFILES.afternoon,
  SHELF_WEATHER_PROFILES['golden-hour'],
  SHELF_WEATHER_PROFILES.evening,
  SHELF_WEATHER_PROFILES.midnight,
];

export const SHELF_WEATHER_CYCLE: ShelfWeatherMode[] = [
  'auto',
  'dawn',
  'morning',
  'afternoon',
  'golden-hour',
  'evening',
  'midnight',
];

export function resolveShelfWeatherPhase(
  value: unknown,
  fallback: ShelfWeatherPhase = 'afternoon'
): ShelfWeatherPhase {
  if (typeof value === 'string' && value in SHELF_WEATHER_PROFILES) {
    return value as ShelfWeatherPhase;
  }
  return fallback;
}

export function resolveWeatherModeFromSync(
  autoClockSync: boolean,
  manualPhase: ShelfWeatherPhase
): ShelfWeatherMode {
  return autoClockSync ? 'auto' : resolveShelfWeatherPhase(manualPhase);
}

export function toggleClockSyncLighting(
  current: import('../types/library').LightingSyncPreferences,
  currentHour: number
): import('../types/library').LightingSyncPreferences {
  if (current.autoClockSync) {
    const nextManual = current.hasCustomManualPhase
      ? resolveShelfWeatherPhase(current.manualPhase)
      : getWeatherPhaseForHour(currentHour);
    return {
      autoClockSync: false,
      manualPhase: nextManual,
      hasCustomManualPhase: current.hasCustomManualPhase,
    };
  }
  return {
    autoClockSync: true,
    manualPhase: resolveShelfWeatherPhase(current.manualPhase),
    hasCustomManualPhase: current.hasCustomManualPhase,
  };
}

export function getWeatherPhaseForHour(hour: number): ShelfWeatherPhase {
  const normalized = Number.isFinite(hour)
    ? ((Math.floor(hour) % 24) + 24) % 24
    : 12;

  if (normalized >= 5 && normalized < 8) return 'dawn';
  if (normalized >= 8 && normalized < 12) return 'morning';
  if (normalized >= 12 && normalized < 16) return 'afternoon';
  if (normalized >= 16 && normalized < 19) return 'golden-hour';
  if (normalized >= 19 && normalized < 22) return 'evening';
  return 'midnight';
}

export function getShelfWeatherProfile(
  hour: number,
  mode: ShelfWeatherMode = 'auto'
): ShelfWeatherProfile {
  const phase = mode === 'auto' ? getWeatherPhaseForHour(hour) : mode;
  return SHELF_WEATHER_PROFILES[phase];
}

export function getNextShelfWeatherMode(current: ShelfWeatherMode): ShelfWeatherMode {
  const idx = SHELF_WEATHER_CYCLE.indexOf(current);
  if (idx < 0) return 'auto';
  return SHELF_WEATHER_CYCLE[(idx + 1) % SHELF_WEATHER_CYCLE.length];
}

export function getFractionalHour(date: Date = new Date()): number {
  return date.getHours() + date.getMinutes() / 60;
}

export function formatLocalTimeLabel(fractionalHour: number, language = 'en'): string {
  const normalized = ((fractionalHour % 24) + 24) % 24;
  const totalMinutes = Math.round(normalized * 60) % (24 * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (language !== 'en') {
    return new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
      .format(new Date(totalMinutes * 60_000));
  }
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

interface LightingAnchor {
  hour: number;
  daylightFactor: number;
  warmthFactor: number;
  lampOpacityBase: number;
  lampRgb: [number, number, number];
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  particleRgb: [number, number, number];
  hallTopBase: number;
  hallLeftBase: number;
  hallRightBase: number;
  shelfBrightness: number;
  warmthRgb: [number, number, number];
  warmthAlpha: number;
}

const TIME_LIGHTING_ANCHORS: LightingAnchor[] = [
  {
    hour: 0,
    daylightFactor: 0.08,
    warmthFactor: 0.96,
    lampOpacityBase: 0.145,
    lampRgb: [238, 122, 24],
    primaryRgb: [194, 108, 36],
    secondaryRgb: [120, 72, 138],
    particleRgb: [253, 186, 116],
    hallTopBase: 0.09,
    hallLeftBase: 0.04,
    hallRightBase: 0.06,
    shelfBrightness: 0.92,
    warmthRgb: [234, 118, 28],
    warmthAlpha: 0.18,
  },
  {
    hour: 5.5,
    daylightFactor: 0.36,
    warmthFactor: 0.56,
    lampOpacityBase: 0.185,
    lampRgb: [252, 184, 114],
    primaryRgb: [251, 146, 60],
    secondaryRgb: [129, 140, 248],
    particleRgb: [254, 215, 170],
    hallTopBase: 0.115,
    hallLeftBase: 0.055,
    hallRightBase: 0.065,
    shelfBrightness: 0.99,
    warmthRgb: [245, 148, 72],
    warmthAlpha: 0.08,
  },
  {
    hour: 9.5,
    daylightFactor: 0.86,
    warmthFactor: 0.14,
    lampOpacityBase: 0.275,
    lampRgb: [255, 232, 176],
    primaryRgb: [253, 224, 145],
    secondaryRgb: [56, 189, 248],
    particleRgb: [254, 243, 199],
    hallTopBase: 0.155,
    hallLeftBase: 0.075,
    hallRightBase: 0.085,
    shelfBrightness: 1.09,
    warmthRgb: [255, 224, 160],
    warmthAlpha: 0.02,
  },
  {
    hour: 13.5,
    daylightFactor: 1.0,
    warmthFactor: 0.06,
    lampOpacityBase: 0.305,
    lampRgb: [255, 242, 200],
    primaryRgb: [254, 234, 168],
    secondaryRgb: [56, 189, 248],
    particleRgb: [254, 249, 219],
    hallTopBase: 0.175,
    hallLeftBase: 0.085,
    hallRightBase: 0.095,
    shelfBrightness: 1.14,
    warmthRgb: [255, 236, 188],
    warmthAlpha: 0.01,
  },
  {
    hour: 17.5,
    daylightFactor: 0.54,
    warmthFactor: 0.68,
    lampOpacityBase: 0.225,
    lampRgb: [251, 154, 58],
    primaryRgb: [245, 158, 11],
    secondaryRgb: [234, 88, 12],
    particleRgb: [252, 211, 77],
    hallTopBase: 0.135,
    hallLeftBase: 0.06,
    hallRightBase: 0.08,
    shelfBrightness: 1.02,
    warmthRgb: [245, 140, 38],
    warmthAlpha: 0.11,
  },
  {
    hour: 20.5,
    daylightFactor: 0.18,
    warmthFactor: 0.9,
    lampOpacityBase: 0.165,
    lampRgb: [242, 134, 28],
    primaryRgb: [217, 119, 6],
    secondaryRgb: [146, 64, 14],
    particleRgb: [251, 191, 36],
    hallTopBase: 0.105,
    hallLeftBase: 0.045,
    hallRightBase: 0.068,
    shelfBrightness: 0.95,
    warmthRgb: [238, 124, 26],
    warmthAlpha: 0.16,
  },
  {
    hour: 24,
    daylightFactor: 0.08,
    warmthFactor: 0.96,
    lampOpacityBase: 0.145,
    lampRgb: [238, 122, 24],
    primaryRgb: [194, 108, 36],
    secondaryRgb: [120, 72, 138],
    particleRgb: [253, 186, 116],
    hallTopBase: 0.09,
    hallLeftBase: 0.04,
    hallRightBase: 0.06,
    shelfBrightness: 0.92,
    warmthRgb: [234, 118, 28],
    warmthAlpha: 0.18,
  },
];

const PREVIEW_PHASE_HOURS: Record<ShelfWeatherPhase, number> = {
  dawn: 6.0,
  morning: 10.0,
  afternoon: 13.5,
  'golden-hour': 17.5,
  evening: 20.5,
  midnight: 0.5,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `${r}, ${g}, ${bl}`;
}

export function computeTimeOfDayLighting(
  fractionalHour: number,
  mode: ShelfWeatherMode = 'auto',
  atmosphereIntensity = 100,
  lampWarmth = true
): import('../types/library').TimeOfDayLighting {
  const safeHour = Number.isFinite(fractionalHour)
    ? ((fractionalHour % 24) + 24) % 24
    : 12;
  const effectiveHour = mode === 'auto' ? safeHour : PREVIEW_PHASE_HOURS[mode];
  const phase = mode === 'auto' ? getWeatherPhaseForHour(effectiveHour) : mode;

  let prev = TIME_LIGHTING_ANCHORS[0];
  let next = TIME_LIGHTING_ANCHORS[TIME_LIGHTING_ANCHORS.length - 1];
  for (let i = 0; i < TIME_LIGHTING_ANCHORS.length - 1; i++) {
    if (
      effectiveHour >= TIME_LIGHTING_ANCHORS[i].hour &&
      effectiveHour <= TIME_LIGHTING_ANCHORS[i + 1].hour
    ) {
      prev = TIME_LIGHTING_ANCHORS[i];
      next = TIME_LIGHTING_ANCHORS[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.hour - prev.hour);
  const rawT = Math.max(0, Math.min(1, (effectiveHour - prev.hour) / span));
  // Smoothstep easing for organic solar transitions
  const t = rawT * rawT * (3 - 2 * rawT);

  const intensityRatio = clampAtmosphereIntensity(atmosphereIntensity) / 100;
  const lampSwitchFactor = lampWarmth ? 1 : 0.34;
  const opacityScale = (0.45 + 0.55 * intensityRatio) * lampSwitchFactor;

  const daylightFactor = Number(lerp(prev.daylightFactor, next.daylightFactor, t).toFixed(3));
  const warmthFactor = Number(lerp(prev.warmthFactor, next.warmthFactor, t).toFixed(3));
  const baseLampOpacity = lerp(prev.lampOpacityBase, next.lampOpacityBase, t);
  const shelfLampOpacity = Number(
    Math.min(0.46, Math.max(0.03, baseLampOpacity * opacityScale)).toFixed(3)
  );

  const hallScale = 0.25 + 0.75 * intensityRatio;
  const hallOpacityTop = Number(
    (lerp(prev.hallTopBase, next.hallTopBase, t) * hallScale).toFixed(3)
  );
  const hallOpacityLeft = Number(
    (lerp(prev.hallLeftBase, next.hallLeftBase, t) * hallScale).toFixed(3)
  );
  const hallOpacityRight = Number(
    (lerp(prev.hallRightBase, next.hallRightBase, t) * hallScale).toFixed(3)
  );

  const rawBrightness = lerp(prev.shelfBrightness, next.shelfBrightness, t);
  const shelfAmbientBrightness = Number(
    (1 + (rawBrightness - 1) * (0.4 + 0.6 * intensityRatio) * (lampWarmth ? 1 : 0.7)).toFixed(3)
  );
  const shelfWarmthAlpha = Number(
    (lerp(prev.warmthAlpha, next.warmthAlpha, t) * (0.4 + 0.6 * intensityRatio)).toFixed(3)
  );

  return {
    phase,
    fractionalHour: Number(effectiveHour.toFixed(2)),
    daylightFactor,
    warmthFactor,
    shelfLampOpacity,
    shelfLampRgb: lerpRgb(prev.lampRgb, next.lampRgb, t),
    hallPrimaryRgb: lerpRgb(prev.primaryRgb, next.primaryRgb, t),
    hallSecondaryRgb: lerpRgb(prev.secondaryRgb, next.secondaryRgb, t),
    hallOpacityTop,
    hallOpacityLeft,
    hallOpacityRight,
    shelfAmbientBrightness,
    shelfWarmthRgb: lerpRgb(prev.warmthRgb, next.warmthRgb, t),
    shelfWarmthAlpha,
    particleRgb: lerpRgb(prev.particleRgb, next.particleRgb, t),
    kelvinLabel: SHELF_WEATHER_PROFILES[phase].kelvinLabel,
  };
}

export interface ReaderEnvironmentPreset {
  id: ReaderEnvironment;
  label: string;
  description: string;
  backdropColor: string;
  ambientWash: string;
  stageFilter: string;
}

export const READER_ENVIRONMENTS: Record<ReaderEnvironment, ReaderEnvironmentPreset> = {
  standard: {
    id: 'standard',
    label: 'Standard Study',
    description: 'Neutral slate reading room with balanced contrast.',
    backdropColor: 'rgba(2, 6, 23, 0.86)',
    ambientWash:
      'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(245, 158, 11, 0.06), transparent 72%)',
    stageFilter: 'saturate(1) brightness(1)',
  },
  'dusty-archive': {
    id: 'dusty-archive',
    label: 'Dusty Archive',
    description: 'Warm sepia parchment glaze with mellowed archive saturation.',
    backdropColor: 'rgba(34, 24, 14, 0.89)',
    ambientWash:
      'radial-gradient(ellipse 85% 65% at 50% 15%, rgba(217, 155, 67, 0.24), rgba(92, 61, 28, 0.22) 55%, rgba(28, 19, 10, 0.45) 100%)',
    stageFilter: 'sepia(0.24) saturate(0.84) brightness(0.97)',
  },
  'rainy-window': {
    id: 'rainy-window',
    label: 'Rainy Window',
    description: 'Cool slate-blue twilight wash with gentle overcast softness.',
    backdropColor: 'rgba(11, 23, 40, 0.89)',
    ambientWash:
      'radial-gradient(ellipse 85% 65% at 30% 10%, rgba(56, 189, 248, 0.19), rgba(30, 58, 95, 0.24) 55%, rgba(9, 17, 32, 0.48) 100%)',
    stageFilter: 'saturate(0.82) brightness(0.96) hue-rotate(-4deg)',
  },
  'candlelit-vault': {
    id: 'candlelit-vault',
    label: 'Candlelit Vault',
    description: 'Deep amber-mahogany glow with rich nocturnal warmth.',
    backdropColor: 'rgba(28, 14, 10, 0.91)',
    ambientWash:
      'radial-gradient(ellipse 75% 60% at 50% 20%, rgba(245, 158, 11, 0.26), rgba(124, 45, 18, 0.22) 58%, rgba(20, 9, 6, 0.5) 100%)',
    stageFilter: 'saturate(1.16) brightness(0.95) contrast(1.03)',
  },
  'botanical-conservatory': {
    id: 'botanical-conservatory',
    label: 'Botanical Conservatory',
    description: 'Soft sage-emerald glasshouse tint with crisp daylight clarity.',
    backdropColor: 'rgba(10, 27, 24, 0.89)',
    ambientWash:
      'radial-gradient(ellipse 80% 60% at 65% 15%, rgba(16, 185, 129, 0.2), rgba(6, 78, 59, 0.22) 58%, rgba(6, 20, 17, 0.45) 100%)',
    stageFilter: 'saturate(1.08) brightness(0.99)',
  },
};

export const READER_ENVIRONMENT_LIST: ReaderEnvironmentPreset[] = [
  READER_ENVIRONMENTS.standard,
  READER_ENVIRONMENTS['dusty-archive'],
  READER_ENVIRONMENTS['rainy-window'],
  READER_ENVIRONMENTS['candlelit-vault'],
  READER_ENVIRONMENTS['botanical-conservatory'],
];

export function resolveReaderEnvironment(value?: string): ReaderEnvironment {
  if (value && value in READER_ENVIRONMENTS) {
    return value as ReaderEnvironment;
  }
  return 'standard';
}

function formatPageForSpeech(page: BookPage | undefined, bookTitle: string): string {
  if (!page) return '';
  const parts: string[] = [];
  if (page.kind === 'frontispiece') {
    parts.push(`${bookTitle}.`);
  } else if (page.isChapterStart && page.chapterTitle) {
    parts.push(`${page.chapterTitle}.`);
  }
  for (const para of page.paragraphs) {
    const cleaned = para.trim();
    if (cleaned) {
      parts.push(cleaned);
    }
  }
  return parts.join(' ');
}

export function extractSpreadSpeechText(
  pages: BookPage[],
  currentIndex: number,
  isMobile: boolean,
  bookTitle = ''
): string {
  if (pages.length === 0) return '';
  const left = formatPageForSpeech(pages[currentIndex], bookTitle);
  const right =
    !isMobile && currentIndex + 1 < pages.length
      ? formatPageForSpeech(pages[currentIndex + 1], bookTitle)
      : '';
  return [left, right].filter(Boolean).join(' ');
}

export const ORGANIZATIONAL_SHELF_CATEGORIES: ShelfCategory[] = [
  'classics',
  'science',
  'philosophy',
  'personal',
];

export function isOrganizationalShelf(category: ShelfCategory): boolean {
  return category !== 'recently-read';
}

export function sanitizeShelfTitle(rawTitle: string, fallbackTitle: string): string {
  const collapsed = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 48);
  return collapsed.length > 0 ? collapsed : fallbackTitle;
}

export function resolveShelfTitle(
  shelf: ShelfDefinition,
  customTitles?: Partial<Record<ShelfCategory, string>>
): string {
  const override = customTitles?.[shelf.id];
  if (typeof override === 'string' && override.trim().length > 0) {
    return override.trim();
  }
  return shelf.title;
}

export function applyShelfOrganization(
  books: Book[],
  overrides: Record<string, ShelfCategory>
): Book[] {
  if (!overrides || Object.keys(overrides).length === 0) {
    return books;
  }
  return books.map((book) => {
    const targetCategory = overrides[book.id];
    if (
      targetCategory &&
      isOrganizationalShelf(targetCategory) &&
      book.category !== targetCategory
    ) {
      return { ...book, category: targetCategory };
    }
    return book;
  });
}

export interface PaperThemePreset {
  id: PaperTheme;
  label: string;
  description: string;
  pageBg: string;
  pageText: string;
  pageMuted: string;
  pageBorder: string;
  coverBg: string;
}

export const PAPER_THEMES: Record<PaperTheme, PaperThemePreset> = {
  parchment: {
    id: 'parchment',
    label: 'Parchment',
    description: 'Warm cream folio leaf with rich espresso ink.',
    pageBg: '#FDF6E3',
    pageText: '#2B2116',
    pageMuted: '#6E5D49',
    pageBorder: '#E6D9BD',
    coverBg: '#2C1B12',
  },
  sepia: {
    id: 'sepia',
    label: 'Sepia',
    description: 'Aged archival amber parchment with soft umber ink.',
    pageBg: '#EFE0C1',
    pageText: '#3A2614',
    pageMuted: '#6B4F35',
    pageBorder: '#D4BC94',
    coverBg: '#3A2416',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep nocturnal slate pages with gentle moonlit ink.',
    pageBg: '#111827',
    pageText: '#E2E8F0',
    pageMuted: '#94A3B8',
    pageBorder: '#273549',
    coverBg: '#070B13',
  },
  'high-contrast': {
    id: 'high-contrast',
    label: 'High-Contrast',
    description: 'Pure obsidian ground and bright crisp white text.',
    pageBg: '#000000',
    pageText: '#FFFFFF',
    pageMuted: '#E5E7EB',
    pageBorder: '#6B7280',
    coverBg: '#09090B',
  },
};

export const PAPER_THEME_LIST: PaperThemePreset[] = [
  PAPER_THEMES.parchment,
  PAPER_THEMES.sepia,
  PAPER_THEMES.midnight,
  PAPER_THEMES['high-contrast'],
];

export function resolvePaperTheme(value?: string): PaperTheme {
  if (value === 'parchment' || value === 'sepia' || value === 'midnight' || value === 'high-contrast') {
    return value;
  }
  if (value === 'night') return 'midnight';
  return 'parchment';
}

export interface AudioEnvironmentPreset {
  id: AudioEnvironment;
  label: string;
  description: string;
}

export const AUDIO_ENVIRONMENTS: Record<AudioEnvironment, AudioEnvironmentPreset> = {
  'library-silence': {
    id: 'library-silence',
    label: 'Library Silence',
    description: 'Quiet reading room with tactile page-flip and hardcover sounds only.',
  },
  rainstorm: {
    id: 'rainstorm',
    label: 'Rainstorm',
    description: 'Steady rainfall against tall study windows with soft distant thunder.',
  },
  cafe: {
    id: 'cafe',
    label: 'Cafe',
    description: 'Warm espresso-bar room murmur with gentle ceramic clinks.',
  },
  fireplace: {
    id: 'fireplace',
    label: 'Fireplace',
    description: 'Low hearth rumble and occasional cedar ember crackles.',
  },
  'night-study': {
    id: 'night-study',
    label: 'Night Study',
    description: 'Calm nocturnal breeze and soft evening courtyard crickets.',
  },
};

export const AUDIO_ENVIRONMENT_LIST: AudioEnvironmentPreset[] = [
  AUDIO_ENVIRONMENTS['library-silence'],
  AUDIO_ENVIRONMENTS.rainstorm,
  AUDIO_ENVIRONMENTS.cafe,
  AUDIO_ENVIRONMENTS.fireplace,
  AUDIO_ENVIRONMENTS['night-study'],
];

export function resolveAudioEnvironment(value?: string): AudioEnvironment {
  if (value && value in AUDIO_ENVIRONMENTS) {
    return value as AudioEnvironment;
  }
  return 'library-silence';
}

export function isAmbientAudioActive(
  environment: AudioEnvironment,
  soundMuted: boolean
): boolean {
  return !soundMuted && environment !== 'library-silence';
}

export interface ShelfTexturePreset {
  id: ShelfTextureTheme;
  label: string;
  description: string;
  imagePath: string | null;
  overlayGradient: string;
}

export const SHELF_TEXTURES: Record<ShelfTextureTheme, ShelfTexturePreset> = {
  'ancient-library': {
    id: 'ancient-library',
    label: 'Ancient Library',
    description: 'Carved dark oak alcoves, stone archways, and gilded brass filigree.',
    imagePath: '/src/assets/images/ancient_library_shelf_1795858997994.webp',
    overlayGradient:
      'linear-gradient(180deg, rgba(8, 10, 16, 0.34) 0%, rgba(12, 14, 22, 0.18) 55%, rgba(16, 10, 6, 0.62) 100%)',
  },
  'cozy-cabin': {
    id: 'cozy-cabin',
    label: 'Cozy Cabin',
    description: 'Weathered timber planks with warm hearthside amber undertones.',
    imagePath: '/src/assets/images/cozy_cabin_shelf_1795858997930.webp',
    overlayGradient:
      'linear-gradient(180deg, rgba(12, 9, 7, 0.36) 0%, rgba(18, 12, 8, 0.16) 55%, rgba(20, 11, 6, 0.58) 100%)',
  },
  'midnight-observatory': {
    id: 'midnight-observatory',
    label: 'Midnight Observatory',
    description: 'Indigo slate panels etched with brass celestial charts under starlight.',
    imagePath: '/src/assets/images/midnight_observatory_shelf_1795858997987.webp',
    overlayGradient:
      'linear-gradient(180deg, rgba(6, 10, 22, 0.34) 0%, rgba(9, 14, 28, 0.18) 55%, rgba(7, 10, 18, 0.62) 100%)',
  },
  'botanical-conservatory': {
    id: 'botanical-conservatory',
    label: 'Botanical Atrium',
    description: 'Victorian iron glasshouse panes and misty midnight fern silhouettes.',
    imagePath: '/src/assets/images/botanical_conservatory_shelf_1795858998214.webp',
    overlayGradient:
      'linear-gradient(180deg, rgba(7, 14, 14, 0.34) 0%, rgba(10, 18, 18, 0.18) 55%, rgba(8, 12, 12, 0.62) 100%)',
  },
  'smoked-walnut': {
    id: 'smoked-walnut',
    label: 'Classic Walnut',
    description: 'Minimalist smoked-glass recess over dark walnut shelving.',
    imagePath: null,
    overlayGradient:
      'linear-gradient(180deg, rgba(11, 15, 25, 0.88) 0%, rgba(19, 24, 38, 0.65) 55%, rgba(26, 16, 10, 0.72) 100%)',
  },
};

export const SHELF_TEXTURE_LIST: ShelfTexturePreset[] = [
  SHELF_TEXTURES['ancient-library'],
  SHELF_TEXTURES['cozy-cabin'],
  SHELF_TEXTURES['midnight-observatory'],
  SHELF_TEXTURES['botanical-conservatory'],
  SHELF_TEXTURES['smoked-walnut'],
];

export function resolveShelfTexture(value?: string): ShelfTextureTheme {
  if (value && value in SHELF_TEXTURES) {
    return value as ShelfTextureTheme;
  }
  return 'ancient-library';
}

export function sanitizeCollectionName(
  rawName: string,
  fallback = 'Untitled Reading List'
): string {
  const cleaned = rawName.replace(/\s+/g, ' ').trim().slice(0, 48);
  return cleaned || fallback;
}

export function createReadingCollection(
  rawName: string,
  existing: ReadingCollection[],
  now = Date.now()
): ReadingCollection[] {
  const name = sanitizeCollectionName(rawName, '');
  if (!name) return existing;

  const baseSlug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'collection';

  const existingIds = new Set(existing.map((c) => c.id));
  let id = `col-${baseSlug}`;
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `col-${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const next: ReadingCollection = {
    id,
    name,
    bookIds: [],
    createdAt: now,
    updatedAt: now,
  };
  return [...existing, next];
}

export function renameReadingCollection(
  collections: ReadingCollection[],
  collectionId: string,
  rawName: string,
  now = Date.now()
): ReadingCollection[] {
  const name = sanitizeCollectionName(rawName, '');
  if (!name) return collections;
  return collections.map((col) =>
    col.id === collectionId ? { ...col, name, updatedAt: now } : col
  );
}

export function deleteReadingCollection(
  collections: ReadingCollection[],
  collectionId: string
): ReadingCollection[] {
  return collections.filter((col) => col.id !== collectionId);
}

export function toggleBookInCollection(
  collections: ReadingCollection[],
  collectionId: string,
  bookId: string,
  now = Date.now()
): ReadingCollection[] {
  return collections.map((col) => {
    if (col.id !== collectionId) return col;
    const exists = col.bookIds.includes(bookId);
    const nextBookIds = exists
      ? col.bookIds.filter((id) => id !== bookId)
      : [...col.bookIds, bookId];
    return {
      ...col,
      bookIds: nextBookIds,
      updatedAt: now,
    };
  });
}

export function setBookCollectionMemberships(
  collections: ReadingCollection[],
  bookId: string,
  targetCollectionIds: string[],
  now = Date.now()
): ReadingCollection[] {
  const targetSet = new Set(targetCollectionIds);
  return collections.map((col) => {
    const hasBook = col.bookIds.includes(bookId);
    const shouldHave = targetSet.has(col.id);
    if (hasBook === shouldHave) return col;
    return {
      ...col,
      bookIds: shouldHave
        ? [...col.bookIds, bookId]
        : col.bookIds.filter((id) => id !== bookId),
      updatedAt: now,
    };
  });
}

export function getBookEditionId(book: Book): string {
  return book.textUrl && !book.isFullTextLoaded ? `${book.id}-preview-edition` : book.id;
}

export function buildBookmarkedItemsList(
  books: Book[],
  bookmarksMap: Record<string, number[]>,
  ribbonsMap: Record<string, BookmarkRibbonState> = {}
): BookmarkedBookItem[] {
  const result: BookmarkedBookItem[] = [];
  for (const book of books) {
    const editionId = getBookEditionId(book);
    const pages = Array.isArray(bookmarksMap[editionId])
      ? [...bookmarksMap[editionId]].sort((a, b) => a - b)
      : [];
    const ribbon = ribbonsMap[editionId];
    const ribbonPage =
      ribbon && typeof ribbon.markedPageIndex === 'number'
        ? ribbon.markedPageIndex
        : null;
    const sample = book.isFullTextLoaded && book.textUrl && book.sampleContent
      ? { ...book, isFullTextLoaded: false, content: book.sampleContent }
      : null;
    const sampleId = sample && getBookEditionId(sample);
    const samplePages = sampleId ? bookmarksMap[sampleId] ?? [] : [];
    const sampleRibbon = sampleId ? ribbonsMap[sampleId]?.markedPageIndex ?? null : null;
    if (pages.length > 0 || ribbonPage !== null || samplePages.length > 0 || sampleRibbon !== null) {
      result.push({
        book,
        bookmarkedPages: pages,
        ribbonPage,
        ...(sample && (samplePages.length > 0 || sampleRibbon !== null)
          ? { sampleMarks: { book: sample, pages: samplePages, ribbonPage: sampleRibbon } } : {}),
      });
    }
  }
  return result;
}

export const MAX_PAGE_NOTE_LENGTH = 600;

export function sanitizePageNoteText(rawText: string): string {
  if (typeof rawText !== 'string') return '';
  return rawText.trim().slice(0, MAX_PAGE_NOTE_LENGTH);
}

export function upsertPageNoteInProgress(
  progress: ReadingProgress,
  pageIndex: number,
  rawText: string,
  now = Date.now()
): ReadingProgress {
  const safePage = Number.isFinite(pageIndex) ? Math.max(0, Math.floor(pageIndex)) : 0;
  const cleaned = sanitizePageNoteText(rawText);
  const existingNotes = progress.notes ? { ...progress.notes } : {};

  if (!cleaned) {
    delete existingNotes[safePage];
    const hasNotes = Object.keys(existingNotes).length > 0;
    const next: ReadingProgress = {
      bookId: progress.bookId,
      pageIndex: progress.pageIndex,
      totalPages: progress.totalPages,
      updatedAt: now,
    };
    if (hasNotes) next.notes = existingNotes;
    return next;
  }

  existingNotes[safePage] = {
    pageIndex: safePage,
    text: cleaned,
    updatedAt: now,
  };

  return {
    ...progress,
    updatedAt: now,
    notes: existingNotes,
  };
}

export function removePageNoteFromProgress(
  progress: ReadingProgress,
  pageIndex: number,
  now = Date.now()
): ReadingProgress {
  return upsertPageNoteInProgress(progress, pageIndex, '', now);
}

export function listSortedPageNotes(
  progress?: ReadingProgress | null
): PageNote[] {
  if (!progress?.notes) return [];
  return Object.values(progress.notes)
    .filter(
      (note): note is PageNote =>
        Boolean(note) &&
        typeof note.pageIndex === 'number' &&
        typeof note.text === 'string' &&
        note.text.trim().length > 0
    )
    .sort((a, b) => a.pageIndex - b.pageIndex);
}

