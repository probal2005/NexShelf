import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPageIndex,
  isChapterHeading,
  paginateText,
  stepPageIndex,
  stripGutenbergBoilerplate,
} from './paginationEngine';

test('stripGutenbergBoilerplate removes header and footer markers and cleans HTML', () => {
  const sample = `
Project Gutenberg License Header
*** START OF THE PROJECT GUTENBERG EBOOK FRANKENSTEIN ***

CHAPTER I

It was on a dreary night of November.

*** END OF THE PROJECT GUTENBERG EBOOK FRANKENSTEIN ***
End of license footer text.
`;

  const cleaned = stripGutenbergBoilerplate(sample);
  assert.ok(!cleaned.includes('Project Gutenberg License Header'));
  assert.ok(!cleaned.includes('End of license footer text'));
  assert.ok(cleaned.includes('CHAPTER I'));
  assert.ok(cleaned.includes('dreary night of November'));

  const htmlSample = '<html><body><h1>Chapter 1</h1><p>Hello &amp; welcome.</p></body></html>';
  const cleanedHtml = stripGutenbergBoilerplate(htmlSample);
  assert.equal(cleanedHtml, 'Chapter 1\n\nHello & welcome.');
});

test('isChapterHeading identifies classic and markdown headings without matching long prose', () => {
  assert.equal(isChapterHeading('CHAPTER I'), true);
  assert.equal(isChapterHeading('Chapter 4: The Laboratory'), true);
  assert.equal(isChapterHeading('## Epilogue'), true);
  assert.equal(isChapterHeading('This is a normal sentence about Chapter 1 in the middle of prose.'), false);
});

test('paginateText creates Frontispiece page 0, extracts chapters, and scales pages by font size', () => {
  const repeatedPara =
    'In the quiet hush of the archival hall, light fell across aged vellum pages and carved walnut shelves, illuminating centuries of human curiosity and discovery. ';
  const longText = [
    'CHAPTER I: THE BEGINNING',
    repeatedPara.repeat(10),
    'CHAPTER II: THE DISCOVERY',
    repeatedPara.repeat(10),
  ].join('\n\n');

  const smallResult = paginateText(longText, {
    fontSize: 'small',
    isMobile: false,
    bookTitle: 'Test Manuscript',
  });
  const largeResult = paginateText(longText, {
    fontSize: 'large',
    isMobile: false,
    bookTitle: 'Test Manuscript',
  });

  assert.equal(smallResult.pages[0].kind, 'frontispiece');
  assert.equal(smallResult.chapters.length, 2);
  assert.equal(smallResult.chapters[0].title, 'CHAPTER I: THE BEGINNING');
  assert.equal(smallResult.chapters[1].title, 'CHAPTER II: THE DISCOVERY');
  assert.ok(largeResult.pages.length > smallResult.pages.length);

  // Verify no body page is empty
  for (const p of smallResult.pages.slice(1)) {
    assert.ok(p.paragraphs.length > 0);
  }
});

test('clampPageIndex and stepPageIndex handle desktop 2-page spreads and mobile 1-page view', () => {
  // Desktop aligns odd pages down to even spread left-page index
  assert.equal(clampPageIndex(3, 10, false), 2);
  assert.equal(clampPageIndex(4, 10, false), 4);
  assert.equal(clampPageIndex(99, 10, false), 8);

  // Stepping on desktop moves by 2
  assert.equal(stepPageIndex(0, 'next', 10, false), 2);
  assert.equal(stepPageIndex(2, 'prev', 10, false), 0);
  assert.equal(stepPageIndex(8, 'next', 10, false), 8);

  // Mobile moves by 1
  assert.equal(clampPageIndex(3, 10, true), 3);
  assert.equal(stepPageIndex(3, 'next', 10, true), 4);
  assert.equal(stepPageIndex(3, 'prev', 10, true), 2);
});
