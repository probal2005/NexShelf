import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Clock,
  Flame,
  X,
} from 'lucide-react';
import type {
  DailyReadingLog,
  MonthlyReadingAnalyticsPoint,
  ReadingProgress,
} from '../types/library';
import {
  buildHeatmapWeeks,
  buildMonthlyReadingAnalytics,
  computeMonthlyAnalyticsOverview,
  formatDurationSummary,
} from '../utils/bookHelpers';

interface WorkspaceAnalyticsDashboardProps {
  dailyLogs: DailyReadingLog[];
  progressRecords: ReadingProgress[];
  onClose: () => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: MonthlyReadingAnalyticsPoint;
  }>;
}

const WEEKDAY_AXIS_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const HEATMAP_CELL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'border-white/10 bg-slate-800/75 text-slate-500 hover:border-slate-500/70',
  1: 'border-amber-500/35 bg-amber-950/75 text-amber-200 hover:border-amber-400/70',
  2: 'border-amber-500/50 bg-amber-800/65 text-amber-100 hover:border-amber-300/80',
  3: 'border-amber-400/70 bg-amber-600/80 text-slate-950 hover:border-amber-200',
  4: 'border-emerald-400/80 bg-emerald-500/85 text-slate-950 hover:border-emerald-200',
};

function formatDetailedDuration(point: MonthlyReadingAnalyticsPoint): string {
  if (point.durationSeconds <= 0) return '0m';
  if (point.durationSeconds < 60) return `${point.durationSeconds}s`;
  return formatDurationSummary(point.durationMinutes);
}

const DurationTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-amber-500/35 bg-slate-950/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
      <p className="font-semibold text-slate-100">{point.fullDateLabel}</p>
      <p className="mt-1 tabular-nums text-amber-300">
        Duration: <strong>{formatDetailedDuration(point)}</strong>
      </p>
      <p className="tabular-nums text-slate-300">
        Pages: <strong>{point.pagesRead}</strong>
      </p>
    </div>
  );
};

const PagesTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-amber-500/35 bg-slate-950/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
      <p className="font-semibold text-slate-100">{point.fullDateLabel}</p>
      <p className="mt-1 tabular-nums text-emerald-300">
        Completed: <strong>{point.pagesRead} {point.pagesRead === 1 ? 'page' : 'pages'}</strong>
      </p>
      <p className="tabular-nums text-slate-300">
        Books touched: <strong>{point.booksCount}</strong>
      </p>
    </div>
  );
};

export const WorkspaceAnalyticsDashboard: React.FC<WorkspaceAnalyticsDashboardProps> = ({
  dailyLogs,
  progressRecords,
  onClose,
}) => {
  const [rangeDays, setRangeDays] = useState<14 | 30>(30);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const monthlySeries = useMemo(
    () => buildMonthlyReadingAnalytics(dailyLogs, progressRecords, 30),
    [dailyLogs, progressRecords]
  );

  const chartSeries = useMemo(
    () => (rangeDays === 14 ? monthlySeries.slice(-14) : monthlySeries),
    [monthlySeries, rangeDays]
  );

  const overview = useMemo(
    () => computeMonthlyAnalyticsOverview(monthlySeries),
    [monthlySeries]
  );

  const heatmapWeeks = useMemo(
    () => buildHeatmapWeeks(monthlySeries),
    [monthlySeries]
  );

  const selectedPoint = useMemo(() => {
    if (selectedDateKey) {
      const found = monthlySeries.find((pt) => pt.dateKey === selectedDateKey);
      if (found) return found;
    }
    return monthlySeries[monthlySeries.length - 1] || null;
  }, [monthlySeries, selectedDateKey]);

  return (
    <section
      data-testid="reading-analytics-dashboard"
      aria-labelledby="workspace-analytics-title"
      className="mt-4 rounded-xl border border-amber-500/25 bg-slate-950/80 p-4 shadow-2xl backdrop-blur-md sm:p-5"
    >
      {/* Header & Range Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2
              id="workspace-analytics-title"
              className="font-display text-base font-semibold tracking-tight text-slate-100 sm:text-lg"
            >
              Reading Analytics
            </h2>
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-amber-300 uppercase">
              Last 30 Days
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Track daily reading duration, pages completed, and your 30-day reading cadence.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Chart timeframe"
            className="inline-flex rounded-lg border border-white/10 bg-slate-900/90 p-0.5 text-xs"
          >
            <button
              type="button"
              data-testid="analytics-range-14"
              onClick={() => setRangeDays(14)}
              aria-pressed={rangeDays === 14}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                rangeDays === 14
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              14d
            </button>
            <button
              type="button"
              data-testid="analytics-range-30"
              onClick={() => setRangeDays(30)}
              aria-pressed={rangeDays === 30}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                rangeDays === 30
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              30d
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="close-analytics-dashboard"
            aria-label="Close Reading Analytics dashboard"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 transition-colors hover:border-amber-400/40 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-white/10 bg-slate-900/65 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Reading Duration</span>
            <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          </div>
          <p
            data-testid="analytics-total-duration"
            className="mt-1 text-lg font-semibold tabular-nums text-amber-300"
          >
            {formatDurationSummary(overview.totalDurationMinutes)}
          </p>
          <p className="text-[11px] tabular-nums text-slate-400">
            {overview.averageMinutesPerDay}m / day avg
          </p>
        </div>

        <div className="rounded-lg border border-white/10 bg-slate-900/65 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Pages Completed</span>
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          </div>
          <p
            data-testid="analytics-total-pages"
            className="mt-1 text-lg font-semibold tabular-nums text-slate-100"
          >
            {overview.totalPages}p
          </p>
          <p className="text-[11px] tabular-nums text-slate-400">
            {overview.averagePagesPerDay}p / day avg
          </p>
        </div>

        <div className="rounded-lg border border-white/10 bg-slate-900/65 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Active Days</span>
            <CalendarDays className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          </div>
          <p
            data-testid="analytics-active-days"
            className="mt-1 text-lg font-semibold tabular-nums text-slate-100"
          >
            {overview.activeDays}{' '}
            <span className="text-xs font-normal text-slate-400">/ 30</span>
          </p>
          <p className="text-[11px] text-slate-400">Past month consistency</p>
        </div>

        <div className="rounded-lg border border-white/10 bg-slate-900/65 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Current Streak</span>
            <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
          </div>
          <p
            data-testid="analytics-streak-days"
            className="mt-1 text-lg font-semibold tabular-nums text-slate-100"
          >
            {overview.currentStreakDays}d
          </p>
          <p className="text-[11px] tabular-nums text-slate-400">
            Best: {overview.longestStreakDays}d
          </p>
        </div>
      </div>

      {/* Recharts Visualizations: Reading Duration & Pages Completed */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Reading Duration Area Chart */}
        <div
          data-testid="duration-analytics-chart"
          className="min-w-0 rounded-xl border border-white/10 bg-slate-900/55 p-3.5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
              Reading Duration ({rangeDays}d)
            </h3>
            <span className="text-[11px] text-slate-400">Minutes / day</span>
          </div>
          <div className="h-[200px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={200} minWidth={180}>
              <AreaChart
                data={chartSeries}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="nexshelfDurationFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#D97706" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.07)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDateLabel"
                  tick={{ fill: '#94A3B8', fontSize: 10 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={22}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#94A3B8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  unit="m"
                />
                <Tooltip content={<DurationTooltip />} />
                <Area
                  type="monotone"
                  dataKey="durationMinutes"
                  name="Reading Duration"
                  stroke="#FBBF24"
                  strokeWidth={2}
                  fill="url(#nexshelfDurationFill)"
                  activeDot={{
                    r: 4,
                    fill: '#FDE68A',
                    stroke: '#B45309',
                    strokeWidth: 1.5,
                  }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pages Completed Per Day Bar Chart */}
        <div
          data-testid="pages-analytics-chart"
          className="min-w-0 rounded-xl border border-white/10 bg-slate-900/55 p-3.5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
              Pages Completed ({rangeDays}d)
            </h3>
            <span className="text-[11px] text-slate-400">Pages / day</span>
          </div>
          <div className="h-[200px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={200} minWidth={180}>
              <BarChart
                data={chartSeries}
                margin={{ top: 10, right: 12, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.07)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDateLabel"
                  tick={{ fill: '#94A3B8', fontSize: 10 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={22}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#94A3B8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<PagesTooltip />}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Bar
                  dataKey="pagesRead"
                  name="Pages Completed"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                >
                  {chartSeries.map((entry) => (
                    <Cell
                      key={entry.dateKey}
                      fill={
                        entry.pagesRead === 0
                          ? 'rgba(148, 163, 184, 0.16)'
                          : entry.isToday
                            ? '#10B981'
                            : '#F59E0B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 30-Day Reading Frequency Heatmap */}
      <div
        data-testid="reading-frequency-heatmap"
        className="mt-4 rounded-xl border border-white/10 bg-slate-900/55 p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
              Reading Frequency Heatmap
            </h3>
            <span className="text-[11px] text-slate-400">
              Last 30 days · Sun–Sat cadence
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={`legend-${lvl}`}
                aria-hidden="true"
                className={`inline-block h-3.5 w-3.5 rounded border ${HEATMAP_CELL_CLASSES[lvl]}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="mt-3.5 flex flex-col gap-4 lg:flex-row lg:items-stretch lg:justify-between">
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex items-start gap-2.5">
              {/* Weekday vertical labels */}
              <div className="grid grid-rows-7 gap-1.5 pt-0.5 text-[10px] text-slate-400">
                {WEEKDAY_AXIS_LABELS.map((day, idx) => (
                  <span
                    key={day}
                    className={`flex h-7 items-center leading-none sm:h-8 ${
                      idx % 2 === 1 ? 'opacity-100' : 'opacity-65'
                    }`}
                  >
                    {day}
                  </span>
                ))}
              </div>

              {/* Chronological Sun-Sat week columns */}
              <div className="flex items-start gap-2">
                {heatmapWeeks.map((week, wIdx) => (
                  <div key={`week-${wIdx}`} className="grid grid-rows-7 gap-1.5">
                    {week.map((day, dIdx) => {
                      if (!day) {
                        return (
                          <div
                            key={`empty-${wIdx}-${dIdx}`}
                            aria-hidden="true"
                            className="h-7 w-7 rounded border border-transparent bg-transparent sm:h-8 sm:w-8"
                          />
                        );
                      }
                      const isSelected = selectedPoint?.dateKey === day.dateKey;
                      const dayNum = day.dateKey.slice(-2).replace(/^0/, '');
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          data-testid="heatmap-day-cell"
                          data-date={day.dateKey}
                          data-intensity={day.intensityLevel}
                          onClick={() => setSelectedDateKey(day.dateKey)}
                          onMouseEnter={() => setSelectedDateKey(day.dateKey)}
                          onFocus={() => setSelectedDateKey(day.dateKey)}
                          aria-label={`${day.fullDateLabel}: ${day.pagesRead} pages, ${formatDetailedDuration(day)}`}
                          title={`${day.fullDateLabel} · ${day.pagesRead} pages · ${formatDetailedDuration(day)}`}
                          className={`flex h-7 w-7 items-center justify-center rounded border text-[11px] font-medium tabular-nums transition-all sm:h-8 sm:w-8 ${
                            HEATMAP_CELL_CLASSES[day.intensityLevel]
                          } ${
                            isSelected
                              ? 'ring-2 ring-amber-300 ring-offset-1 ring-offset-slate-950'
                              : ''
                          }`}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Selected Day Activity Card */}
          {selectedPoint && (
            <div className="flex flex-1 flex-col justify-between rounded-lg border border-white/10 bg-slate-950/65 p-3.5 lg:max-w-md">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
                    Selected Day Activity
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                      selectedPoint.intensityLevel === 0
                        ? 'border-white/10 bg-white/5 text-slate-400'
                        : selectedPoint.intensityLevel >= 4
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {selectedPoint.intensityLevel === 0
                      ? 'Rest Day'
                      : selectedPoint.intensityLevel === 1
                        ? 'Light Session'
                        : selectedPoint.intensityLevel === 2
                          ? 'Steady Pace'
                          : selectedPoint.intensityLevel === 3
                            ? 'Deep Focus'
                            : 'Peak Cadence'}
                  </span>
                </div>

                <p
                  data-testid="heatmap-selected-detail"
                  className="mt-2 text-sm font-semibold tabular-nums text-slate-100"
                >
                  <span className="text-amber-300">
                    {selectedPoint.fullDateLabel}:
                  </span>{' '}
                  {selectedPoint.pagesRead}{' '}
                  {selectedPoint.pagesRead === 1 ? 'page' : 'pages'} ·{' '}
                  {formatDetailedDuration(selectedPoint)}
                  {selectedPoint.booksCount > 0
                    ? ` · ${selectedPoint.booksCount} ${
                        selectedPoint.booksCount === 1 ? 'book' : 'books'
                      }`
                    : ''}
                </p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Pages</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-slate-100">
                      {selectedPoint.pagesRead}p
                    </p>
                  </div>
                  <div className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Duration</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-amber-300">
                      {formatDetailedDuration(selectedPoint)}
                    </p>
                  </div>
                  <div className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Volumes</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-emerald-300">
                      {selectedPoint.booksCount}
                    </p>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[11px] text-slate-400">
                Select or hover any day cell to inspect your daily reading duration and page volume.
              </p>
            </div>
          )}
        </div>

        {overview.activeDays === 0 && (
          <p className="mt-2.5 text-[11px] text-slate-400">
            Open any book and turn pages to start populating reading duration, pages completed, and daily heatmap cells.
          </p>
        )}
      </div>
    </section>
  );
};
