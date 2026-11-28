import type { Book, ShelfCategory } from '../types/library';
import { ART_CLASSICS, ART_PHILOSOPHY, ART_SCIENCE } from '../data/seedBooks';
import { getSpinePalette } from '../utils/bookHelpers';

interface GutendexBookDTO {
  id: number;
  title: string;
  authors: Array<{ name: string; birth_year?: number | null; death_year?: number | null }>;
  subjects?: string[];
  bookshelves?: string[];
  formats: Record<string, string>;
  download_count?: number;
}

interface GutendexResponse {
  results: GutendexBookDTO[];
}

function classifyGutendexCategory(item: GutendexBookDTO): ShelfCategory {
  const joined = [...(item.subjects || []), ...(item.bookshelves || [])].join(' ').toLowerCase();
  if (
    joined.includes('science') ||
    joined.includes('physics') ||
    joined.includes('mathematics') ||
    joined.includes('astronomy') ||
    joined.includes('technology') ||
    joined.includes('biology')
  ) {
    return 'science';
  }
  if (
    joined.includes('philosophy') ||
    joined.includes('ethics') ||
    joined.includes('history') ||
    joined.includes('mythology') ||
    joined.includes('politics')
  ) {
    return 'philosophy';
  }
  return 'classics';
}

function pickPlainTextUrl(formats: Record<string, string>): string | undefined {
  return (
    formats['text/plain; charset=utf-8'] ||
    formats['text/plain; charset=us-ascii'] ||
    formats['text/plain'] ||
    formats['text/html; charset=utf-8'] ||
    formats['text/html']
  );
}

function mapGutendexBook(item: GutendexBookDTO, forcedCategory?: ShelfCategory): Book {
  const category = forcedCategory || classifyGutendexCategory(item);
  const authorRaw = item.authors?.[0]?.name || 'Public Domain Author';
  // Gutendex often formats names as "Last, First"
  const author = authorRaw.includes(',')
    ? authorRaw
        .split(',')
        .map((s) => s.trim())
        .reverse()
        .join(' ')
    : authorRaw;

  const palette = getSpinePalette(`gutendex-${item.id}`);
  const fallbackArt =
    category === 'science'
      ? ART_SCIENCE
      : category === 'philosophy'
        ? ART_PHILOSOPHY
        : ART_CLASSICS;

  const coverImage = item.formats['image/jpeg'];
  const textUrl = pickPlainTextUrl(item.formats);
  const epubUrl = item.formats['application/epub+zip'];
  const subjects = (item.subjects || []).slice(0, 3).map((s) => s.split(' -- ')[0]);
  const estimatedPages = Math.min(540, Math.max(140, 180 + ((item.id * 37) % 260)));

  return {
    id: `gutendex-${item.id}`,
    gutenbergId: item.id,
    title: item.title.replace(/\s*;.*$/, '').slice(0, 90),
    author,
    category,
    source: 'Project Gutenberg',
    pageCountEstimate: estimatedPages,
    summary:
      subjects.length > 0
        ? `Public-domain volume cataloged under ${subjects.join(', ')}. Open to stream the complete manuscript from Project Gutenberg.`
        : 'Public-domain volume preserved in the Project Gutenberg open-access archive.',
    coverImage,
    fallbackArt,
    spineColor: palette.bg,
    spineAccent: palette.accent,
    textUrl,
    epubUrl,
    archiveUrl: `https://www.gutenberg.org/ebooks/${item.id}`,
    subjects,
    isFullTextLoaded: false,
    content: [
      `CHAPTER I: ARCHIVAL CATALOG RECORD`,
      `${item.title} by ${author} is preserved in Project Gutenberg (#${item.id}) as an open-access digital edition.`,
      `Select "Load Unabridged Text" in the reader toolbar to stream the complete manuscript directly into this 2-page spread.`,
    ].join('\n\n'),
  };
}

export async function fetchGutendexBooks(options: {
  search?: string;
  topic?: string;
  category?: ShelfCategory;
  limit?: number;
}): Promise<Book[]> {
  const params = new URLSearchParams();
  params.set('languages', 'en');
  if (options.search) params.set('search', options.search);
  if (options.topic) params.set('topic', options.topic);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(`https://gutendex.com/books/?${params.toString()}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const data = (await res.json()) as GutendexResponse;
    const items = (data.results || []).slice(0, options.limit ?? 8);
    return items.map((item) => mapGutendexBook(item, options.category));
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

export async function fetchRemoteBookText(textUrl: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 11000);

  try {
    const res = await fetch(`/api/book-text?url=${encodeURIComponent(textUrl)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim().length > 120 ? text : null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
