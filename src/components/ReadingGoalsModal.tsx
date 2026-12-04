import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Target, X } from 'lucide-react';
import type {
  Book,
  DailyReadingLog,
  GoalPeriod,
  ReadingGoal,
  ReadingProgress,
} from '../types/library';
import {
  buildLastSevenDaysAnalytics,
  computeReadingGoalSummary,
  getPagesReadFromProgress,
  isTimestampInGoalWindow,
  MAX_GOAL_PAGES,
  MIN_GOAL_PAGES,
} from '../utils/bookHelpers';
import { ReadingAnalyticsChart } from './ReadingAnalyticsChart';

interface ReadingGoalsModalProps {
  goal: ReadingGoal;
  progressMap: Record<string, ReadingProgress>;
  dailyLogs: DailyReadingLog[];
  books: Book[];
  onSaveGoal: (period: GoalPeriod, targetPages: number) => Promise<void>;
  onClose: () => void;
}

const DAILY_PRESETS = [10, 20, 35, 50];
const WEEKLY_PRESETS = [50, 100, 150, 250];

export const ReadingGoalsModal: React.FC<ReadingGoalsModalProps> = ({
  goal,
  progressMap,
  dailyLogs,
  books,
  onSaveGoal,
  onClose,
}) => {
  const [period, setPeriod] = useState<GoalPeriod>(goal.period);
  const [targetInput, setTargetInput] = useState<string>(String(goal.targetPages));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const parsedTarget = Number(targetInput);
  const previewTarget =
    Number.isFinite(parsedTarget) && parsedTarget >= MIN_GOAL_PAGES
      ? Math.min(MAX_GOAL_PAGES, Math.round(parsedTarget))
      : goal.targetPages;

  const progressRecords = useMemo(() => Object.values(progressMap), [progressMap]);

  const previewSummary = useMemo(
    () =>
      computeReadingGoalSummary(progressRecords, {
        period,
        targetPages: previewTarget,
        updatedAt: goal.updatedAt,
      }),
    [progressRecords, period, previewTarget, goal.updatedAt]
  );

  const weeklyAnalytics = useMemo(
    () => buildLastSevenDaysAnalytics(dailyLogs, progressRecords),
    [dailyLogs, progressRecords]
  );

  const activeBookBreakdown = useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b]));
    return progressRecords
      .filter((r) => isTimestampInGoalWindow(r.updatedAt, period))
      .map((r) => ({
        bookId: r.bookId,
        title: byId.get(r.bookId)?.title || 'Archived Volume',
        author: byId.get(r.bookId)?.author || '',
        pagesRead: getPagesReadFromProgress(r),
        updatedAt: r.updatedAt,
      }))
      .filter((item) => item.pagesRead > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 5);
  }, [books, progressRecords, period]);

  const handlePeriodSwitch = (nextPeriod: GoalPeriod) => {
    setPeriod(nextPeriod);
    setErrorMsg(null);
    if (nextPeriod === 'weekly' && parsedTarget <= 35) {
      setTargetInput('100');
    } else if (nextPeriod === 'daily' && parsedTarget >= 80) {
      setTargetInput('20');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(targetInput);
    if (
      !targetInput.trim() ||
      !Number.isFinite(numeric) ||
      numeric < MIN_GOAL_PAGES ||
      numeric > MAX_GOAL_PAGES
    ) {
      setErrorMsg(
        `Please enter a target between ${MIN_GOAL_PAGES} and ${MAX_GOAL_PAGES} pages.`
      );
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    await onSaveGoal(period, Math.round(numeric));
    setIsSaving(false);
    onClose();
  };

  const presets = period === 'daily' ? DAILY_PRESETS : WEEKLY_PRESETS;
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference - (previewSummary.percent / 100) * ringCircumference;
  const goalComplete = previewSummary.percent >= 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reading-goals-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#0E1422] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2
              id="reading-goals-modal-title"
              className="font-display text-xl font-semibold text-slate-100"
            >
              Reading Goals
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Track your daily or weekly page-read cadence from IndexedDB reading progress.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Reading Goals dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Progress Ring Summary */}
        <div className="mt-5 flex items-center gap-5 rounded-xl border border-white/10 bg-slate-950/55 p-4">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
            <svg
              className="h-20 w-20 -rotate-90"
              viewBox="0 0 80 80"
              aria-hidden="true"
            >
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                fill="none"
                stroke="rgba(255, 255, 255, 0.1)"
                strokeWidth="6"
              />
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                fill="none"
                stroke={goalComplete ? '#10B981' : '#F59E0B'}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-[stroke-dashoffset,stroke] duration-300"
              />
            </svg>
            <span
              className={`absolute text-sm font-semibold tabular-nums ${
                goalComplete ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {previewSummary.percent}%
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-100 tabular-nums">
              {previewSummary.pagesRead} of {previewSummary.targetPages} pages{' '}
              <span className="font-normal text-slate-400">
                ({period === 'daily' ? 'today' : 'past 7 days'})
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {goalComplete ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Target reached across {previewSummary.activeBooksCount}{' '}
                  {previewSummary.activeBooksCount === 1 ? 'volume' : 'volumes'}.
                </span>
              ) : (
                <span className="tabular-nums">
                  {previewSummary.remainingPages} pages remaining to reach your{' '}
                  {period} goal.
                </span>
              )}
            </p>
          </div>
        </div>

        <ReadingAnalyticsChart
          series={weeklyAnalytics}
          period={period}
          targetPages={previewTarget}
        />

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Cadence Switcher */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Goal Cadence
            </span>
            <div
              role="group"
              aria-label="Reading goal cadence"
              className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-white/10 bg-slate-950/65 p-1"
            >
              {(['daily', 'weekly'] as GoalPeriod[]).map((option) => {
                const active = period === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePeriodSwitch(option)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {option === 'daily' ? 'Daily Target' : 'Weekly Target'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Numeric Input & Presets */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="reading-goal-target"
                className="text-xs font-medium text-slate-300"
              >
                Pages to Read ({MIN_GOAL_PAGES}–{MAX_GOAL_PAGES})
              </label>
              <span className="text-[11px] text-slate-400">
                Quick presets
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[120px] flex-1">
                <Target
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-amber-400/80"
                  aria-hidden="true"
                />
                <input
                  id="reading-goal-target"
                  type="number"
                  min={MIN_GOAL_PAGES}
                  max={MAX_GOAL_PAGES}
                  step={1}
                  value={targetInput}
                  onChange={(e) => {
                    setTargetInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full rounded-lg border border-white/10 bg-slate-950/80 py-2 pr-3 pl-9 text-sm text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {presets.map((preset) => {
                  const isSelected = Number(targetInput) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setTargetInput(String(preset));
                        setErrorMsg(null);
                      }}
                      className={`rounded-md border px-2.5 py-2 text-xs font-medium tabular-nums transition-colors ${
                        isSelected
                          ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {preset}p
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Window Book Breakdown */}
          <div className="border-t border-white/10 pt-3.5">
            <h3 className="text-xs font-medium text-slate-300">
              Recent Activity ({period === 'daily' ? 'Today' : 'Past 7 Days'})
            </h3>
            {activeBookBreakdown.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-400">
                Open any book and turn pages to count toward your {period} goal.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {activeBookBreakdown.map((item) => (
                  <li
                    key={item.bookId}
                    className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/45 px-3 py-1.5 text-xs"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 text-slate-200">
                      <BookOpen
                        className="h-3.5 w-3.5 shrink-0 text-amber-400/80"
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{item.title}</span>
                    </span>
                    <span className="shrink-0 text-amber-300 tabular-nums">
                      {item.pagesRead} {item.pagesRead === 1 ? 'page' : 'pages'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : 'Save Goal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
