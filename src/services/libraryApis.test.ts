import test from 'node:test';
import assert from 'node:assert/strict';
import { mapInternetArchiveDoc } from './internetArchiveApi';
import { mapGoogleBookItem } from './googleBooksApi';
import { mapDummyJsonQuote, mapPoetryDbQuote } from './literaryQuoteApi';
import {
  clearDictionaryCache,
  computeDictionaryPopoverCoords,
  extractLookupWord,
  lookupWordDefinition,
  mapFreeDictionaryResponse,
} from './dictionaryApi';

test('mapInternetArchiveDoc maps full-text DjVu stream, cover image, and category', () => {
  const book = mapInternetArchiveDoc({
    identifier: 'principiamathem00newt',
    title: 'Philosophiae Naturalis Principia Mathematica',
    creator: 'Isaac Newton',
    year: 1687,
    subject: ['Mathematics; Physics; Astronomy'],
    description: '<p>Foundational work of classical mechanics.</p>',
  });

  assert.ok(book);
  assert.equal(book.id, 'ia-principiamathem00newt');
  assert.equal(book.source, 'Internet Archive');
  assert.equal(book.category, 'science');
  assert.equal(book.year, '1687');
  assert.equal(
    book.textUrl,
    'https://archive.org/download/principiamathem00newt/principiamathem00newt_djvu.txt'
  );
  assert.equal(
    book.archiveUrl,
    'https://archive.org/details/principiamathem00newt'
  );
  assert.equal(
    book.coverImage,
    'https://archive.org/services/img/principiamathem00newt'
  );
  assert.ok(!book.summary.includes('<p>'));
});

test('mapGoogleBookItem upgrades thumbnail to https zoom=2, extracts ISBN-13, and sets previewUrl', () => {
  const book = mapGoogleBookItem({
    id: 'xyz123',
    volumeInfo: {
      title: 'The Structure of Scientific Revolutions',
      authors: ['Thomas S. Kuhn'],
      publishedDate: '1962-01-01',
      publisher: 'University of Chicago Press',
      pageCount: 264,
      categories: ['Philosophy & Science'],
      description: 'An influential analysis of paradigm shifts in scientific history.',
      previewLink: 'http://books.google.com/books?id=xyz123&printsec=frontcover',
      imageLinks: {
        thumbnail: 'http://books.google.com/books/content?id=xyz123&zoom=1&edge=curl',
      },
      industryIdentifiers: [
        { type: 'ISBN_10', identifier: '0226458083' },
        { type: 'ISBN_13', identifier: '9780226458083' },
      ],
    },
  });

  assert.ok(book);
  assert.equal(book.id, 'gb-xyz123');
  assert.equal(book.source, 'Google Books');
  assert.equal(book.isbn, '9780226458083');
  assert.equal(
    book.coverImage,
    'https://books.google.com/books/content?id=xyz123&zoom=2'
  );
  assert.equal(
    book.previewUrl,
    'https://books.google.com/books?id=xyz123&printsec=frontcover'
  );
  assert.ok(book.content.includes('ISBN: 9780226458083'));
});

test('mapDummyJsonQuote and mapPoetryDbQuote parse quote API payloads cleanly', () => {
  const quote = mapDummyJsonQuote({
    id: 42,
    quote: 'Not all those who wander are lost.',
    author: 'J.R.R. Tolkien',
  });
  assert.deepEqual(quote, {
    text: 'Not all those who wander are lost.',
    author: 'J.R.R. Tolkien',
    source: 'DummyJSON Quotes',
  });
  assert.equal(mapDummyJsonQuote({}), null);

  const poem = mapPoetryDbQuote([
    {
      title: 'Hope is the thing with feathers',
      author: 'Emily Dickinson',
      lines: ['', 'Hope is the thing with feathers', 'That perches in the soul,', 'And sings...'],
    },
  ]);
  assert.ok(poem);
  assert.equal(
    poem.text,
    'Hope is the thing with feathers / That perches in the soul,'
  );
  assert.equal(poem.author, 'Emily Dickinson — Hope is the thing with feathers');
  assert.equal(poem.source, 'PoetryDB');
});

test('extractLookupWord sanitizes highlighted reader selections cleanly', () => {
  assert.equal(extractLookupWord('  “Ambitious,” '), 'ambitious');
  assert.equal(extractLookupWord("writer's"), "writer's");
  assert.equal(extractLookupWord('well-worn'), 'well-worn');
  assert.equal(extractLookupWord('two words'), null);
  assert.equal(extractLookupWord('a'), null);
  assert.equal(extractLookupWord('12345'), null);
});

test('mapFreeDictionaryResponse parses phonetics, audio, meanings, and examples', () => {
  const entry = mapFreeDictionaryResponse('ambitious', [
    {
      word: 'ambitious',
      phonetic: '/æmˈbɪʃəs/',
      phonetics: [
        { text: '/æmˈbɪʃəs/', audio: '//ssl.gstatic.com/dictionary/static/sounds/20200429/ambitious--_us_1.mp3' },
      ],
      meanings: [
        {
          partOfSpeech: 'adjective',
          definitions: [
            {
              definition: 'Having or showing a strong desire and determination to succeed.',
              example: 'a fiercely ambitious young woman',
              synonyms: ['aspiring', 'determined'],
            },
          ],
          synonyms: ['driven'],
        },
      ],
      sourceUrls: ['https://en.wiktionary.org/wiki/ambitious'],
    },
  ]);

  assert.ok(entry);
  assert.equal(entry.word, 'ambitious');
  assert.equal(entry.phonetic, '/æmˈbɪʃəs/');
  assert.equal(
    entry.audioUrl,
    'https://ssl.gstatic.com/dictionary/static/sounds/20200429/ambitious--_us_1.mp3'
  );
  assert.equal(entry.meanings[0].partOfSpeech, 'adjective');
  assert.equal(entry.meanings[0].definitions[0].example, 'a fiercely ambitious young woman');
  assert.equal(entry.sourceUrl, 'https://en.wiktionary.org/wiki/ambitious');
  assert.equal(mapFreeDictionaryResponse('missing', []), null);
});

test('computeDictionaryPopoverCoords clamps safely within viewport bounds', () => {
  const nearTopLeft = computeDictionaryPopoverCoords(
    { left: 5, top: 8, right: 65, bottom: 26, width: 60 },
    390,
    844,
    340,
    300
  );
  assert.equal(nearTopLeft.placement, 'below');
  assert.ok(nearTopLeft.left >= 12);
  assert.ok(nearTopLeft.top >= 36);

  const nearBottomRight = computeDictionaryPopoverCoords(
    { left: 1380, top: 850, right: 1430, bottom: 870, width: 50 },
    1440,
    900,
    340,
    300
  );
  assert.equal(nearBottomRight.placement, 'above');
  assert.ok(nearBottomRight.left + 340 <= 1428);
});

test('lookupWordDefinition fetches Free Dictionary API, caches results, and handles 404', async (t) => {
  clearDictionaryCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls += 1;
    const url = String(input);
    if (url.endsWith('/solitude')) {
      return new Response(
        JSON.stringify([
          {
            word: 'solitude',
            phonetic: '/ˈsɒl.ɪ.tjuːd/',
            meanings: [
              {
                partOfSpeech: 'noun',
                definitions: [{ definition: 'The state or situation of being alone.' }],
              },
            ],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ title: 'No Definitions Found' }), { status: 404 });
  }) as typeof fetch;

  t.after(() => {
    globalThis.fetch = originalFetch;
    clearDictionaryCache();
  });

  const found = await lookupWordDefinition('“Solitude,”');
  assert.equal(found.status, 'found');
  if (found.status === 'found') {
    assert.equal(found.entry.word, 'solitude');
  }
  // Second call uses cache
  await lookupWordDefinition('solitude');
  assert.equal(calls, 1);

  const notFound = await lookupWordDefinition('qwertyuiopzz');
  assert.equal(notFound.status, 'not-found');
});

