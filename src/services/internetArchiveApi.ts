import type { Book, ShelfCategory } from '../types/library';
import { ART_CLASSICS, ART_PHILOSOPHY, ART_SCIENCE } from '../data/seedBooks';
import { getSpinePalette } from '../utils/bookHelpers';

export interface InternetArchiveDoc {
  identifier: string;
  title?: string | string[];
  creator?: string | string[];
  year?: string | number;
  subject?: string | string[];
  description?: string | string[];
  downloads?: number;
}

interface InternetArchiveSearchResponse {
  response?: {
    docs?: InternetArchiveDoc[];
  };
}

function normalizeField(value?: string | string[] | number): string {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function normalizeSubjects(value?: string | string[]): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
  }
  return value
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}

function classifyArchiveCategory(
  subjects: string[],
  title: string,
  fallbackCategory?: ShelfCategory
): ShelfCategory {
  if (fallbackCategory) return fallbackCategory;
  const text = `${title} ${subjects.join(' ')}`.toLowerCase();
  if (
    text.includes('science') ||
    text.includes('physics') ||
    text.includes('mathematics') ||
    text.includes('astronomy') ||
    text.includes('engineering') ||
    text.includes('computer') ||
    text.includes('textbook')
  ) {
    return 'science';
  }
  if (
    text.includes('philosophy') ||
    text.includes('history') ||
    text.includes('mythology') ||
    text.includes('ethics') ||
    text.includes('ancient') ||
    text.includes('manuscript')
  ) {
    return 'philosophy';
  }
  return 'classics';
}

export function mapInternetArchiveDoc(
  doc: InternetArchiveDoc,
  forcedCategory?: ShelfCategory
): Book | null {
  const identifier = normalizeField(doc.identifier);
  const title = normalizeField(doc.title);
  if (!identifier || !title) return null;

  const creator = normalizeField(doc.creator) || 'Internet Archive Contributor';
  const year = normalizeField(doc.year).slice(0, 4) || undefined;
  const subjects = normalizeSubjects(doc.subject);
  const category = classifyArchiveCategory(subjects, title, forcedCategory);
  const palette = getSpinePalette(`ia-${identifier}`);

  const fallbackArt =
    category === 'science'
      ? ART_SCIENCE
      : category === 'philosophy'
        ? ART_PHILOSOPHY
        : ART_CLASSICS;

  const rawDesc = normalizeField(doc.description).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const summary = rawDesc
    ? rawDesc.slice(0, 200)
    : subjects.length > 0
      ? `Digitized public-domain archive cataloged under ${subjects.join(', ')}.`
      : 'Digitized manuscript preserved in the Internet Archive public texts collection.';

  return {
    id: `ia-${identifier}`,
    title: title.slice(0, 90),
    author: creator.slice(0, 60),
    category,
    source: 'Internet Archive',
    year,
    pageCountEstimate: 260,
    summary,
    coverImage: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    fallbackArt,
    spineColor: palette.bg,
    spineAccent: palette.accent,
    textUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(identifier)}_djvu.txt`,
    archiveUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
    subjects,
    isFullTextLoaded: false,
    content: [
      'CHAPTER I: INTERNET ARCHIVE DIGITIZATION',
      `${title} by ${creator}${year ? ` (${year})` : ''} is preserved in the Internet Archive public-domain texts collection.`,
      rawDesc || summary,
      'Click "Load Unabridged Text" in the toolbar above to stream the digitized full-text DjVu transcript directly into this two-page folio.',
    ].join('\n\n'),
  };
}

export async function fetchInternetArchiveBooks(options: {
  query: string;
  category?: ShelfCategory;
  limit?: number;
  reportErrors?: boolean;
}): Promise<Book[]> {
  const cleanedQuery = options.query.trim();
  if (!cleanedQuery) return [];

  const searchClause = `(${cleanedQuery}) AND mediatype:texts AND format:"DjVuTXT"`;
  const params = new URLSearchParams({
    q: searchClause,
    rows: String(options.limit ?? 5),
    page: '1',
    output: 'json',
  });
  for (const field of ['identifier', 'title', 'creator', 'year', 'subject', 'description', 'downloads']) {
    params.append('fl[]', field);
  }
  params.append('sort[]', 'downloads desc');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Catalog returned ${res.status}.`);
    const data = (await res.json()) as InternetArchiveSearchResponse;
    const docs = data.response?.docs || [];
    return docs
      .map((doc) => mapInternetArchiveDoc(doc, options.category))
      .filter((b): b is Book => b !== null);
  } catch (error) {
    if (options.reportErrors) throw error;
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
