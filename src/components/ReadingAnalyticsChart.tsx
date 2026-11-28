import React, { useMemo, useState } from 'react';
import * as d3 from 'd3';
import { BarChart3 } from 'lucide-react';
import type { DailyReadingAnalyticsPoint, GoalPeriod } from '../types/library';
import { computeAnalyticsOverview } from '../utils/bookHelpers';

interface ReadingAnalyticsChartProps {
  series: DailyReadingAnalyticsPoint[];
  period: GoalPeriod;
  targetPages: number;
}

const CHART_WIDTH = 540;
const CHART_HEIGHT = 176;
const MARGIN = { top: 22, right: 14, bottom: 28, left: 36 };

export const ReadingAnalyticsChart: React.FC<ReadingAnalyticsChartProps> = ({
  series,
  period,
  targetPages,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const overview = useMemo(() => computeAnalyticsOverview(series), [series]);

  const innerWidth = CHART_WIDTH - MARGIN.left - MARGIN.right;
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

  const { xScale, yScale, yTicks, yMax, showGoalLine } = useMemo(() => {
    const rawMax = d3.max(series, (d) => d.pagesRead) ?? 0;
    const goalLineCandidate = period === 'daily' ? targetPages : 0;
    const showLine =
      period === 'daily' &&
      goalLineCandidate > 0 &&
      rawMax > 0 &&
      goalLineCandidate <= Math.max(rawMax * 1.4, 8);

    const upperBound = Math.max(
      4,
      rawMax,
      showLine ? goalLineCandidate : 0
    );

    const x = d3
      .scaleBand<string>()
      .domain(series.map((d) => d.dateKey))
      .range([0, innerWidth])
      .padding(0.34);

    const y = d3
      .scaleLinear()
      .domain([0, upperBound])
      .nice(4)
      .range([innerHeight, 0]);

    const ticks = y
      .ticks(4)
      .filter((t) => Number.isInteger(t) && t >= 0);

    return {
      xScale: x,
      yScale: y,
      yTicks: ticks.length > 0 ? ticks : [0, Math.round(upperBound)],
      yMax: y.domain()[1] || upperBound,
      showGoalLine: showLine,
    };
  }, [series, period, targetPages, innerWidth, innerHeight]);

  const hoveredPoint = useMemo(
    () => series.find((d) => d.dateKey === hoveredKey) || null,
    [series, hoveredKey]
  );

  return (
    <section
      aria-labelledby="reading-analytics-heading"
      className="mt-4 rounded-xl border border-white/10 bg-slate-950/55 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h3
            id="reading-analytics-heading"
            className="text-xs font-semibold tracking-wide text-slate-100 uppercase"
          >
            Reading Analytics
          </h3>
          <span className="text-[11px] text-slate-400">
            Last 7 days
          </span>
        </div>

        <div className="text-[11px] text-slate-300 tabular-nums">
          {hoveredPoint ? (
            <span className="text-amber-300">
              {hoveredPoint.fullDateLabel}:{' '}
              <strong>
                {hoveredPoint.pagesRead}{' '}
                {hoveredPoint.pagesRead === 1 ? 'page' : 'pages'}
              </strong>
              {hoveredPoint.booksCount > 0
                ? ` across ${hoveredPoint.booksCount} ${
                    hoveredPoint.booksCount === 1 ? 'book' : 'books'
                  }`
                : ''}
            </span>
          ) : (
            <span>
              7d total:{' '}
              <strong className="text-amber-300">
                {overview.totalPages}p
              </strong>{' '}
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>{' '}
              Avg:{' '}
              <strong className="text-slate-100">
                {overview.averagePerDay}p/day
              </strong>
            </span>
          )}
        </div>
      </div>

      <div className="mt-3">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="h-44 w-full overflow-visible select-none"
          role="img"
          aria-label={`Bar chart showing pages read per day for the last 7 days, totaling ${overview.totalPages} pages`}
        >
          <defs>
            <linearGradient id="nexshelf-bar-amber" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0.88" />
            </linearGradient>
            <linearGradient id="nexshelf-bar-emerald" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.9" />
            </linearGradient>
          </defs>

          <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
            {/* Horizontal grid lines & Y-axis labels */}
            {yTicks.map((tick) => {
              const yPos = yScale(tick);
              return (
                <g key={`y-${tick}`} transform={`translate(0,${yPos})`}>
                  <line
                    x1={0}
                    x2={innerWidth}
                    y1={0}
                    y2={0}
                    stroke={
                      tick === 0
                        ? 'rgba(255,255,255,0.14)'
                        : 'rgba(255,255,255,0.06)'
                    }
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={-8}
                    y={3.5}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px]"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Optional Daily Target Dashed Reference Line */}
            {showGoalLine && targetPages <= yMax && (
              <g transform={`translate(0,${yScale(targetPages)})`}>
                <line
                  x1={0}
                  x2={innerWidth}
                  y1={0}
                  y2={0}
                  stroke="#10B981"
                  strokeOpacity={0.55}
                  strokeWidth={1.25}
                  strokeDasharray="4 3"
                />
                <text
                  x={innerWidth}
                  y={-5}
                  textAnchor="end"
                  className="fill-emerald-300 text-[9.5px] font-medium"
                >
                  Goal ({targetPages}p)
                </text>
              </g>
            )}

            {/* Day Columns & D3 Band Bars */}
            {series.map((point) => {
              const bandX = xScale(point.dateKey) ?? 0;
              const bandW = xScale.bandwidth();
              const barY = yScale(point.pagesRead);
              const barH = Math.max(0, innerHeight - barY);
              const isHovered = hoveredKey === point.dateKey;
              const metDailyGoal =
                period === 'daily' &&
                point.pagesRead >= targetPages &&
                point.pagesRead > 0;

              return (
                <g
                  key={point.dateKey}
                  transform={`translate(${bandX},0)`}
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${point.fullDateLabel}: ${point.pagesRead} ${
                    point.pagesRead === 1 ? 'page' : 'pages'
                  } read`}
                  onMouseEnter={() => setHoveredKey(point.dateKey)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(point.dateKey)}
                  onBlur={() => setHoveredKey(null)}
                  className="cursor-pointer outline-none"
                >
                  {/* Full-column track */}
                  <rect
                    x={0}
                    y={0}
                    width={bandW}
                    height={innerHeight}
                    rx={5}
                    fill={
                      isHovered
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(255,255,255,0.025)'
                    }
                  />

                  {/* Zero-page subtle baseline cap */}
                  {point.pagesRead === 0 && (
                    <rect
                      x={0}
                      y={innerHeight - 2}
                      width={bandW}
                      height={2}
                      rx={1}
                      fill={
                        point.isToday
                          ? 'rgba(245, 158, 11, 0.45)'
                          : 'rgba(148, 163, 184, 0.28)'
                      }
                    />
                  )}

                  {/* Data Bar */}
                  {point.pagesRead > 0 && (
                    <rect
                      x={0}
                      y={barY}
                      width={bandW}
                      height={Math.max(4, barH)}
                      rx={5}
                      fill={
                        metDailyGoal
                          ? 'url(#nexshelf-bar-emerald)'
                          : 'url(#nexshelf-bar-amber)'
                      }
                      opacity={hoveredKey && !isHovered ? 0.65 : 1}
                      stroke={isHovered ? '#FDE68A' : 'none'}
                      strokeWidth={isHovered ? 1.25 : 0}
                    />
                  )}

                  {/* Value readout above non-zero bar */}
                  {point.pagesRead > 0 && (
                    <text
                      x={bandW / 2}
                      y={Math.max(-4, barY - 6)}
                      textAnchor="middle"
                      className={`text-[10.5px] font-semibold ${
                        metDailyGoal ? 'fill-emerald-300' : 'fill-amber-200'
                      }`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {point.pagesRead}
                    </text>
                  )}

                  {/* X-axis day label */}
                  <text
                    x={bandW / 2}
                    y={innerHeight + 17}
                    textAnchor="middle"
                    className={`text-[10.5px] ${
                      point.isToday
                        ? 'fill-amber-300 font-semibold'
                        : isHovered
                          ? 'fill-slate-100 font-medium'
                          : 'fill-slate-400'
                    }`}
                  >
                    {point.dayLabel}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {overview.totalPages === 0 && (
        <p className="mt-1 text-[11px] text-slate-400">
          Turn pages inside any book to log daily reading activity in IndexedDB.
        </p>
      )}
    </section>
  );
};
