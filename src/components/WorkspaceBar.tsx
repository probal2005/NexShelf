import { LanguageSetting, useLocale } from '../utils/locale';
import { NexShelfLogo } from './NexShelfLogo';
import React from 'react';
import { exportLibraryBackup, importLibraryBackup } from '../services/storageService';
import {
  BarChart3,
  BookOpen,
  Clock,
  CloudRain,
  Coffee,
  Flame,
  CircleHelp,
  Headphones,
  Image as ImageIcon,
  Lightbulb,
  Moon,
  Quote,
  RefreshCw,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioEnvironment,
  DailyReadingLog,
  LiteraryQuote,
  ReadingGoalSummary,
  ReadingProgress,
  ShelfCategory,
  ShelfTextureTheme,
  ShelfWeatherMode,
  ShelfWeatherPhase,
  ShelfWeatherProfile,
} from '../types/library';
import {
  AUDIO_ENVIRONMENT_LIST,
  AUDIO_ENVIRONMENTS,
  isAmbientAudioActive,
  MAX_ATMOSPHERE_INTENSITY,
  MIN_ATMOSPHERE_INTENSITY,
  resolveAudioEnvironment,
  resolveShelfTexture,
  resolveShelfWeatherPhase,
  SHELF_TEXTURE_LIST,
  SHELF_TEXTURES,
  SHELF_WEATHER_PHASE_LIST,
} from '../utils/bookHelpers';
const WorkspaceAnalyticsDashboard = React.lazy(() => import('./WorkspaceAnalyticsDashboard').then(module => ({ default: module.WorkspaceAnalyticsDashboard })));

interface WorkspaceBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  onClearSearch: () => void;
  activeSection: ShelfCategory | 'all';
  onSelectSection: (section: ShelfCategory | 'all') => void;
  totalVolumes: number;
  listView: boolean;
  onToggleListView: () => void;
  isSearchingRemote: boolean;
  soundMuted: boolean;
  onToggleSound: () => void;
  audioEnvironment: AudioEnvironment;
  onAudioEnvironmentChange: (next: AudioEnvironment) => void;
  shelfTexture: ShelfTextureTheme;
  onShelfTextureChange: (next: ShelfTextureTheme) => void;
  lampWarmth: boolean;
  onToggleLamp: () => void;
  atmosphereIntensity: number;
  onAtmosphereChange: (value: number) => void;
  weatherProfile: ShelfWeatherProfile;
  weatherMode: ShelfWeatherMode;
  autoClockSync: boolean;
  onToggleAutoClockSync: () => void;
  manualPhase: ShelfWeatherPhase;
  onManualPhaseChange: (phase: ShelfWeatherPhase) => void;
  localTimeLabel?: string;
  onCycleWeatherMode: () => void;
  goalSummary: ReadingGoalSummary;
  onOpenReadingGoals: () => void;
  analyticsOpen: boolean;
  onToggleAnalytics: () => void;
  dailyLogs: DailyReadingLog[];
  progressRecords: ReadingProgress[];
  onOpenGuide: () => void;
  onOpenShortcuts: () => void;
  onLibraryRestored: () => Promise<void>;
  quote: LiteraryQuote | null;
  isLoadingQuote: boolean;
  onRefreshQuote: () => void;
  settingsOpen: boolean;
  onCloseSettings: () => void;
  customShelfTitles: Partial<Record<ShelfCategory, string>>;
}

const WEATHER_ICONS: Record<ShelfWeatherPhase, React.ComponentType<{ className?: string }>> = {
  dawn: Sunrise,
  morning: Sun,
  afternoon: Sun,
  'golden-hour': Sunset,
  evening: Flame,
  midnight: Moon,
};

const AUDIO_ENV_ICONS: Record<AudioEnvironment, React.ComponentType<{ className?: string }>> = {
  'library-silence': Headphones,
  rainstorm: CloudRain,
  cafe: Coffee,
  fireplace: Flame,
  'night-study': Moon,
};

const settingsButtonClass = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-left text-sm font-medium text-slate-100 hover:border-amber-300/40 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-300 aria-pressed:border-amber-300/45 aria-pressed:text-amber-200';
const settingsSelectClass = 'min-h-10 w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-300';

export const WorkspaceBar: React.FC<WorkspaceBarProps> = ({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onClearSearch,
  activeSection,
  onSelectSection,
  totalVolumes,
  listView,
  onToggleListView,
  isSearchingRemote,
  soundMuted,
  onToggleSound,
  audioEnvironment,
  onAudioEnvironmentChange,
  shelfTexture,
  onShelfTextureChange,
  lampWarmth,
  onToggleLamp,
  atmosphereIntensity,
  onAtmosphereChange,
  weatherProfile,
  weatherMode,
  autoClockSync,
  onToggleAutoClockSync,
  manualPhase,
  onManualPhaseChange,
  localTimeLabel,
  onCycleWeatherMode,
  goalSummary,
  onOpenReadingGoals,
  analyticsOpen,
  onToggleAnalytics,
  dailyLogs,
  progressRecords,
  onOpenGuide,
  onOpenShortcuts,
  onLibraryRestored,
  quote,
  isLoadingQuote,
  onRefreshQuote,
  settingsOpen,
  onCloseSettings,
  customShelfTitles,
}) => {
  const { t, language } = useLocale();
  const settingsDialog = React.useRef<HTMLDialogElement>(null);
  const settingsHeading = React.useRef<HTMLHeadingElement>(null);
  const analyticsRegion = React.useRef<HTMLDivElement>(null);
  const [includeDownloads, setIncludeDownloads] = React.useState(true);
  const [status, setStatus] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useLayoutEffect(() => {
    const dialog = settingsDialog.current;
    if (!dialog) return;
    if (settingsOpen && !dialog.open) dialog.showModal();
    if (!settingsOpen && dialog.open) dialog.close();
  }, [settingsOpen]);

  React.useLayoutEffect(() => {
    if (settingsOpen) settingsHeading.current?.focus();
  }, [settingsOpen]);

  const openFromSettings = (open: () => void) => {
    onCloseSettings();
    open();
  };

  const activeAudioEnv = resolveAudioEnvironment(audioEnvironment);
  const activeAudioPreset = AUDIO_ENVIRONMENTS[activeAudioEnv];
  const ambientActive = isAmbientAudioActive(activeAudioEnv, soundMuted);
  const AudioEnvIcon = AUDIO_ENV_ICONS[activeAudioEnv];
  const WeatherIcon = WEATHER_ICONS[weatherProfile.phase];
  const activeShelfTexture = resolveShelfTexture(shelfTexture);
  const activeShelfTexturePreset = SHELF_TEXTURES[activeShelfTexture];
  const filters: Array<{ id: ShelfCategory | 'all'; label: string }> = [
    { id: 'all', label: 'All' },
    {
      id: 'recently-read',
      label: customShelfTitles['recently-read']?.trim() || 'Recently Read',
    },
    {
      id: 'classics',
      label: customShelfTitles.classics?.trim() || 'Classics',
    },
    {
      id: 'science',
      label: customShelfTitles.science?.trim() || 'Science',
    },
    {
      id: 'philosophy',
      label: customShelfTitles.philosophy?.trim() || 'Philosophy',
    },
    {
      id: 'personal',
      label: customShelfTitles.personal?.trim() || 'Personal Shelf',
    },
  ];

  return (
    <section
      aria-label={t("Library catalog search and controls")}
      className="mx-auto library-container px-4 pt-2.5 pb-2 sm:px-6 lg:px-8"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 lg:grid-cols-[minmax(10rem,1fr)_minmax(0,48rem)_minmax(10rem,1fr)]">
        <h1 className="font-display text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
          {t("Your Library")}
        </h1>
        <span className="col-start-2 row-start-1 inline-flex items-center gap-1.5 justify-self-end text-xs whitespace-nowrap tabular-nums text-slate-400 lg:col-start-3">
          <BookOpen className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          {totalVolumes.toLocaleString(language)} {t(totalVolumes === 1 ? "volume" : "volumes")}
        </span>
        <figure
          data-testid="literary-quote-bar"
          className="relative col-span-full row-start-2 min-w-0 rounded-lg border border-amber-400/15 bg-slate-900/40 px-9 py-1.5 text-center lg:col-span-1 lg:col-start-2 lg:row-start-1"
        >
          <Quote className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-300" aria-hidden="true" />
          <blockquote
            data-testid="literary-quote-text"
            aria-live="polite"
            className="font-reader inline text-[14px] leading-snug break-words italic text-slate-100"
          >
            {quote ? `“${quote.text}”` : t('Retrieving a literary passage from the open archive…')}
          </blockquote>
          {quote && (
            <figcaption data-testid="literary-quote-author" className="inline text-[13px] leading-snug break-words text-amber-200">
              {' '}— {quote.author}
            </figcaption>
          )}
          <button
            type="button"
            onClick={onRefreshQuote}
            disabled={isLoadingQuote}
            data-testid="refresh-quote-btn"
            aria-label={t("Fetch a new literary quote")}
            className="absolute right-0.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-slate-300 hover:bg-white/5 hover:text-amber-300 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingQuote ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </figure>
      </div>

      <dialog
        id="workspace-settings"
        ref={settingsDialog}
        aria-labelledby="workspace-settings-title"
        onCancel={event => { event.preventDefault(); onCloseSettings(); }}
        onClick={event => { if (event.target === event.currentTarget) onCloseSettings(); }}
        className="workspace-settings nexshelf-watermark fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-5xl overflow-hidden rounded-2xl border border-amber-400/20 bg-[#101727] text-slate-100 shadow-2xl backdrop:bg-slate-950/70 sm:max-h-[calc(100dvh-3rem)]"
      >
        <div className="flex max-h-[inherit] flex-col">
          <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3.5 sm:px-8">
            <NexShelfLogo className="h-7 w-7 shrink-0" />
            <h2 id="workspace-settings-title" ref={settingsHeading} tabIndex={-1} className="font-display flex-1 text-lg text-amber-100 outline-none">
              {t("NexShelf Settings")}
            </h2>
            <button type="button" onClick={onCloseSettings} aria-label={t("Close settings")} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/15 hover:bg-white/10">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="library-container mx-auto grid gap-5 px-4 py-5 md:grid-cols-2 sm:px-8">
              <section aria-labelledby="settings-appearance" className="min-w-0 self-start space-y-4 rounded-xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
                <h3 id="settings-appearance" className="flex items-center gap-2 text-lg font-semibold"><Lightbulb className="h-5 w-5 text-amber-300" aria-hidden="true" /> {t("Appearance")}</h3>
                <LanguageSetting />
                <div
                  data-testid="shelf-texture-control"
                  data-shelf-texture={activeShelfTexture}
                  className="space-y-1.5"
                >
                  <label htmlFor="shelf-texture-select" className="flex items-center gap-2 text-sm font-semibold">
                    <ImageIcon className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    {t("Shelf Texture")}
                  </label>
                  <select
                    id="shelf-texture-select"
                    data-testid="shelf-texture-select"
                    value={activeShelfTexture}
                    onChange={event => onShelfTextureChange(resolveShelfTexture(event.target.value))}
                    className={settingsSelectClass}
                  >
                    {SHELF_TEXTURE_LIST.map(preset => (
                      <option key={preset.id} value={preset.id}>{t(preset.label)}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400">{t(activeShelfTexturePreset.description)}</p>
                </div>

                <div>
                  <label htmlFor="atmosphere-intensity-slider" className="flex justify-between gap-2 text-sm font-semibold">
                    {t("Atmosphere")}
                    <span className="tabular-nums text-amber-300">{atmosphereIntensity}%</span>
                  </label>
                  <input
                    id="atmosphere-intensity-slider"
                    type="range"
                    min={MIN_ATMOSPHERE_INTENSITY}
                    max={MAX_ATMOSPHERE_INTENSITY}
                    step={5}
                    value={atmosphereIntensity}
                    aria-valuetext={`${atmosphereIntensity}%`}
                    onChange={event => onAtmosphereChange(Number(event.target.value))}
                    className="mt-2 w-full accent-amber-400 focus-visible:outline-2 focus-visible:outline-amber-300"
                  />
                </div>

                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <h3 className="text-sm font-semibold">{t("Lighting")}</h3>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={onToggleLamp} aria-pressed={lampWarmth} className={settingsButtonClass}>
                      <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {lampWarmth ? t("Lamp On") : t("Lamp Dim")}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleAutoClockSync}
                      data-testid="lighting-clock-sync-toggle"
                      data-clock-sync={autoClockSync ? 'on' : 'off'}
                      aria-pressed={autoClockSync}
                      className={settingsButtonClass}
                    >
                      <Clock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {t("Clock Sync")}
                    </button>
                    <button
                      type="button"
                      onClick={onCycleWeatherMode}
                      data-testid="shelf-weather-toggle"
                      data-weather-phase={weatherProfile.phase}
                      data-weather-mode={weatherMode}
                      aria-label={`${t("Cycle lighting phase")} · ${t(weatherProfile.label)}`}
                      className={settingsButtonClass}
                    >
                      <WeatherIcon className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {t(weatherProfile.label)}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    {t(weatherProfile.kelvinLabel)} · {autoClockSync ? (localTimeLabel ? `${t("Local time")} ${localTimeLabel}` : t("Clock sync active")) : t("Manual lighting")}
                  </p>
                  <label data-testid="manual-lighting-control" className="block space-y-1.5 text-sm">
                    <span className="font-medium">{t("Manual Library Lighting")}</span>
                    <select
                      data-testid="manual-lighting-select"
                      disabled={autoClockSync}
                      value={manualPhase}
                      onChange={event => onManualPhaseChange(resolveShelfWeatherPhase(event.target.value))}
                      className={`${settingsSelectClass} disabled:opacity-50`}
                    >
                      {SHELF_WEATHER_PHASE_LIST.map(preset => (
                        <option key={preset.phase} value={preset.phase}>{t(preset.label)}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
              <div className="min-w-0 space-y-5">
                <section aria-labelledby="settings-audio" className="space-y-4 rounded-xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
                  <h3 id="settings-audio" className="flex items-center gap-2 text-lg font-semibold"><Headphones className="h-5 w-5 text-amber-300" aria-hidden="true" /> {t("Audio")}</h3>
                  <button
                    type="button"
                    onClick={onToggleSound}
                    aria-pressed={!soundMuted}
                    aria-label={soundMuted ? 'Audio Off. Unmute page-flip and ambient audio' : 'Audio On. Mute page-flip and ambient audio'}
                    className={settingsButtonClass}
                  >
                    {soundMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                    {soundMuted ? t("Audio Off") : t("Audio On")}
                  </button>
                  <div
                    data-testid="audio-environment-control"
                    data-audio-environment={activeAudioEnv}
                    data-ambient-active={ambientActive ? 'true' : 'false'}
                    className="space-y-1.5"
                  >
                    <label htmlFor="audio-environment-select" className="flex items-center gap-2 text-sm font-semibold">
                      <AudioEnvIcon className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      {t("Audio Environment")}
                    </label>
                    <select
                      id="audio-environment-select"
                      data-testid="audio-environment-select"
                      value={activeAudioEnv}
                      onChange={event => onAudioEnvironmentChange(resolveAudioEnvironment(event.target.value))}
                      className={settingsSelectClass}
                    >
                      {AUDIO_ENVIRONMENT_LIST.map(preset => (
                        <option key={preset.id} value={preset.id}>{t(preset.label)}</option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-400">
                      {soundMuted && activeAudioEnv !== 'library-silence'
                        ? t("Ambient audio is paused.")
                        : t(activeAudioPreset.description)}
                    </p>
                  </div>
                </section>
                <section aria-labelledby="settings-reading" className="space-y-4 rounded-xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
                  <h3 id="settings-reading" className="flex items-center gap-2 text-lg font-semibold"><BookOpen className="h-5 w-5 text-amber-300" aria-hidden="true" /> {t("Reading")}</h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openFromSettings(onOpenReadingGoals)}
                      className={settingsButtonClass}
                    >
                      <BookOpen className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {t("Reading Goals")}
                      <span className="tabular-nums text-amber-200">{goalSummary.pagesRead}/{goalSummary.targetPages}p</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        openFromSettings(onToggleAnalytics);
                        if (!analyticsOpen) requestAnimationFrame(() => analyticsRegion.current?.scrollIntoView({ block: 'start' }));
                      }}
                      data-testid="workspace-analytics-toggle"
                      aria-expanded={analyticsOpen}
                      className={settingsButtonClass}
                    >
                      <BarChart3 className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {analyticsOpen ? t("Hide Analytics") : t("Reading Analytics")}
                    </button>
                  </div>
                </section>
                <section aria-labelledby="settings-data" className="space-y-3 rounded-xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
                  <h3 id="settings-data" className="flex items-center gap-2 text-lg font-semibold"><CircleHelp className="h-5 w-5 text-amber-300" aria-hidden="true" /> {t("Data & Help")}</h3>
                  <p className="text-sm text-slate-300">{t("Save your personal books, reading progress, notes, bookmarks, and collections to a file. Restore merges the backup with this library.")}</p>
                  <label className="flex items-start gap-2 text-sm text-slate-200">
                    <input type="checkbox" checked={includeDownloads} onChange={event => setIncludeDownloads(event.target.checked)} className="mt-1 accent-amber-400" />
                    {t("Include downloaded full editions")}
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={busy} className={settingsButtonClass} onClick={async () => {
                      setBusy(true);
                      try {
                        const url = URL.createObjectURL(new Blob([await exportLibraryBackup(includeDownloads)], { type: 'application/json' }));
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = 'nexshelf-backup.json';
                        link.click();
                        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                        setStatus('Backup downloaded.');
                      } catch (error) {
                        setStatus(error instanceof Error ? error.message : 'Could not create a backup.');
                      } finally {
                        setBusy(false);
                      }
                    }}>{t("Download backup")}</button>
                    <label className={`${settingsButtonClass} cursor-pointer focus-within:outline focus-within:outline-amber-300`}>
                      {t("Restore backup")}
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
                  {status && <p role="status" className="text-sm text-amber-100">{t(status)}</p>}
                  <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                    <button type="button" onClick={() => openFromSettings(onOpenGuide)} className={settingsButtonClass}>{t("Library Guide")}</button>
                    <button type="button" onClick={() => openFromSettings(onOpenShortcuts)} className={settingsButtonClass}>{t("Keyboard Shortcuts")}</button>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>
      </dialog>

      {/* Search & Category Segmented Controls */}
      <div className="mt-2 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-slate-900/65 p-2 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
        <form onSubmit={onSearchSubmit} className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="library-search-input" className="sr-only">
              {t("Search by title, author or subject")}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="library-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t("Find a book")}
              className="w-full rounded-lg border border-white/10 bg-slate-950/75 py-2 pr-9 pl-9 text-sm text-slate-100 placeholder-slate-400 transition-colors focus:border-amber-500/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label={t("Clear search query")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearchingRemote}
            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-sm font-medium text-amber-300 whitespace-nowrap shrink-0 transition-colors hover:bg-amber-500/25 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {t(isSearchingRemote ? 'Searching...' : 'Search')}
          </button>
        </form>

        <div
          role="group"
          aria-label={t("Filter shelves by category")}
          className="shelf-scroll flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-950/60 p-1"
        >
          {filters.map((f) => {
            const active = activeSection === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectSection(f.id)}
                aria-pressed={active}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {f.id !== 'all' && customShelfTitles[f.id]?.trim() ? f.label : t(f.label)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-400">
        <span className="lg:hidden">{t("Swipe the shelf filters to see more")}</span>
        <button type="button" aria-pressed={listView} onClick={onToggleListView} className="ml-auto min-h-9 rounded-md border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/10 aria-pressed:border-amber-400/50 aria-pressed:text-amber-200">
          {t("List view")}
        </button>
      </div>

      {analyticsOpen && (
        <div ref={analyticsRegion} className="scroll-mt-20">
          <React.Suspense fallback={<p role="status">{t("Loading analytics…")}</p>}>
            <WorkspaceAnalyticsDashboard
              dailyLogs={dailyLogs}
              progressRecords={progressRecords}
              onClose={onToggleAnalytics}
            />
          </React.Suspense>
        </div>
      )}
    </section>
  );
};
