import type { Book, ShelfCategory } from '../types/library';
import { ART_CLASSICS, ART_PHILOSOPHY, ART_SCIENCE } from '../data/seedBooks';
import { getSpinePalette } from '../utils/bookHelpers';

export interface GoogleBookVolumeDTO {
  id: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publishedDate?: string;
    description?: string;
    publisher?: string;
    pageCount?: number;
    categories?: string[];
    previewLink?: string;
    infoLink?: string;
    imageLinks?: {
      thumbnail?: string;
      smallThumbnail?: string;
    };
    industryIdentifiers?: Array<{
      type: string;
      identifier: string;
    }>;
  };
}

interface GoogleBooksSearchResponse {
  items?: GoogleBookVolumeDTO[];
}

function toHttpsCoverUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return raw
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '')
    .replace(/zoom=1\b/i, 'zoom=2');
}

function toHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return raw.replace(/^http:\/\//i, 'https://');
}

function classifyGoogleBookCategory(
  categories: string[],
  title: string,
  fallbackCategory?: ShelfCategory
): ShelfCategory {
  if (fallbackCategory) return fallbackCategory;
  const text = `${title} ${categories.join(' ')}`.toLowerCase();
  if (
    text.includes('science') ||
    text.includes('computers') ||
    text.includes('technology') ||
    text.includes('mathematics') ||
    text.includes('physics') ||
    text.includes('engineering')
  ) {
    return 'science';
  }
  if (
    text.includes('philosophy') ||
    text.includes('history') ||
    text.includes('religion') ||
    text.includes('political') ||
    text.includes('biography')
  ) {
    return 'philosophy';
  }
  return 'classics';
}

export function mapGoogleBookItem(
  item: GoogleBookVolumeDTO,
  forcedCategory?: ShelfCategory
): Book | null {
  const info = item.volumeInfo;
  if (!item.id || !info?.title) return null;

  const title = info.title.trim().slice(0, 90);
  const author = info.authors?.[0]?.trim() || 'Archival Author';
  const categories = (info.categories || []).slice(0, 3);
  const category = classifyGoogleBookCategory(categories, title, forcedCategory);
  const palette = getSpinePalette(`gb-${item.id}`);

  const fallbackArt =
    category === 'science'
      ? ART_SCIENCE
      : category === 'philosophy'
        ? ART_PHILOSOPHY
        : ART_CLASSICS;

  const coverImage = toHttpsCoverUrl(
    info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail
  );
  const year = info.publishedDate ? info.publishedDate.slice(0, 4) : undefined;
  const isbn =
    info.industryIdentifiers?.find((id) => id.type === 'ISBN_13')?.identifier ||
    info.industryIdentifiers?.find((id) => id.type === 'ISBN_10')?.identifier;

  const description = (info.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const summary = description
    ? description.slice(0, 210)
    : categories.length > 0
      ? `Discovered via Google Books under ${categories.join(', ')}.`
      : 'Volume metadata and summary indexed via Google Books.';

  const previewUrl = toHttpsUrl(info.previewLink || info.infoLink);

  return {
    id: `gb-${item.id}`,
    title,
    author,
    category,
    source: 'Google Books',
    year,
    isbn,
    pageCountEstimate: info.pageCount && info.pageCount > 40 ? info.pageCount : 240,
    summary,
    coverImage,
    fallbackArt,
    spineColor: palette.bg,
    spineAccent: palette.accent,
    previewUrl,
    archiveUrl: previewUrl,
    subjects: categories,
    isFullTextLoaded: false,
    content: [
      'CHAPTER I: BOOK DISCOVERY & SYNOPSIS',
      description ||
        `${title} by ${author} is indexed in the Google Books discovery catalog for literary and academic research.`,
      'CHAPTER II: BIBLIOGRAPHIC RECORD',
      [
        `Title: ${info.title}`,
        `Author(s): ${(info.authors || [author]).join(', ')}`,
        info.publisher ? `Publisher: ${info.publisher}` : null,
        info.publishedDate ? `Published: ${info.publishedDate}` : null,
        isbn ? `ISBN: ${isbn}` : null,
        categories.length > 0 ? `Categories: ${categories.join(' · ')}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
      previewUrl
        ? 'Select "Open Preview" in the reader toolbar above to view the embeddable Google Books edition.'
        : 'Metadata record loaded from Google Books.',
    ].join('\n\n'),
  };
}

const GOOGLE_BOOKS_DEFAULT_COOLDOWN_MS = 60_000;
let googleBooksRetryAt = 0;

export class GoogleBooksRateLimitError extends Error {
  constructor() {
    super('Google Books is temporarily rate-limited.');
    this.name = 'GoogleBooksRateLimitError';
  }
}

export async function fetchGoogleBooks(options: {
  query: string;
  category?: ShelfCategory;
  limit?: number;
  reportErrors?: boolean;
}): Promise<Book[]> {
  const cleanedQuery = options.query.trim();
  if (!cleanedQuery) return [];
  if (Date.now() < googleBooksRetryAt) {
    if (options.reportErrors) throw new GoogleBooksRateLimitError();
    return [];
  }

  const params = new URLSearchParams({
    q: cleanedQuery,
    maxResults: String(Math.min(10, Math.max(1, options.limit ?? 5))),
    printType: 'books',
    langRestrict: 'en',
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${params.toString()}`, {
      signal: controller.signal,
    });
    if (res.status === 429) {
      const retry = res.headers.get('Retry-After');
      const now = Date.now();
      const wait = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - now : NaN;
      googleBooksRetryAt = now + (Number.isFinite(wait) && wait > 0 ? wait : GOOGLE_BOOKS_DEFAULT_COOLDOWN_MS);
      throw new GoogleBooksRateLimitError();
    }
    if (!res.ok) throw new Error(`Catalog returned ${res.status}.`);
    const data = (await res.json()) as GoogleBooksSearchResponse;
    return (data.items || [])
      .map((item) => mapGoogleBookItem(item, options.category))
      .filter((b): b is Book => b !== null);
  } catch (error) {
    if (options.reportErrors) throw error;
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
