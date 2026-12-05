import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyShelfOrganization,
  AUDIO_ENVIRONMENT_LIST,
  AUDIO_ENVIRONMENTS,
  buildBookmarkedItemsList,
  buildHeatmapWeeks,
  buildLastSevenDaysAnalytics,
  buildMonthlyReadingAnalytics,
  buildRecentlyReadBooks,
  clampAtmosphereIntensity,
  clampGoalTargetPages,
  computeAnalyticsOverview,
  computeHallGradientOpacities,
  computeMonthlyAnalyticsOverview,
  computeReadingGoalSummary,
  computeReadingHeatmapIntensity,
  computeShelfParallax,
  computeSpineGeometry,
  computeTimeOfDayLighting,
  createReadingCollection,
  deleteReadingCollection,
  extractAuthorSurname,
  extractSpreadSpeechText,
  filterBooksByQuery,
  formatDurationSummary,
  formatFocusDuration,
  formatLocalTimeLabel,
  getBookProgressPercent,
  getPagesReadFromProgress,
  getNextShelfWeatherMode,
  getRibbonDisplayHorizontalPercent,
  getShelfWeatherProfile,
  getWeatherPhaseForHour,
  isAmbientAudioActive,
  isOrganizationalShelf,
  isRibbonVisibleOnSpread,
  isTimestampInGoalWindow,
  listSortedPageNotes,
  mergeUniqueBooks,
  normalizePointerPosition,
  PAPER_THEME_LIST,
  PAPER_THEMES,
  removePageNoteFromProgress,
  renameReadingCollection,
  resolveAudioEnvironment,
  resolvePaperTheme,
  resolveReaderEnvironment,
  resolveRibbonDropTarget,
  resolveShelfTexture,
  resolveShelfTitle,
  resolveShelfWeatherPhase,
  resolveWeatherModeFromSync,
  sanitizeCollectionName,
  SHELF_WEATHER_PHASE_LIST,
  toggleClockSyncLighting,
  sanitizeShelfTitle,
  setBookCollectionMemberships,
  SHELF_TEXTURE_LIST,
  SHELF_TEXTURES,
  sortBooksForShelf,
  toggleBookInCollection,
  toLocalDateKey,
  upsertPageNoteInProgress,
} from './bookHelpers';
import type {
  Book,
  BookPage,
  DailyReadingLog,
  ReadingProgress,
  RecentlyReadEntry,
  ShelfDefinition,
} from '../types/library';

const SAMPLE_BOOKS: Book[] = [
  {
    id: 'b1',
    title: 'Frankenstein',
    author: 'Mary Wollstonecraft Shelley',
    category: 'classics',
    source: 'Project Gutenberg',
    pageCountEstimate: 280,
    summary: 'A scientist creates sentient life.',
    fallbackArt: '/art1.jpg',
    spineColor: '#4C1D24',
    content: 'Chapter 1',
  },
  {
    id: 'b2',
    title: 'Relativity',
    author: 'Albert Einstein',
    category: 'science',
    source: 'Open Library',
    pageCountEstimate: 160,
    summary: 'The special and general theory.',
    fallbackArt: '/art2.jpg',
    spineColor: '#1B2A4A',
    content: 'Chapter 1',
  },
];

test('computeSpineGeometry produces bounded dimensions proportional to page count', () => {
  const thin = computeSpineGeometry(90, 'book-a');
  const thick = computeSpineGeometry(650, 'book-b');

  assert.ok(thin.widthPx >= 42 && thin.widthPx <= 60);
  assert.ok(thick.widthPx > thin.widthPx);
  assert.ok(thin.heightPx >= 200 && thin.heightPx <= 250);
});

test('extractAuthorSurname returns last token cleanly', () => {
  assert.equal(extractAuthorSurname('Mary Wollstonecraft Shelley'), 'Shelley');
  assert.equal(extractAuthorSurname('Plato'), 'Plato');
  assert.equal(extractAuthorSurname(''), 'Unknown');
});

test('filterBooksByQuery filters by query and shelf category', () => {
  assert.equal(filterBooksByQuery(SAMPLE_BOOKS, 'einstein').length, 1);
  assert.equal(filterBooksByQuery(SAMPLE_BOOKS, '', 'classics').length, 1);
  assert.equal(filterBooksByQuery(SAMPLE_BOOKS, 'nonexistent').length, 0);
});

test('mergeUniqueBooks deduplicates by id and title/author pair', () => {
  const duplicate: Book = { ...SAMPLE_BOOKS[0], id: 'b1-dup' };
  const fresh: Book = { ...SAMPLE_BOOKS[1], id: 'b3', title: 'Meditations', author: 'Marcus Aurelius' };

  const merged = mergeUniqueBooks(SAMPLE_BOOKS, [duplicate, fresh]);
  assert.equal(merged.length, 3);
});

test('mergeUniqueBooks keeps separately uploaded editions of the same title', () => {
  const catalog = SAMPLE_BOOKS[0];
  const scan = { ...catalog, id: 'personal-scan', isPersonal: true };
  const edition = { ...catalog, id: 'personal-edition', isPersonal: true };
  assert.deepEqual(mergeUniqueBooks([catalog], [scan, edition, scan]).map(book => book.id),
    [catalog.id, scan.id, edition.id]);
});

test('sortBooksForShelf sorts by recent, alphabetical, and progress accurately', () => {
  const books: Book[] = [
    { ...SAMPLE_BOOKS[0], id: 'b-zeta', title: 'Zeta Manuscript', addedAt: 100 },
    { ...SAMPLE_BOOKS[1], id: 'b-alpha', title: 'Alpha Codex', addedAt: 300 },
    { ...SAMPLE_BOOKS[0], id: 'b-mid', title: 'Middle Folio', addedAt: 200 },
  ];

  const progressMap: Record<string, ReadingProgress> = {
    'b-zeta': { bookId: 'b-zeta', pageIndex: 3, totalPages: 5, updatedAt: 1 }, // 80%
    'b-mid': { bookId: 'b-mid', pageIndex: 1, totalPages: 5, updatedAt: 1 }, // 40%
  };

  assert.equal(getBookProgressPercent(progressMap['b-zeta']), 80);
  assert.equal(getBookProgressPercent(null), 0);

  const byRecent = sortBooksForShelf(books, 'recent', progressMap);
  assert.deepEqual(
    byRecent.map((b) => b.id),
    ['b-alpha', 'b-mid', 'b-zeta']
  );

  const byAlpha = sortBooksForShelf(books, 'alphabetical', progressMap);
  assert.deepEqual(
    byAlpha.map((b) => b.id),
    ['b-alpha', 'b-mid', 'b-zeta']
  );

  const byProgress = sortBooksForShelf(books, 'progress', progressMap);
  assert.deepEqual(
    byProgress.map((b) => b.id),
    ['b-zeta', 'b-mid', 'b-alpha']
  );
});

test('buildRecentlyReadBooks orders by lastOpenedAt descending and supports snapshot fallback', () => {
  const snapshotBook: Book = {
    ...SAMPLE_BOOKS[0],
    id: 'remote-ol-99',
    title: 'Remote Archive Volume',
  };

  const entries: RecentlyReadEntry[] = [
    { bookId: 'b1', lastOpenedAt: 1000 },
    { bookId: 'remote-ol-99', lastOpenedAt: 3000, bookSnapshot: snapshotBook },
    { bookId: 'b2', lastOpenedAt: 2000 },
    { bookId: 'b1', lastOpenedAt: 500 }, // duplicate older record should be ignored
  ];

  const recent = buildRecentlyReadBooks(SAMPLE_BOOKS, entries);
  assert.deepEqual(
    recent.map((b) => b.id),
    ['remote-ol-99', 'b2', 'b1']
  );
  assert.equal(recent[0].addedAt, 3000);
});

test('clampAtmosphereIntensity and computeHallGradientOpacities scale radial gradient opacities', () => {
  assert.equal(clampAtmosphereIntensity(-25), 0);
  assert.equal(clampAtmosphereIntensity(320), 200);
  assert.equal(clampAtmosphereIntensity(Number.NaN), 100);

  assert.deepEqual(computeHallGradientOpacities(0), {
    top: 0,
    left: 0,
    right: 0,
  });

  assert.deepEqual(computeHallGradientOpacities(100), {
    top: 0.11,
    left: 0.05,
    right: 0.06,
  });

  assert.deepEqual(computeHallGradientOpacities(200), {
    top: 0.22,
    left: 0.1,
    right: 0.12,
  });
});

test('normalizePointerPosition and computeShelfParallax produce bounded multi-plane offsets', () => {
  assert.deepEqual(normalizePointerPosition(720, 450, 1440, 900), {
    nx: 0,
    ny: 0,
  });
  assert.deepEqual(normalizePointerPosition(-50, 1200, 1440, 900), {
    nx: -1,
    ny: 1,
  });

  const tier0 = computeShelfParallax(1, -1, 0);
  const tier2 = computeShelfParallax(1, -1, 2);
  assert.equal(tier0.rotateYDeg, 1.5);
  assert.equal(tier0.rotateXDeg, 1.1);
  assert.equal(tier0.backdropXpx, -10);
  assert.ok(tier2.spinesXpx > tier0.spinesXpx);
});

test('reading goal window and summary aggregate IndexedDB progress records accurately', () => {
  assert.equal(clampGoalTargetPages(2), 5);
  assert.equal(clampGoalTargetPages(999), 500);
  assert.equal(clampGoalTargetPages(30), 30);

  const noonToday = new Date(2026, 10, 26, 12, 0, 0).getTime();
  const morningToday = new Date(2026, 10, 26, 8, 30, 0).getTime();
  const threeDaysAgo = new Date(2026, 10, 23, 14, 0, 0).getTime();
  const tenDaysAgo = new Date(2026, 10, 16, 10, 0, 0).getTime();

  assert.equal(isTimestampInGoalWindow(morningToday, 'daily', noonToday), true);
  assert.equal(isTimestampInGoalWindow(threeDaysAgo, 'daily', noonToday), false);
  assert.equal(isTimestampInGoalWindow(threeDaysAgo, 'weekly', noonToday), true);
  assert.equal(isTimestampInGoalWindow(tenDaysAgo, 'weekly', noonToday), false);

  const records: ReadingProgress[] = [
    { bookId: 'b1', pageIndex: 12, totalPages: 40, updatedAt: morningToday },
    { bookId: 'b2', pageIndex: 10, totalPages: 30, updatedAt: threeDaysAgo },
    { bookId: 'b3', pageIndex: 25, totalPages: 50, updatedAt: tenDaysAgo },
  ];

  const dailySummary = computeReadingGoalSummary(
    records,
    { period: 'daily', targetPages: 20, updatedAt: noonToday },
    noonToday
  );
  assert.equal(dailySummary.pagesRead, 12);
  assert.equal(dailySummary.percent, 60);
  assert.equal(dailySummary.remainingPages, 8);
  assert.equal(dailySummary.activeBooksCount, 1);

  const weeklySummary = computeReadingGoalSummary(
    records,
    { period: 'weekly', targetPages: 20, updatedAt: noonToday },
    noonToday
  );
  assert.equal(weeklySummary.pagesRead, 22);
  assert.equal(weeklySummary.percent, 100);
  assert.equal(weeklySummary.remainingPages, 0);
  assert.equal(weeklySummary.activeBooksCount, 2);
});

test('buildLastSevenDaysAnalytics and computeAnalyticsOverview aggregate daily logs and progress fallback', () => {
  const noonToday = new Date(2026, 10, 26, 12, 0, 0).getTime();
  const todayKey = toLocalDateKey(noonToday);
  const twoDaysAgoMs = new Date(2026, 10, 24, 15, 0, 0).getTime();
  const twoDaysAgoKey = toLocalDateKey(twoDaysAgoMs);
  const fourDaysAgoMs = new Date(2026, 10, 22, 18, 0, 0).getTime();
  const tenDaysAgoMs = new Date(2026, 10, 16, 10, 0, 0).getTime();

  const dailyLogs: DailyReadingLog[] = [
    { dateKey: twoDaysAgoKey, pagesRead: 14, bookIds: ['b1'], updatedAt: twoDaysAgoMs },
    { dateKey: todayKey, pagesRead: 8, bookIds: ['b1'], updatedAt: noonToday },
  ];

  // b1 on today is already covered by dailyLogs; b2 on today and b3 four days ago should be added without double-counting b1
  const progressRecords: ReadingProgress[] = [
    { bookId: 'b1', pageIndex: 8, totalPages: 30, updatedAt: noonToday },
    { bookId: 'b2', pageIndex: 6, totalPages: 25, updatedAt: noonToday },
    { bookId: 'b3', pageIndex: 11, totalPages: 40, updatedAt: fourDaysAgoMs },
    { bookId: 'b4', pageIndex: 30, totalPages: 60, updatedAt: tenDaysAgoMs },
  ];

  const series = buildLastSevenDaysAnalytics(dailyLogs, progressRecords, noonToday);
  assert.equal(series.length, 7);
  assert.equal(series[6].dateKey, todayKey);
  assert.equal(series[6].dayLabel, 'Today');
  assert.equal(series[6].isToday, true);
  assert.equal(series[6].pagesRead, 14); // 8 from dailyLog + 6 from b2
  assert.equal(series[6].booksCount, 2);

  const twoDaysPoint = series.find((p) => p.dateKey === twoDaysAgoKey);
  assert.equal(twoDaysPoint?.pagesRead, 14);

  const fourDaysPoint = series.find((p) => p.dateKey === toLocalDateKey(fourDaysAgoMs));
  assert.equal(fourDaysPoint?.pagesRead, 11);

  const overview = computeAnalyticsOverview(series);
  assert.equal(overview.totalPages, 39);
  assert.equal(overview.peakPages, 14);
  assert.equal(overview.activeDays, 3);
  assert.equal(overview.averagePerDay, 5.6);
});

test('formatFocusDuration formats elapsed session seconds into MM:SS and H:MM:SS', () => {
  assert.equal(formatFocusDuration(0), '00:00');
  assert.equal(formatFocusDuration(-5), '00:00');
  assert.equal(formatFocusDuration(Number.NaN), '00:00');
  assert.equal(formatFocusDuration(9), '00:09');
  assert.equal(formatFocusDuration(65), '01:05');
  assert.equal(formatFocusDuration(3599), '59:59');
  assert.equal(formatFocusDuration(3600), '1:00:00');
  assert.equal(formatFocusDuration(3725), '1:02:05');
});

test('resolveRibbonDropTarget, isRibbonVisibleOnSpread, and getRibbonDisplayHorizontalPercent handle drag marking and spread shifts', () => {
  const tucked = resolveRibbonDropTarget({
    horizontalPercent: 72,
    dropPx: 52,
    currentIndex: 2,
    totalPages: 10,
    isMobile: false,
  });
  assert.deepEqual(tucked, {
    markedPageIndex: null,
    horizontalPercent: 50,
    dropPx: 48,
  });

  const rightMark = resolveRibbonDropTarget({
    horizontalPercent: 78,
    dropPx: 145,
    currentIndex: 2,
    totalPages: 10,
    isMobile: false,
  });
  assert.equal(rightMark.markedPageIndex, 3);
  assert.equal(rightMark.horizontalPercent, 78);
  assert.equal(rightMark.dropPx, 145);

  const leftMark = resolveRibbonDropTarget({
    horizontalPercent: 24,
    dropPx: 160,
    currentIndex: 2,
    totalPages: 10,
    isMobile: false,
  });
  assert.equal(leftMark.markedPageIndex, 2);

  assert.equal(isRibbonVisibleOnSpread(3, 2, false), true);
  assert.equal(isRibbonVisibleOnSpread(4, 2, false), false);
  assert.equal(isRibbonVisibleOnSpread(3, 2, true), false);

  // If page 3 becomes the left page of a spread after font resize, display clamps onto left side
  assert.equal(getRibbonDisplayHorizontalPercent(3, 78, 3, false), 44);
  assert.equal(getRibbonDisplayHorizontalPercent(4, 24, 3, false), 56);
});

test('getWeatherPhaseForHour, getShelfWeatherProfile, and getNextShelfWeatherMode map local hours accurately', () => {
  assert.equal(getWeatherPhaseForHour(6), 'dawn');
  assert.equal(getWeatherPhaseForHour(10), 'morning');
  assert.equal(getWeatherPhaseForHour(14), 'afternoon');
  assert.equal(getWeatherPhaseForHour(17), 'golden-hour');
  assert.equal(getWeatherPhaseForHour(20), 'evening');
  assert.equal(getWeatherPhaseForHour(23), 'midnight');
  assert.equal(getWeatherPhaseForHour(2), 'midnight');

  const morning = getShelfWeatherProfile(10, 'auto');
  assert.equal(morning.phase, 'morning');
  assert.equal(morning.label, 'Morning Sunbeam');

  const previewGolden = getShelfWeatherProfile(10, 'golden-hour');
  assert.equal(previewGolden.phase, 'golden-hour');
  assert.equal(previewGolden.label, 'Golden Hour');

  assert.equal(getNextShelfWeatherMode('auto'), 'dawn');
  assert.equal(getNextShelfWeatherMode('midnight'), 'auto');
});

test('extractSpreadSpeechText combines spread pages on desktop and single page on mobile', () => {
  const pages: BookPage[] = [
    {
      pageNumber: 0,
      kind: 'frontispiece',
      chapterTitle: 'Title Page',
      paragraphs: ['An archival edition.'],
      isChapterStart: false,
    },
    {
      pageNumber: 1,
      kind: 'body',
      chapterTitle: 'CHAPTER I',
      paragraphs: ['First paragraph.', 'Second paragraph.'],
      isChapterStart: true,
    },
  ];

  const desktopText = extractSpreadSpeechText(pages, 0, false, 'Frankenstein');
  assert.ok(desktopText.includes('Frankenstein.'));
  assert.ok(desktopText.includes('CHAPTER I.'));
  assert.ok(desktopText.includes('First paragraph.'));
  assert.ok(desktopText.includes('Second paragraph.'));

  const mobileText = extractSpreadSpeechText(pages, 1, true, 'Frankenstein');
  assert.equal(mobileText, 'CHAPTER I. First paragraph. Second paragraph.');
});

test('resolveReaderEnvironment and shelf organization helpers handle renaming and category moves', () => {
  assert.equal(resolveReaderEnvironment('dusty-archive'), 'dusty-archive');
  assert.equal(resolveReaderEnvironment('rainy-window'), 'rainy-window');
  assert.equal(resolveReaderEnvironment('unknown'), 'standard');

  const shelf: ShelfDefinition = {
    id: 'classics',
    title: 'Classic Literature & Fiction',
    sourceLabel: 'Project Gutenberg',
    description: 'Enduring novels.',
  };

  assert.equal(resolveShelfTitle(shelf, {}), 'Classic Literature & Fiction');
  assert.equal(
    resolveShelfTitle(shelf, { classics: 'Gothic & Victorian' }),
    'Gothic & Victorian'
  );
  assert.equal(sanitizeShelfTitle('   ', 'Fallback'), 'Fallback');
  assert.equal(sanitizeShelfTitle('  My   Custom   Shelf ', 'Fallback'), 'My Custom Shelf');
  assert.equal(isOrganizationalShelf('recently-read'), false);
  assert.equal(isOrganizationalShelf('science'), true);

  const moved = applyShelfOrganization(SAMPLE_BOOKS, {
    b1: 'philosophy',
    b2: 'recently-read', // ignored because recently-read is history, not organizational
  });
  assert.equal(moved[0].category, 'philosophy');
  assert.equal(moved[1].category, 'science');
});

test('PAPER_THEMES and resolvePaperTheme support Parchment, Sepia, Midnight, and High-Contrast', () => {
  assert.deepEqual(
    PAPER_THEME_LIST.map((t) => t.label),
    ['Parchment', 'Sepia', 'Midnight', 'High-Contrast']
  );
  assert.equal(resolvePaperTheme('parchment'), 'parchment');
  assert.equal(resolvePaperTheme('sepia'), 'sepia');
  assert.equal(resolvePaperTheme('midnight'), 'midnight');
  assert.equal(resolvePaperTheme('high-contrast'), 'high-contrast');
  assert.equal(resolvePaperTheme('night'), 'midnight');
  assert.equal(resolvePaperTheme('ivory'), 'parchment');
  assert.equal(resolvePaperTheme(undefined), 'parchment');

  assert.notEqual(PAPER_THEMES.parchment.pageBg, PAPER_THEMES.sepia.pageBg);
  assert.equal(PAPER_THEMES['high-contrast'].pageBg, '#000000');
  assert.equal(PAPER_THEMES['high-contrast'].pageText, '#FFFFFF');
});

test('AUDIO_ENVIRONMENTS, resolveAudioEnvironment, and isAmbientAudioActive handle ambient audio options', () => {
  assert.deepEqual(
    AUDIO_ENVIRONMENT_LIST.map((preset) => preset.label),
    ['Library Silence', 'Rainstorm', 'Cafe', 'Fireplace', 'Night Study']
  );
  assert.equal(resolveAudioEnvironment('rainstorm'), 'rainstorm');
  assert.equal(resolveAudioEnvironment('cafe'), 'cafe');
  assert.equal(resolveAudioEnvironment('library-silence'), 'library-silence');
  assert.equal(resolveAudioEnvironment('unknown-mode'), 'library-silence');
  assert.equal(resolveAudioEnvironment(undefined), 'library-silence');

  assert.equal(AUDIO_ENVIRONMENTS.rainstorm.id, 'rainstorm');
  assert.equal(isAmbientAudioActive('library-silence', false), false);
  assert.equal(isAmbientAudioActive('rainstorm', true), false);
  assert.equal(isAmbientAudioActive('rainstorm', false), true);
  assert.equal(isAmbientAudioActive('cafe', false), true);
});

test('SHELF_TEXTURES and resolveShelfTexture cover generated shelf theme assets', () => {
  assert.deepEqual(
    SHELF_TEXTURE_LIST.map((t) => t.label),
    [
      'Ancient Library',
      'Cozy Cabin',
      'Midnight Observatory',
      'Botanical Atrium',
      'Classic Walnut',
    ]
  );
  assert.equal(resolveShelfTexture('cozy-cabin'), 'cozy-cabin');
  assert.equal(resolveShelfTexture('midnight-observatory'), 'midnight-observatory');
  assert.equal(resolveShelfTexture('unknown-theme'), 'ancient-library');
  assert.equal(resolveShelfTexture(undefined), 'ancient-library');

  assert.ok(SHELF_TEXTURES['ancient-library'].imagePath?.endsWith('.webp'));
  assert.ok(SHELF_TEXTURES['cozy-cabin'].imagePath?.endsWith('.webp'));
  assert.ok(SHELF_TEXTURES['midnight-observatory'].imagePath?.endsWith('.webp'));
  assert.ok(SHELF_TEXTURES['botanical-conservatory'].imagePath?.endsWith('.webp'));
  assert.equal(SHELF_TEXTURES['smoked-walnut'].imagePath, null);
});

test('computeTimeOfDayLighting makes shelves brighter during the day and warmer at night', () => {
  const midday = computeTimeOfDayLighting(13.5, 'auto', 100, true);
  const midnight = computeTimeOfDayLighting(0.5, 'auto', 100, true);
  const sunset = computeTimeOfDayLighting(17.5, 'auto', 100, true);

  assert.equal(midday.phase, 'afternoon');
  assert.equal(midnight.phase, 'midnight');
  assert.equal(sunset.phase, 'golden-hour');

  // Daytime should be brighter than nighttime across lamp opacity, hall opacity, and shelf brightness
  assert.ok(midday.shelfLampOpacity > midnight.shelfLampOpacity);
  assert.ok(midday.hallOpacityTop > midnight.hallOpacityTop);
  assert.ok(midday.shelfAmbientBrightness > midnight.shelfAmbientBrightness);
  assert.ok(midday.daylightFactor > midnight.daylightFactor);

  // Nighttime should be warmer than daytime (higher warmth factor, warmer amber lamp RGB ratio, higher warmth wash alpha)
  assert.ok(midnight.warmthFactor > midday.warmthFactor);
  assert.ok(midnight.shelfWarmthAlpha > midday.shelfWarmthAlpha);
  const parseRgb = (rgb: string) => rgb.split(',').map((n) => Number(n.trim()));
  const [dayR, , dayB] = parseRgb(midday.shelfLampRgb);
  const [nightR, , nightB] = parseRgb(midnight.shelfLampRgb);
  assert.ok(nightR / Math.max(1, nightB) > dayR / Math.max(1, dayB));

  // Continuous fractional interpolation smoothly bridges dawn into morning
  const early = computeTimeOfDayLighting(6.5, 'auto', 100, true);
  const midMorning = computeTimeOfDayLighting(8.5, 'auto', 100, true);
  assert.ok(midMorning.shelfLampOpacity > early.shelfLampOpacity);
  assert.ok(midMorning.daylightFactor > early.daylightFactor);

  // Preview mode overrides local hour while dimming reduces lamp opacity cleanly
  const forcedAfternoon = computeTimeOfDayLighting(1, 'afternoon', 100, true);
  assert.equal(forcedAfternoon.phase, 'afternoon');
  assert.equal(forcedAfternoon.shelfLampOpacity, midday.shelfLampOpacity);

  const dimmedAfternoon = computeTimeOfDayLighting(13.5, 'auto', 100, false);
  assert.ok(dimmedAfternoon.shelfLampOpacity < midday.shelfLampOpacity);

  assert.equal(formatLocalTimeLabel(5.75), '5:45 AM');
  assert.equal(formatLocalTimeLabel(13.5), '1:30 PM');
  assert.equal(formatLocalTimeLabel(0), '12:00 AM');
});

test('Collections helpers create, rename, delete, and group bookmarked items cleanly', () => {
  assert.equal(sanitizeCollectionName('   Weekend   Reading  '), 'Weekend Reading');
  assert.equal(sanitizeCollectionName('   ', 'Default'), 'Default');

  let cols = createReadingCollection('Weekend Reading', [], 1000);
  cols = createReadingCollection('Weekend Reading', cols, 2000);
  cols = createReadingCollection('Research Citations', cols, 3000);
  assert.equal(cols.length, 3);
  assert.equal(cols[0].id, 'col-weekend-reading');
  assert.equal(cols[1].id, 'col-weekend-reading-2');
  assert.equal(cols[2].name, 'Research Citations');

  // Empty name is ignored
  assert.equal(createReadingCollection('   ', cols).length, 3);

  cols = renameReadingCollection(cols, cols[0].id, 'Sunday Essays', 4000);
  assert.equal(cols[0].name, 'Sunday Essays');
  assert.equal(cols[0].updatedAt, 4000);

  cols = toggleBookInCollection(cols, cols[0].id, 'frankenstein', 5000);
  cols = toggleBookInCollection(cols, cols[0].id, 'dracula', 5100);
  assert.deepEqual(cols[0].bookIds, ['frankenstein', 'dracula']);

  // Toggling again removes it
  cols = toggleBookInCollection(cols, cols[0].id, 'frankenstein', 5200);
  assert.deepEqual(cols[0].bookIds, ['dracula']);

  // Multi-folder membership setter
  cols = setBookCollectionMemberships(
    cols,
    'frankenstein',
    [cols[0].id, cols[2].id],
    6000
  );
  assert.ok(cols[0].bookIds.includes('frankenstein'));
  assert.ok(cols[2].bookIds.includes('frankenstein'));
  assert.ok(!cols[1].bookIds.includes('frankenstein'));

  cols = deleteReadingCollection(cols, cols[1].id);
  assert.equal(cols.length, 2);

  const sampleBooks: Book[] = [
    ...SAMPLE_BOOKS,
    {
      ...SAMPLE_BOOKS[0],
      id: 'b3',
      title: 'Book Three',
    },
  ];
  const bookmarked = buildBookmarkedItemsList(
    sampleBooks,
    { b1: [4, 1], b3: [] },
    {
      b2: {
        bookId: 'b2',
        markedPageIndex: 3,
        horizontalPercent: 50,
        dropPx: 42,
        updatedAt: 100,
      },
    }
  );
  assert.equal(bookmarked.length, 2);
  assert.deepEqual(bookmarked[0].bookmarkedPages, [1, 4]);
  assert.equal(bookmarked[0].ribbonPage, null);
  assert.equal(bookmarked[1].book.id, 'b2');
  assert.equal(bookmarked[1].ribbonPage, 3);
});

test('Clock-sync lighting helpers toggle automatic synchronization and preserve manual phase', () => {
  assert.equal(SHELF_WEATHER_PHASE_LIST.length, 6);
  assert.equal(resolveShelfWeatherPhase('midnight'), 'midnight');
  assert.equal(resolveShelfWeatherPhase('invalid', 'evening'), 'evening');

  // When clock sync is enabled, weatherMode resolves to 'auto' regardless of manualPhase
  assert.equal(resolveWeatherModeFromSync(true, 'midnight'), 'auto');
  assert.equal(resolveWeatherModeFromSync(false, 'midnight'), 'midnight');

  // Disabling clock sync without a prior custom manual selection locks onto current local hour's phase
  const pausedAtNight = toggleClockSyncLighting(
    { autoClockSync: true, manualPhase: 'afternoon', hasCustomManualPhase: false },
    23.25
  );
  assert.equal(pausedAtNight.autoClockSync, false);
  assert.equal(pausedAtNight.manualPhase, 'midnight');

  // Re-enabling clock sync preserves a previously customized manual phase
  const customPaused = {
    autoClockSync: false,
    manualPhase: 'golden-hour' as const,
    hasCustomManualPhase: true,
  };
  const resumed = toggleClockSyncLighting(customPaused, 13.5);
  assert.equal(resumed.autoClockSync, true);
  assert.equal(resumed.manualPhase, 'golden-hour');
  assert.equal(resolveWeatherModeFromSync(resumed.autoClockSync, resumed.manualPhase), 'auto');

  const pausedAgain = toggleClockSyncLighting(resumed, 13.5);
  assert.equal(pausedAgain.autoClockSync, false);
  assert.equal(pausedAgain.manualPhase, 'golden-hour');
  assert.equal(
    resolveWeatherModeFromSync(pausedAgain.autoClockSync, pausedAgain.manualPhase),
    'golden-hour'
  );
});

test('Page note helpers attach, sort, and remove notes within ReadingProgress metadata', () => {
  const base: ReadingProgress = {
    bookId: 'frankenstein',
    pageIndex: 2,
    totalPages: 12,
    updatedAt: 1000,
  };

  const withNote4 = upsertPageNoteInProgress(base, 4, '  Arctic framing passage  ', 2000);
  const withBoth = upsertPageNoteInProgress(withNote4, 1, 'Walton letter opening', 3000);

  assert.equal(withBoth.pageIndex, 2);
  assert.equal(withBoth.totalPages, 12);
  assert.equal(withBoth.updatedAt, 3000);
  assert.equal(withBoth.notes?.[4]?.text, 'Arctic framing passage');
  assert.equal(withBoth.notes?.[1]?.text, 'Walton letter opening');

  const sorted = listSortedPageNotes(withBoth);
  assert.deepEqual(
    sorted.map((n) => n.pageIndex),
    [1, 4]
  );

  // Saving whitespace-only note removes the note cleanly
  const clearedOne = upsertPageNoteInProgress(withBoth, 1, '   ', 4000);
  assert.equal(clearedOne.notes?.[1], undefined);
  assert.equal(clearedOne.notes?.[4]?.text, 'Arctic framing passage');

  const clearedAll = removePageNoteFromProgress(clearedOne, 4, 5000);
  assert.equal(clearedAll.notes, undefined);
  assert.deepEqual(listSortedPageNotes(clearedAll), []);
});

test('30-day monthly analytics, duration summaries, streaks, and heatmap week alignment', () => {
  assert.equal(formatDurationSummary(0), '0m');
  assert.equal(formatDurationSummary(0.4), '<1m');
  assert.equal(formatDurationSummary(24.6), '25m');
  assert.equal(formatDurationSummary(90), '1h 30m');
  assert.equal(formatDurationSummary(120), '2h');

  assert.equal(computeReadingHeatmapIntensity(0, 0, 20), 0);
  assert.equal(computeReadingHeatmapIntensity(2, 0, 20), 1);
  assert.equal(computeReadingHeatmapIntensity(8, 0, 20), 2);
  assert.equal(computeReadingHeatmapIntensity(12, 0, 20), 3);
  assert.equal(computeReadingHeatmapIntensity(18, 4, 20), 4);

  const noonToday = new Date(2026, 10, 28, 12, 0, 0).getTime();
  const yesterdayMs = new Date(2026, 10, 27, 15, 0, 0).getTime();
  const fiveDaysAgoMs = new Date(2026, 10, 23, 18, 0, 0).getTime();
  const sixDaysAgoMs = new Date(2026, 10, 22, 18, 0, 0).getTime();
  const sevenDaysAgoMs = new Date(2026, 10, 21, 18, 0, 0).getTime();
  const fortyDaysAgoMs = new Date(2026, 9, 19, 10, 0, 0).getTime();

  const dailyLogs: DailyReadingLog[] = [
    {
      dateKey: toLocalDateKey(sevenDaysAgoMs),
      pagesRead: 10,
      durationSeconds: 600,
      bookIds: ['b1'],
      updatedAt: sevenDaysAgoMs,
    },
    {
      dateKey: toLocalDateKey(sixDaysAgoMs),
      pagesRead: 20,
      durationSeconds: 1800,
      bookIds: ['b1'],
      updatedAt: sixDaysAgoMs,
    },
    {
      dateKey: toLocalDateKey(fiveDaysAgoMs),
      pagesRead: 5,
      durationSeconds: 300,
      bookIds: ['b1'],
      updatedAt: fiveDaysAgoMs,
    },
    {
      dateKey: toLocalDateKey(yesterdayMs),
      pagesRead: 12,
      durationSeconds: 900,
      bookIds: ['b1'],
      updatedAt: yesterdayMs,
    },
    {
      dateKey: toLocalDateKey(noonToday),
      pagesRead: 8,
      durationSeconds: 450,
      bookIds: ['b1'],
      updatedAt: noonToday,
    },
  ];

  const progressRecords: ReadingProgress[] = [
    { bookId: 'b1', pageIndex: 8, totalPages: 40, updatedAt: noonToday }, // already logged
    { bookId: 'b2', pageIndex: 4, totalPages: 30, updatedAt: noonToday }, // extra book today
    { bookId: 'b3', pageIndex: 30, totalPages: 60, updatedAt: fortyDaysAgoMs }, // outside 30-day window
  ];

  const series = buildMonthlyReadingAnalytics(dailyLogs, progressRecords, 30, noonToday);
  assert.equal(series.length, 30);

  const todayPt = series[series.length - 1];
  assert.equal(todayPt.isToday, true);
  assert.equal(todayPt.pagesRead, 12); // 8 + 4 fallback
  assert.equal(todayPt.durationSeconds, 450);
  assert.equal(todayPt.durationMinutes, 7.5);
  assert.equal(todayPt.booksCount, 2);

  const overview = computeMonthlyAnalyticsOverview(series);
  assert.equal(overview.totalPages, 59); // 10+20+5+12+12
  assert.equal(overview.totalDurationMinutes, 67.5); // (600+1800+300+900+450)/60
  assert.equal(overview.activeDays, 5);
  assert.equal(overview.currentStreakDays, 2); // yesterday + today
  assert.equal(overview.longestStreakDays, 3); // 7d, 6d, 5d ago

  const weeks = buildHeatmapWeeks(series);
  assert.ok(weeks.length >= 5);
  for (const week of weeks) {
    assert.equal(week.length, 7);
  }
  const flattened = weeks.flat().filter((cell) => cell !== null);
  assert.equal(flattened.length, 30);
});






test('jumping ahead does not increase the measured pages read', () => {
  const progress = { bookId: 'b1', pageIndex: 80, totalPages: 100, updatedAt: 100 };
  assert.equal(getPagesReadFromProgress({ ...progress, pagesActuallyRead: 0 }), 0);
  assert.equal(getPagesReadFromProgress({ ...progress, pagesActuallyRead: 3 }), 3);
  assert.equal(getPagesReadFromProgress(progress), 80);
});

test('collections keep sample and full-edition bookmarks separate', () => {
  const book: Book = {
    ...SAMPLE_BOOKS[0],
    isFullTextLoaded: true,
    textUrl: 'https://www.gutenberg.org/cache/epub/84/pg84.txt',
    sampleContent: 'Sample text',
  };
  const [item] = buildBookmarkedItemsList([book], { b1: [15], 'b1-preview-edition': [1] });
  assert.deepEqual(item.bookmarkedPages, [15]);
  assert.deepEqual(item.sampleMarks?.pages, [1]);
  assert.equal(item.sampleMarks?.book.content, 'Sample text');
  assert.equal(item.sampleMarks?.book.isFullTextLoaded, false);
});
