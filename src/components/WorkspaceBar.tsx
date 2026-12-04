import React from 'react';
import {
  BarChart3,
  BookOpen,
  Clock,
  CloudRain,
  Coffee,
  Flame,
  Headphones,
  Image as ImageIcon,
  Lightbulb,
  Moon,
  Quote,
  RefreshCw,
  Search,
  Sun,
  SunDim,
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
  customShelfTitles,
}) => {
  const activeAudioEnv = resolveAudioEnvironment(audioEnvironment);
  const activeAudioPreset = AUDIO_ENVIRONMENTS[activeAudioEnv];
  const ambientActive = isAmbientAudioActive(activeAudioEnv, soundMuted);
  const AudioEnvIcon = AUDIO_ENV_ICONS[activeAudioEnv];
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
      aria-label="Library catalog search and controls"
      className="mx-auto library-container px-4 pt-7 pb-4 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <p className="text-xs font-medium tracking-widest text-amber-400/90 uppercase">
              Open-Access Digital Reading Room
            </p>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            {(() => {
              const WeatherIcon = WEATHER_ICONS[weatherProfile.phase];
              return (
                <button
                  type="button"
                  onClick={onCycleWeatherMode}
                  data-testid="shelf-weather-toggle"
                  data-weather-phase={weatherProfile.phase}
                  data-weather-mode={weatherMode}
                  aria-label={`Automated Time-of-Day Lighting: ${weatherProfile.label}, ${weatherProfile.kelvinLabel}. ${autoClockSync && localTimeLabel ? `Synced to local time ${localTimeLabel}.` : 'Manual lighting active.'} Click to cycle lighting phase.`}
                  title={`Time-of-Day Lighting (${autoClockSync ? `Synced to local time${localTimeLabel ? ` ${localTimeLabel}` : ''}` : 'Manual phase'}) · Brighter by day, warmer at night · Click to cycle`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/40 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <WeatherIcon className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  <span>{weatherProfile.label}</span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-400">{weatherProfile.kelvinLabel}</span>
                  {autoClockSync && localTimeLabel ? (
                    <span className="text-emerald-300/90 tabular-nums">· Auto {localTimeLabel}</span>
                  ) : (
                    <span className="text-amber-300/90">· Manual</span>
                  )}
                </button>
              );
            })()}
          </div>
          <h1 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-slate-50 text-balance sm:text-4xl">
            Your Infinite Tactile Digital Library
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300/90">
            Select any spine along the smoked-walnut shelves to open a two-page folio, stream public-domain texts, or archive local manuscripts offline.
          </p>

          {/* Daily / Reload Literary Quote Strip */}
          <div
            data-testid="literary-quote-bar"
            className="mt-3.5 flex items-start justify-between gap-3 rounded-lg border border-amber-500/20 bg-slate-900/55 px-3.5 py-2.5 backdrop-blur-sm"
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
        </div>

        {/* Utility actions */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 lg:max-w-[680px] lg:justify-end">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            {totalVolumes} volumes
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          {(() => {
            const radius = 7;
            const circumference = 2 * Math.PI * radius;
            const offset =
              circumference - (goalSummary.percent / 100) * circumference;
            const completed = goalSummary.percent >= 100;
            return (
              <button
                type="button"
                onClick={onOpenReadingGoals}
                aria-label={`Reading Goals: ${goalSummary.pagesRead} of ${goalSummary.targetPages} pages (${goalSummary.percent}%)`}
                title={`Open Reading Goals (${goalSummary.period === 'daily' ? 'Daily' : 'Weekly'} target: ${goalSummary.pagesRead}/${goalSummary.targetPages} pages)`}
                className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  completed
                    ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:border-amber-500/40 hover:bg-white/10'
                }`}
              >
                <svg
                  className="h-4 w-4 -rotate-90 shrink-0"
                  viewBox="0 0 18 18"
                  aria-hidden="true"
                >
                  <circle
                    cx="9"
                    cy="9"
                    r={radius}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.16)"
                    strokeWidth="2.4"
                  />
                  <circle
                    cx="9"
                    cy="9"
                    r={radius}
                    fill="none"
                    stroke={completed ? '#10B981' : '#F59E0B'}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                  />
                </svg>
                <span>Goals</span>
                <span
                  className={`tabular-nums ${
                    completed ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {goalSummary.pagesRead}/{goalSummary.targetPages}p
                </span>
              </button>
            );
          })()}
          <button
            type="button"
            onClick={onToggleAnalytics}
            data-testid="workspace-analytics-toggle"
            aria-expanded={analyticsOpen}
            aria-label={analyticsOpen ? 'Hide Reading Analytics dashboard' : 'Show Reading Analytics dashboard'}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              analyticsOpen
                ? 'border-amber-500/55 bg-amber-500/20 text-amber-200'
                : 'border-white/10 bg-white/5 text-slate-200 hover:border-amber-500/40 hover:bg-white/10'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>Reading Analytics</span>
          </button>
          <button
            type="button"
            onClick={onToggleLamp}
            aria-pressed={lampWarmth}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              lampWarmth
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            {lampWarmth ? 'Lamp On' : 'Lamp Dim'}
          </button>
          <button
            type="button"
            onClick={onToggleAutoClockSync}
            data-testid="lighting-clock-sync-toggle"
            data-clock-sync={autoClockSync ? 'on' : 'off'}
            aria-pressed={autoClockSync}
            aria-label={
              autoClockSync
                ? 'Disable automatic synchronization of library lighting with local system clock'
                : 'Enable automatic synchronization of library lighting with local system clock'
            }
            title={
              autoClockSync
                ? `Auto-synced with local clock${localTimeLabel ? ` (${localTimeLabel})` : ''} · Click to pause sync and choose manual lighting`
                : 'Local clock lighting sync disabled · Click to resume automatic time-of-day sync'
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              autoClockSync
                ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                : 'border-white/10 bg-white/5 text-slate-300 hover:border-amber-400/40 hover:bg-white/10'
            }`}
          >
            <Clock
              className={`h-3.5 w-3.5 shrink-0 ${autoClockSync ? 'text-emerald-400' : 'text-slate-400'}`}
              aria-hidden="true"
            />
            <span>{autoClockSync ? 'Clock Sync On' : 'Clock Sync Off'}</span>
          </button>
          {!autoClockSync && (
            <div
              data-testid="manual-lighting-control"
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 whitespace-nowrap shrink-0 text-amber-200"
            >
              <label
                htmlFor="manual-lighting-select"
                className="font-medium text-slate-300"
              >
                Lighting
              </label>
              <select
                id="manual-lighting-select"
                data-testid="manual-lighting-select"
                value={manualPhase}
                onChange={(e) => onManualPhaseChange(resolveShelfWeatherPhase(e.target.value))}
                aria-label="Manual Library Lighting"
                className="cursor-pointer rounded border border-white/10 bg-slate-950/80 px-1.5 py-0.5 text-xs font-medium text-amber-200 transition-colors hover:border-amber-400/40 focus:border-amber-400 focus:outline-none"
              >
                {SHELF_WEATHER_PHASE_LIST.map((preset) => (
                  <option key={preset.phase} value={preset.phase} className="bg-slate-900 text-slate-100">
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 whitespace-nowrap shrink-0">
            <SunDim className="h-3.5 w-3.5 text-amber-400/90" aria-hidden="true" />
            <label
              htmlFor="atmosphere-intensity-slider"
              className="font-medium text-slate-300"
            >
              Atmosphere
            </label>
            <input
              id="atmosphere-intensity-slider"
              type="range"
              min={MIN_ATMOSPHERE_INTENSITY}
              max={MAX_ATMOSPHERE_INTENSITY}
              step={5}
              value={atmosphereIntensity}
              aria-valuetext={`${atmosphereIntensity}%`}
              onChange={(e) => onAtmosphereChange(Number(e.target.value))}
              className="h-1.5 w-16 cursor-pointer accent-amber-400 sm:w-20 focus-visible:outline-2 focus-visible:outline-amber-400"
            />
            <span className="min-w-[3.2ch] text-right tabular-nums text-amber-300/95">
              {atmosphereIntensity}%
            </span>
          </div>
          <div
            data-testid="shelf-texture-control"
            data-shelf-texture={activeShelfTexture}
            title={activeShelfTexturePreset.description}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors ${
              activeShelfTexturePreset.imagePath
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-white/10 bg-white/5 text-slate-300'
            }`}
          >
            <ImageIcon
              className="h-3.5 w-3.5 shrink-0 text-amber-400/90"
              aria-hidden="true"
            />
            <label
              htmlFor="shelf-texture-select"
              className="font-medium text-slate-300"
            >
              Shelf Texture
            </label>
            <select
              id="shelf-texture-select"
              data-testid="shelf-texture-select"
              value={activeShelfTexture}
              onChange={(e) => onShelfTextureChange(resolveShelfTexture(e.target.value))}
              aria-label="Shelf Texture"
              className="cursor-pointer rounded border border-white/10 bg-slate-950/80 px-1.5 py-0.5 text-xs font-medium text-amber-200 transition-colors hover:border-amber-400/40 focus:border-amber-400 focus:outline-none"
            >
              {SHELF_TEXTURE_LIST.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-slate-900 text-slate-100">
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
          <div
            data-testid="audio-environment-control"
            data-audio-environment={activeAudioEnv}
            data-ambient-active={ambientActive ? 'true' : 'false'}
            title={
              soundMuted && activeAudioEnv !== 'library-silence'
                ? `${activeAudioPreset.label} paused while Audio is Off`
                : activeAudioPreset.description
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors ${
              ambientActive
                ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200'
                : 'border-white/10 bg-white/5 text-slate-300'
            }`}
          >
            <AudioEnvIcon
              className={`h-3.5 w-3.5 shrink-0 ${
                ambientActive
                  ? 'text-emerald-400'
                  : activeAudioEnv === 'library-silence'
                    ? 'text-amber-400/85'
                    : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <label
              htmlFor="audio-environment-select"
              className="font-medium text-slate-300"
            >
              Audio Environment
            </label>
            <select
              id="audio-environment-select"
              data-testid="audio-environment-select"
              value={activeAudioEnv}
              onChange={(e) => onAudioEnvironmentChange(resolveAudioEnvironment(e.target.value))}
              aria-label="Audio Environment"
              className="cursor-pointer rounded border border-white/10 bg-slate-950/80 px-1.5 py-0.5 text-xs font-medium text-amber-200 transition-colors hover:border-amber-400/40 focus:border-amber-400 focus:outline-none"
            >
              {AUDIO_ENVIRONMENT_LIST.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-slate-900 text-slate-100">
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={!soundMuted}
            aria-label={soundMuted ? 'Unmute page-flip and ambient audio' : 'Mute page-flip and ambient audio'}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 font-medium text-slate-300 whitespace-nowrap transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {soundMuted ? (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            )}
            {soundMuted ? 'Audio Off' : 'Audio On'}
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 font-medium text-slate-300 whitespace-nowrap transition-colors hover:bg-white/10 lg:hidden"
          >
            Guide
          </button>
        </div>
      </div>

      {/* Search & Category Segmented Controls */}
      <div className="mt-5 flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-900/65 p-3 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
        <form onSubmit={onSearchSubmit} className="flex flex-1 items-center gap-2">
          <div className="relative flex-1">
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
              placeholder="Search Gutenberg, Open Library, Archive, Google Books, or local..."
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
          className="shelf-scroll flex flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-950/60 p-1"
        >
          {filters.map((f) => {
            const active = activeSection === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectSection(f.id)}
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
        <React.Suspense fallback={<p role="status">Loading analytics…</p>}>
          <WorkspaceAnalyticsDashboard
            dailyLogs={dailyLogs}
            progressRecords={progressRecords}
            onClose={onToggleAnalytics}
          />
        </React.Suspense>
      )}
    </section>
  );
};
