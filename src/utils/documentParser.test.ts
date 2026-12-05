import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  parseDocumentBuffer,
  PRIMARY_BOOK_FORMATS,
  UPLOAD_FILE_ACCEPT,
} from './documentParser';

const enc = (s: string) => new TextEncoder().encode(s);

function buildMinimalPdf(text: string): Uint8Array {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return enc(pdf);
}

test('UPLOAD_FILE_ACCEPT includes all 15 primary requested extensions plus others', () => {
  const expected = [
    '.txt',
    '.md',
    '.csv',
    '.docx',
    '.doc',
    '.odt',
    '.rtf',
    '.pages',
    '.pdf',
    '.epub',
    '.html',
    '.htm',
    '.xml',
    '.json',
    '.tex',
  ];
  for (const ext of expected) {
    assert.ok(PRIMARY_BOOK_FORMATS.includes(ext as (typeof PRIMARY_BOOK_FORMATS)[number]), `Missing ${ext}`);
    assert.ok(UPLOAD_FILE_ACCEPT.includes(ext), `Accept missing ${ext}`);
  }
});

test('parses .txt, .md, .csv, .html, .htm, .xml, .json, .tex, and other text formats', async () => {
  const txt = await parseDocumentBuffer('notes.txt', enc('\uFEFFLine one.\r\n\r\nLine two.'));
  assert.equal(txt.detectedFormat, '.txt');
  assert.equal(txt.text, 'Line one.\n\nLine two.');

  const md = await parseDocumentBuffer(
    'essay.md',
    enc('---\ntitle: Deep Focus\nauthor: Ada Lovelace\n---\n# Chapter One\nRead **carefully** [here](https://example.com).')
  );
  assert.equal(md.suggestedTitle, 'Deep Focus');
  assert.equal(md.suggestedAuthor, 'Ada Lovelace');
  assert.ok(md.text.includes('Read carefully here.'));

  const csv = await parseDocumentBuffer(
    'catalog.csv',
    enc('Title,Author,Year\n"Walden, Notes",Thoreau,1854')
  );
  assert.equal(csv.detectedFormat, '.csv');
  assert.ok(csv.text.includes('Title: Walden, Notes'));
  assert.ok(csv.text.includes('Author: Thoreau'));

  const html = await parseDocumentBuffer(
    'story.html',
    enc('<html><head><title>Sea Voyage</title><meta name="author" content="Melville"><style>body{color:red}</style></head><body><h1>Chapter I</h1><p>Call me &ldquo;Ishmael&rdquo;.</p></body></html>')
  );
  assert.equal(html.detectedFormat, '.html');
  assert.equal(html.suggestedTitle, 'Sea Voyage');
  assert.equal(html.suggestedAuthor, 'Melville');
  assert.ok(html.text.includes('# Chapter I'));
  assert.ok(html.text.includes('Call me “Ishmael”.'));
  assert.ok(!html.text.includes('color:red'));

  const htm = await parseDocumentBuffer('short.htm', enc('<p>Compact <b>HTM</b> passage.</p>'));
  assert.equal(htm.detectedFormat, '.htm');
  assert.equal(htm.text, 'Compact HTM passage.');

  const xml = await parseDocumentBuffer(
    'manuscript.xml',
    enc('<?xml version="1.0"?><book><book-title>Archival Prose</book-title><p>First stanza &amp; second.</p></book>')
  );
  assert.equal(xml.detectedFormat, '.xml');
  assert.equal(xml.suggestedTitle, 'Archival Prose');
  assert.ok(xml.text.includes('First stanza & second.'));

  const json = await parseDocumentBuffer(
    'draft.json',
    enc(JSON.stringify({ title: 'Structured Anthology', author: 'J. Borges', content: 'A library of hexagonal galleries stretching infinitely.' }))
  );
  assert.equal(json.detectedFormat, '.json');
  assert.equal(json.suggestedTitle, 'Structured Anthology');
  assert.equal(json.suggestedAuthor, 'J. Borges');
  assert.ok(json.text.includes('hexagonal galleries'));

  const tex = await parseDocumentBuffer(
    'thesis.tex',
    enc('\\documentclass{article}\n\\title{Optics}\n\\author{Isaac Newton}\n\\begin{document}\n% hidden comment\n\\section{Refraction}\nLight bends through \\textbf{glass} prisms.\n\\end{document}')
  );
  assert.equal(tex.detectedFormat, '.tex');
  assert.equal(tex.suggestedTitle, 'Optics');
  assert.equal(tex.suggestedAuthor, 'Isaac Newton');
  assert.ok(tex.text.includes('# Refraction'));
  assert.ok(tex.text.includes('Light bends through glass prisms.'));
  assert.ok(!tex.text.includes('hidden comment'));

  const rst = await parseDocumentBuffer('notes.rst', enc('Section Title\n=============\nPlain reStructuredText content.'));
  assert.equal(rst.detectedFormat, '.rst');
  assert.ok(rst.text.includes('Plain reStructuredText content.'));
});

test('parses .rtf and .doc (binary OLE2 UTF-16LE + RTF-wrapped .doc)', async () => {
  const rtf = await parseDocumentBuffer(
    'letter.rtf',
    enc('{\\rtf1\\ansi{\\fonttbl{\\f0 Times;}}Hello\\emdash World\\par Second paragraph.\\u8230?}')
  );
  assert.equal(rtf.detectedFormat, '.rtf');
  assert.ok(rtf.text.includes('Hello—World'));
  assert.ok(rtf.text.includes('Second paragraph.…'));

  // Simulate binary OLE2 .doc buffer containing UTF-16LE text
  const header = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
  const phrase = 'Ancient manuscript stored in legacy binary Word format.';
  const utf16 = new Uint8Array(phrase.length * 2);
  for (let i = 0; i < phrase.length; i += 1) {
    utf16[i * 2] = phrase.charCodeAt(i);
    utf16[i * 2 + 1] = 0;
  }
  const combined = new Uint8Array(header.length + utf16.length);
  combined.set(header, 0);
  combined.set(utf16, header.length);

  const doc = await parseDocumentBuffer('legacy.doc', combined);
  assert.equal(doc.detectedFormat, '.doc');
  assert.ok(doc.text.includes('Ancient manuscript stored in legacy binary Word format.'));
});

test('parses ZIP-based .docx, .odt, .epub, and .pages archives', async () => {
  // .docx
  const docxZip = new JSZip();
  docxZip.file(
    'docProps/core.xml',
    '<cp:coreProperties xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Northern Letters</dc:title><dc:creator>Mary Shelley</dc:creator></cp:coreProperties>'
  );
  docxZip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Letter I</w:t></w:r></w:p><w:p><w:r><w:t>I am already far north of London.</w:t></w:r></w:p></w:body></w:document>'
  );
  const docxParsed = await parseDocumentBuffer('letters.docx', await docxZip.generateAsync({ type: 'uint8array' }));
  assert.equal(docxParsed.detectedFormat, '.docx');
  assert.equal(docxParsed.suggestedTitle, 'Northern Letters');
  assert.equal(docxParsed.suggestedAuthor, 'Mary Shelley');
  assert.ok(docxParsed.text.includes('# Letter I'));
  assert.ok(docxParsed.text.includes('far north of London'));

  // .odt
  const odtZip = new JSZip();
  odtZip.file(
    'meta.xml',
    '<office:document-meta><office:meta><dc:title>Open Treatise</dc:title><dc:creator>Clara Lin</dc:creator></office:meta></office:document-meta>'
  );
  odtZip.file(
    'content.xml',
    '<office:document-content><office:body><office:text><text:h>Prologue</text:h><text:p>Crafted in OpenDocument text.</text:p></office:text></office:body></office:document-content>'
  );
  const odtParsed = await parseDocumentBuffer('treatise.odt', await odtZip.generateAsync({ type: 'uint8array' }));
  assert.equal(odtParsed.detectedFormat, '.odt');
  assert.equal(odtParsed.suggestedTitle, 'Open Treatise');
  assert.equal(odtParsed.suggestedAuthor, 'Clara Lin');
  assert.ok(odtParsed.text.includes('# Prologue'));
  assert.ok(odtParsed.text.includes('Crafted in OpenDocument text.'));

  // .epub
  const epubZip = new JSZip();
  epubZip.file(
    'META-INF/container.xml',
    '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'
  );
  epubZip.file(
    'OEBPS/content.opf',
    '<package><metadata><dc:title>Starlight Folio</dc:title><dc:creator>Jules Verne</dc:creator></metadata><manifest><item id="ch1" href="ch1.xhtml"/><item id="ch2" href="ch2.xhtml"/></manifest><spine><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>'
  );
  epubZip.file('OEBPS/ch1.xhtml', '<html><body><h1>Chapter 1</h1><p>Ascending beyond the atmosphere.</p></body></html>');
  epubZip.file('OEBPS/ch2.xhtml', '<html><body><h1>Chapter 2</h1><p>Silent lunar craters below.</p></body></html>');
  const epubParsed = await parseDocumentBuffer('starlight.epub', await epubZip.generateAsync({ type: 'uint8array' }));
  assert.equal(epubParsed.detectedFormat, '.epub');
  assert.equal(epubParsed.suggestedTitle, 'Starlight Folio');
  assert.equal(epubParsed.suggestedAuthor, 'Jules Verne');
  assert.ok(epubParsed.text.indexOf('Ascending beyond') < epubParsed.text.indexOf('Silent lunar'));

  // .pages (package with index.xml)
  const pagesZip = new JSZip();
  pagesZip.file('index.xml', '<?xml version="1.0"?><sl:document><p>Composed cleanly in Apple Pages archive.</p></sl:document>');
  const pagesParsed = await parseDocumentBuffer('memoir.pages', await pagesZip.generateAsync({ type: 'uint8array' }));
  assert.equal(pagesParsed.detectedFormat, '.pages');
  assert.ok(pagesParsed.text.includes('Composed cleanly in Apple Pages archive.'));
});

test('parses .pdf binary stream via pdfjs-dist', async () => {
  const pdfBytes = buildMinimalPdf('Hello from PDF library codex!');
  const parsed = await parseDocumentBuffer('codex.pdf', pdfBytes);
  assert.equal(parsed.detectedFormat, '.pdf');
  assert.ok(parsed.text.includes('Hello from PDF library codex!'));
});

test('decodes BOM-marked UTF-16 documents and preserves multilingual text', async () => {
  const original = 'বাংলা 日本語 العربية';
  const bytes = Uint8Array.from([0xff, 0xfe, ...Buffer.from(original, 'utf16le')]);
  assert.equal((await parseDocumentBuffer('notes.txt', bytes)).text, original);
});
