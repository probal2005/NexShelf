import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Book, ShelfCategory } from '../types/library';
import { ART_PERSONAL } from '../data/seedBooks';
import {
  parseDocumentBuffer,
  PRIMARY_BOOK_FORMATS,
  setPdfWorkerSrc,
  UPLOAD_FILE_ACCEPT,
} from '../utils/documentParser';

setPdfWorkerSrc(pdfWorkerUrl);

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
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState<ShelfCategory>('personal');
  const [content, setContent] = useState('');
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [parsedMeta, setParsedMeta] = useState<{
    filename: string;
    format: string;
    words: number;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const processSelectedFile = async (file: File) => {
    setErrorMsg(null);
    setParsedMeta(null);
    setIsParsing(true);

    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseDocumentBuffer(file.name, buffer);

      if (!parsed.text || parsed.text.trim().length < 20) {
        setErrorMsg(
          `Could not extract readable text from ${file.name}. Ensure the file contains selectable text rather than scanned images alone.`
        );
        return;
      }

      if (!title.trim()) {
        setTitle(
          parsed.suggestedTitle?.trim() ||
            file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
        );
      }
      if (!author.trim()) {
        setAuthor(parsed.suggestedAuthor?.trim() || 'Personal Archive');
      }

      setContent(parsed.text);
      const wordCount = parsed.text.trim().split(/\s+/).length;
      setParsedMeta({
        filename: file.name,
        format: parsed.detectedFormat,
        words: wordCount,
      });
    } catch {
      setErrorMsg(
        `Unable to parse ${file.name}. Supported formats include .txt, .md, .csv, .docx, .doc, .odt, .rtf, .pages, .pdf, .epub, .html, .htm, .xml, .json, .tex, and other text formats.`
      );
    } finally {
      setIsParsing(false);
    }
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
    setErrorMsg(null);
    setParsedMeta(null);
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
    if (!title.trim()) {
      setErrorMsg('Please enter a book title before shelving.');
      return;
    }
    if (content.trim().length < 20) {
      setErrorMsg('Please upload a supported document or enter at least 20 characters of manuscript content.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    const palette = SPINE_COLORS[selectedColorIdx];
    const wordCount = content.trim().split(/\s+/).length;
    const estimatedPages = Math.max(90, Math.min(520, Math.round(wordCount / 220) + 90));

    const newBook: Book = {
      id: `personal-${Date.now()}`,
      title: title.trim(),
      author: author.trim() || 'Personal Author',
      category,
      source: 'Personal Shelf',
      year: String(new Date().getFullYear()),
      pageCountEstimate: estimatedPages,
      summary: `${content.trim().slice(0, 120).replace(/\s+/g, ' ')}...`,
      fallbackArt: ART_PERSONAL,
      spineColor: palette.bg,
      spineAccent: palette.accent,
      content: content.trim(),
      isFullTextLoaded: true,
      isPersonal: true,
      addedAt: Date.now(),
    };

    await onAddBook(newBook);
    setIsSaving(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0E1422] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-6 pt-5 pb-4">
          <div>
            <h2 id="upload-modal-title" className="font-display text-xl font-semibold text-slate-100">
              Add Book to Personal Shelf
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Imported manuscripts, ebooks, and documents are parsed locally and saved in IndexedDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
                      {isParsing ? 'Extracting manuscript text...' : 'Choose or drop a book / document'}
                    </span>
                    <span className="block text-xs text-slate-400">
                      Parsed privately in your browser — no external upload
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
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 whitespace-nowrap hover:bg-white/10"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Insert Sample Essay
                </button>
              </div>

              <p
                data-testid="supported-formats-list"
                className="mt-3 border-t border-white/10 pt-2.5 font-mono text-[11px] leading-relaxed text-slate-400"
              >
                <span className="font-sans font-medium text-slate-300">Supported: </span>
                {PRIMARY_BOOK_FORMATS.join(', ')}, and other text/markup files (.tsv, .mdx, .rst, .org, .fb2, .xhtml, .yaml, .log)
              </p>

              {parsedMeta && (
                <div
                  data-testid="parsed-file-status"
                  className="mt-2.5 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span className="truncate">
                    Loaded <strong>{parsedMeta.filename}</strong> ({parsedMeta.format}) ·{' '}
                    <span className="tabular-nums">{parsedMeta.words.toLocaleString()}</span> words
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="upload-book-title" className="block text-xs font-medium text-slate-300">
                  Book Title
                </label>
                <input
                  id="upload-book-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Walden Notes"
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="upload-book-author" className="block text-xs font-medium text-slate-300">
                  Author
                </label>
                <input
                  id="upload-book-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="e.g., Henry David Thoreau"
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="upload-book-shelf" className="block text-xs font-medium text-slate-300">
                  Target Shelf
                </label>
                <select
                  id="upload-book-shelf"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ShelfCategory)}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-amber-500/60 focus:outline-none"
                >
                  <option value="personal">My Personal Shelf</option>
                  <option value="classics">Classic Literature &amp; Fiction</option>
                  <option value="science">Science, Tech &amp; Computing</option>
                  <option value="philosophy">Philosophy, History &amp; Mythology</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300">Binding Color</span>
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

            <div>
              <label htmlFor="upload-book-content" className="block text-xs font-medium text-slate-300">
                Manuscript Text
              </label>
              <textarea
                id="upload-book-content"
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Upload any supported file above or paste text / Markdown chapters here..."
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
              />
            </div>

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
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || isParsing}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
            >
              {isSaving ? 'Shelving...' : 'Shelve Book'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
