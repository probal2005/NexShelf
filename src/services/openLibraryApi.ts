import type { Book, ShelfCategory } from '../types/library';
import { ART_CLASSICS, ART_PHILOSOPHY, ART_SCIENCE } from '../data/seedBooks';
import { getSpinePalette } from '../utils/bookHelpers';

interface OpenLibraryDoc {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  subject?: string[];
  ia?: string[];
  isbn?: string[];
  number_of_pages_median?: number;
}

interface OpenLibrarySearchResponse {
  docs: OpenLibraryDoc[];
}

export async function fetchOpenLibraryBooks(options: {
  query: string;
  category: ShelfCategory;
  limit?: number;
  reportErrors?: boolean;
}): Promise<Book[]> {
  const params = new URLSearchParams({
    q: options.query,
    limit: String(options.limit ?? 6),
    fields: 'key,title,author_name,first_publish_year,cover_i,subject,ia,isbn,number_of_pages_median',
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Catalog returned ${res.status}.`);
    const data = (await res.json()) as OpenLibrarySearchResponse;

    return (data.docs || []).map((doc) => {
      const idSlug = doc.key.replace(/[^a-zA-Z0-9_-]/g, '-');
      const palette = getSpinePalette(`ol-${idSlug}`);
      const author = doc.author_name?.[0] || 'Archival Contributor';
      const iaId = doc.ia?.[0];
      const isbn = doc.isbn?.[0];
      const fallbackArt =
        options.category === 'science'
          ? ART_SCIENCE
          : options.category === 'philosophy'
            ? ART_PHILOSOPHY
            : ART_CLASSICS;
      const subjects = (doc.subject || []).slice(0, 3);

      return {
        id: `ol-${idSlug}`,
        openLibraryKey: doc.key,
        title: doc.title.slice(0, 90),
        author,
        category: options.category,
        source: iaId ? 'Internet Archive' : 'Open Library',
        year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        isbn,
        pageCountEstimate: doc.number_of_pages_median || 240,
        summary:
          subjects.length > 0
            ? `Cataloged in Open Library under ${subjects.join(', ')}.`
            : 'Indexed in the Open Library open-access digital catalog.',
        coverImage: doc.cover_i
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
          : undefined,
        fallbackArt,
        spineColor: palette.bg,
        spineAccent: palette.accent,
        textUrl: iaId ? `https://archive.org/download/${iaId}/${iaId}_djvu.txt` : undefined,
        archiveUrl: iaId ? `https://archive.org/details/${iaId}` : `https://openlibrary.org${doc.key}`,
        subjects,
        isFullTextLoaded: false,
        content: [
          `CHAPTER I: OPEN LIBRARY EDITION`,
          `${doc.title} by ${author}${doc.first_publish_year ? ` (${doc.first_publish_year})` : ''} is indexed via Open Library.`,
          subjects.length > 0
            ? `Primary Subjects: ${subjects.join(' · ')}.`
            : 'Cataloged for public scholarly and archival discovery.',
          iaId
            ? 'An Internet Archive plain-text digitization is linked for this item. Click "Load Unabridged Text" in the toolbar above to fetch the digitized text stream.'
            : 'Open Library metadata record loaded cleanly. You may upload your own full-text copy on your Personal Shelf at any time.',
        ].join('\n\n'),
      };
    });
  } catch (error) {
    if (options.reportErrors) throw error;
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
