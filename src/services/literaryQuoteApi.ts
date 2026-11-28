import type { LiteraryQuote } from '../types/library';

interface DummyJsonQuoteResponse {
  id?: number;
  quote?: string;
  author?: string;
}

interface PoetryDbPoem {
  title?: string;
  author?: string;
  lines?: string[];
}

export const OFFLINE_LITERARY_QUOTES: LiteraryQuote[] = [
  {
    text: 'A room without books is like a body without a soul.',
    author: 'Marcus Tullius Cicero',
    source: 'Archival Collection',
  },
  {
    text: 'I have always imagined that Paradise will be a kind of library.',
    author: 'Jorge Luis Borges',
    source: 'Archival Collection',
  },
  {
    text: 'There is no friend as loyal as a book.',
    author: 'Ernest Hemingway',
    source: 'Archival Collection',
  },
  {
    text: 'Books are a uniquely portable magic.',
    author: 'Stephen King',
    source: 'Archival Collection',
  },
  {
    text: 'We read to know we are not alone.',
    author: 'William Nicholson',
    source: 'Archival Collection',
  },
];

export function mapDummyJsonQuote(data: unknown): LiteraryQuote | null {
  if (!data || typeof data !== 'object') return null;
  const item = data as DummyJsonQuoteResponse;
  const text = typeof item.quote === 'string' ? item.quote.trim() : '';
  const author = typeof item.author === 'string' ? item.author.trim() : '';
  if (!text) return null;
  return {
    text,
    author: author || 'Unknown Author',
    source: 'DummyJSON Quotes',
  };
}

export function mapPoetryDbQuote(data: unknown): LiteraryQuote | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const poem = data[0] as PoetryDbPoem;
  if (!poem || !Array.isArray(poem.lines)) return null;

  const stanzaLines = poem.lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 2);

  if (stanzaLines.length === 0) return null;
  const joined = stanzaLines.join(' / ');
  const text = joined.length > 180 ? `${joined.slice(0, 177).trimEnd()}...` : joined;
  const author = typeof poem.author === 'string' && poem.author.trim()
    ? poem.author.trim()
    : 'Poet';
  const title = typeof poem.title === 'string' && poem.title.trim()
    ? poem.title.trim()
    : '';

  return {
    text,
    author: title ? `${author} — ${title}` : author,
    source: 'PoetryDB',
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<unknown> {
  const controller = new AbortController();
  const timerId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timerId);
  }
}

export async function fetchRandomLiteraryQuote(
  previousText?: string
): Promise<LiteraryQuote> {
  // Primary public quote endpoint
  for (let attempt = 0; attempt < 2; attempt++) {
    const dummyData = await fetchJsonWithTimeout('https://dummyjson.com/quotes/random');
    const mapped = mapDummyJsonQuote(dummyData);
    if (mapped && mapped.text !== previousText) {
      return mapped;
    }
  }

  // Secondary classic poetry endpoint fallback
  const poetryData = await fetchJsonWithTimeout('https://poetrydb.org/random/1');
  const mappedPoem = mapPoetryDbQuote(poetryData);
  if (mappedPoem && mappedPoem.text !== previousText) {
    return mappedPoem;
  }

  // Offline archival fallback only if network requests fail
  const candidates = OFFLINE_LITERARY_QUOTES.filter((q) => q.text !== previousText);
  const pool = candidates.length > 0 ? candidates : OFFLINE_LITERARY_QUOTES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}
