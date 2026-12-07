import React from "react";
import {
  BookMarked,
  GraduationCap,
  Loader2,
  Play,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { SAMPLE_PASSAGES } from "../data/samples";
import { TeachingDepth } from "../types";

interface PassageComposerProps {
  inputText: string;
  onInputChange: (val: string) => void;
  depth: TeachingDepth;
  onDepthChange: (depth: TeachingDepth) => void;
  autoRead: boolean;
  onAutoReadChange: (val: boolean) => void;
  isAnalyzing: boolean;
  hasLesson: boolean;
  onSubmit: (textOverride?: string) => void;
  onCancel?: () => void;
}

const DEPTH_OPTIONS: Array<{ id: TeachingDepth; label: string }> = [
  { id: "simple", label: "Everyday Clear" },
  { id: "highschool", label: "Student Study" },
  { id: "university", label: "Professor Deep-Dive" },
  { id: "analogy", label: "Analogy-First" },
];

export const PassageComposer: React.FC<PassageComposerProps> = ({
  inputText,
  onInputChange,
  depth,
  onDepthChange,
  autoRead,
  onAutoReadChange,
  isAnalyzing,
  hasLesson,
  onSubmit,
  onCancel,
}) => {
  const charCount = inputText.trim().length;
  const wordCount = inputText.trim() ? inputText.trim().split(/\s+/).length : 0;

  return (
    <div id="samples-section" className="flex flex-col gap-12">
      {/* Main Hero & Paste-Text Workbench */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Copy */}
        <div className="lg:col-span-5 flex flex-col gap-5 pt-2">
          <h1 className="font-display text-3xl md:text-[42px] md:leading-[50px] font-bold tracking-[-0.02em] text-light-on-surface dark:text-dark-on-surface text-balance">
            Paste any text. Hear it read aloud and explained simply.
          </h1>
          <p className="font-prose text-[18px] md:text-[19px] leading-[30px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
            Drop in an academic paper, legal clause, or dense article. Riely reads it aloud at your pace, translates jargon into plain English, defines difficult words, and answers your questions mid-speech like a personal professor.
          </p>

          <div className="flex flex-col gap-3 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center gap-3">
              <RotateCcw
                className="w-5 h-5 text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Rewind, fast-forward, or repeat any sentence
              </span>
            </div>
            <div className="flex items-center gap-3">
              <BookMarked
                className="w-5 h-5 text-light-secondary dark:text-dark-secondary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Automatic highlights &amp; meanings for complicated words
              </span>
            </div>
            <div className="flex items-center gap-3">
              <GraduationCap
                className="w-5 h-5 text-light-tertiary dark:text-dark-tertiary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Pause anytime to ask your personal professor
              </span>
            </div>
          </div>

          {hasLesson && onCancel && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 text-sm font-semibold rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors whitespace-nowrap cursor-pointer"
              >
                Return to Active Lesson
              </button>
            </div>
          )}
        </div>

        {/* Right Paste-Text Composer */}
        <div className="lg:col-span-7">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
              <label
                htmlFor="passage-input"
                className="font-display text-base font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Paste your passage
              </label>

              <div className="flex items-center gap-4">
                <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {wordCount} words · {charCount}/15,000
                </span>
                <button
                  type="button"
                  onClick={() => onInputChange(SAMPLE_PASSAGES[0].text)}
                  className="text-xs font-semibold text-light-secondary dark:text-dark-secondary hover:underline whitespace-nowrap cursor-pointer"
                >
                  Insert sample text
                </button>
              </div>
            </div>

            <textarea
              id="passage-input"
              rows={8}
              value={inputText}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder="Paste an article, textbook chapter, research abstract, or anything you want read aloud and explained clearly..."
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 font-prose text-base leading-[26px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60 focus:border-light-primary dark:focus:border-dark-primary focus:ring-1 focus:ring-light-primary dark:focus:ring-dark-primary focus:outline-none resize-y"
            />

            {/* Explanation depth + Auto-read + Submit */}
            <div className="flex flex-col gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Explanation depth">
                <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                  Explain as:
                </span>
                {DEPTH_OPTIONS.map((opt) => {
                  const active = depth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onDepthChange(opt.id)}
                      className={`px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary"
                          : "border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <label className="inline-flex items-center gap-2 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoRead}
                    onChange={(e) => onAutoReadChange(e.target.checked)}
                    className="h-4 w-4 rounded border-light-outline-variant dark:border-dark-outline-variant accent-light-primary dark:accent-dark-primary cursor-pointer"
                  />
                  <Volume2 className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" />
                  <span>Start reading aloud automatically</span>
                </label>

                <div className="flex items-center gap-3">
                  {inputText.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => onInputChange("")}
                      disabled={isAnalyzing}
                      className="px-3 py-2 text-sm font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Clear
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={isAnalyzing || !inputText.trim()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed text-light-on-primary dark:bg-dark-primary dark:hover:bg-dark-primary-container dark:text-dark-on-primary dark:hover:text-dark-on-primary-container text-sm font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Preparing Lesson...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>Read &amp; Explain Text</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* Sample Passages Strip */}
      <section className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-xl font-semibold text-light-on-surface dark:text-dark-on-surface">
            Try a sample passage
          </h2>
          {hasLesson && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-xs font-semibold text-light-secondary dark:text-dark-secondary hover:underline cursor-pointer"
            >
              Open Reading Studio
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {SAMPLE_PASSAGES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => {
                onInputChange(sample.text);
                onSubmit(sample.text);
              }}
              className="text-left h-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col justify-between gap-3 transition-colors duration-100 hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low cursor-pointer disabled:opacity-60"
            >
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-base font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {sample.title}
                </h3>
                <p className="font-mono text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {sample.readingTime}
                </p>
              </div>
              <p className="font-prose text-sm leading-[22px] text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-3">
                {sample.text}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
