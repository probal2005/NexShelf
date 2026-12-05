import { useLocale } from '../utils/locale';
import { Download, Folder, LayoutGrid, Upload } from 'lucide-react';
import { NexShelfLogo } from './NexShelfLogo';

interface NavbarProps {
  onOpenLibrary: () => void;
  onOpenCollections: () => void;
  collectionsCount: number;
  onOpenUpload: () => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
}

export function Navbar({
  onOpenLibrary,
  onOpenCollections,
  collectionsCount,
  onOpenUpload,
  settingsOpen,
  onOpenSettings,
}: NavbarProps) {
  const { t } = useLocale();
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0F19]/90 backdrop-blur-xl">
      <div className="library-container mx-auto flex min-w-0 items-center justify-between gap-2 px-3 py-1.5 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenLibrary}
          className="inline-flex shrink-0 items-center gap-1.5 text-left sm:gap-2 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <NexShelfLogo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
          <span className="font-display text-sm font-bold tracking-wide text-slate-100 sm:text-xl">NexShelf</span>
        </button>

        <nav aria-label={t("Library actions")} className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenCollections}
            data-testid="nav-collections-btn"
            aria-label={t("Open Collections")}
            aria-haspopup="dialog"
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 text-sm text-slate-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Folder className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span className="hidden sm:inline">{t("Collections")}</span>
            {collectionsCount > 0 && <span className="hidden text-xs tabular-nums text-amber-200 sm:inline">{collectionsCount}</span>}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t("Settings")}
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            aria-controls="workspace-settings"
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 text-sm text-amber-200 hover:bg-amber-400/20 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span className="hidden min-[480px]:inline">{t("Settings")}</span>
          </button>
          <a href="/?install=1" aria-label={t('Install NexShelf')}
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 text-sm text-slate-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400">
            <Download className="size-4" aria-hidden="true" />
            <span className="hidden lg:inline">{t('Install app')}</span>
          </a>
          <button
            type="button"
            onClick={onOpenUpload}
            aria-label={t("Upload Book")}
            aria-haspopup="dialog"
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg bg-amber-500 px-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-amber-300 sm:px-4"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span className="hidden min-[480px]:inline sm:hidden">{t("Upload")}</span>
            <span className="hidden sm:inline">{t("Upload Book")}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
