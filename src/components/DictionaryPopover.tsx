import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Loader2,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import type { DictionaryLookupResult } from '../types/library';
import {
  type AnchorRect,
  computeDictionaryPopoverCoords,
} from '../services/dictionaryApi';

export interface DictionarySessionState {
  word: string;
  anchorRect: AnchorRect;
  mode: 'trigger' | 'lookup';
  isLoading: boolean;
  result: DictionaryLookupResult | null;
}

interface DictionaryPopoverProps {
  session: DictionarySessionState;
  onTriggerLookup: () => void;
  onRetryLookup: () => void;
  onClose: () => void;
}

export const DictionaryPopover: React.FC<DictionaryPopoverProps> = ({
  session,
  onTriggerLookup,
  onRetryLookup,
  onClose,
}) => {
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (session.mode === 'trigger') {
    const triggerWidth = Math.min(240, Math.max(150, session.word.length * 9 + 108));
    const triggerCoords = computeDictionaryPopoverCoords(
      session.anchorRect,
      viewport.width,
      viewport.height,
      triggerWidth,
      40
    );

    return (
      <div
        style={{ left: triggerCoords.left, top: triggerCoords.top }}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        className="fixed z-50"
      >
        <button
          type="button"
          data-testid="dictionary-lookup-trigger"
          onClick={onTriggerLookup}
          aria-label={`Define word ${session.word}`}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-400/55 bg-[#0B0F19]/95 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md transition-colors hover:border-amber-300 hover:bg-amber-500/20 hover:text-amber-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <BookOpen className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          <span>
            Define <span className="font-semibold text-white">&ldquo;{session.word}&rdquo;</span>
          </span>
        </button>
      </div>
    );
  }

  const cardWidth = Math.min(350, viewport.width - 24);
  const cardCoords = computeDictionaryPopoverCoords(
    session.anchorRect,
    viewport.width,
    viewport.height,
    cardWidth,
    310
  );

  const entry = session.result?.status === 'found' ? session.result.entry : null;

  const handlePlayPronunciation = () => {
    if (!entry?.audioUrl) return;
    try {
      setIsPlayingAudio(true);
      const audio = new Audio(entry.audioUrl);
      audio.onended = () => setIsPlayingAudio(false);
      audio.onerror = () => setIsPlayingAudio(false);
      void audio.play().catch(() => setIsPlayingAudio(false));
    } catch {
      setIsPlayingAudio(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={`Dictionary definition for ${session.word}`}
      data-testid="dictionary-popover"
      data-lookup-word={session.word}
      style={{
        left: cardCoords.left,
        top: cardCoords.top,
        width: cardWidth,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      className="fixed z-50 overflow-hidden rounded-xl border border-amber-500/35 bg-[#0B0F19]/95 text-slate-100 shadow-2xl backdrop-blur-xl"
    >
      {/* Popover Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 bg-slate-950/75 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4
              data-testid="dictionary-word-heading"
              className="font-display text-base font-bold tracking-wide text-amber-100"
            >
              {entry?.word || session.word}
            </h4>
            {entry?.phonetic && (
              <span
                data-testid="dictionary-phonetic"
                className="font-mono text-xs text-amber-300/85"
              >
                {entry.phonetic}
              </span>
            )}
            {entry?.audioUrl && (
              <button
                type="button"
                onClick={handlePlayPronunciation}
                aria-label={`Play pronunciation for ${entry.word}`}
                title="Listen to pronunciation"
                className={`rounded-md border p-1 transition-colors ${
                  isPlayingAudio
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/15 bg-white/5 text-slate-300 hover:border-amber-400/45 hover:text-amber-200'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">Free Dictionary Lookup</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          data-testid="dictionary-close-btn"
          aria-label="Close dictionary lookup"
          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Popover Body */}
      <div className="max-h-[250px] space-y-3 overflow-y-auto px-4 py-3 text-xs">
        {session.isLoading && (
          <div
            data-testid="dictionary-loading"
            className="flex items-center gap-2.5 py-6 text-slate-300"
          >
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" aria-hidden="true" />
            <span>Looking up &ldquo;{session.word}&rdquo;...</span>
          </div>
        )}

        {!session.isLoading && session.result?.status === 'not-found' && (
          <div data-testid="dictionary-not-found" className="py-3 text-slate-300">
            <p className="font-medium text-slate-100">No definition found</p>
            <p className="mt-1 leading-relaxed text-slate-400">
              {session.result.message}
            </p>
          </div>
        )}

        {!session.isLoading && session.result?.status === 'error' && (
          <div data-testid="dictionary-error" className="space-y-2.5 py-2 text-slate-300">
            <p className="text-rose-300">{session.result.message}</p>
            <button
              type="button"
              onClick={onRetryLookup}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry Lookup
            </button>
          </div>
        )}

        {!session.isLoading && entry && (
          <div data-testid="dictionary-definitions" className="space-y-3.5">
            {entry.meanings.map((meaning, mIdx) => (
              <div
                key={`${meaning.partOfSpeech}-${mIdx}`}
                className={mIdx > 0 ? 'border-t border-white/10 pt-3' : ''}
              >
                <span className="inline-block rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
                  {meaning.partOfSpeech}
                </span>

                <ol className="mt-2 space-y-2">
                  {meaning.definitions.map((def, dIdx) => (
                    <li key={dIdx} className="leading-relaxed text-slate-200">
                      <span className="mr-1.5 font-semibold text-amber-400/90 tabular-nums">
                        {dIdx + 1}.
                      </span>
                      <span>{def.definition}</span>
                      {def.example && (
                        <p className="mt-1 border-l-2 border-amber-500/30 pl-2 text-[11px] italic text-slate-400">
                          &ldquo;{def.example}&rdquo;
                        </p>
                      )}
                    </li>
                  ))}
                </ol>

                {meaning.synonyms.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-medium text-slate-400 uppercase">
                      Synonyms:
                    </span>
                    {meaning.synonyms.map((syn) => (
                      <span
                        key={syn}
                        className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {syn}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {entry.sourceUrl && /^https?:\/\//i.test(entry.sourceUrl) && (
              <div className="border-t border-white/10 pt-2">
                <a
                  href={entry.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 hover:text-amber-200 hover:underline"
                >
                  <span>Wiktionary entry</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
