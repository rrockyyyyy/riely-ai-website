import React from "react";
import {
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react";
import { ProfessorVoice, ReadingMode } from "../types";

interface LecturePlayerProps {
  segmentIndex: number;
  totalSegments: number;
  segmentHeading: string;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  readingMode: ReadingMode;
  voice: ProfessorVoice;
  repeatSegment: boolean;
  onTogglePlay: () => void;
  onPrevSegment: () => void;
  onNextSegment: () => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onSeekAbsolute: (timeSeconds: number) => void;
  onRepeatNow: () => void;
  onToggleRepeatLoop: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onReadingModeChange: (mode: ReadingMode) => void;
  onVoiceChange: (voice: ProfessorVoice) => void;
  onPauseAndAsk: () => void;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

const VOICES: Array<{ id: ProfessorVoice; label: string }> = [
  { id: "Charon", label: "Charon (Warm Prof.)" },
  { id: "Kore", label: "Kore (Clear Mentor)" },
  { id: "Fenrir", label: "Fenrir (Engaging)" },
  { id: "Zephyr", label: "Zephyr (Calm Guide)" },
  { id: "Puck", label: "Puck (Lively Tutor)" },
];

const SPEEDS = [0.85, 1.0, 1.15, 1.35];

export const LecturePlayer: React.FC<LecturePlayerProps> = ({
  segmentIndex,
  totalSegments,
  segmentHeading,
  isPlaying,
  isLoadingAudio,
  currentTime,
  duration,
  playbackRate,
  readingMode,
  voice,
  repeatSegment,
  onTogglePlay,
  onPrevSegment,
  onNextSegment,
  onSeekRelative,
  onSeekAbsolute,
  onRepeatNow,
  onToggleRepeatLoop,
  onPlaybackRateChange,
  onReadingModeChange,
  onVoiceChange,
  onPauseAndAsk,
}) => {
  const safeDuration = duration > 0 ? duration : 1;
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 md:p-5">
      {/* Top row: current segment info + Ask During Speech action */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            <span>
              Segment {segmentIndex + 1} of {totalSegments}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {formatSeconds(currentTime)} / {formatSeconds(duration)}
            </span>
            {isLoadingAudio && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans font-semibold text-light-primary dark:text-dark-primary">
                  Preparing voice
                </span>
              </>
            )}
          </div>
          <div className="mt-0.5 font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
            {segmentHeading}
          </div>
        </div>

        <button
          type="button"
          onClick={onPauseAndAsk}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-light-secondary dark:text-dark-secondary bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-secondary dark:hover:border-dark-secondary rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Pause &amp; Ask Professor</span>
        </button>
      </div>

      {/* Scrubber bar */}
      <div className="mt-3.5 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 100}
          step={0.1}
          value={duration > 0 ? currentTime : 0}
          disabled={duration <= 0}
          onChange={(e) => onSeekAbsolute(Number(e.target.value))}
          aria-label="Lecture audio timeline"
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-light-primary dark:accent-dark-primary bg-light-surface-container-high dark:bg-dark-surface-container-high"
          style={{
            background: `linear-gradient(to right, #780026 ${progressPct}%, #E0BEC1 ${progressPct}%)`,
          }}
        />
      </div>

      {/* Transport controls + reading mode / voice / speed */}
      <div className="mt-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevSegment}
            disabled={segmentIndex <= 0}
            title="Previous segment"
            aria-label="Previous segment"
            className="h-10 w-10 inline-flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSeekRelative(-5)}
            title="Rewind 5 seconds"
            aria-label="Rewind 5 seconds"
            className="h-10 px-2.5 inline-flex items-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>-5s</span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause lecture" : "Play lecture"}
            className="h-10 px-4 inline-flex items-center gap-2 rounded bg-light-primary hover:bg-light-primary-container text-light-on-primary dark:bg-dark-primary dark:hover:bg-dark-primary-container dark:text-dark-on-primary dark:hover:text-dark-on-primary-container text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isLoadingAudio ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>{isPlaying ? "Pause" : "Read Aloud"}</span>
          </button>

          <button
            type="button"
            onClick={() => onSeekRelative(5)}
            title="Forward 5 seconds"
            aria-label="Forward 5 seconds"
            className="h-10 px-2.5 inline-flex items-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0"
          >
            <span>+5s</span>
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onNextSegment}
            disabled={segmentIndex >= totalSegments - 1}
            title="Next segment"
            aria-label="Next segment"
            className="h-10 w-10 inline-flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onRepeatNow}
            title="Replay this segment from the beginning"
            className="h-10 px-3 inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={onToggleRepeatLoop}
            title="Auto-loop current segment"
            className={`h-10 px-2.5 inline-flex items-center rounded border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              repeatSegment
                ? "bg-light-surface-container border-light-primary text-light-primary dark:bg-dark-surface-container-high dark:border-dark-primary dark:text-dark-primary"
                : "bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
            }`}
          >
            {repeatSegment ? "Loop: On" : "Loop: Off"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-light-surface-container-low dark:bg-dark-surface-container rounded border border-light-outline-variant dark:border-dark-outline-variant">
            {(
              [
                { id: "teach", label: "Explain" },
                { id: "both", label: "Read + Explain" },
                { id: "original", label: "Original" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onReadingModeChange(m.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  readingMode === m.id
                    ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-0.5 bg-light-surface-container-low dark:bg-dark-surface-container rounded border border-light-outline-variant dark:border-dark-outline-variant">
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onPlaybackRateChange(spd)}
                className={`px-2 py-1.5 text-xs font-mono tabular-nums rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  playbackRate === spd
                    ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-semibold"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded text-xs text-light-on-surface dark:text-dark-on-surface">
            <Volume2 className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" />
            <select
              aria-label="Professor Voice"
              value={voice}
              onChange={(e) => onVoiceChange(e.target.value as ProfessorVoice)}
              className="bg-transparent text-xs font-semibold text-light-on-surface dark:text-dark-on-surface focus:outline-none cursor-pointer"
            >
              {VOICES.map((v) => (
                <option
                  key={v.id}
                  value={v.id}
                  className="bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
                >
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
};
