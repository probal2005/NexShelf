import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Keyboard,
  Search,
  Sparkles,
  X,
} from 'lucide-react';

interface KeyboardShortcutsOverlayProps {
  onClose: () => void;
}

type ShortcutScope = 'all' | 'library' | 'reader';

interface ShortcutItem {
  id: string;
  scope: 'library' | 'reader';
  keys: string[];
  matchKeys: string[];
  label: string;
  description: string;
  previewHint: string;
}

const SHORTCUT_ITEMS: ShortcutItem[] = [
  {
    id: 'search-space',
    scope: 'library',
    keys: ['Space'],
    matchKeys: [' ', 'Spacebar'],
    label: 'Quick Catalog Search',
    description:
      'Jump straight into the library search bar from anywhere on the walnut shelves.',
    previewHint: 'Focuses #library-search-input without scrolling the page.',
  },
  {
    id: 'search-slash',
    scope: 'library',
    keys: ['/'],
    matchKeys: ['/'],
    label: 'Slash Search Focus',
    description:
      'Alternative search focus shortcut while browsing shelves.',
    previewHint: 'Focuses the search input ready for title, author, or archive queries.',
  },
  {
    id: 'shortcuts-help',
    scope: 'library',
    keys: ['?'],
    matchKeys: ['?'],
    label: 'Open Shortcuts Guide',
    description:
      'Summon this interactive keycap reference overlay from the library hall.',
    previewHint: 'Opens the interactive Keyboard Shortcuts overlay.',
  },
  {
    id: 'page-prev',
    scope: 'reader',
    keys: ['H', '←'],
    matchKeys: ['h', 'H', 'ArrowLeft'],
    label: 'Previous Page / Spread',
    description:
      'Flip backward one two-page spread (or single page on mobile) inside the open volume.',
    previewHint: 'Triggers backward page-flip animation & paper rustle audio.',
  },
  {
    id: 'page-next',
    scope: 'reader',
    keys: ['L', '→'],
    matchKeys: ['l', 'L', 'ArrowRight'],
    label: 'Next Page / Spread',
    description:
      'Advance forward to the next spread using Vim-style L or Right Arrow navigation.',
    previewHint: 'Triggers forward page-flip animation & saves reading progress.',
  },
  {
    id: 'toggle-bookmark',
    scope: 'reader',
    keys: ['B'],
    matchKeys: ['b', 'B'],
    label: 'Bookmark Current Page',
    description:
      'Clip or remove a golden bookmark on the current spread inside the Table of Contents drawer.',
    previewHint: 'Toggles saved bookmark state for the visible spread.',
  },
  {
    id: 'exit-esc',
    scope: 'reader',
    keys: ['Esc'],
    matchKeys: ['Escape'],
    label: 'Close Drawer or Exit',
    description:
      'Close an open Preferences or Contents drawer first, or return cleanly to the library shelves.',
    previewHint: 'Exits the active overlay or returns from the FlipBook modal.',
  },
];

function normalizeKeyDisplay(key: string): string {
  if (key === ' ' || key === 'Spacebar') return 'Space';
  if (key === 'Escape') return 'Esc';
  if (key === 'ArrowLeft') return '←';
  if (key === 'ArrowRight') return '→';
  return key.length === 1 ? key.toUpperCase() : key;
}

export const KeyboardShortcutsOverlay: React.FC<KeyboardShortcutsOverlayProps> = ({
  onClose,
}) => {
  const [scope, setScope] = useState<ShortcutScope>('all');
  const [selectedId, setSelectedId] = useState<string>('page-next');
  const [pressedDisplayKey, setPressedDisplayKey] = useState<string | null>(null);
  const [demoSpread, setDemoSpread] = useState<number>(2);

  useEffect(() => {
    let releaseTimer: number | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      const matched = SHORTCUT_ITEMS.find((item) => item.matchKeys.includes(e.key));
      if (matched) {
        if (e.key === ' ') {
          e.preventDefault();
        }
        setSelectedId(matched.id);
        setPressedDisplayKey(normalizeKeyDisplay(e.key));
        if (matched.id === 'page-prev') {
          setDemoSpread((p) => Math.max(0, p - 2));
        } else if (matched.id === 'page-next') {
          setDemoSpread((p) => Math.min(24, p + 2));
        }
        if (releaseTimer) window.clearTimeout(releaseTimer);
        releaseTimer = window.setTimeout(() => setPressedDisplayKey(null), 550);
      } else {
        setPressedDisplayKey(normalizeKeyDisplay(e.key));
        if (releaseTimer) window.clearTimeout(releaseTimer);
        releaseTimer = window.setTimeout(() => setPressedDisplayKey(null), 400);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (releaseTimer) window.clearTimeout(releaseTimer);
    };
  }, [onClose]);

  const visibleItems = useMemo(() => {
    if (scope === 'all') return SHORTCUT_ITEMS;
    return SHORTCUT_ITEMS.filter((item) => item.scope === scope);
  }, [scope]);

  const activeShortcut =
    SHORTCUT_ITEMS.find((item) => item.id === selectedId) || SHORTCUT_ITEMS[0];

  const handleSelectItem = (item: ShortcutItem) => {
    setSelectedId(item.id);
    if (item.id === 'page-prev') {
      setDemoSpread((p) => Math.max(0, p - 2));
    } else if (item.id === 'page-next') {
      setDemoSpread((p) => Math.min(24, p + 2));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-overlay-title"
      data-testid="keyboard-shortcuts-overlay"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
    >
      <div className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/25 bg-[#0B101C] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-6 pt-5 pb-3.5">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium tracking-widest text-amber-400 uppercase">
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              Interactive Shortcut Map
            </p>
            <h2
              id="shortcuts-overlay-title"
              className="font-display mt-1 text-xl font-semibold text-slate-100"
            >
              Keyboard Navigation &amp; Reader Controls
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Press any key on your keyboard or click a shortcut card below to highlight and preview its behavior.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts overlay"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* Scope Filter & Live Key Press Preview */}
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-950/60 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Filter keyboard shortcuts by context"
              className="flex items-center gap-1 rounded-lg bg-slate-900/90 p-1 text-xs"
            >
              {(
                [
                  { id: 'all', label: 'All Shortcuts' },
                  { id: 'library', label: 'Library Hall' },
                  { id: 'reader', label: 'Book Reader' },
                ] as Array<{ id: ShortcutScope; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScope(tab.id)}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                    scope === tab.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Last key detected:</span>
              <kbd
                data-testid="detected-key-badge"
                className={`min-w-[3.5rem] rounded-md border px-2 py-1 text-center font-mono text-xs font-semibold transition-all ${
                  pressedDisplayKey
                    ? 'border-amber-400 bg-amber-500/25 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                    : 'border-white/15 bg-slate-900 text-slate-400'
                }`}
              >
                {pressedDisplayKey || 'Listening...'}
              </kbd>
            </div>
          </div>

          {/* Shortcut Keycap Cards */}
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const isSelected = activeShortcut.id === item.id;
              const isLivePressed =
                pressedDisplayKey !== null &&
                item.keys.some((k) => k.toUpperCase() === pressedDisplayKey.toUpperCase());

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  data-testid={`shortcut-card-${item.id}`}
                  data-active={isSelected ? 'true' : 'false'}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-left transition-all ${
                    isSelected || isLivePressed
                      ? 'border-amber-400/70 bg-amber-500/10 shadow-[0_0_20px_rgba(245,158,11,0.14)]'
                      : 'border-white/10 bg-slate-950/55 hover:border-white/25 hover:bg-slate-900/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {item.label}
                      </span>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                        {item.scope === 'library' ? 'Shelf' : 'Reader'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300/90">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {item.keys.map((keyLabel) => {
                      const keyLit =
                        pressedDisplayKey !== null &&
                        keyLabel.toUpperCase() === pressedDisplayKey.toUpperCase();
                      return (
                        <kbd
                          key={keyLabel}
                          className={`inline-flex min-w-[2rem] items-center justify-center rounded-md border px-2 py-1 font-mono text-xs font-semibold transition-transform ${
                            keyLit
                              ? 'translate-y-0.5 border-amber-300 bg-amber-400 text-slate-950'
                              : isSelected
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                : 'border-white/20 bg-slate-900 text-slate-200 shadow-[0_2px_0_rgba(255,255,255,0.1)]'
                          }`}
                        >
                          {keyLabel}
                        </kbd>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Visual Preview Stage */}
          <div
            data-testid="shortcut-preview-panel"
            className="mt-3.5 rounded-xl border border-white/10 bg-slate-950/75 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                {activeShortcut.scope === 'library' ? (
                  <Search className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Interactive Action Preview: {activeShortcut.label}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Compass className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>{activeShortcut.previewHint}</span>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#0F1627] px-4 py-2.5 text-xs">
              {activeShortcut.id === 'page-prev' || activeShortcut.id === 'page-next' ? (
                <div className="flex w-full items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono text-[11px] text-amber-200">
                      Spread {demoSpread}–{demoSpread + 1}
                    </span>
                    <span className="text-slate-300">
                      Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">H</kbd> or{' '}
                      <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">L</kbd> now to watch the spread counter step.
                    </span>
                  </div>
                  <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
                    <span className="h-7 w-6 rounded-l border border-amber-200/30 bg-[#F3E9D2]/90" />
                    <span className="h-7 w-6 rounded-r border border-amber-200/30 bg-[#EFE2C6]/90" />
                  </div>
                </div>
              ) : activeShortcut.id === 'search-space' || activeShortcut.id === 'search-slash' ? (
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="flex flex-1 items-center gap-2 rounded-md border border-amber-400/60 bg-slate-950/80 px-3 py-1.5 text-slate-200">
                    <Search className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Catalog search focused &amp; ready for input...</span>
                  </div>
                  <span className="text-slate-400">Triggers in Library Hall</span>
                </div>
              ) : (
                <div className="flex w-full items-center justify-between gap-3 text-slate-300">
                  <span>{activeShortcut.description}</span>
                  <span className="shrink-0 font-mono text-amber-300">
                    {activeShortcut.keys.join(' / ')}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-white/10 px-6 py-3.5">
          <p className="text-xs text-slate-400">
            Shortcuts automatically pause while typing inside search or rename inputs.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
