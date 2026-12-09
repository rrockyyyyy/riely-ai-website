import React, { useCallback, useEffect, useRef, useState } from "react";
import { User, onAuthStateChanged, signOut } from "firebase/auth";
import {
  AlertCircle,
  Archive,
  BookOpen,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Play,
  Sun,
  Users,
  Volume2,
} from "lucide-react";
import { AuthGate } from "./components/AuthGate";
import { HighlightedPassage } from "./components/HighlightedPassage";
import { LecturePlayer } from "./components/LecturePlayer";
import { OwnerDashboard } from "./components/OwnerDashboard";
import { PassageComposer } from "./components/PassageComposer";
import { ProfessorDeck } from "./components/ProfessorDeck";
import { StorageCheckoutModal } from "./components/StorageCheckoutModal";
import { TopBar } from "./components/TopBar";
import { SAMPLE_PASSAGES } from "./data/samples";
import {
  auth,
  createSavedChat,
  getAccountBillingRecord,
  isVerifiedOwner,
  listSavedChats,
  loadSavedChatMessages,
  recordLessonActivity,
  recordQuestionActivity,
  removeSavedChat,
  saveChatMessage,
  syncStorageSubscription,
  syncUserAccount,
} from "./firebase";
import {
  BillingCurrency,
  BillingStatus,
  LessonData,
  ProfessorMessage,
  ProfessorVoice,
  ReadingMode,
  SavedChatSummary,
  TeachingDepth,
  ViewLayout,
  VocabularyItem,
} from "./types";
import { formatMinorCurrency } from "./utils/currency";

const DEFAULT_BILLING: BillingStatus = {
  configured: true,
  hasStoragePlan: false,
  monthlyRateCents: 0,
  billingCurrency: "USD",
  paidAmountMinor: 0,
  discountApplied: false,
  razorpayPaymentId: "",
  inrPerUsd: 85,
  pricing: {
    standardUsdCents: 500,
    discountUsdCents: 225,
    standardInrPaise: 42500,
    discountInrPaise: 19125,
  },
};

interface SelectionAction {
  text: string;
  segmentId: number;
  x: number;
  y: number;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(false);

  // Auth & Account State
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<"studio" | "owner">("studio");

  // Input & Lesson State
  const [inputText, setInputText] = useState<string>("");
  const [depth, setDepth] = useState<TeachingDepth>("simple");
  const [autoRead, setAutoRead] = useState<boolean>(true);
  const [showComposer, setShowComposer] = useState<boolean>(true);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [lesson, setLesson] = useState<LessonData | null>(null);
  const [lessonId, setLessonId] = useState<number>(0);
  const [viewLayout, setViewLayout] = useState<ViewLayout>("split");

  // Audio & Lecture Playback State
  const [segmentIndex, setSegmentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [readingMode, setReadingMode] = useState<ReadingMode>("teach");
  const [voice, setVoice] = useState<ProfessorVoice>("Charon");
  const [repeatSegment, setRepeatSegment] = useState<boolean>(false);

  // Professor, Vocabulary & Paid Storage Deck State
  const [deckTab, setDeckTab] = useState<"professor" | "vocabulary" | "saved">(
    "professor"
  );
  const [selectedWord, setSelectedWord] = useState<VocabularyItem | null>(null);
  const [messages, setMessages] = useState<ProfessorMessage[]>([]);
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [wasPausedForQuestion, setWasPausedForQuestion] = useState<boolean>(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Stripe Paid Chat Storage State
  const [billing, setBilling] = useState<BillingStatus>(DEFAULT_BILLING);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [savedChats, setSavedChats] = useState<SavedChatSummary[]>([]);
  const [isLoadingSavedChats, setIsLoadingSavedChats] = useState<boolean>(false);
  const [activeSavedChatId, setActiveSavedChatId] = useState<string | null>(null);

  // Floating selection action menu
  const [selectionAction, setSelectionAction] = useState<SelectionAction | null>(
    null
  );

  const lectureAudioRef = useRef<HTMLAudioElement | null>(null);
  const helperAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightTtsRef = useRef<Map<string, Promise<string>>>(new Map());
  const questionInputRef = useRef<HTMLInputElement | null>(null);
  const activePlayRequestRef = useRef<number>(0);

  const isOwner = isVerifiedOwner(user);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const syncBillingAndSavedChats = useCallback(async (activeUser: User) => {
    try {
      const [token, acctBilling] = await Promise.all([
        activeUser.getIdToken(),
        getAccountBillingRecord(activeUser.uid),
      ]);

      const paymentQuery =
        acctBilling?.storagePlan === "pro_storage" &&
        acctBilling.razorpayPaymentId
          ? `?paymentId=${encodeURIComponent(acctBilling.razorpayPaymentId)}`
          : "";

      const statusResp = await fetch(`/api/billing/status${paymentQuery}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      let configured = false;
      let inrPerUsd = DEFAULT_BILLING.inrPerUsd;
      let pricing = DEFAULT_BILLING.pricing;
      let paymentValid: boolean | null = null;

      if (statusResp.ok) {
        const statusData = await statusResp.json();
        configured = Boolean(statusData.configured);
        inrPerUsd = Number(statusData.inrPerUsd || DEFAULT_BILLING.inrPerUsd);
        if (statusData.pricing) {
          pricing = statusData.pricing;
        }
        paymentValid =
          typeof statusData.paymentValid === "boolean"
            ? statusData.paymentValid
            : null;
      }

      const hasPlanInDb = acctBilling?.storagePlan === "pro_storage";
      const hasStoragePlan =
        hasPlanInDb && paymentValid !== false && Boolean(acctBilling?.razorpayPaymentId);

      if (hasPlanInDb && paymentValid === false) {
        await syncStorageSubscription(
          activeUser.uid,
          "free",
          0,
          "USD",
          0,
          false,
          ""
        );
      }

      const resolvedBilling: BillingStatus = {
        configured,
        hasStoragePlan,
        monthlyRateCents: hasStoragePlan
          ? acctBilling?.monthlyRateCents || 500
          : 0,
        billingCurrency: acctBilling?.billingCurrency || "USD",
        paidAmountMinor: hasStoragePlan
          ? acctBilling?.paidAmountMinor || acctBilling?.monthlyRateCents || 500
          : 0,
        discountApplied: hasStoragePlan
          ? Boolean(acctBilling?.discountApplied)
          : false,
        razorpayPaymentId: hasStoragePlan
          ? acctBilling?.razorpayPaymentId || ""
          : "",
        inrPerUsd,
        pricing,
      };

      setBilling(resolvedBilling);

      if (resolvedBilling.hasStoragePlan) {
        setIsLoadingSavedChats(true);
        try {
          const chats = await listSavedChats(activeUser.uid);
          setSavedChats(chats);
        } finally {
          setIsLoadingSavedChats(false);
        }
      } else {
        setSavedChats([]);
        setActiveSavedChatId(null);
      }
    } catch {
      // Non-fatal: keep temporary session active if billing check fails
    }
  }, []);

  // Auth listener & automatic account registration/sync in Firestore
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await syncUserAccount(nextUser);
          await syncBillingAndSavedChats(nextUser);
        } catch (err) {
          setErrorBanner(
            err instanceof Error
              ? "Account synced with warning: " + err.message
              : "Could not sync account record."
          );
        }
      } else {
        setActiveView("studio");
        setLesson(null);
        setMessages([]);
        setShowComposer(true);
        setBilling(DEFAULT_BILLING);
        setSavedChats([]);
        setActiveSavedChatId(null);
        if (lectureAudioRef.current) lectureAudioRef.current.pause();
        if (helperAudioRef.current) helperAudioRef.current.pause();
        setIsPlaying(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncBillingAndSavedChats]);

  // Cleanup cached Blob URLs on unmount
  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  const getAuthToken = useCallback(async (): Promise<string> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error("Please sign in to continue.");
    }
    return current.getIdToken();
  }, []);

  const getSpokenTextForSegment = useCallback(
    (segIdx: number, mode: ReadingMode, currentLesson: LessonData | null) => {
      if (!currentLesson) return "";
      const seg = currentLesson.segments[segIdx];
      if (!seg) return "";
      if (mode === "original") return seg.originalText;
      if (mode === "both") {
        return `${seg.originalText} ... In simpler terms: ${seg.spokenScript}`;
      }
      return seg.spokenScript;
    },
    []
  );

  const fetchOrGetAudioUrl = useCallback(
    async (text: string, voiceName: ProfessorVoice, cacheKey: string) => {
      const existing = audioCacheRef.current.get(cacheKey);
      if (existing) return existing;

      const pending = inFlightTtsRef.current.get(cacheKey);
      if (pending) return pending;

      const promise = (async () => {
        const token = await getAuthToken();
        const resp = await fetch("/api/tts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text,
            voiceName,
            style:
              "Warm, clear, articulate personal professor explaining concepts naturally",
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || "Unable to generate speech audio.");
        }

        const binaryString = atob(data.audioBase64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: "audio/wav" });
        const url = URL.createObjectURL(blob);
        audioCacheRef.current.set(cacheKey, url);
        return url;
      })();

      inFlightTtsRef.current.set(cacheKey, promise);
      try {
        return await promise;
      } finally {
        inFlightTtsRef.current.delete(cacheKey);
      }
    },
    [getAuthToken]
  );

  const prefetchSegmentAudio = useCallback(
    (
      segIdx: number,
      mode: ReadingMode,
      voiceName: ProfessorVoice,
      currentLesson: LessonData | null,
      lId: number
    ) => {
      if (!currentLesson || segIdx < 0 || segIdx >= currentLesson.segments.length) {
        return;
      }
      const text = getSpokenTextForSegment(segIdx, mode, currentLesson);
      if (!text) return;
      const cacheKey = `seg::${lId}::${segIdx}::${mode}::${voiceName}`;
      if (!audioCacheRef.current.has(cacheKey)) {
        fetchOrGetAudioUrl(text, voiceName, cacheKey).catch(() => {
          // Prefetch failures are silent; foreground play surfaces errors.
        });
      }
    },
    [fetchOrGetAudioUrl, getSpokenTextForSegment]
  );

  const stopHelperAudio = useCallback(() => {
    if (helperAudioRef.current) {
      helperAudioRef.current.pause();
      helperAudioRef.current.currentTime = 0;
    }
    setSpeakingKey(null);
  }, []);

  const pauseLectureAudio = useCallback((markPausedForQuestion = false) => {
    if (lectureAudioRef.current && !lectureAudioRef.current.paused) {
      lectureAudioRef.current.pause();
      if (markPausedForQuestion) {
        setWasPausedForQuestion(true);
      }
    }
    setIsPlaying(false);
  }, []);

  const playSegment = useCallback(
    async (
      targetIdx: number,
      opts?: {
        lessonOverride?: LessonData;
        lessonIdOverride?: number;
        modeOverride?: ReadingMode;
        voiceOverride?: ProfessorVoice;
        forceRestart?: boolean;
      }
    ) => {
      const activeLesson = opts?.lessonOverride ?? lesson;
      const activeLessonId = opts?.lessonIdOverride ?? lessonId;
      const activeMode = opts?.modeOverride ?? readingMode;
      const activeVoice = opts?.voiceOverride ?? voice;

      if (!activeLesson || !activeLesson.segments[targetIdx]) return;

      stopHelperAudio();
      setWasPausedForQuestion(false);
      setSegmentIndex(targetIdx);

      const audio = lectureAudioRef.current;
      if (!audio) return;

      const cacheKey = `seg::${activeLessonId}::${targetIdx}::${activeMode}::${activeVoice}`;
      const requestToken = ++activePlayRequestRef.current;

      if (
        !opts?.forceRestart &&
        audio.dataset.cacheKey === cacheKey &&
        audio.src &&
        audio.currentTime > 0 &&
        audio.currentTime < (audio.duration || Infinity) - 0.15
      ) {
        audio.playbackRate = playbackRate;
        try {
          await audio.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
        return;
      }

      setIsLoadingAudio(true);
      setErrorBanner(null);

      try {
        const text = getSpokenTextForSegment(targetIdx, activeMode, activeLesson);
        const url = await fetchOrGetAudioUrl(text, activeVoice, cacheKey);
        if (activePlayRequestRef.current !== requestToken) return;

        audio.src = url;
        audio.dataset.cacheKey = cacheKey;
        audio.currentTime = 0;
        audio.playbackRate = playbackRate;
        await audio.play();
        setIsPlaying(true);

        prefetchSegmentAudio(
          targetIdx + 1,
          activeMode,
          activeVoice,
          activeLesson,
          activeLessonId
        );
      } catch (err) {
        if (activePlayRequestRef.current !== requestToken) return;
        setIsPlaying(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.toLowerCase().includes("notallowed")) {
          setErrorBanner(msg);
        }
      } finally {
        if (activePlayRequestRef.current === requestToken) {
          setIsLoadingAudio(false);
        }
      }
    },
    [
      fetchOrGetAudioUrl,
      getSpokenTextForSegment,
      lesson,
      lessonId,
      playbackRate,
      prefetchSegmentAudio,
      readingMode,
      stopHelperAudio,
      voice,
    ]
  );

  useEffect(() => {
    if (lectureAudioRef.current) {
      lectureAudioRef.current.playbackRate = playbackRate;
    }
    if (helperAudioRef.current) {
      helperAudioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleTogglePlay = () => {
    const audio = lectureAudioRef.current;
    if (!audio || !lesson) return;
    if (isPlaying) {
      pauseLectureAudio(false);
    } else {
      playSegment(segmentIndex);
    }
  };

  const handleSeekRelative = (delta: number) => {
    const audio = lectureAudioRef.current;
    if (!audio || !lesson) return;
    if (delta < 0 && audio.currentTime < 1.5 && segmentIndex > 0) {
      playSegment(segmentIndex - 1, { forceRestart: true });
      return;
    }
    const next = Math.max(0, Math.min(duration || 0, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const handleSeekAbsolute = (timeSec: number) => {
    const audio = lectureAudioRef.current;
    if (!audio) return;
    audio.currentTime = timeSec;
    setCurrentTime(timeSec);
  };

  const handleSpeakHelperText = useCallback(
    async (text: string, key: string) => {
      pauseLectureAudio(isPlaying);
      const helper = helperAudioRef.current;
      if (!helper) return;

      if (speakingKey === key && !helper.paused) {
        stopHelperAudio();
        return;
      }

      setSpeakingKey(key);
      setErrorBanner(null);
      try {
        const cacheKey = `helper::${voice}::${text}`;
        const url = await fetchOrGetAudioUrl(text, voice, cacheKey);
        helper.src = url;
        helper.playbackRate = playbackRate;
        await helper.play();
      } catch (err) {
        setSpeakingKey(null);
        setErrorBanner(
          err instanceof Error ? err.message : "Could not play audio explanation."
        );
      }
    },
    [
      fetchOrGetAudioUrl,
      isPlaying,
      pauseLectureAudio,
      playbackRate,
      speakingKey,
      stopHelperAudio,
      voice,
    ]
  );

  const handleAnalyzePassage = async (textOverride?: string) => {
    const targetText = (textOverride ?? inputText).trim();
    if (!targetText || !user) return;

    pauseLectureAudio(false);
    stopHelperAudio();
    setIsAnalyzing(true);
    setErrorBanner(null);
    setSelectionAction(null);
    setActiveView("studio");

    try {
      const token = await getAuthToken();
      const resp = await fetch("/api/lesson/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: targetText, depth }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not analyze passage.");
      }

      const analyzedLesson = data as LessonData;
      const nextLessonId = lessonId + 1;
      setLesson(analyzedLesson);
      setLessonId(nextLessonId);
      setSegmentIndex(0);
      setCurrentTime(0);
      setDuration(0);
      setMessages([]);
      setWasPausedForQuestion(false);
      setSelectedWord(analyzedLesson.vocabulary?.[0] ?? null);
      setShowComposer(false);

      if (billing.hasStoragePlan) {
        const newChatId = `chat_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`;
        createSavedChat(user.uid, newChatId, analyzedLesson, depth, targetText)
          .then(() => {
            setActiveSavedChatId(newChatId);
            return listSavedChats(user.uid);
          })
          .then((chats) => setSavedChats(chats))
          .catch(() => {
            // Keep reading live even if persistence has a transient issue
          });
      } else {
        setActiveSavedChatId(null);
      }

      recordLessonActivity(user.uid, analyzedLesson.title).catch(() => {
        // Activity metrics failure does not block reading experience
      });

      if (autoRead) {
        setTimeout(() => {
          playSegment(0, {
            lessonOverride: analyzedLesson,
            lessonIdOverride: nextLessonId,
            forceRestart: true,
          });
        }, 50);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to prepare lesson."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAskQuestion = async (
    questionText: string,
    selectedPhrase?: string,
    autoSpeakReply = true
  ) => {
    if (!lesson || !questionText.trim() || !user) return;

    pauseLectureAudio(isPlaying || currentTime > 0);
    setDeckTab("professor");
    setIsAsking(true);
    setErrorBanner(null);

    const seg = lesson.segments[segmentIndex];
    const userMsg: ProfessorMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      text: questionText.trim(),
      segmentId: seg?.id,
      selectedPhrase,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    try {
      const token = await getAuthToken();
      const resp = await fetch("/api/professor/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          passageText: lesson.segments.map((s) => s.originalText).join(" "),
          currentSegmentText: seg?.originalText,
          currentSegmentSimplified: seg?.simplifiedText,
          question: questionText.trim(),
          selectedPhrase,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          depth,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not get professor response.");
      }

      const profMsg: ProfessorMessage = {
        id: `${Date.now()}-p`,
        role: "professor",
        text: data.answer,
        spokenAnswer: data.spokenAnswer,
        followUpSuggestion: data.followUpSuggestion,
        segmentId: seg?.id,
        selectedPhrase,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setMessages((prev) => [...prev, profMsg]);

      // Only save conversation to Firestore when paid chat storage plan is active
      if (billing.hasStoragePlan) {
        (async () => {
          let targetChatId = activeSavedChatId;
          if (!targetChatId) {
            targetChatId = `chat_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 7)}`;
            const fullPassage = lesson.segments
              .map((s) => s.originalText)
              .join(" ");
            await createSavedChat(
              user.uid,
              targetChatId,
              lesson,
              depth,
              fullPassage
            );
            setActiveSavedChatId(targetChatId);
          }
          await saveChatMessage(user.uid, targetChatId, userMsg);
          await saveChatMessage(user.uid, targetChatId, profMsg);
          const refreshed = await listSavedChats(user.uid);
          setSavedChats(refreshed);
        })().catch(() => {
          // Do not interrupt live lesson audio on background storage failure
        });
      }

      recordQuestionActivity(user.uid).catch(() => {
        // Non-blocking activity metric
      });

      if (data.wordBreakdown && data.wordBreakdown.word) {
        const wb: VocabularyItem = {
          ...data.wordBreakdown,
          isUserAdded: true,
        };
        setLesson((prev) => {
          if (!prev) return prev;
          const exists = prev.vocabulary.some(
            (v) => v.word.toLowerCase() === wb.word.toLowerCase()
          );
          if (exists) return prev;
          return {
            ...prev,
            vocabulary: [wb, ...prev.vocabulary],
          };
        });
        setSelectedWord(wb);
      }

      if (autoSpeakReply && data.spokenAnswer) {
        handleSpeakHelperText(data.spokenAnswer, `msg-${profMsg.id}`);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Unable to contact professor."
      );
    } finally {
      setIsAsking(false);
    }
  };

  const handleOpenSavedChat = async (chat: SavedChatSummary) => {
    if (!user || !billing.hasStoragePlan) return;
    pauseLectureAudio(false);
    stopHelperAudio();
    setIsAnalyzing(true);
    setErrorBanner(null);
    setActiveView("studio");

    try {
      const token = await getAuthToken();
      const [loadedMessages, analyzeResp] = await Promise.all([
        loadSavedChatMessages(user.uid, chat.id),
        fetch("/api/lesson/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: chat.passageText, depth: chat.depth }),
        }),
      ]);
      const data = await analyzeResp.json();
      if (!analyzeResp.ok) {
        throw new Error(data.error || "Could not reopen saved lesson.");
      }

      const nextLessonId = lessonId + 1;
      setInputText(chat.passageText);
      setDepth(chat.depth);
      setLesson(data as LessonData);
      setLessonId(nextLessonId);
      setSegmentIndex(0);
      setCurrentTime(0);
      setDuration(0);
      setMessages(loadedMessages);
      setWasPausedForQuestion(false);
      setSelectedWord((data as LessonData).vocabulary?.[0] ?? null);
      setActiveSavedChatId(chat.id);
      setShowComposer(false);
      setDeckTab("professor");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to load saved chat."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDeleteSavedChat = async (chatId: string) => {
    if (!user) return;
    try {
      await removeSavedChat(user.uid, chatId);
      setSavedChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeSavedChatId === chatId) {
        setActiveSavedChatId(null);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not delete saved chat."
      );
    }
  };

  const handleSubscriptionActivated = async (
    monthlyRateCents: number,
    billingCurrency: BillingCurrency,
    paidAmountMinor: number,
    discountApplied: boolean,
    razorpayPaymentId: string
  ) => {
    if (!user) return;
    setBilling((prev) => ({
      ...prev,
      configured: true,
      hasStoragePlan: true,
      monthlyRateCents,
      billingCurrency,
      paidAmountMinor,
      discountApplied,
      razorpayPaymentId,
    }));
    await syncStorageSubscription(
      user.uid,
      "pro_storage",
      monthlyRateCents,
      billingCurrency,
      paidAmountMinor,
      discountApplied,
      razorpayPaymentId
    );

    // Save the currently active live session immediately once storage is unlocked
    if (lesson && !activeSavedChatId) {
      try {
        const newChatId = `chat_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`;
        const fullPassage = lesson.segments.map((s) => s.originalText).join(" ");
        await createSavedChat(user.uid, newChatId, lesson, depth, fullPassage);
        for (const msg of messages) {
          await saveChatMessage(user.uid, newChatId, msg);
        }
        setActiveSavedChatId(newChatId);
      } catch {
        // Non-fatal
      }
    }

    const chats = await listSavedChats(user.uid);
    setSavedChats(chats);
  };

  const handleSubscriptionCanceled = async () => {
    if (!user) return;
    setBilling((prev) => ({
      ...prev,
      configured: true,
      hasStoragePlan: false,
      monthlyRateCents: 0,
      billingCurrency: "USD",
      paidAmountMinor: 0,
      discountApplied: false,
      razorpayPaymentId: "",
    }));
    await syncStorageSubscription(user.uid, "free", 0, "USD", 0, false, "");
    setActiveSavedChatId(null);
    setSavedChats([]);
  };

  const handleSelectVocabWord = (item: VocabularyItem) => {
    setSelectedWord(item);
    setDeckTab("vocabulary");
  };

  const handleTextMouseUp = (segId: number) => {
    const selection = window.getSelection();
    const raw = selection?.toString().trim() || "";
    if (raw.length < 2 || raw.length > 240) {
      setSelectionAction(null);
      return;
    }
    const range = selection?.getRangeAt(0);
    if (!range) return;
    const rect = range.getBoundingClientRect();
    setSelectionAction({
      text: raw,
      segmentId: segId,
      x: Math.min(window.innerWidth - 280, Math.max(16, rect.left)),
      y: Math.max(72, rect.top - 52),
    });
  };

  const handleNavigate = (
    target: "studio" | "vocabulary" | "professor" | "samples" | "owner"
  ) => {
    if (target === "owner") {
      if (isOwner) {
        pauseLectureAudio(false);
        setActiveView("owner");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    setActiveView("studio");

    if (target === "samples") {
      setShowComposer(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (target === "vocabulary") {
      if (!lesson) {
        setInputText(SAMPLE_PASSAGES[0].text);
        handleAnalyzePassage(SAMPLE_PASSAGES[0].text);
      } else {
        setShowComposer(false);
      }
      setDeckTab("vocabulary");
      return;
    }
    if (target === "professor") {
      if (!lesson) {
        setInputText(SAMPLE_PASSAGES[0].text);
        handleAnalyzePassage(SAMPLE_PASSAGES[0].text);
      } else {
        setShowComposer(false);
      }
      setDeckTab("professor");
      setTimeout(() => questionInputRef.current?.focus(), 60);
      return;
    }
    setShowComposer(!lesson);
  };

  const handleSignOut = async () => {
    pauseLectureAudio(false);
    stopHelperAudio();
    await signOut(auth);
  };

  const activeSegment = lesson?.segments[segmentIndex] ?? null;

  return (
    <div
      className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col transition-colors duration-150"
      onClick={() => {
        if (selectionAction && !window.getSelection()?.toString().trim()) {
          setSelectionAction(null);
        }
      }}
    >
      <audio
        ref={lectureAudioRef}
        onTimeUpdate={() => {
          if (lectureAudioRef.current) {
            setCurrentTime(lectureAudioRef.current.currentTime);
          }
        }}
        onLoadedMetadata={() => {
          if (lectureAudioRef.current) {
            setDuration(lectureAudioRef.current.duration || 0);
          }
        }}
        onEnded={() => {
          if (repeatSegment && lectureAudioRef.current) {
            lectureAudioRef.current.currentTime = 0;
            lectureAudioRef.current.play().catch(() => setIsPlaying(false));
            return;
          }
          if (lesson && segmentIndex < lesson.segments.length - 1) {
            playSegment(segmentIndex + 1, { forceRestart: true });
          } else {
            setIsPlaying(false);
          }
        }}
      />

      <audio
        ref={helperAudioRef}
        onEnded={() => setSpeakingKey(null)}
        onPause={() => setSpeakingKey(null)}
      />

      <TopBar
        isAuthenticated={Boolean(user)}
        isOwner={isOwner}
        onNavigate={handleNavigate}
        onNewPassage={() => {
          pauseLectureAudio(false);
          setActiveView("studio");
          setShowComposer(true);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onSignOut={() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      {/* Signed-in account status strip */}
      {authReady && user && (
        <div className="border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-low/60 dark:bg-dark-surface-container/60">
          <div className="max-w-6xl mx-auto px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-light-on-surface-variant dark:text-dark-on-surface-variant min-w-0">
              <span className="font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                {user.displayName || user.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono truncate">{user.email}</span>
              {isOwner && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-light-primary dark:text-dark-primary">
                    Owner
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setIsCheckoutOpen(true)}
                className={`inline-flex items-center gap-1.5 font-semibold hover:underline cursor-pointer ${
                  billing.hasStoragePlan
                    ? "text-light-tertiary dark:text-dark-tertiary"
                    : "text-light-secondary dark:text-dark-secondary"
                }`}
              >
                {billing.hasStoragePlan ? (
                  <>
                    <Archive className="w-3.5 h-3.5" />
                    <span>
                      Chat Storage Active (
                      {formatMinorCurrency(
                        billing.paidAmountMinor || billing.monthlyRateCents,
                        billing.billingCurrency
                      )}
                      /mo)
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Save Chats ($2.25/mo)</span>
                  </>
                )}
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveView((v) => (v === "owner" ? "studio" : "owner"))
                  }
                  className="inline-flex items-center gap-1.5 font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {activeView === "owner"
                      ? "Back to Reading Studio"
                      : "View Registered Accounts"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating text selection toolbar */}
      {user && selectionAction && activeView === "studio" && (
        <div
          style={{ left: selectionAction.x, top: selectionAction.y }}
          className="fixed z-40 flex items-center gap-1 p-1 bg-light-on-surface dark:bg-dark-surface-container-high text-light-surface dark:text-dark-on-surface rounded shadow-lg border border-light-outline dark:border-dark-outline-variant"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              const phrase = selectionAction.text;
              setSelectionAction(null);
              handleAskQuestion(
                `What does "${phrase}" mean here?`,
                phrase,
                true
              );
            }}
            className="px-2.5 py-1.5 text-xs font-semibold hover:bg-light-primary hover:text-light-on-primary rounded-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            Ask Meaning
          </button>
          <button
            type="button"
            onClick={() => {
              const phrase = selectionAction.text;
              setSelectionAction(null);
              handleAskQuestion(
                `Explain this part in simple everyday words: "${phrase}"`,
                phrase,
                true
              );
            }}
            className="px-2.5 py-1.5 text-xs font-semibold hover:bg-light-primary hover:text-light-on-primary rounded-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            Explain Simply
          </button>
          <button
            type="button"
            onClick={() => {
              const phrase = selectionAction.text;
              setSelectionAction(null);
              handleSpeakHelperText(phrase, `sel-${Date.now()}`);
            }}
            className="px-2.5 py-1.5 text-xs font-semibold hover:bg-light-primary hover:text-light-on-primary rounded-sm transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Read</span>
          </button>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 space-y-6">
        {errorBanner && (
          <div
            role="alert"
            className="bg-light-surface-container dark:bg-dark-surface-container border border-light-error dark:border-dark-error rounded-md px-4 py-3 flex items-center justify-between gap-4 text-sm text-light-error dark:text-dark-error"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {!authReady ? (
          <div className="py-20 flex items-center justify-center gap-3 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <Loader2 className="w-5 h-5 animate-spin text-light-primary dark:text-dark-primary" />
            <span>Checking your account session...</span>
          </div>
        ) : !user ? (
          <AuthGate />
        ) : activeView === "owner" && isOwner ? (
          <OwnerDashboard
            user={user}
            onBackToStudio={() => setActiveView("studio")}
          />
        ) : (
          <>
            {(showComposer || !lesson) && (
              <PassageComposer
                inputText={inputText}
                onInputChange={setInputText}
                depth={depth}
                onDepthChange={setDepth}
                autoRead={autoRead}
                onAutoReadChange={setAutoRead}
                isAnalyzing={isAnalyzing}
                hasLesson={Boolean(lesson)}
                onGetAuthToken={getAuthToken}
                onSubmit={handleAnalyzePassage}
                onCancel={() => setShowComposer(false)}
              />
            )}

            {lesson && !showComposer && (
              <div className="space-y-6">
                {/* Lesson Header & View Controls */}
                <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 md:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span>{lesson.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {lesson.segments.length} segments
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {lesson.vocabulary.length} key terms highlighted
                        </span>
                      </div>
                      <h1 className="mt-1 font-display text-2xl md:text-3xl font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface text-balance">
                        {lesson.title}
                      </h1>
                      <p className="mt-2 font-prose text-base text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-3xl leading-relaxed">
                        {lesson.summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="inline-flex items-center p-1 bg-light-surface-container-low dark:bg-dark-surface-container rounded border border-light-outline-variant dark:border-dark-outline-variant">
                        {(
                          [
                            { id: "split", label: "Side-by-Side" },
                            { id: "simplified", label: "Simple Only" },
                            { id: "original", label: "Original + Words" },
                          ] as const
                        ).map((layout) => (
                          <button
                            key={layout.id}
                            type="button"
                            onClick={() => setViewLayout(layout.id)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              viewLayout === layout.id
                                ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                                : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                            }`}
                          >
                            {layout.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Two-Zone Sandbox Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* LEFT ZONE: Player + Segmented Reader */}
                  <div className="lg:col-span-8 space-y-4">
                    <LecturePlayer
                      segmentIndex={segmentIndex}
                      totalSegments={lesson.segments.length}
                      segmentHeading={activeSegment?.heading || ""}
                      isPlaying={isPlaying}
                      isLoadingAudio={isLoadingAudio}
                      currentTime={currentTime}
                      duration={duration}
                      playbackRate={playbackRate}
                      readingMode={readingMode}
                      voice={voice}
                      repeatSegment={repeatSegment}
                      onTogglePlay={handleTogglePlay}
                      onPrevSegment={() => {
                        if (segmentIndex > 0) {
                          playSegment(segmentIndex - 1, { forceRestart: true });
                        }
                      }}
                      onNextSegment={() => {
                        if (segmentIndex < lesson.segments.length - 1) {
                          playSegment(segmentIndex + 1, { forceRestart: true });
                        }
                      }}
                      onSeekRelative={handleSeekRelative}
                      onSeekAbsolute={handleSeekAbsolute}
                      onRepeatNow={() =>
                        playSegment(segmentIndex, { forceRestart: true })
                      }
                      onToggleRepeatLoop={() => setRepeatSegment((v) => !v)}
                      onPlaybackRateChange={setPlaybackRate}
                      onReadingModeChange={(nextMode) => {
                        setReadingMode(nextMode);
                        if (isPlaying) {
                          playSegment(segmentIndex, {
                            modeOverride: nextMode,
                            forceRestart: true,
                          });
                        }
                      }}
                      onVoiceChange={(nextVoice) => {
                        setVoice(nextVoice);
                        if (isPlaying) {
                          playSegment(segmentIndex, {
                            voiceOverride: nextVoice,
                            forceRestart: true,
                          });
                        }
                      }}
                      onPauseAndAsk={() => {
                        pauseLectureAudio(true);
                        setDeckTab("professor");
                        setTimeout(() => questionInputRef.current?.focus(), 60);
                      }}
                    />

                    <div className="px-4 py-2.5 bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span>
                        Click any underlined word for its meaning, or highlight any phrase with your cursor to ask your professor.
                      </span>
                      <span className="font-semibold text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                        Click any section to jump there
                      </span>
                    </div>

                    {/* Segments List */}
                    <div className="space-y-4">
                      {lesson.segments.map((seg, idx) => {
                        const isCurrent = idx === segmentIndex;
                        return (
                          <article
                            key={seg.id}
                            onClick={() => {
                              if (!isCurrent) {
                                setSegmentIndex(idx);
                                setCurrentTime(0);
                              }
                            }}
                            className={`rounded-md border transition-colors p-5 md:p-6 ${
                              isCurrent
                                ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-primary dark:border-dark-primary ring-1 ring-light-primary/20 dark:ring-dark-primary/20"
                                : "bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-light-outline-variant dark:border-dark-outline-variant hover:border-light-outline dark:hover:border-dark-outline"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                  {String(idx + 1).padStart(2, "0")}.
                                </span>
                                <h2 className="font-display text-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                                  {seg.heading}
                                </h2>
                                {isCurrent && isPlaying && (
                                  <span className="text-xs font-semibold text-light-primary dark:text-dark-primary">
                                    · Speaking now
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    playSegment(idx, { forceRestart: true });
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    isCurrent && isPlaying
                                      ? "bg-light-primary border-light-primary text-light-on-primary dark:bg-dark-primary dark:border-dark-primary dark:text-dark-on-primary"
                                      : "bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary"
                                  }`}
                                >
                                  <Play className="w-3 h-3" />
                                  <span>
                                    {isCurrent && isPlaying
                                      ? "Replay Part"
                                      : "Listen Here"}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSegmentIndex(idx);
                                    handleAskQuestion(
                                      `Can you explain "${seg.heading}" even more simply with an everyday example?`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-light-secondary dark:text-dark-secondary bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-secondary dark:hover:border-dark-secondary rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <span>Ask About This</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div
                              onMouseUp={() => handleTextMouseUp(seg.id)}
                              className={`mt-4 grid gap-6 ${
                                viewLayout === "split"
                                  ? "grid-cols-1 md:grid-cols-2"
                                  : "grid-cols-1"
                              }`}
                            >
                              {(viewLayout === "split" ||
                                viewLayout === "original") && (
                                <div>
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2">
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>Original Text</span>
                                  </div>
                                  <p className="font-prose text-base leading-[27px] text-light-on-surface dark:text-dark-on-surface">
                                    <HighlightedPassage
                                      text={seg.originalText}
                                      vocabulary={lesson.vocabulary}
                                      activeWord={selectedWord?.word ?? null}
                                      onSelectWord={handleSelectVocabWord}
                                    />
                                  </p>
                                </div>
                              )}

                              {(viewLayout === "split" ||
                                viewLayout === "simplified") && (
                                <div
                                  className={
                                    viewLayout === "split"
                                      ? "md:pl-6 md:border-l md:border-light-outline-variant/60 dark:md:border-dark-outline-variant/60"
                                      : ""
                                  }
                                >
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-light-secondary dark:text-dark-secondary mb-2">
                                    <Lightbulb className="w-3.5 h-3.5" />
                                    <span>Plain-Language Explanation</span>
                                  </div>
                                  <p className="font-prose text-base leading-[27px] text-light-on-surface dark:text-dark-on-surface">
                                    <HighlightedPassage
                                      text={seg.simplifiedText}
                                      vocabulary={lesson.vocabulary}
                                      activeWord={selectedWord?.word ?? null}
                                      onSelectWord={handleSelectVocabWord}
                                    />
                                  </p>
                                </div>
                              )}
                            </div>

                            <div className="mt-4 pt-3.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 rounded p-3.5 space-y-2">
                              <div className="flex items-start gap-2.5 text-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                                <GraduationCap className="w-4 h-4 text-light-primary dark:text-dark-primary mt-0.5 shrink-0" />
                                <div className="font-prose">
                                  <span className="font-sans font-semibold text-light-on-surface dark:text-dark-on-surface">
                                    Professor&apos;s Insight:{" "}
                                  </span>
                                  <span>{seg.professorNote}</span>
                                </div>
                              </div>
                              <div className="pl-6.5 text-xs font-semibold text-light-tertiary dark:text-dark-tertiary">
                                Key takeaway: {seg.keyTakeaway}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>

                  {/* RIGHT ZONE: Personal Professor, Word Guide & Saved Chats */}
                  <div className="lg:col-span-4">
                    <ProfessorDeck
                      activeTab={deckTab}
                      onTabChange={setDeckTab}
                      vocabulary={lesson.vocabulary}
                      selectedWord={selectedWord}
                      onSelectWord={handleSelectVocabWord}
                      onSpeakText={handleSpeakHelperText}
                      speakingKey={speakingKey}
                      messages={messages}
                      isAsking={isAsking}
                      wasPausedForQuestion={wasPausedForQuestion}
                      onResumeLecture={() => playSegment(segmentIndex)}
                      onAskQuestion={(q, phrase) =>
                        handleAskQuestion(q, phrase, true)
                      }
                      onPauseForInput={() => pauseLectureAudio(isPlaying)}
                      onGetAuthToken={getAuthToken}
                      billing={billing}
                      onOpenStorageCheckout={() => setIsCheckoutOpen(true)}
                      savedChats={savedChats}
                      isLoadingSavedChats={isLoadingSavedChats}
                      activeSavedChatId={activeSavedChatId}
                      onOpenSavedChat={handleOpenSavedChat}
                      onDeleteSavedChat={handleDeleteSavedChat}
                      currentSegmentHeading={activeSegment?.heading}
                      questionInputRef={questionInputRef}
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest py-5">
        <div className="max-w-6xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4">
          <span className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Riely — Personal Audio Reader &amp; AI Professor
          </span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer"
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light Theme</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark Theme</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
      <StorageCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        billing={billing}
        userEmail={user?.email || ""}
        userName={user?.displayName || ""}
        onGetAuthToken={getAuthToken}
        onSubscriptionActivated={handleSubscriptionActivated}
        onSubscriptionCanceled={handleSubscriptionCanceled}
      />
    </div>
  );
}
