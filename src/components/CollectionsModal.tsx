import { useLocale } from '../utils/locale';
import { useModalFocus } from '../utils/useModalFocus';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  Edit2,
  Folder,
  FolderPlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Book,
  BookmarkedBookItem,
  ReadingCollection,
} from '../types/library';

interface CollectionsModalProps {
  collections: ReadingCollection[];
  bookmarkedItems: BookmarkedBookItem[];
  onCreateCollection: (name: string) => void;
  onRenameCollection: (collectionId: string, nextName: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onToggleBookInCollection: (collectionId: string, bookId: string) => void;
  onOpenBookAtPage: (book: Book, pageIndex?: number) => void;
  onClose: () => void;
}

export const CollectionsModal: React.FC<CollectionsModalProps> = ({
  collections,
  bookmarkedItems,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onToggleBookInCollection,
  onOpenBookAtPage,
  onClose,
}) => {
  const { t } = useLocale();
  const modalRef = useModalFocus();
  const [selectedView, setSelectedView] = useState<'all' | string>('all');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const createInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingId, onClose]);

  useEffect(() => {
    if (editingId) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (
      selectedView !== 'all' &&
      !collections.some((col) => col.id === selectedView)
    ) {
      setSelectedView('all');
    }
  }, [collections, selectedView]);

  const bookmarkedById = useMemo(() => {
    const map = new Map<string, BookmarkedBookItem>();
    for (const item of bookmarkedItems) {
      map.set(item.book.id, item);
    }
    return map;
  }, [bookmarkedItems]);

  const activeCollection = useMemo(
    () =>
      selectedView === 'all'
        ? null
        : collections.find((col) => col.id === selectedView) || null,
    [collections, selectedView]
  );

  const visibleItems = useMemo(() => {
    if (!activeCollection) return bookmarkedItems;
    const items: BookmarkedBookItem[] = [];
    for (const bookId of activeCollection.bookIds) {
      const found = bookmarkedById.get(bookId);
      if (found) items.push(found);
    }
    return items;
  }, [activeCollection, bookmarkedById, bookmarkedItems]);

  const availableToAdd = useMemo(() => {
    if (!activeCollection) return [];
    const inFolder = new Set(activeCollection.bookIds);
    return bookmarkedItems.filter((item) => !inFolder.has(item.book.id));
  }, [activeCollection, bookmarkedItems]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateCollection(trimmed);
    setNewName('');
  };

  const handleCommitRename = (collectionId: string) => {
    const trimmed = editingDraft.trim();
    if (trimmed) {
      onRenameCollection(collectionId, trimmed);
    }
    setEditingId(null);
  };

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="collections-modal-title"
      data-testid="collections-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-6"
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0B0F19] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0D1322] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/15 text-amber-300">
              <Folder className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="collections-modal-title"
                className="font-display text-lg font-semibold tracking-wide text-slate-50"
              >
                {t("Reading Collections")}
              </h2>
              <p className="text-xs text-slate-400">
                {t("Group bookmarked volumes into custom reading lists and study folders.")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="close-collections-modal"
            aria-label={t("Close Collections")}
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-Pane Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          {/* Left Pane: Folders & Create Form */}
          <aside
            aria-label={t("Collection folders")}
            className="flex w-full shrink-0 flex-col border-b border-white/10 bg-[#090D16] p-4 md:w-72 md:overflow-y-auto md:border-r md:border-b-0"
          >
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {t("Folders & Lists")}
            </p>

            <div className="space-y-1.5 overflow-y-auto pr-0.5 md:max-h-[340px]">
              <button
                type="button"
                onClick={() => setSelectedView('all')}
                data-testid="collection-nav-all"
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  selectedView === 'all'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-white/5 bg-white/[0.02] text-slate-300 hover:border-white/15 hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Bookmark className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                  <span className="truncate">{t("All Bookmarked")}</span>
                </span>
                <span className="ml-2 shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-200">
                  {bookmarkedItems.length}
                </span>
              </button>

              {collections.map((col) => {
                const isSelected = selectedView === col.id;
                const activeCount = col.bookIds.filter((id) =>
                  bookmarkedById.has(id)
                ).length;

                if (editingId === col.id) {
                  return (
                    <form
                      key={col.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleCommitRename(col.id);
                      }}
                      className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-slate-900/90 p-1.5"
                    >
                      <label htmlFor={`rename-col-${col.id}`} className="sr-only">
                        Rename {col.name}
                      </label>
                      <input
                        id={`rename-col-${col.id}`}
                        ref={editInputRef}
                        type="text"
                        maxLength={48}
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        data-testid={`rename-collection-input-${col.id}`}
                        className="min-w-0 flex-1 rounded bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                      />
                      <button
                        type="submit"
                        data-testid={`save-collection-name-${col.id}`}
                        aria-label={`Save name for ${col.name}`}
                        className="rounded p-1 text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label={t("Cancel renaming folder")}
                        className="rounded p-1 text-slate-400 hover:bg-white/10"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </form>
                  );
                }

                return (
                  <div
                    key={col.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                        : 'border-white/5 bg-white/[0.02] text-slate-300 hover:border-white/15 hover:bg-white/5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedView(col.id)}
                      data-testid={`collection-nav-${col.id}`}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Folder
                          className="h-3.5 w-3.5 shrink-0 text-amber-400/90"
                          aria-hidden="true"
                        />
                        <span className="truncate">{col.name}</span>
                      </span>
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-200">
                        {activeCount}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center pr-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(col.id);
                          setEditingDraft(col.name);
                        }}
                        data-testid={`rename-collection-btn-${col.id}`}
                        aria-label={`Rename ${col.name}`}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-amber-300"
                      >
                        <Edit2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCollection(col.id)}
                        data-testid={`delete-collection-btn-${col.id}`}
                        aria-label={`Delete ${col.name}`}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Create New Folder Form */}
            <form
              onSubmit={handleCreateSubmit}
              className="mt-4 border-t border-white/10 pt-3"
            >
              <label
                htmlFor="create-collection-name"
                className="mb-1.5 block text-[11px] font-medium text-slate-300"
              >
                Create Custom Folder
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="create-collection-name"
                  ref={createInputRef}
                  type="text"
                  maxLength={48}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Weekend Reading"
                  data-testid="create-collection-input"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newName.trim()}
                  data-testid="create-collection-submit"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add folder</span>
                </button>
              </div>
            </form>
          </aside>

          {/* Right Pane: Bookmarked Volumes & Folder Grouping */}
          <div className="flex flex-col p-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3
                  data-testid="active-collection-heading"
                  className="font-display text-base font-semibold text-slate-100"
                >
                  {activeCollection ? activeCollection.name : 'All Bookmarked Items'}
                </h3>
                <p className="text-xs text-slate-400">
                  {activeCollection
                    ? `${visibleItems.length} bookmarked ${
                        visibleItems.length === 1 ? 'volume' : 'volumes'
                      } in this folder`
                    : `${bookmarkedItems.length} bookmarked ${
                        bookmarkedItems.length === 1 ? 'volume' : 'volumes'
                      } ready to organize`}
                </p>
              </div>
              {collections.length === 0 && (
                <button
                  type="button"
                  onClick={() => createInputRef.current?.focus()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Create First Folder
                </button>
              )}
            </div>

            {bookmarkedItems.length === 0 ? (
              <div
                data-testid="collections-empty-bookmarks"
                className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-10 text-center"
              >
                <Bookmark className="h-7 w-7 text-amber-400/80" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  No bookmarked volumes yet
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                  Open any book from the shelves and click <strong className="text-slate-200">Bookmark</strong> or drag the silk bookmark ribbon onto a page. Your bookmarked items will appear here so you can group them into custom folders.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {visibleItems.length === 0 && activeCollection ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-5 py-6 text-center">
                    <p className="text-xs font-medium text-slate-300">
                      &ldquo;{activeCollection.name}&rdquo; does not contain any bookmarked items yet.
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Select any bookmarked volume below to add it to this reading list.
                    </p>
                  </div>
                ) : (
                  <ul
                    data-testid="collection-items-list"
                    className="space-y-3"
                  >
                    {visibleItems.map((item) => {
                      const firstBookmarkPage =
                        item.bookmarkedPages[0] ?? item.ribbonPage ?? 0;

                      return (
                        <li
                          key={item.book.id}
                          data-testid={`collection-item-${item.book.id}`}
                          className="rounded-xl border border-white/10 bg-slate-900/65 p-3.5 transition-colors hover:border-white/20"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: item.book.spineColor }}
                                className="mt-0.5 h-10 w-3 shrink-0 rounded-sm border border-white/20 shadow-sm"
                              />
                              <div className="min-w-0">
                                <h4 className="font-display truncate text-sm font-semibold text-slate-100">
                                  {item.book.title}
                                </h4>
                                <p className="text-xs text-slate-400">
                                  {item.book.author} · {item.book.source}
                                </p>

                                {/* Saved Page Badges */}
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  {item.ribbonPage !== null && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onOpenBookAtPage(
                                          item.book,
                                          item.ribbonPage as number
                                        );
                                        onClose();
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25"
                                    >
                                      Ribbon p. {item.ribbonPage}
                                    </button>
                                  )}
                                  {item.bookmarkedPages.map((pg) => (
                                    <button
                                      key={`${item.book.id}-pg-${pg}`}
                                      type="button"
                                      onClick={() => {
                                        onOpenBookAtPage(item.book, pg);
                                        onClose();
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-amber-200 hover:bg-amber-500/20"
                                    >
                                      <Bookmark className="h-2.5 w-2.5" aria-hidden="true" />
                                      p. {pg}
                                    </button>
                                  ))}
                                </div>
                                {item.sampleMarks && (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {[...new Set([...item.sampleMarks.pages, ...(item.sampleMarks.ribbonPage === null ? [] : [item.sampleMarks.ribbonPage])])].map(page => (
                                      <button
                                        key={page}
                                        type="button"
                                        onClick={() => {
                                          if (item.sampleMarks) onOpenBookAtPage(item.sampleMarks.book, page);
                                          onClose();
                                        }}
                                        className="rounded border border-white/15 px-2 py-1 text-xs text-slate-200 hover:bg-white/10"
                                      >Sample p. {page}</button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {activeCollection && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onToggleBookInCollection(
                                      activeCollection.id,
                                      item.book.id
                                    )
                                  }
                                  data-testid={`remove-from-collection-${item.book.id}`}
                                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                                >
                                  Remove
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenBookAtPage(item.book, firstBookmarkPage);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                              >
                                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                Open
                              </button>
                            </div>
                          </div>

                          {/* Folder Assignment Pills (visible in All Bookmarked view) */}
                          {!activeCollection && collections.length > 0 && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5">
                              <span className="mr-1 text-[11px] font-medium text-slate-400">
                                Folders:
                              </span>
                              {collections.map((col) => {
                                const assigned = col.bookIds.includes(item.book.id);
                                return (
                                  <button
                                    key={`${item.book.id}-${col.id}`}
                                    type="button"
                                    onClick={() =>
                                      onToggleBookInCollection(col.id, item.book.id)
                                    }
                                    aria-pressed={assigned}
                                    data-testid={`toggle-book-${item.book.id}-in-${col.id}`}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                      assigned
                                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-400/40 hover:text-amber-200'
                                    }`}
                                  >
                                    {assigned ? (
                                      <Check className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <Plus className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>{col.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Quick Add Picker when viewing a custom folder */}
                {activeCollection && availableToAdd.length > 0 && (
                  <div className="border-t border-white/10 pt-4">
                    <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Add Bookmarked Items to {activeCollection.name}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {availableToAdd.map((item) => (
                        <button
                          key={`add-${item.book.id}`}
                          type="button"
                          onClick={() =>
                            onToggleBookInCollection(
                              activeCollection.id,
                              item.book.id
                            )
                          }
                          data-testid={`add-to-collection-${item.book.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:bg-amber-500/15 hover:text-amber-100"
                        >
                          <Plus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                          <span className="max-w-[200px] truncate">
                            {item.book.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
