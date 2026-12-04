import React from 'react';
import {
  BarChart3,
  BookOpen,
  Clock,
  CloudRain,
  Coffee,
  Flame,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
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

const SETTINGS_FOLDERS = [
  { id: 'appearance', label: 'Appearance', description: 'Shelf texture, atmosphere and lighting', icon: Lightbulb },
  { id: 'audio', label: 'Audio', description: 'Page sounds and background audio', icon: Headphones },
  { id: 'reading', label: 'Reading', description: 'Goals, analytics and literary quotes', icon: BookOpen },
  { id: 'data', label: 'Data & Help', description: 'Library backup, guide and shortcuts', icon: CircleHelp },
] as const;

type SettingsFolder = 'root' | (typeof SETTINGS_FOLDERS)[number]['id'];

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
  quote,
  isLoadingQuote,
  onRefreshQuote,
  settingsOpen,
  onCloseSettings,
  customShelfTitles,
}) => {
  const settingsDialog = React.useRef<HTMLDialogElement>(null);
  const settingsHeading = React.useRef<HTMLHeadingElement>(null);
  const analyticsRegion = React.useRef<HTMLDivElement>(null);
  const [folder, setFolder] = React.useState<SettingsFolder>('root');

  React.useLayoutEffect(() => {
    const dialog = settingsDialog.current;
    if (!dialog) return;
    if (settingsOpen && !dialog.open) dialog.showModal();
    if (!settingsOpen && dialog.open) dialog.close();
  }, [settingsOpen]);

  React.useLayoutEffect(() => {
    if (settingsOpen) settingsHeading.current?.focus();
  }, [folder, settingsOpen]);

  const closeSettings = () => {
    setFolder('root');
    onCloseSettings();
  };

  const openFromSettings = (open: () => void) => {
    closeSettings();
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

  const selectedFolder = SETTINGS_FOLDERS.find(item => item.id === folder);

  return (
    <section
      aria-label="Library catalog search and controls"
      className="mx-auto library-container px-4 pt-6 pb-4 sm:px-6 lg:px-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50 sm:text-4xl">
          Your Library
        </h1>
        <span className="inline-flex items-center gap-1.5 text-sm tabular-nums text-slate-400">
          <BookOpen className="h-4 w-4 text-amber-400" aria-hidden="true" />
          {totalVolumes} volumes
        </span>
      </div>

      <dialog
        id="workspace-settings"
        ref={settingsDialog}
        aria-labelledby="workspace-settings-title"
        onCancel={event => { event.preventDefault(); closeSettings(); }}
        onClick={event => { if (event.target === event.currentTarget) closeSettings(); }}
        className="workspace-settings fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-amber-300/25 bg-[#101727] text-slate-100 shadow-2xl backdrop:bg-slate-950/70 sm:inset-x-3 sm:top-20 sm:bottom-auto sm:mx-auto sm:max-h-[calc(100dvh-6rem)] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex max-h-[inherit] flex-col">
          <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
            {folder !== 'root' && (
              <button type="button" onClick={() => setFolder('root')} aria-label="Back to settings folders" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/15 hover:bg-white/10">
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <h2 id="workspace-settings-title" ref={settingsHeading} tabIndex={-1} className="font-display flex-1 text-lg text-amber-100 outline-none">
              {selectedFolder?.label ?? 'NexShelf Settings'}
            </h2>
            <button type="button" onClick={closeSettings} aria-label="Close settings" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/15 hover:bg-white/10">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6" key={folder}>
            {folder === 'root' && (
              <div className="grid gap-2 sm:grid-cols-2">
                {SETTINGS_FOLDERS.map(({ id, label, description, icon: Icon }) => (
                  <button type="button" key={id} onClick={() => setFolder(id)} className="flex min-h-20 items-center gap-3 rounded-xl border border-white/10 bg-slate-950/45 p-3 text-left transition-colors hover:border-amber-300/40 hover:bg-amber-300/10 focus-visible:outline-2 focus-visible:outline-amber-300">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-400/15 text-amber-300">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-100">{label}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-400">{description}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            {folder === 'appearance' && (
              <div className="space-y-4">
                <div
                  data-testid="shelf-texture-control"
                  data-shelf-texture={activeShelfTexture}
                  className="space-y-1.5"
                >
                  <label htmlFor="shelf-texture-select" className="flex items-center gap-2 text-sm font-semibold">
                    <ImageIcon className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    Shelf Texture
                  </label>
                  <select
                    id="shelf-texture-select"
                    data-testid="shelf-texture-select"
                    value={activeShelfTexture}
                    onChange={event => onShelfTextureChange(resolveShelfTexture(event.target.value))}
                    className={settingsSelectClass}
                  >
                    {SHELF_TEXTURE_LIST.map(preset => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400">{activeShelfTexturePreset.description}</p>
                </div>

                <div>
                  <label htmlFor="atmosphere-intensity-slider" className="flex justify-between gap-2 text-sm font-semibold">
                    Atmosphere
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
                  <h3 className="text-sm font-semibold">Lighting</h3>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={onToggleLamp} aria-pressed={lampWarmth} className={settingsButtonClass}>
                      <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {lampWarmth ? 'Lamp On' : 'Lamp Dim'}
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
                      Clock Sync
                    </button>
                    <button
                      type="button"
                      onClick={onCycleWeatherMode}
                      data-testid="shelf-weather-toggle"
                      data-weather-phase={weatherProfile.phase}
                      data-weather-mode={weatherMode}
                      aria-label={`Cycle lighting phase. Current phase: ${weatherProfile.label}`}
                      className={settingsButtonClass}
                    >
                      <WeatherIcon className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      {weatherProfile.label}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    {weatherProfile.kelvinLabel} · {autoClockSync ? (localTimeLabel ? `Local time ${localTimeLabel}` : 'Clock sync active') : 'Manual lighting'}
                  </p>
                  {!autoClockSync && (
                    <label data-testid="manual-lighting-control" className="block space-y-1.5 text-sm">
                      <span className="font-medium">Manual Library Lighting</span>
                      <select
                        data-testid="manual-lighting-select"
                        value={manualPhase}
                        onChange={event => onManualPhaseChange(resolveShelfWeatherPhase(event.target.value))}
                        className={settingsSelectClass}
                      >
                        {SHELF_WEATHER_PHASE_LIST.map(preset => (
                          <option key={preset.phase} value={preset.phase}>{preset.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}

            {folder === 'audio' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-pressed={!soundMuted}
                  aria-label={soundMuted ? 'Unmute page-flip and ambient audio' : 'Mute page-flip and ambient audio'}
                  className={settingsButtonClass}
                >
                  {soundMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                  {soundMuted ? 'Audio Off' : 'Audio On'}
                </button>
                <div
                  data-testid="audio-environment-control"
                  data-audio-environment={activeAudioEnv}
                  data-ambient-active={ambientActive ? 'true' : 'false'}
                  className="space-y-1.5"
                >
                  <label htmlFor="audio-environment-select" className="flex items-center gap-2 text-sm font-semibold">
                    <AudioEnvIcon className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    Audio Environment
                  </label>
                  <select
                    id="audio-environment-select"
                    data-testid="audio-environment-select"
                    value={activeAudioEnv}
                    onChange={event => onAudioEnvironmentChange(resolveAudioEnvironment(event.target.value))}
                    className={settingsSelectClass}
                  >
                    {AUDIO_ENVIRONMENT_LIST.map(preset => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400">
                    {soundMuted && activeAudioEnv !== 'library-silence'
                      ? `${activeAudioPreset.label} is paused while audio is off.`
                      : activeAudioPreset.description}
                  </p>
                </div>
              </div>
            )}

            {folder === 'reading' && (
              <>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openFromSettings(onOpenReadingGoals)}
                    aria-label={`Reading Goals: ${goalSummary.pagesRead} of ${goalSummary.targetPages} pages`}
                    className={settingsButtonClass}
                  >
                    <BookOpen className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    Reading Goals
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
                    {analyticsOpen ? 'Hide Analytics' : 'Reading Analytics'}
                  </button>
                </div>
                <div
                  data-testid="literary-quote-bar"
                  className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-amber-500/20 bg-slate-900/55 px-3.5 py-2.5 backdrop-blur-sm"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Quote
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400/85"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p
                        data-testid="literary-quote-text"
                        className="font-reader text-xs leading-relaxed italic text-slate-200 sm:text-[13px]"
                      >
                        {quote
                          ? `“${quote.text}”`
                          : 'Retrieving a literary passage from the open archive...'}
                      </p>
                      {quote && (
                        <p
                          data-testid="literary-quote-author"
                          className="mt-0.5 text-[11px] font-medium text-amber-300/90"
                        >
                          — {quote.author}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshQuote}
                    disabled={isLoadingQuote}
                    data-testid="refresh-quote-btn"
                    aria-label="Fetch a new literary quote"
                    title="Fetch a new literary quote"
                    className="mt-0.5 shrink-0 rounded-md border border-white/10 bg-white/5 p-1.5 text-slate-300 transition-colors hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-amber-300 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isLoadingQuote ? 'animate-spin text-amber-300' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </>
            )}
            {folder === 'data' && (
              <button type="button" onClick={() => openFromSettings(onOpenGuide)} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-slate-950/45 p-4 text-left text-sm hover:border-amber-400/45 hover:bg-amber-400/10 focus-visible:outline-2 focus-visible:outline-amber-300">
                <FolderOpen className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                Guide, backup and restore
                <ChevronRight className="ml-auto h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </dialog>

      {/* Search & Category Segmented Controls */}
      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-900/65 p-3 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
        <form onSubmit={onSearchSubmit} className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="library-search-input" className="sr-only">
              Search books by title, author, or subject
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
              placeholder="Search by title, author or subject"
              className="w-full rounded-lg border border-white/10 bg-slate-950/75 py-2 pr-9 pl-9 text-sm text-slate-100 placeholder-slate-400 transition-colors focus:border-amber-500/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="Clear search query"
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
            {isSearchingRemote ? 'Searching...' : 'Search'}
          </button>
        </form>

        <div
          role="group"
          aria-label="Filter shelves by category"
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
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {analyticsOpen && (
        <div ref={analyticsRegion} className="scroll-mt-20">
          <React.Suspense fallback={<p role="status">Loading analytics…</p>}>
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
