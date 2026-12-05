import { useLocale } from '../utils/locale';
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, FileText, Loader2, Upload, X } from 'lucide-react';
import type { Book, ShelfCategory } from '../types/library';
import { ART_PERSONAL } from '../data/seedBooks';
import { MAX_PDF_PAGES, openPdf } from '../utils/pdfDocument';
import { bytesToBase64, MAX_DOCUMENT_BYTES } from '../utils/documentSource';
import type { ParsedBookDocument } from '../utils/documentParser';
import { SUPPORTED_UPLOAD_EXTENSIONS, UPLOAD_FILE_ACCEPT } from '../utils/documentFormats';

interface UploadModalProps {
  onAddBook: (book: Book) => Promise<void>;
  onClose: () => void;
}

const SPINE_COLORS = [
  { label: 'Burgundy', bg: '#4C1D24', accent: '#FBBF24' },
  { label: 'Emerald', bg: '#163A32', accent: '#FDE68A' },
  { label: 'Navy', bg: '#1B2A4A', accent: '#E2E8F0' },
  { label: 'Walnut', bg: '#3E2723', accent: '#FCD34D' },
  { label: 'Plum', bg: '#2F2544', accent: '#F59E0B' },
];

export const UploadModal: React.FC<UploadModalProps> = ({ onAddBook, onClose }) => {
  const { t, language } = useLocale();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState<ShelfCategory>('personal');
  const [content, setContent] = useState('');
  const [originalDocument, setOriginalDocument] = useState<Book['originalDocument']>();
  const [originalPdf, setOriginalPdf] = useState<Book['originalPdf']>();
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [parsedMeta, setParsedMeta] = useState<{
    filename: string;
    format: string;
    preview: 'pdf' | 'html' | 'epub' | 'source' | 'extract' | 'unavailable';
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const parserRef = useRef<Worker | null>(null);
  const editedMetadata = useRef({ title: false, author: false });
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      cancelRef.current?.();
      parserRef.current?.terminate();
      parserRef.current = null;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const handleDialogKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'
    ) ?? [])].filter(item => item.getClientRects().length > 0);
    const first = items[0];
    const last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const processSelectedFile = async (file: File) => {
    if (isParsing || isSaving || parserRef.current) return;
    setErrorMsg(null);
    if (file.size > MAX_DOCUMENT_BYTES) {
      setErrorMsg(t("Documents must be 20 MB or smaller."));
      return;
    }
    const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? '';
    if (!file.size || (!SUPPORTED_UPLOAD_EXTENSIONS.some(format => format === extension) &&
      !file.type.startsWith('text/') && !['application/pdf', 'application/epub+zip'].includes(file.type))) {
      setErrorMsg(t('Choose a supported, non-empty document.'));
      return;
    }
    setIsParsing(true);
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      try {
        const task = await openPdf(new Uint8Array(await file.arrayBuffer()));
        try {
          const pdf = await task.promise;
          if (pdf.numPages > MAX_PDF_PAGES) throw new Error('PDFs must contain 800 pages or fewer.');
          const meta = await pdf.getMetadata().catch(() => null);
          const info = meta?.info as Record<string, unknown> | undefined;
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
          setOriginalPdf({ base64, pageCount: pdf.numPages });
          setOriginalDocument({ base64, format: '.pdf', name: file.name });
          setTitle(previous => editedMetadata.current.title && previous.trim() ? previous : typeof info?.Title === 'string' && info.Title.trim()
            ? info.Title.trim() : file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
          setAuthor(previous => editedMetadata.current.author && previous.trim() ? previous : typeof info?.Author === 'string' ? info.Author : '');
          setContent('');
          setParsedMeta({ filename: file.name, format: '.pdf', preview: 'pdf' });
        } finally {
          await task.destroy();
        }
      } catch (error) {
        setErrorMsg(error instanceof Error && error.name === 'PasswordException'
          ? 'Unlock the PDF before importing it.'
          : error instanceof Error ? error.message : 'Could not open this PDF.');
      } finally {
        setIsParsing(false);
      }
      return;
    }

    if (extension === '.epub' || file.type === 'application/epub+zip') {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { openOriginalEpub } = await import('../utils/originalEpub');
        const epub = await openOriginalEpub(bytes);
        setOriginalDocument({ base64: bytesToBase64(bytes), format: '.epub', name: file.name, pageCount: epub.fixedPageCount });
        setOriginalPdf(undefined);
        setTitle(previous => editedMetadata.current.title && previous.trim() ? previous : epub.title || file.name.replace(/\.epub$/i, '').replace(/[_-]+/g, ' '));
        setAuthor(previous => editedMetadata.current.author && previous.trim() ? previous : epub.author || '');
        setContent('');
        setParsedMeta({ filename: file.name, format: '.epub', preview: 'epub' });
      } catch (error) {
        setErrorMsg(error instanceof Error ? error.message : 'Could not open this EPUB.');
      } finally {
        setIsParsing(false);
      }
      return;
    }

    let worker: Worker | undefined;
    try {
      const parser = new Worker(new URL('../utils/documentParser.worker.ts', import.meta.url), { type: 'module' });
      worker = parser;
      parserRef.current = parser;
      const buffer = await file.arrayBuffer();
      if (parserRef.current !== parser) return;
      const base64 = bytesToBase64(new Uint8Array(buffer));
      const parsed = await new Promise<ParsedBookDocument>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('Import timed out.')), 30_000);
        parser.onmessage = ({ data }) => {
          if (!data?.error && !data?.result) return;
          window.clearTimeout(timer);
          if (data.error) reject(new Error(data.error));
          else resolve(data.result);
        };
        parser.onerror = event => {
          window.clearTimeout(timer);
          reject(new Error(event.message || 'Unable to parse this document.'));
        };
        cancelRef.current = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Import cancelled.', 'AbortError'));
        };
        parser.postMessage({ name: file.name, buffer }, [buffer]);
      }).catch(error => {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        return { text: '', detectedFormat: extension || '.txt' } as ParsedBookDocument;
      });
      const original = { name: file.name, format: parsed.detectedFormat, base64 };
      const extracted = parsed.text.slice(0, 4_000_000);
      let embeddedPdf: Book['originalPdf'];
      if (parsed.detectedFormat === '.pages') {
        try {
          const { openDocumentArchive } = await import('../utils/documentParser');
          const { originalBytes } = await import('../utils/documentSource');
          const archive = await openDocumentArchive(originalBytes(base64));
          const preview = await (archive.file('QuickLook/Preview.pdf') ?? archive.file('Preview.pdf'))?.read();
          if (preview && preview.length <= MAX_DOCUMENT_BYTES) {
            const previewBase64 = bytesToBase64(preview);
            const task = await openPdf(preview);
            try {
              const { numPages } = await task.promise;
              if (numPages <= MAX_PDF_PAGES) embeddedPdf = { base64: previewBase64, pageCount: numPages };
            } finally { await task.destroy(); }
          }
        } catch { /* Pages can be saved without an embedded PDF preview. */ }
      }

      let preview: NonNullable<typeof parsedMeta>['preview'] = 'pdf';
      if (!embeddedPdf) {
        const { prepareDocumentLayout } = await import('../utils/documentLayout');
        const layout = await prepareDocumentLayout(original, extracted);
        preview = layout.pages.some(page => page.trim()) ? layout.kind : 'unavailable';
      }
      if (parserRef.current !== parser) return;
      setOriginalDocument(original);
      setOriginalPdf(embeddedPdf);

      if (!editedMetadata.current.title || !title.trim()) {
        setTitle(
          parsed.suggestedTitle?.trim() ||
            file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
        );
      }
      if (!editedMetadata.current.author || !author.trim()) {
        setAuthor(parsed.suggestedAuthor?.trim() || 'Personal Archive');
      }

      setContent(extracted);
      setParsedMeta({
        filename: file.name,
        format: parsed.detectedFormat,
        preview,
      });
    } catch (error) {
      if (parserRef.current === worker) setErrorMsg(error instanceof Error ? error.message : 'Unable to import this document.');
    } finally {
      worker?.terminate();
      if (!worker || parserRef.current === worker) {
        parserRef.current = null;
        cancelRef.current = null;
        setIsParsing(false);
      }
    }
  };

  const previewLabels = {
    pdf: 'Original pages',
    epub: 'Original EPUB layout',
    html: 'Formatted preview available',
    source: 'Source view available',
    extract: 'Extracted text only',
    unavailable: 'No in-browser preview is available for this file.',
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
    e.target.value = '';
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleLoadSample = () => {
    setOriginalPdf(undefined);
    setOriginalDocument(undefined);
    setErrorMsg(null);
    setParsedMeta(null);
    editedMetadata.current = { title: false, author: false };
    setTitle('Field Notes on Tactile Typography');
    setAuthor('Elena Vance');
    setContent(
      [
        'CHAPTER I: THE WEIGHT OF PAPER',
        'Before digital screens flattened prose into endless scrolling ribbons, the codex structured human memory through spatial landmarks. Readers remembered not only what an argument said, but whether it sat near the upper-left corner of a verso leaf.',
        'When we restore tactile boundaries—two facing pages, crisp margins, and deliberate typographic pacing—reading slows down just enough for reflection to take root.',
        'CHAPTER II: ARCHIVAL LIGHT',
        'Smoked walnut shelves and warm reading lamps do more than decorate a study; they signal quiet focus. Every volume standing upright invites deliberate selection rather than algorithmic distraction.',
      ].join('\n\n')
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isParsing || isSaving) return;
    if (!title.trim()) {
      setErrorMsg(t("Please enter a book title before shelving."));
      return;
    }
    if (content.length > 4_000_000) {
      setErrorMsg('Manuscripts must contain 4 million characters or fewer.');
      return;
    }
    if (!originalDocument && content.trim().length < 20) {
      setErrorMsg(t("Please upload a supported document or enter at least 20 characters of manuscript content."));
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    const palette = SPINE_COLORS[selectedColorIdx];
    const wordCount = content.trim().split(/\s+/).length;
    const estimatedPages = Math.max(90, Math.min(520, Math.round(wordCount / 220) + 90));

    const newBook: Book = {
      id: `personal-${crypto.randomUUID()}`,
      title: title.trim(),
      author: author.trim() || 'Personal Author',
      category,
      source: 'Personal Shelf',
      year: String(new Date().getFullYear()),
      pageCountEstimate: originalPdf?.pageCount ?? originalDocument?.pageCount ?? estimatedPages,
      summary: originalPdf ? `${originalDocument?.format === '.pages' ? 'Pages' : 'Original PDF'} · ${originalPdf.pageCount} pages` : content.trim().slice(0, 120).replace(/\s+/g, ' ') || originalDocument?.name || '',
      fallbackArt: ART_PERSONAL,
      spineColor: palette.bg,
      spineAccent: palette.accent,
      content: content.trim(),
      ...(originalPdf ? { originalPdf } : {}),
      ...(originalDocument && originalDocument.format !== '.pdf' ? { originalDocument } : {}),
      isFullTextLoaded: true,
      isPersonal: true,
      addedAt: Date.now(),
    };

    try {
      await onAddBook(newBook);
      onClose();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not save this book.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      onKeyDown={handleDialogKey}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0E1422] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-6 pt-5 pb-4">
          <div>
            <h2 id="upload-modal-title" className="font-display text-xl font-semibold text-slate-100">
              {t("Add Book to Personal Shelf")}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {t("Imported manuscripts, ebooks, and documents are parsed locally and saved in IndexedDB.")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close upload dialog")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
            {/* File Dropzone + Sample Helper */}
            <div
              data-testid="upload-file-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
              }}
              onDrop={handleDropFile}
              className={`rounded-xl border border-dashed p-4 transition-colors ${
                isDraggingFile
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-amber-500/35 bg-slate-950/50'
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-200">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                    {isParsing ? (
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <span>
                    <span className="block font-medium text-amber-300">
                      {isParsing ? t("Opening document…") : t("Choose or drop a book / document")}
                    </span>
                    <span className="block text-xs text-slate-400">
                      {t("Parsed privately in your browser — no external upload")}
                    </span>
                  </span>
                  <input
                    data-testid="upload-file-input"
                    type="file"
                    accept={UPLOAD_FILE_ACCEPT}
                    onChange={handleFilePick}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={isParsing}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 whitespace-nowrap hover:bg-white/10"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("Insert Sample Essay")}
                </button>
              </div>

              <p
                data-testid="supported-formats-list"
                className="mt-3 border-t border-white/10 pt-2.5 font-mono text-[11px] leading-relaxed text-slate-400"
              >
                <span className="font-sans font-medium text-slate-300">{t("Supported:")} </span>
                {SUPPORTED_UPLOAD_EXTENSIONS.join(', ')}
              </p>

              {parsedMeta && (
                <div
                  data-testid="parsed-file-status"
                  role="status"
                  className={`mt-2.5 flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                    parsedMeta.preview === 'unavailable' || parsedMeta.preview === 'extract'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  {parsedMeta.preview === 'unavailable' || parsedMeta.preview === 'extract'
                    ? <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                    : <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />}
                  <span className="min-w-0 break-words">
                    <strong>{parsedMeta.filename}</strong> ({parsedMeta.format}) · {t(previewLabels[parsedMeta.preview])}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="upload-book-title" className="block text-xs font-medium text-slate-300">
                  {t("Book Title")}
                </label>
                <input
                  id="upload-book-title"
                  type="text"
                  value={title}
                  onChange={e => { editedMetadata.current.title = true; setTitle(e.target.value); }}
                  placeholder={t("e.g., Walden Notes")}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="upload-book-author" className="block text-xs font-medium text-slate-300">
                  {t("Author")}
                </label>
                <input
                  id="upload-book-author"
                  type="text"
                  value={author}
                  onChange={e => { editedMetadata.current.author = true; setAuthor(e.target.value); }}
                  placeholder={t("e.g., Henry David Thoreau")}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="upload-book-shelf" className="block text-xs font-medium text-slate-300">
                  {t("Target Shelf")}
                </label>
                <select
                  id="upload-book-shelf"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ShelfCategory)}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-amber-500/60 focus:outline-none"
                >
                  <option value="personal">{t("My Personal Shelf")}</option>
                  <option value="classics">{t("Classic Literature & Fiction")}</option>
                  <option value="science">{t("Science, Tech & Computing")}</option>
                  <option value="philosophy">{t("Philosophy, History & Mythology")}</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300">{t("Binding Color")}</span>
                <div className="mt-2 flex items-center gap-2.5">
                  {SPINE_COLORS.map((c, idx) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => setSelectedColorIdx(idx)}
                      aria-label={`Select ${c.label} binding`}
                      style={{ backgroundColor: c.bg }}
                      className={`h-7 w-7 rounded-md border transition-transform ${
                        selectedColorIdx === idx
                          ? 'scale-110 border-amber-400 ring-2 ring-amber-400/40'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {originalPdf ? (
              <p className="text-sm text-emerald-200">{t(originalDocument?.format === '.pages' ? 'Embedded PDF preview' : 'Original PDF layout preserved')} · {originalPdf.pageCount.toLocaleString(language)} {t('pages')}</p>
            ) : originalDocument ? (
              <p className="text-sm text-emerald-200">{t('Original file will be kept.')}</p>
            ) : <div>
              <label htmlFor="upload-book-content" className="block text-xs font-medium text-slate-300">
                {t("Manuscript Text")}
              </label>
              <textarea
                id="upload-book-content"
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t("Upload any supported file above or paste text / Markdown chapters here...")}
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
              />
            </div>}

            {isParsing && parserRef.current && (
              <button type="button" className="underline" onClick={() => {
                cancelRef.current?.();
                parserRef.current?.terminate();
                parserRef.current = null;
                setIsParsing(false);
              }}>{t("Cancel import")}</button>
            )}
            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-rose-400">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-white/10 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5"
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSaving || isParsing}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
            >
              {isSaving ? t("Shelving...") : t("Shelve Book")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
