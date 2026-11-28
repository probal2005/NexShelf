import type { BookChapter, BookPage, FontSizeOption } from '../types/library';

const CHAR_BUDGETS: Record<FontSizeOption, { desktop: number; mobile: number }> = {
  small: { desktop: 1280, mobile: 1050 },
  medium: { desktop: 960, mobile: 780 },
  large: { desktop: 700, mobile: 560 },
};

const MAX_PARAGRAPHS_PER_PAGE = 7;

/**
 * Strips Project Gutenberg / Internet Archive boilerplate headers & footers
 * and cleans HTML tags if an HTML manuscript is supplied.
 */
export function stripGutenbergBoilerplate(rawText: string): string {
  if (!rawText) return '';

  let cleaned = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // If HTML was returned, strip script/style and tags into readable paragraphs
  if (/<html[\s>]/i.test(cleaned) || /<body[\s>]/i.test(cleaned) || /<p[\s>]/i.test(cleaned)) {
    cleaned = cleaned
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|br|blockquote)>/gi, '\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  // Strip Project Gutenberg start header
  const startMatch = cleaned.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (startMatch && startMatch.index !== undefined) {
    cleaned = cleaned.slice(startMatch.index + startMatch[0].length);
  }

  // Strip Project Gutenberg end footer
  const endMatch = cleaned.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (endMatch && endMatch.index !== undefined) {
    cleaned = cleaned.slice(0, endMatch.index);
  }

  // Strip common Gutenberg transcriber notes at very top if followed by blank lines
  cleaned = cleaned.replace(/^\s*Produced by[^\n]*\n+/i, '');

  // Collapse excessive blank lines
  return cleaned.replace(/\n{3,}/g, '\n\n').trim();
}

const CHAPTER_HEADING_REGEX =
  /^(?:#{1,3}\s+.+|(?:CHAPTER|Chapter|BOOK|Book|PART|Part|ACT|Act|LETTER|Letter|SECTION|Section|PROLOGUE|EPILOGUE|INTRODUCTION|PREFACE)\b[\s.:IVXLCDM0-9—–-]*[^\n]{0,70})$/;

export function isChapterHeading(paragraph: string): boolean {
  const trimmed = paragraph.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (trimmed.includes('\n')) return false;
  return CHAPTER_HEADING_REGEX.test(trimmed);
}

export function normalizeChapterTitle(heading: string): string {
  return heading.replace(/^#{1,3}\s+/, '').trim();
}

function splitIntoParagraphs(cleanText: string): string[] {
  const rawBlocks = cleanText.split(/\n{2,}/);
  const result: string[] = [];

  for (const block of rawBlocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    // Preserve markdown/chapter headings as standalone blocks
    const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 1 && isChapterHeading(lines[0])) {
      result.push(lines[0]);
      continue;
    }

    // If first line is a heading followed immediately by prose, separate them
    if (lines.length > 1 && isChapterHeading(lines[0])) {
      result.push(lines[0]);
      result.push(lines.slice(1).join(' ').replace(/\s+/g, ' '));
      continue;
    }

    // Join wrapped lines inside a single prose paragraph
    const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      result.push(joined);
    }
  }

  return result;
}

function splitLongParagraph(paragraph: string, maxChars: number): string[] {
  if (paragraph.length <= maxChars) return [paragraph];
  const words = paragraph.split(/\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      chunks.push(current);
      current = word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface PaginationOptions {
  fontSize: FontSizeOption;
  isMobile: boolean;
  bookTitle: string;
}

export interface PaginatedBook {
  pages: BookPage[];
  chapters: BookChapter[];
}

/**
 * Splits cleaned literary text into balanced pages with Page 0 as Frontispiece.
 */
export function paginateText(rawText: string, options: PaginationOptions): PaginatedBook {
  const clean = stripGutenbergBoilerplate(rawText);
  const charBudget = options.isMobile
    ? CHAR_BUDGETS[options.fontSize].mobile
    : CHAR_BUDGETS[options.fontSize].desktop;

  const frontispiece: BookPage = {
    pageNumber: 0,
    kind: 'frontispiece',
    chapterTitle: options.bookTitle,
    paragraphs: [],
    isChapterStart: false,
  };

  if (!clean) {
    return {
      pages: [
        frontispiece,
        {
          pageNumber: 1,
          kind: 'body',
          chapterTitle: options.bookTitle,
          paragraphs: ['No readable text was found for this volume.'],
          isChapterStart: true,
        },
      ],
      chapters: [{ id: 'ch-0', title: options.bookTitle, pageIndex: 1 }],
    };
  }

  const rawParagraphs = splitIntoParagraphs(clean);
  const pages: BookPage[] = [frontispiece];
  const chapters: BookChapter[] = [];

  let activeChapterTitle = options.bookTitle;
  let currentParagraphs: string[] = [];
  let currentChars = 0;
  let pendingChapterStart = true;

  const flushPage = () => {
    if (currentParagraphs.length === 0) return;
    pages.push({
      pageNumber: pages.length,
      kind: 'body',
      chapterTitle: activeChapterTitle,
      paragraphs: currentParagraphs,
      isChapterStart: pendingChapterStart,
    });
    currentParagraphs = [];
    currentChars = 0;
    pendingChapterStart = false;
  };

  for (const para of rawParagraphs) {
    if (isChapterHeading(para)) {
      flushPage();
      activeChapterTitle = normalizeChapterTitle(para);
      pendingChapterStart = true;
      chapters.push({
        id: `ch-${chapters.length + 1}`,
        title: activeChapterTitle,
        pageIndex: pages.length,
      });
      continue;
    }

    // Split overly long paragraphs cleanly at word boundaries
    const pieces = splitLongParagraph(para, Math.max(240, Math.floor(charBudget * 0.85)));

    for (const piece of pieces) {
      const pieceWeight = piece.length + 45; // paragraph spacing weight
      const wouldOverflowChars = currentChars > 0 && currentChars + pieceWeight > charBudget;
      const wouldOverflowCount = currentParagraphs.length >= MAX_PARAGRAPHS_PER_PAGE;

      if (wouldOverflowChars || wouldOverflowCount) {
        flushPage();
      }

      currentParagraphs.push(piece);
      currentChars += pieceWeight;
    }
  }

  flushPage();

  if (chapters.length === 0 && pages.length > 1) {
    chapters.push({
      id: 'ch-1',
      title: options.bookTitle,
      pageIndex: 1,
    });
  }

  return { pages, chapters };
}

/**
 * Aligns a page index to a valid spread start (even index on desktop 2-page view).
 */
export function clampPageIndex(pageIndex: number, totalPages: number, isMobile: boolean): number {
  if (totalPages <= 1) return 0;
  const maxIndex = totalPages - 1;
  const clamped = Math.max(0, Math.min(pageIndex, maxIndex));
  if (isMobile) return clamped;
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

/**
 * Computes the next or previous spread index.
 */
export function stepPageIndex(
  currentIndex: number,
  direction: 'next' | 'prev',
  totalPages: number,
  isMobile: boolean
): number {
  const step = isMobile ? 1 : 2;
  const base = clampPageIndex(currentIndex, totalPages, isMobile);
  if (direction === 'next') {
    const next = base + step;
    return next < totalPages ? next : base;
  }
  const prev = base - step;
  return prev >= 0 ? prev : 0;
}
