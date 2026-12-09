import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  FileText,
  GraduationCap,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { SAMPLE_PASSAGES } from "../data/samples";
import { TeachingDepth } from "../types";

export const MAX_PASSAGE_CHARS = 1_000_000;
const MAX_DOCX_BYTES = 12 * 1024 * 1024;
const DOCX_AUTO_ANALYZE_KEY = "riely_docx_auto_analyze";
const DOCX_CLEAN_WHITESPACE_KEY = "riely_docx_clean_whitespace";

interface PassageComposerProps {
  inputText: string;
  onInputChange: (val: string) => void;
  depth: TeachingDepth;
  onDepthChange: (depth: TeachingDepth) => void;
  autoRead: boolean;
  onAutoReadChange: (val: boolean) => void;
  isAnalyzing: boolean;
  hasLesson: boolean;
  onGetAuthToken: () => Promise<string>;
  onSubmit: (textOverride?: string) => void;
  onCancel?: () => void;
}

const DEPTH_OPTIONS: Array<{ id: TeachingDepth; label: string }> = [
  { id: "simple", label: "Everyday Clear" },
  { id: "highschool", label: "Student Study" },
  { id: "university", label: "Professor Deep-Dive" },
  { id: "analogy", label: "Analogy-First" },
];

function readBooleanPreference(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "true";
  } catch {
    return fallback;
  }
}

export const PassageComposer: React.FC<PassageComposerProps> = ({
  inputText,
  onInputChange,
  depth,
  onDepthChange,
  autoRead,
  onAutoReadChange,
  isAnalyzing,
  hasLesson,
  onGetAuthToken,
  onSubmit,
  onCancel,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isUploadingDocx, setIsUploadingDocx] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [showDocxSettings, setShowDocxSettings] = useState<boolean>(false);
  const [loadedDocxMeta, setLoadedDocxMeta] = useState<{
    fileName: string;
    charCount: number;
    wordCount: number;
    truncated: boolean;
    originalCharCount: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [autoAnalyzeDocx, setAutoAnalyzeDocx] = useState<boolean>(() =>
    readBooleanPreference(DOCX_AUTO_ANALYZE_KEY, false)
  );
  const [cleanDocxWhitespace, setCleanDocxWhitespace] = useState<boolean>(() =>
    readBooleanPreference(DOCX_CLEAN_WHITESPACE_KEY, true)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        DOCX_AUTO_ANALYZE_KEY,
        String(autoAnalyzeDocx)
      );
    } catch {
      // Ignore storage errors
    }
  }, [autoAnalyzeDocx]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        DOCX_CLEAN_WHITESPACE_KEY,
        String(cleanDocxWhitespace)
      );
    } catch {
      // Ignore storage errors
    }
  }, [cleanDocxWhitespace]);

  const charCount = inputText.trim().length;
  const wordCount = inputText.trim() ? inputText.trim().split(/\s+/).length : 0;
  const isOverLimit = charCount > MAX_PASSAGE_CHARS;

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Could not read the selected file."));
        }
      };
      reader.onerror = () => reject(new Error("Failed to read .docx file."));
      reader.readAsDataURL(file);
    });

  const handleDocxFile = async (file: File) => {
    setUploadError(null);

    if (!file.name.toLowerCase().endsWith(".docx")) {
      setUploadError(
        "Please select a Microsoft Word (.docx) file. Legacy .doc files can be saved as .docx first."
      );
      return;
    }

    if (file.size > MAX_DOCX_BYTES) {
      setUploadError(
        "This .docx file exceeds 12 MB. Please upload a smaller Word document."
      );
      return;
    }

    setIsUploadingDocx(true);
    try {
      const [fileBase64, token] = await Promise.all([
        readFileAsBase64(file),
        onGetAuthToken(),
      ]);

      const resp = await fetch("/api/document/extract-docx", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          fileBase64,
          cleanWhitespace: cleanDocxWhitespace,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not extract text from .docx.");
      }

      onInputChange(data.text);
      setLoadedDocxMeta({
        fileName: data.fileName || file.name,
        charCount: Number(data.charCount || data.text.length),
        wordCount: Number(data.wordCount || 0),
        truncated: Boolean(data.truncated),
        originalCharCount: Number(data.originalCharCount || data.text.length),
      });

      if (autoAnalyzeDocx && data.text) {
        onSubmit(data.text);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to import .docx document."
      );
    } finally {
      setIsUploadingDocx(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div id="samples-section" className="flex flex-col gap-12">
      {/* Main Hero & Paste-Text Workbench */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Copy */}
        <div className="lg:col-span-5 flex flex-col gap-5 pt-2">
          <h1 className="font-display text-3xl md:text-[42px] md:leading-[50px] font-bold tracking-[-0.02em] text-light-on-surface dark:text-dark-on-surface text-balance">
            Paste any text or upload a .docx. Hear it explained simply.
          </h1>
          <p className="font-prose text-[18px] md:text-[19px] leading-[30px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
            Drop in an academic paper, legal clause, or full .docx document up to 10 lakh characters. Riely reads it aloud at your pace, translates jargon into plain English, defines difficult words, and answers your questions mid-speech like a personal professor.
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

        {/* Right Paste-Text & DOCX Composer */}
        <div className="lg:col-span-7">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isOverLimit && !isUploadingDocx) {
                onSubmit();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDraggingFile(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              const droppedFile = e.dataTransfer.files?.[0];
              if (droppedFile) {
                handleDocxFile(droppedFile);
              }
            }}
            className={`rounded-md border transition-colors bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 flex flex-col gap-4 ${
              isDraggingFile
                ? "border-light-primary dark:border-dark-primary ring-2 ring-light-primary/30 dark:ring-dark-primary/30"
                : "border-light-outline-variant dark:border-dark-outline-variant"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (selected) {
                  handleDocxFile(selected);
                }
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
              <label
                htmlFor="passage-input"
                className="font-display text-base font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Paste text or upload a .docx
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isOverLimit
                      ? "text-light-error dark:text-dark-error font-semibold"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {wordCount.toLocaleString("en-IN")} words ·{" "}
                  {charCount.toLocaleString("en-IN")} / 10,00,000 (10 lakh)
                </span>

                <button
                  type="button"
                  disabled={isUploadingDocx || isAnalyzing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {isUploadingDocx ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-light-primary dark:text-dark-primary" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
                  )}
                  <span>{isUploadingDocx ? "Reading .docx..." : "Upload .docx"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDocxSettings((prev) => !prev)}
                  aria-expanded={showDocxSettings}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    showDocxSettings
                      ? "border-light-primary dark:border-dark-primary bg-light-surface-container dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                      : "border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>.docx Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUploadError(null);
                    setLoadedDocxMeta(null);
                    onInputChange(SAMPLE_PASSAGES[0].text);
                  }}
                  className="text-xs font-semibold text-light-secondary dark:text-dark-secondary hover:underline whitespace-nowrap cursor-pointer"
                >
                  Insert sample text
                </button>
              </div>
            </div>

            {showDocxSettings && (
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 p-3.5 flex flex-col gap-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Word Document (.docx) Upload Settings
                  </span>
                  <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Max 12 MB · 10 lakh chars
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoAnalyzeDocx}
                    onChange={(e) => setAutoAnalyzeDocx(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-light-outline-variant dark:border-dark-outline-variant accent-light-primary dark:accent-dark-primary cursor-pointer"
                  />
                  <span>
                    Auto-read &amp; simplify immediately after uploading a .docx file
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cleanDocxWhitespace}
                    onChange={(e) => setCleanDocxWhitespace(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-light-outline-variant dark:border-dark-outline-variant accent-light-primary dark:accent-dark-primary cursor-pointer"
                  />
                  <span>
                    Clean extra blank lines &amp; spacing during .docx extraction
                  </span>
                </label>
              </div>
            )}

            {loadedDocxMeta && (
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-light-tertiary dark:text-dark-tertiary shrink-0" />
                  <span className="font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                    {loadedDocxMeta.fileName}
                  </span>
                  <span className="font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    ({loadedDocxMeta.charCount.toLocaleString("en-IN")} chars)
                  </span>
                  {loadedDocxMeta.truncated && (
                    <span className="text-light-error dark:text-dark-error font-semibold">
                      Trimmed from{" "}
                      {loadedDocxMeta.originalCharCount.toLocaleString("en-IN")}{" "}
                      chars to 10 lakh limit
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setLoadedDocxMeta(null)}
                  aria-label="Dismiss loaded file notice"
                  className="text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(uploadError || isOverLimit) && (
              <div
                role="alert"
                className="rounded border border-light-error dark:border-dark-error bg-light-surface-container dark:bg-dark-surface-container px-3.5 py-2.5 flex items-center gap-2 text-xs text-light-error dark:text-dark-error"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {uploadError ||
                    `Passage exceeds 10,00,000 characters (10 lakh) by ${(
                      charCount - MAX_PASSAGE_CHARS
                    ).toLocaleString("en-IN")} characters.`}
                </span>
              </div>
            )}

            <textarea
              id="passage-input"
              rows={8}
              value={inputText}
              onChange={(e) => {
                setUploadError(null);
                onInputChange(e.target.value);
              }}
              placeholder="Paste text (up to 10,00,000 characters / 10 lakh), or drag and drop a .docx Word document here..."
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 font-prose text-base leading-[26px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60 focus:border-light-primary dark:focus:border-dark-primary focus:ring-1 focus:ring-light-primary dark:focus:ring-dark-primary focus:outline-none resize-y"
            />

            {/* Explanation depth + Auto-read + Submit */}
            <div className="flex flex-col gap-4 pt-1">
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Explanation depth"
              >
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
                      onClick={() => {
                        setLoadedDocxMeta(null);
                        setUploadError(null);
                        onInputChange("");
                      }}
                      disabled={isAnalyzing || isUploadingDocx}
                      className="px-3 py-2 text-sm font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Clear
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={
                      isAnalyzing ||
                      isUploadingDocx ||
                      !inputText.trim() ||
                      isOverLimit
                    }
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
              disabled={isAnalyzing || isUploadingDocx}
              onClick={() => {
                setLoadedDocxMeta(null);
                setUploadError(null);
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
