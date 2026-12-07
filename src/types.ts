export type TeachingDepth = "simple" | "highschool" | "university" | "analogy";

export type ProfessorVoice = "Charon" | "Kore" | "Fenrir" | "Puck" | "Zephyr";

export type ReadingMode = "teach" | "original" | "both";

export type ViewLayout = "split" | "simplified" | "original";

export type StoragePlan = "free" | "pro_storage";
export type BillingCurrency = "USD" | "INR";

export interface BillingPricing {
  standardUsdCents: number;
  discountUsdCents: number;
  standardInrPaise: number;
  discountInrPaise: number;
}

export interface BillingStatus {
  configured: boolean;
  hasStoragePlan: boolean;
  monthlyRateCents: number;
  billingCurrency: BillingCurrency;
  paidAmountMinor: number;
  discountApplied: boolean;
  razorpayPaymentId: string;
  inrPerUsd: number;
  pricing: BillingPricing;
}

export interface LessonSegment {
  id: number;
  heading: string;
  originalText: string;
  simplifiedText: string;
  professorNote: string;
  spokenScript: string;
  keyTakeaway: string;
}

export interface VocabularyItem {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  simpleMeaning: string;
  inContextMeaning: string;
  example: string;
  spokenExplanation: string;
  isUserAdded?: boolean;
}

export interface LessonData {
  title: string;
  subject: string;
  summary: string;
  segments: LessonSegment[];
  vocabulary: VocabularyItem[];
}

export interface ProfessorMessage {
  id: string;
  role: "user" | "professor";
  text: string;
  spokenAnswer?: string;
  segmentId?: number;
  selectedPhrase?: string;
  followUpSuggestion?: string;
  timestamp: string;
}

export interface SavedChatSummary {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  summary: string;
  depth: TeachingDepth;
  passageText: string;
  messageCount: number;
  updatedAtLabel: string;
}

export interface SamplePassage {
  id: string;
  title: string;
  subject: string;
  readingTime: string;
  text: string;
}
