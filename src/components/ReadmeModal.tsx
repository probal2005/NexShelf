import React, { useEffect, useState } from 'react';
import { exportLibraryBackup, importLibraryBackup } from '../services/storageService';
import { BookOpen, Database, Globe, Keyboard, Volume2, X } from 'lucide-react';

interface ReadmeModalProps {
  onLibraryRestored: () => Promise<void>;
  onClose: () => void;
  onOpenShortcuts: () => void;
}

export const ReadmeModal: React.FC<ReadmeModalProps> = ({
  onClose,
  onOpenShortcuts,
  onLibraryRestored,
}) => {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="readme-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
    >
      <div className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#0E1422] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-medium tracking-widest text-amber-400 uppercase">
              Architecture & Field Guide
            </p>
            <h2 id="readme-modal-title" className="font-display mt-1 text-xl font-semibold text-slate-100">
              Inside NexShelf
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-slate-300">
          <section className="rounded-xl border border-white/10 p-4">
            <h3 className="font-semibold text-white">Library backup</h3>
            <p className="my-2">Save your personal books, reading progress, notes, and bookmarks to a file. Restore merges the backup with this library.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={busy} className="rounded border px-3 py-1" onClick={async () => {
                setBusy(true);
                try {
                  const url = URL.createObjectURL(new Blob([await exportLibraryBackup()], { type: 'application/json' }));
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = 'nexshelf-backup.json';
                  link.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                  setStatus('Backup downloaded.');
                } catch {
                  setStatus('Could not create a backup.');
                } finally {
                  setBusy(false);
                }
              }}>Download backup</button>
              <label className="rounded border px-3 py-1 focus-within:outline">
                Restore backup
                <input className="sr-only" type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) return;
                  setBusy(true);
                  try {
                    await importLibraryBackup(file);
                    await onLibraryRestored();
                    setStatus('Library backup restored.');
                  } catch (error) {
                    setStatus(error instanceof Error ? error.message : 'Could not restore the backup.');
                  } finally {
                    setBusy(false);
                  }
                }} />
              </label>
            </div>
            {status && <p role="status" className="mt-2">{status}</p>}
          </section>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-4">
              <div className="flex items-center gap-2 text-amber-400">
                <Globe className="h-4 w-4" aria-hidden="true" />
                <h3 className="font-semibold text-slate-100">Live Public Archives</h3>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Catalog shelves hydrate in parallel from Project Gutenberg (Gutendex), Open Library, Internet Archive full-text streams, and Google Books discovery &amp; previews, paired with built-in offline editions.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-4">
              <div className="flex items-center gap-2 text-emerald-400">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <h3 className="font-semibold text-slate-100">2-Page FlipBook Engine</h3>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Raw manuscripts are cleaned, split into chapters, and balanced into two-page spreads (or single-page mobile view) with consistent page numbers across screen sizes and font settings.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-4">
              <div className="flex items-center gap-2 text-amber-400">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <h3 className="font-semibold text-slate-100">Procedural Web Audio &amp; Speech</h3>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Every page flip synthesizes crisp paper-fiber rustle using Web Audio API filters, while Web Speech read-aloud supports voice selection, speed control, and auto-turning spreads.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-4">
              <div className="flex items-center gap-2 text-emerald-400">
                <Database className="h-4 w-4" aria-hidden="true" />
                <h3 className="font-semibold text-slate-100">Offline Persistence</h3>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Personal uploads (.txt, .md, .csv, .docx, .doc, .odt, .rtf, .pages, .pdf, .epub, .html, .htm, .xml, .json, .tex &amp; others), custom shelf names, drag-and-drop book organization, reading progress, goals, and silk bookmarks persist locally in IndexedDB.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-950/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-100">
                <Keyboard className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h3 className="font-semibold">Reader Controls &amp; Shortcuts</h3>
              </div>
              <button
                type="button"
                onClick={onOpenShortcuts}
                data-testid="open-shortcuts-overlay"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                Interactive Shortcuts Guide
              </button>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-300">
              <li>
                <span className="font-semibold text-slate-100">H / L or Arrow Keys:</span> Flip backward or forward through book spreads.
              </li>
              <li>
                <span className="font-semibold text-slate-100">Space or /:</span> Focus the library catalog search bar from anywhere on the shelves.
              </li>
              <li>
                <span className="font-semibold text-slate-100">Escape:</span> Close open drawers, modals, or return to the walnut shelf.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2.5 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            Keyboard Shortcuts
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
          >
            Return to Library
          </button>
        </div>
      </div>
    </div>
  );
};
