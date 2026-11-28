import type {
  DictionaryDefinition,
  DictionaryEntry,
  DictionaryLookupResult,
  DictionaryMeaning,
} from '../types/library';

interface RawPhonetic {
  text?: string;
  audio?: string;
}

interface RawDefinition {
  definition?: string;
  example?: string;
  synonyms?: string[];
}

interface RawMeaning {
  partOfSpeech?: string;
  definitions?: RawDefinition[];
  synonyms?: string[];
}

interface RawDictionaryEntry {
  word?: string;
  phonetic?: string;
  phonetics?: RawPhonetic[];
  meanings?: RawMeaning[];
  sourceUrls?: string[];
}

export interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
}

export interface PopoverCoordinates {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

const lookupCache = new Map<string, DictionaryLookupResult>();

/**
 * Extracts a single clean lookup word from a browser text selection.
 * Strips surrounding quotes/punctuation and rejects multi-word passages.
 */
export function extractLookupWord(rawSelection: string): string | null {
  if (!rawSelection || typeof rawSelection !== 'string') return null;
  const trimmed = rawSelection.trim();
  if (!trimmed || trimmed.length > 60) return null;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length !== 1) return null;

  const cleaned = tokens[0]
    .replace(/^[^A-Za-z]+/, '')
    .replace(/[^A-Za-z]+$/, '');

  if (cleaned.length < 2 || cleaned.length > 40) return null;
  if (!/^[A-Za-z]+(?:['’-][A-Za-z]+)*$/.test(cleaned)) return null;

  return cleaned.toLowerCase().replace(/’/g, "'");
}

function normalizeAudioUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return undefined;
}

export function mapFreeDictionaryResponse(
  requestedWord: string,
  payload: unknown
): DictionaryEntry | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const primary = payload[0] as RawDictionaryEntry;
  if (!primary || typeof primary !== 'object') return null;

  const word =
    typeof primary.word === 'string' && primary.word.trim()
      ? primary.word.trim()
      : requestedWord;

  let phonetic =
    typeof primary.phonetic === 'string' && primary.phonetic.trim()
      ? primary.phonetic.trim()
      : undefined;
  let audioUrl: string | undefined;

  for (const item of payload as RawDictionaryEntry[]) {
    if (!item || !Array.isArray(item.phonetics)) continue;
    for (const p of item.phonetics) {
      if (!phonetic && typeof p?.text === 'string' && p.text.trim()) {
        phonetic = p.text.trim();
      }
      if (!audioUrl) {
        const candidate = normalizeAudioUrl(p?.audio);
        if (candidate) audioUrl = candidate;
      }
    }
  }

  const meanings: DictionaryMeaning[] = [];
  const seenParts = new Map<string, DictionaryMeaning>();

  for (const item of payload as RawDictionaryEntry[]) {
    if (!item || !Array.isArray(item.meanings)) continue;
    for (const rawMeaning of item.meanings) {
      const part =
        typeof rawMeaning?.partOfSpeech === 'string' && rawMeaning.partOfSpeech.trim()
          ? rawMeaning.partOfSpeech.trim()
          : 'term';

      const parsedDefs: DictionaryDefinition[] = [];
      if (Array.isArray(rawMeaning.definitions)) {
        for (const d of rawMeaning.definitions) {
          const defText = typeof d?.definition === 'string' ? d.definition.trim() : '';
          if (!defText) continue;
          const example =
            typeof d?.example === 'string' && d.example.trim()
              ? d.example.trim()
              : undefined;
          const synonyms = Array.isArray(d?.synonyms)
            ? d.synonyms
                .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                .slice(0, 4)
            : [];
          parsedDefs.push({ definition: defText, example, synonyms });
        }
      }

      if (parsedDefs.length === 0) continue;

      const meaningSynonyms = Array.isArray(rawMeaning.synonyms)
        ? rawMeaning.synonyms
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .slice(0, 5)
        : [];

      const existing = seenParts.get(part);
      if (existing) {
        for (const def of parsedDefs) {
          if (existing.definitions.length >= 3) break;
          if (!existing.definitions.some((e) => e.definition === def.definition)) {
            existing.definitions.push(def);
          }
        }
      } else if (meanings.length < 4) {
        const created: DictionaryMeaning = {
          partOfSpeech: part,
          definitions: parsedDefs.slice(0, 3),
          synonyms: meaningSynonyms,
        };
        seenParts.set(part, created);
        meanings.push(created);
      }
    }
  }

  if (meanings.length === 0) return null;

  const sourceUrl = Array.isArray(primary.sourceUrls)
    ? primary.sourceUrls.find((u) => typeof u === 'string' && /^https?:\/\//i.test(u))
    : undefined;

  return {
    word,
    phonetic,
    audioUrl,
    meanings,
    sourceUrl,
  };
}

export function computeDictionaryPopoverCoords(
  anchorRect: AnchorRect,
  viewportWidth: number,
  viewportHeight: number,
  cardWidth = 340,
  cardHeight = 300
): PopoverCoordinates {
  const margin = 12;
  const gap = 10;
  const safeWidth = Math.min(cardWidth, Math.max(200, viewportWidth - margin * 2));
  const safeHeight = Math.min(cardHeight, Math.max(120, viewportHeight - margin * 2));

  const centerX = anchorRect.left + anchorRect.width / 2;
  const left = Math.max(
    margin,
    Math.min(centerX - safeWidth / 2, viewportWidth - safeWidth - margin)
  );

  const spaceAbove = anchorRect.top - margin;
  const spaceBelow = viewportHeight - anchorRect.bottom - margin;

  let placement: 'above' | 'below' = 'above';
  let top = anchorRect.top - safeHeight - gap;

  if (spaceAbove < safeHeight + gap && spaceBelow >= spaceAbove) {
    placement = 'below';
    top = anchorRect.bottom + gap;
  }

  top = Math.max(margin, Math.min(top, viewportHeight - safeHeight - margin));

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
  };
}

export function clearDictionaryCache(): void {
  lookupCache.clear();
}

export async function lookupWordDefinition(
  word: string,
  signal?: AbortSignal
): Promise<DictionaryLookupResult> {
  const normalized = extractLookupWord(word) ?? word.trim().toLowerCase();
  if (!normalized) {
    return {
      status: 'not-found',
      word,
      message: 'Highlight a single word to look up its definition.',
    };
  }

  const cached = lookupCache.get(normalized);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normalized)}`,
      { signal }
    );

    if (response.status === 404) {
      const notFoundResult: DictionaryLookupResult = {
        status: 'not-found',
        word: normalized,
        message: `No English dictionary entry found for “${normalized}”.`,
      };
      lookupCache.set(normalized, notFoundResult);
      return notFoundResult;
    }

    if (!response.ok) {
      return {
        status: 'error',
        word: normalized,
        message: 'Dictionary service is temporarily unavailable.',
      };
    }

    const payload = await response.json();
    const mapped = mapFreeDictionaryResponse(normalized, payload);
    if (!mapped) {
      const notFoundResult: DictionaryLookupResult = {
        status: 'not-found',
        word: normalized,
        message: `No English dictionary entry found for “${normalized}”.`,
      };
      lookupCache.set(normalized, notFoundResult);
      return notFoundResult;
    }

    const foundResult: DictionaryLookupResult = {
      status: 'found',
      entry: mapped,
    };
    if (lookupCache.size >= 200) {
      const oldestKey = lookupCache.keys().next().value;
      if (oldestKey) lookupCache.delete(oldestKey);
    }
    lookupCache.set(normalized, foundResult);
    return foundResult;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      status: 'error',
      word: normalized,
      message: 'Unable to reach the Free Dictionary API right now.',
    };
  }
}
