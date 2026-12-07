import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  BookMarked,
  CreditCard,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Play,
  Send,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  BillingStatus,
  ProfessorMessage,
  SavedChatSummary,
  VocabularyItem,
} from "../types";
import { formatMinorCurrency } from "../utils/currency";

interface ProfessorDeckProps {
  activeTab: "professor" | "vocabulary" | "saved";
  onTabChange: (tab: "professor" | "vocabulary" | "saved") => void;
  vocabulary: VocabularyItem[];
  selectedWord: VocabularyItem | null;
  onSelectWord: (word: VocabularyItem) => void;
  onSpeakText: (text: string, key: string) => void;
  speakingKey: string | null;
  messages: ProfessorMessage[];
  isAsking: boolean;
  wasPausedForQuestion: boolean;
  onResumeLecture: () => void;
  onAskQuestion: (question: string, selectedPhrase?: string) => void;
  onPauseForInput: () => void;
  onGetAuthToken: () => Promise<string>;
  billing: BillingStatus;
  onOpenStorageCheckout: () => void;
  savedChats: SavedChatSummary[];
  isLoadingSavedChats: boolean;
  activeSavedChatId: string | null;
  onOpenSavedChat: (chat: SavedChatSummary) => void;
  onDeleteSavedChat: (chatId: string) => void;
  currentSegmentHeading?: string;
  questionInputRef: React.RefObject<HTMLInputElement | null>;
}

const QUICK_PROMPTS = [
  "Give me an everyday analogy",
  "Why does this part matter?",
  "Break this down step by step",
  "Quiz me on what we just read",
];

export const ProfessorDeck: React.FC<ProfessorDeckProps> = ({
  activeTab,
  onTabChange,
  vocabulary,
  selectedWord,
  onSelectWord,
  onSpeakText,
  speakingKey,
  messages,
  isAsking,
  wasPausedForQuestion,
  onResumeLecture,
  onAskQuestion,
  onPauseForInput,
  onGetAuthToken,
  billing,
  onOpenStorageCheckout,
  savedChats,
  isLoadingSavedChats,
  activeSavedChatId,
  onOpenSavedChat,
  onDeleteSavedChat,
  currentSegmentHeading,
  questionInputRef,
}) => {
  const [questionDraft, setQuestionDraft] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAsking]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionDraft.trim();
    if (!trimmed || isAsking) return;
    setQuestionDraft("");
    onAskQuestion(trimmed);
  };

  const toggleRecording = async () => {
    setMicError(null);
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    onPauseForInput();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 200) return;

        setIsTranscribing(true);
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onloadend = () => {
              const result = String(reader.result || "");
              const comma = result.indexOf(",");
              resolve(comma >= 0 ? result.slice(comma + 1) : result);
            };
            reader.onerror = () => reject(new Error("Could not read audio"));
            reader.readAsDataURL(blob);
          });

          const token = await onGetAuthToken();
          const resp = await fetch("/api/transcribe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const data = await resp.json();
          if (!resp.ok) {
            throw new Error(data.error || "Transcription failed");
          }
          if (data.transcript) {
            onAskQuestion(data.transcript);
          }
        } catch (err) {
          setMicError(
            err instanceof Error ? err.message : "Could not transcribe audio."
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMicError(
        "Microphone access was declined. You can type your question below anytime."
      );
      setIsRecording(false);
    }
  };

  return (
    <aside
      aria-label="Personal Professor, Word Guide, and Saved Chats"
      className="bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded-md flex flex-col lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)]"
    >
      {/* Segmented Tab Control */}
      <div className="p-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="grid grid-cols-3 gap-1 p-1 bg-light-surface-container-low dark:bg-dark-surface-container rounded">
          <button
            type="button"
            onClick={() => onTabChange("professor")}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "professor"
                ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Professor</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange("vocabulary")}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "vocabulary"
                ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
            }`}
          >
            <BookMarked className="w-3.5 h-3.5 shrink-0" />
            <span>Words ({vocabulary.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange("saved")}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "saved"
                ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
            }`}
          >
            {billing.hasStoragePlan ? (
              <Archive className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>Saved</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ASK PROFESSOR */}
      {activeTab === "professor" && (
        <div className="flex flex-col flex-1 min-h-[420px] overflow-hidden">
          {/* Storage Plan Status Banner */}
          <div className="px-4 py-2 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex items-center justify-between gap-2 text-xs">
            {billing.hasStoragePlan ? (
              <span className="font-semibold text-light-tertiary dark:text-dark-tertiary truncate">
                Chat saved · Storage active (
                {formatMinorCurrency(
                  billing.paidAmountMinor || billing.monthlyRateCents,
                  billing.billingCurrency
                )}
                /mo)
              </span>
            ) : (
              <>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  Chat is not saved · Free session
                </span>
                <button
                  type="button"
                  onClick={onOpenStorageCheckout}
                  className="font-semibold text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Save Chats ($2.25/mo)
                </button>
              </>
            )}
          </div>

          {wasPausedForQuestion && (
            <div className="px-4 py-2.5 bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-light-primary dark:text-dark-primary truncate">
                Lecture paused
                {currentSegmentHeading ? ` · ${currentSegmentHeading}` : ""}
              </span>
              <button
                type="button"
                onClick={onResumeLecture}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-light-on-primary bg-light-primary hover:bg-light-primary-container dark:bg-dark-primary dark:text-dark-on-primary rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>Resume</span>
              </button>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="py-3">
                <h3 className="font-display text-base font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Your Personal Instructor
                </h3>
                <p className="mt-1.5 font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                  Ask anything at any moment—even right in the middle of the speech. Highlight a confusing word or type a question below, and I will pause and walk you through it.
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Quick teaching prompts
                  </div>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isAsking}
                      onClick={() => onAskQuestion(q)}
                      className="text-left px-3 py-2 text-xs font-semibold text-light-on-surface dark:text-dark-on-surface bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary dark:hover:border-dark-primary border border-light-outline-variant dark:border-dark-outline-variant rounded transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-md p-3.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface ml-6 border border-light-outline-variant/60 dark:border-dark-outline-variant/60"
                      : "bg-light-surface dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface mr-2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
                    <span className="font-display font-semibold text-light-primary dark:text-dark-primary">
                      {msg.role === "user" ? "You" : "Professor"}
                    </span>
                    <div className="flex items-center gap-2">
                      {msg.selectedPhrase && (
                        <span className="text-[11px] font-semibold text-light-secondary dark:text-dark-secondary truncate max-w-[140px]">
                          Re: &ldquo;{msg.selectedPhrase}&rdquo;
                        </span>
                      )}
                      {msg.role === "professor" && msg.spokenAnswer && (
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakText(msg.spokenAnswer!, `msg-${msg.id}`)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-light-secondary dark:text-dark-secondary hover:underline cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>
                            {speakingKey === `msg-${msg.id}`
                              ? "Playing"
                              : "Listen"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="font-prose whitespace-pre-line">{msg.text}</p>
                  {msg.followUpSuggestion && (
                    <button
                      type="button"
                      disabled={isAsking}
                      onClick={() => onAskQuestion(msg.followUpSuggestion!)}
                      className="mt-2.5 text-left text-xs font-semibold text-light-secondary dark:text-dark-secondary hover:underline cursor-pointer"
                    >
                      Ask next: {msg.followUpSuggestion}
                    </button>
                  )}
                </div>
              ))
            )}

            {isAsking && (
              <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant p-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-light-primary dark:text-dark-primary" />
                <span>Professor is thinking...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick prompts bar when chat is already active */}
          {messages.length > 0 && (
            <div className="px-4 py-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex items-center gap-1.5 overflow-x-auto">
              {QUICK_PROMPTS.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isAsking}
                  onClick={() => onAskQuestion(q)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low dark:bg-dark-surface-container hover:text-light-primary dark:hover:text-dark-primary rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Question Input + Mic */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60"
          >
            {micError && (
              <p className="mb-2 text-xs text-light-error dark:text-dark-error">
                {micError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleRecording}
                disabled={isTranscribing || isAsking}
                title={
                  isRecording
                    ? "Stop recording question"
                    : "Ask a spoken question by voice"
                }
                aria-label={
                  isRecording ? "Stop recording" : "Ask question by voice"
                }
                className={`h-10 w-10 inline-flex items-center justify-center rounded border transition-colors shrink-0 cursor-pointer ${
                  isRecording
                    ? "bg-light-error border-light-error text-white"
                    : "bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isRecording ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              <input
                ref={questionInputRef}
                type="text"
                value={questionDraft}
                onFocus={onPauseForInput}
                onChange={(e) => setQuestionDraft(e.target.value)}
                placeholder={
                  isRecording
                    ? "Listening... click stop when done"
                    : isTranscribing
                    ? "Transcribing your question..."
                    : "Ask a question or word meaning..."
                }
                disabled={isRecording || isTranscribing}
                className="flex-1 min-w-0 h-10 px-3 text-sm bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60 focus:border-light-primary dark:focus:border-dark-primary focus:outline-none"
              />

              <button
                type="submit"
                disabled={!questionDraft.trim() || isAsking}
                aria-label="Send question"
                className="h-10 px-3.5 inline-flex items-center justify-center rounded bg-light-primary hover:bg-light-primary-container disabled:opacity-40 text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: WORD GUIDE */}
      {activeTab === "vocabulary" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-[420px]">
          {selectedWord && (
            <div className="bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {selectedWord.word}
                  </h3>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className="font-mono">{selectedWord.phonetic}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedWord.partOfSpeech}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSpeakText(
                      selectedWord.spokenExplanation ||
                        `${selectedWord.word}. ${selectedWord.simpleMeaning}. In this passage, ${selectedWord.inContextMeaning}`,
                      `vocab-${selectedWord.word}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-light-primary dark:text-dark-primary bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>
                    {speakingKey === `vocab-${selectedWord.word}`
                      ? "Playing"
                      : "Hear Meaning"}
                  </span>
                </button>
              </div>

              <div className="mt-3 space-y-2.5 text-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                <div>
                  <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Simple meaning
                  </div>
                  <p className="font-prose">{selectedWord.simpleMeaning}</p>
                </div>
                <div>
                  <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    In this passage
                  </div>
                  <p className="font-prose">{selectedWord.inContextMeaning}</p>
                </div>
                <div>
                  <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Everyday example
                  </div>
                  <p className="font-prose italic text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {selectedWord.example}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2.5">
              Highlighted difficult words — click any term to inspect
            </div>
            {vocabulary.length === 0 ? (
              <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No complicated terms were flagged in this passage. Highlight any word in the text to ask its meaning.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-hidden">
                {vocabulary.map((item) => {
                  const isSelected =
                    selectedWord?.word.toLowerCase() === item.word.toLowerCase();
                  return (
                    <button
                      key={item.word}
                      type="button"
                      onClick={() => onSelectWord(item)}
                      className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-light-surface-container-low dark:bg-dark-surface-container"
                          : "bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {item.word}
                        </span>
                        <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono">
                          {item.phonetic}
                        </span>
                      </div>
                      <p className="mt-1 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 leading-relaxed">
                        {item.simpleMeaning}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SAVED CHATS (PAID STORAGE PAYWALL) */}
      {activeTab === "saved" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-[420px]">
          {!billing.hasStoragePlan ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-5 space-y-4">
              <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary font-display text-base font-semibold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Chat Storage Locked</span>
              </div>
              <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                Your chats with Riely are not saved on the free plan. Unlock persistent chat storage to save every simplified lesson and Professor Q&amp;A thread.
              </p>

              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-3.5 space-y-1">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Monthly Chat Storage
                  </span>
                  <div className="font-mono text-sm font-bold text-light-primary dark:text-dark-primary tabular-nums">
                    <span className="line-through text-xs text-light-on-surface-variant mr-1.5 font-normal">
                      $5.00
                    </span>
                    $2.25 / month
                  </div>
                </div>
                <div className="font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Or{" "}
                  {formatMinorCurrency(
                    billing.pricing.discountInrPaise,
                    "INR"
                  )}
                  /mo in Indian Rupees via Razorpay (regular $5.00 /{" "}
                  {formatMinorCurrency(
                    billing.pricing.standardInrPaise,
                    "INR"
                  )}
                  ).
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenStorageCheckout}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary hover:bg-light-primary-container text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>Unlock Chat Storage</span>
              </button>
            </div>
          ) : isLoadingSavedChats ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin text-light-primary dark:text-dark-primary" />
              <span>Loading saved chats...</span>
            </div>
          ) : savedChats.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Archive className="w-6 h-6 mx-auto text-light-on-surface-variant dark:text-dark-on-surface-variant" />
              <div className="font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                No saved chats yet
              </div>
              <p className="font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Every new passage and conversation with Riely is now saved here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span className="font-semibold">Saved Sessions</span>
                <button
                  type="button"
                  onClick={onOpenStorageCheckout}
                  className="font-semibold text-light-secondary dark:text-dark-secondary hover:underline cursor-pointer"
                >
                  Manage Plan
                </button>
              </div>
              <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-hidden">
                {savedChats.map((chat) => {
                  const isCurrent = chat.id === activeSavedChatId;
                  return (
                    <div
                      key={chat.id}
                      className={`p-3 transition-colors ${
                        isCurrent
                          ? "bg-light-surface-container-low dark:bg-dark-surface-container"
                          : "bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenSavedChat(chat)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate hover:text-light-primary dark:hover:text-dark-primary">
                            {chat.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                            {chat.subject} · {chat.messageCount} msgs ·{" "}
                            {chat.updatedAtLabel}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedChat(chat.id)}
                          aria-label={`Delete saved chat ${chat.title}`}
                          className="p-1 text-light-on-surface-variant hover:text-light-error dark:hover:text-dark-error transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
