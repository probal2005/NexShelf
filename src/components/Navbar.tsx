import React from 'react';
import { Folder } from 'lucide-react';
import type { ShelfCategory } from '../types/library';
import { NexShelfLogo } from './NexShelfLogo';

interface NavbarProps {
  activeSection: ShelfCategory | 'all';
  onSelectSection: (section: ShelfCategory | 'all') => void;
  onOpenCollections: () => void;
  collectionsCount?: number;
  collectionsOpen?: boolean;
  onOpenUpload: () => void;
  onOpenGuide: () => void;
  customShelfTitles?: Partial<Record<ShelfCategory, string>>;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onSelectSection,
  onOpenCollections,
  collectionsCount = 0,
  collectionsOpen = false,
  onOpenUpload,
  onOpenGuide,
  customShelfTitles = {},
}) => {
  const navItems: Array<{ id: ShelfCategory | 'all'; label: string }> = [
    { id: 'all', label: 'All Shelves' },
    { id: 'recently-read', label: customShelfTitles['recently-read']?.trim() || 'Recent' },
    { id: 'classics', label: customShelfTitles.classics?.trim() || 'Classics' },
    { id: 'science', label: customShelfTitles.science?.trim() || 'Science' },
    { id: 'philosophy', label: customShelfTitles.philosophy?.trim() || 'Philosophy' },
    { id: 'personal', label: customShelfTitles.personal?.trim() || 'Personal' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0F19]/85 backdrop-blur-xl">
      <div className="mx-auto flex library-container items-center justify-between gap-2 px-3 py-3 sm:gap-8 sm:px-6 sm:py-3.5 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('all')}
          className="flex shrink-0 items-center gap-2 text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 sm:gap-2.5"
        >
          <NexShelfLogo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
          <span className="font-display text-lg font-bold tracking-wide text-slate-100 whitespace-nowrap sm:text-xl">
            NexShelf
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav
          aria-label="Library shelves"
          className="hidden min-w-0 items-center gap-4 lg:flex xl:gap-6"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id && !collectionsOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative min-w-0 py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${
                  isActive
                    ? 'text-amber-400'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <span className="block truncate">{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-amber-400"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenCollections}
            data-testid="nav-collections-btn"
            aria-expanded={collectionsOpen}
            className={`relative inline-flex items-center gap-1.5 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${
              collectionsOpen
                ? 'text-amber-400'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Folder className="h-3.5 w-3.5 text-amber-400/90" aria-hidden="true" />
            <span>Collections</span>
            {collectionsCount > 0 && (
              <span className="rounded bg-white/10 px-1.5 py-0.2 text-[11px] tabular-nums text-amber-200">
                {collectionsCount}
              </span>
            )}
            {collectionsOpen && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-amber-400"
              />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="py-1 text-sm font-medium text-slate-300 whitespace-nowrap shrink-0 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
          >
            Guide
          </button>
        </nav>

        {/* Zone 3: Mobile Collections + Primary Action */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenCollections}
            data-testid="nav-collections-mobile-btn"
            aria-label="Open Collections"
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-amber-400/45 hover:text-amber-200 lg:hidden"
          >
            <Folder className="h-3 w-3 text-amber-400" aria-hidden="true" />
            <span>Collections</span>
            {collectionsCount > 0 && (
              <span className="tabular-nums text-amber-300">({collectionsCount})</span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 whitespace-nowrap shrink-0 shadow-sm transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:px-4 sm:py-2 sm:text-sm"
          >
            Upload Book
          </button>
        </div>
      </div>
    </header>
  );
};

