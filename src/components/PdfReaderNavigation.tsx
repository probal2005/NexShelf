import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageNote, ReadingCollection } from '../types/library';
import { useLocale } from '../utils/locale';

type OutlineEntry = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number];

interface Props {
  pdf?: PDFDocumentProxy;
  pageCount: number;
  bookmarks: number[];
  notes: PageNote[];
  collections: ReadingCollection[];
  bookId: string;
  onToggleCollection: (id: string, bookId: string) => void;
  onJump: (page: number, editNote?: boolean) => void;
}

function outlineRows(items: OutlineEntry[]) {
  const rows: { title: string; destination: NonNullable<OutlineEntry['dest']>; depth: number }[] = [];
  function walk(nodes: OutlineEntry[], depth: number) {
    if (depth > 20) return;
    for (const entry of nodes) {
      if (rows.length >= 1000) return;
      if (entry.dest) rows.push({ title: entry.title, destination: entry.dest, depth });
      if (entry.items?.length) walk(entry.items, depth + 1);
    }
  }
  walk(items, 0);
  return rows;
}

export function PdfReaderNavigation({ pdf, pageCount, bookmarks, notes, collections, bookId, onToggleCollection, onJump }: Props) {
  const { t, language } = useLocale();
  const number = new Intl.NumberFormat(language);
  const [rows, setRows] = useState<ReturnType<typeof outlineRows>>();
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!pdf) return;
    let active = true;
    void pdf.getOutline().then(outline => {
      if (active) setRows(outlineRows(outline ?? []));
    }, () => {
      if (active) setRows([]);
    });
    return () => { active = false; };
  }, [pdf]);
  const chapterClass = 'w-full rounded-md px-2 py-1.5 text-start text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400';
  const linkClass = 'inline-flex min-h-8 items-center rounded-md border border-white/15 px-2 text-xs hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400';

  async function openChapter(destination: NonNullable<OutlineEntry['dest']>) {
    if (!pdf || opening) return;
    setOpening(true);
    setError('');
    try {
      const target = typeof destination === 'string' ? await pdf.getDestination(destination) : destination;
      const ref = target?.[0];
      const page = typeof ref === 'number' ? ref : ref && typeof ref === 'object'
        ? await pdf.getPageIndex(ref)
        : -1;
      if (!Number.isInteger(page) || page < 0 || page >= pageCount) throw new Error('Invalid destination');
      onJump(page);
    } catch {
      setError(t('Could not open this chapter.'));
    } finally {
      setOpening(false);
    }
  }

  return (
    <aside id="pdf-reader-navigation" aria-label={t('Contents and saved pages')} tabIndex={0}
      className="max-h-[42dvh] shrink-0 overflow-auto border-b border-white/10 bg-[#131922] px-4 py-3">
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
        <section>
          <h3 className="mb-1 text-sm font-semibold text-amber-200">{t('Table of Contents')}</h3>
          {!rows ? <p role="status" className="text-xs text-slate-300">{t('Loading…')}</p>
            : rows.length === 0 ? <p className="text-xs text-slate-300">{t('This PDF has no table of contents.')}</p>
            : <ul>{rows.map((entry, index) => (
              <li key={index} style={{ paddingInlineStart: Math.min(4, entry.depth) * 12 }}>
                <button type="button" className={chapterClass} disabled={opening}
                  onClick={() => void openChapter(entry.destination)}>{entry.title || t('Chapter')}</button>
              </li>
            ))}</ul>}
          {error && <p role="alert" className="text-xs text-rose-200">{error}</p>}
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-amber-200">{t('Bookmarks')}</h3>
          {bookmarks.length ? (
            <div className="flex flex-wrap gap-1.5">
              {bookmarks.filter(page => page >= 0 && page < pageCount).map(page => (
                <button type="button" className={linkClass} key={page} onClick={() => onJump(page)}>
                  {t('Page')} {number.format(page + 1)}
                </button>
              ))}
            </div>
          ) : <p className="text-xs text-slate-300">{t('No bookmarked pages yet.')}</p>}
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold text-amber-200">{t('Saved page notes')}</h3>
          {notes.length ? <ul>{notes.filter(note => note.pageIndex >= 0 && note.pageIndex < pageCount).map(note => (
            <li key={note.pageIndex}>
              <button type="button" className={chapterClass} onClick={() => onJump(note.pageIndex, true)}>
                <span className="block text-xs text-amber-200">{t('Page')} {number.format(note.pageIndex + 1)}</span>
                <span dir="auto" className="block line-clamp-2 break-words">{note.text}</span>
              </button>
            </li>
          ))}</ul> : <p className="text-xs text-slate-300">{t('No saved page notes yet.')}</p>}
        </section>
      </div>
      {collections.length > 0 && (
        <label className="mx-auto mt-3 flex max-w-5xl flex-wrap items-center gap-2 text-sm text-slate-200">
          {t('Collections')}
          <select value="" aria-label={t('Add or remove from collection')}
            className="max-w-full rounded border border-white/15 bg-slate-950 p-2"
            onChange={event => onToggleCollection(event.target.value, bookId)}>
            <option value="" disabled>{t('Add or remove from collection')}</option>
            {collections.map(collection => <option value={collection.id} key={collection.id}>
              {collection.bookIds.includes(bookId) ? '−' : '+'} {collection.name}
            </option>)}
          </select>
        </label>
      )}
    </aside>
  );
}
