import "dotenv/config";
import crypto from "crypto";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import mammoth from "mammoth";
import Razorpay from "razorpay";

const MAX_PASSAGE_CHARS = 1_000_000;
const SINGLE_PASS_ANALYSIS_CHARS = 18_000;
const MAX_DOCX_BYTES = 12 * 1024 * 1024;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    name?: string;
  };
}

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const id = typeof raw.projectId === "string" ? raw.projectId : "";
    if (!id || id === "remixed-project-id") return null;
    return id;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

function getRazorpayClient(): { client: Razorpay; keyId: string; keySecret: string } | null {
  const creds = getRazorpayCredentials();
  if (!creds) return null;
  const client = new Razorpay({
    key_id: creds.keyId,
    key_secret: creds.keySecret,
  });
  return { client, keyId: creds.keyId, keySecret: creds.keySecret };
}

const DEFAULT_INR_PER_USD = 85.0;
let cachedInrRate: { rate: number; fetchedAt: number } | null = null;

async function getUsdToInrRate(): Promise<number> {
  const now = Date.now();
  if (cachedInrRate && now - cachedInrRate.fetchedAt < 6 * 3600 * 1000) {
    return cachedInrRate.rate;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json()) as { rates?: { INR?: number } };
      const rate = Number(json?.rates?.INR);
      if (Number.isFinite(rate) && rate >= 50 && rate <= 200) {
        const rounded = Math.round(rate * 100) / 100;
        cachedInrRate = { rate: rounded, fetchedAt: now };
        return rounded;
      }
    }
  } catch {
    // Fallback rate if live FX API is unreachable
  }
  return cachedInrRate?.rate ?? DEFAULT_INR_PER_USD;
}

function computeAuthoritativePricing(inrPerUsd: number) {
  const standardUsdCents = 500; // $5.00
  const discountUsdCents = 225; // $2.25
  const standardInrPaise = Math.round(standardUsdCents * inrPerUsd);
  const discountInrPaise = Math.round(discountUsdCents * inrPerUsd);
  return {
    standardUsdCents,
    discountUsdCents,
    standardInrPaise,
    discountInrPaise,
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!adminApp) {
    res.status(503).json({
      error: "Authentication service is not configured yet.",
    });
    return;
  }
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Please create an account or sign in to use Riely.",
    });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({
      error: "Please create an account or sign in to use Riely.",
    });
    return;
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    if (!decoded.uid || decoded.email_verified === false || !decoded.email) {
      res.status(403).json({
        error: "A verified account is required to access this feature.",
      });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email,
      name: typeof decoded.name === "string" ? decoded.name : undefined,
    };
    next();
  } catch {
    res.status(401).json({
      error: "Your session has expired. Please sign in again.",
    });
  }
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets."
    );
  }
  return key;
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// speechMetadata and speechConfig require v1beta on @google/genai >= 3.0.0
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY is not configured")) {
    return { status: 500, message: raw };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message:
        "Gemini API permission denied. Please check your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Rate limit reached on the AI service. Please wait a moment and try again.",
    };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("400")) {
    return {
      status: 400,
      message: `Request could not be processed: ${raw}`,
    };
  }
  return { status: 500, message: raw || "Unexpected server error." };
}

const DEPTH_INSTRUCTIONS: Record<string, string> = {
  simple:
    "Explain as if speaking to a curious 12-year-old or complete beginner. Use short sentences, everyday words, and zero unexplained jargon.",
  highschool:
    "Explain clearly at a thoughtful high-school level. Keep concepts accurate while stripping away dense academic phrasing.",
  university:
    "Explain like an engaging university professor during office hours: preserve intellectual rigor and nuance, but untangle dense syntax into crisp, crystal-clear logic.",
  analogy:
    "Lead every explanation with a vivid, relatable real-world analogy or metaphor before stating the formal idea in plain English.",
};

function splitTextIntoSections(text: string, maxSections = 20): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const units: string[] = [];
  const maxUnitChars = Math.max(4_000, Math.ceil(text.length / maxSections));

  for (const para of paragraphs.length > 0 ? paragraphs : [text]) {
    if (para.length <= maxUnitChars) {
      units.push(para);
    } else {
      // Split long paragraph cleanly on sentence boundaries
      const sentences = para.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [para];
      let current = "";
      for (const s of sentences) {
        if (current && current.length + s.length > maxUnitChars) {
          units.push(current.trim());
          current = s;
        } else {
          current += s;
        }
      }
      if (current.trim()) units.push(current.trim());
    }
  }

  // Merge small adjacent units up to target section count
  const targetCount = Math.min(maxSections, Math.max(4, Math.ceil(text.length / 6_000)));
  const targetSize = Math.ceil(text.length / targetCount);
  const sections: string[] = [];
  let buffer = "";

  for (const unit of units) {
    if (
      buffer &&
      buffer.length + unit.length + 2 > targetSize &&
      sections.length < maxSections - 1
    ) {
      sections.push(buffer.trim());
      buffer = unit;
    } else {
      buffer = buffer ? `${buffer}\n\n${unit}` : unit;
    }
  }
  if (buffer.trim()) {
    sections.push(buffer.trim());
  }

  return sections.length > 0 ? sections : [text];
}

function buildSectionDigest(sectionText: string, maxChars = 12_000): string {
  if (sectionText.length <= maxChars) return sectionText;
  const headChars = Math.floor(maxChars * 0.68);
  const tailChars = maxChars - headChars;
  return `${sectionText.slice(0, headChars).trim()}\n\n[...middle portion condensed for length...]\n\n${sectionText.slice(-tailChars).trim()}`;
}

function extractRelevantPassageContext(
  passageText: string,
  currentSegmentText: string,
  maxChars = 24_000
): string {
  if (passageText.length <= maxChars) return passageText;
  const probe = (currentSegmentText || "").trim().slice(0, 140);
  const matchIdx = probe ? passageText.indexOf(probe) : -1;
  if (matchIdx === -1) {
    return `${passageText.slice(0, maxChars)}\n\n[...passage continues...]`;
  }
  const half = Math.floor((maxChars - 2_000) / 2);
  const start = Math.max(0, matchIdx - half);
  const end = Math.min(passageText.length, start + (maxChars - (start > 2_500 ? 2_200 : 0)));
  const windowText = passageText.slice(start, end);
  if (start > 2_500) {
    return `${passageText.slice(0, 1_800)}\n\n[...]\n\n${windowText}`;
  }
  return windowText;
}

interface AnalyzedBatchSegment {
  id: number;
  heading: string;
  simplifiedText: string;
  professorNote: string;
  spokenScript: string;
  keyTakeaway: string;
}

interface AnalyzedVocabItem {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  simpleMeaning: string;
  inContextMeaning: string;
  example: string;
  spokenExplanation: string;
}

async function analyzeLongPassage(cleaned: string, depthGuide: string) {
  const sections = splitTextIntoSections(cleaned, 20);
  const batchSize = 5;
  const batches: Array<{ startIdx: number; items: string[] }> = [];
  for (let i = 0; i < sections.length; i += batchSize) {
    batches.push({ startIdx: i, items: sections.slice(i, i + batchSize) });
  }

  const batchResults = await Promise.all(
    batches.map(async (batch, batchNum) => {
      const sectionPayload = batch.items
        .map((sec, offset) => {
          const sectionNumber = batch.startIdx + offset + 1;
          return `=== SECTION ${sectionNumber} OF ${sections.length} ===\n${buildSectionDigest(sec)}`;
        })
        .join("\n\n");

      const includeOverview = batchNum === 0;
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze and teach Sections ${batch.startIdx + 1}-${batch.startIdx + batch.items.length} of this ${cleaned.length.toLocaleString("en-US")}-character document:\n\n${sectionPayload}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `You are an exceptional personal professor and reading instructor.
You are teaching a long document divided into numbered sections.
Teaching style requirement: ${depthGuide}

Rules:
1. Return EXACTLY ${batch.items.length} entries in "segments", one for each provided section in order (with id matching the section number ${batch.startIdx + 1}..${batch.startIdx + batch.items.length}). Do NOT repeat originalText.
2. In "simplifiedText", rewrite that section from complex into plain, crystal-clear, easy-to-understand language capturing its main ideas accurately.
3. In "professorNote", add a warm personal professor's aside: an analogy, intuition, or "why this matters" insight.
4. In "spokenScript", write a natural, conversational 2-4 sentence spoken lecture script ready to read aloud smoothly (no markdown, asterisks, or bullet symbols).
5. In "vocabulary", identify 3 to 5 complicated, uncommon, academic, or technical words that ACTUALLY APPEAR verbatim in these sections, with phonetics, part of speech, simple meanings, in-context meanings, examples, and spoken explanations.
${includeOverview ? '6. Also provide overall document "title", "subject", and a concise 2-sentence "summary".' : '6. Keep "title", "subject", and "summary" brief.'}`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING },
              summary: { type: Type.STRING },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.INTEGER },
                    heading: { type: Type.STRING },
                    simplifiedText: { type: Type.STRING },
                    professorNote: { type: Type.STRING },
                    spokenScript: { type: Type.STRING },
                    keyTakeaway: { type: Type.STRING },
                  },
                  required: [
                    "id",
                    "heading",
                    "simplifiedText",
                    "professorNote",
                    "spokenScript",
                    "keyTakeaway",
                  ],
                },
              },
              vocabulary: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    phonetic: { type: Type.STRING },
                    partOfSpeech: { type: Type.STRING },
                    simpleMeaning: { type: Type.STRING },
                    inContextMeaning: { type: Type.STRING },
                    example: { type: Type.STRING },
                    spokenExplanation: { type: Type.STRING },
                  },
                  required: [
                    "word",
                    "phonetic",
                    "partOfSpeech",
                    "simpleMeaning",
                    "inContextMeaning",
                    "example",
                    "spokenExplanation",
                  ],
                },
              },
            },
            required: ["title", "subject", "summary", "segments", "vocabulary"],
          },
        },
      });

      const parsed = JSON.parse((response.text || "{}").trim()) as {
        title?: string;
        subject?: string;
        summary?: string;
        segments?: AnalyzedBatchSegment[];
        vocabulary?: AnalyzedVocabItem[];
      };
      return parsed;
    })
  );

  const first = batchResults[0] || {};
  const mergedSegments = sections.map((originalText, idx) => {
    const batchIdx = Math.floor(idx / batchSize);
    const localIdx = idx % batchSize;
    const candidate = batchResults[batchIdx]?.segments?.[localIdx];
    const fallbackPreview = originalText.slice(0, 320).trim();
    return {
      id: idx + 1,
      heading: candidate?.heading || `Section ${idx + 1}`,
      originalText,
      simplifiedText:
        candidate?.simplifiedText ||
        `Section ${idx + 1} overview: ${fallbackPreview}${originalText.length > 320 ? "..." : ""}`,
      professorNote:
        candidate?.professorNote ||
        "Read through this section slowly or click any phrase to ask Riely for a closer explanation.",
      spokenScript:
        candidate?.spokenScript ||
        `Let's walk through section ${idx + 1} together. ${fallbackPreview}`,
      keyTakeaway:
        candidate?.keyTakeaway || `Key section ${idx + 1} from the uploaded passage.`,
    };
  });

  const lowerCleaned = cleaned.toLowerCase();
  const seenWords = new Set<string>();
  const mergedVocab: AnalyzedVocabItem[] = [];
  for (const resItem of batchResults) {
    for (const v of resItem.vocabulary || []) {
      const w = (v.word || "").trim();
      const key = w.toLowerCase();
      if (!w || seenWords.has(key)) continue;
      if (!lowerCleaned.includes(key)) continue;
      seenWords.add(key);
      mergedVocab.push(v);
      if (mergedVocab.length >= 24) break;
    }
    if (mergedVocab.length >= 24) break;
  }

  return {
    title: first.title || "Guided Long-Form Reading Lesson",
    subject: first.subject || "Document Study",
    summary:
      first.summary ||
      `A ${sections.length}-part guided lesson covering ${cleaned.length.toLocaleString("en-US")} characters.`,
    segments: mergedSegments,
    vocabulary: mergedVocab,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  app.use("/api", (_req, res, next) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  });

  // --- RAZORPAY PAYMENT GATEWAY ROUTES ($5/mo standard, $2.25/mo discounted, USD & INR) ---

  app.get(
    "/api/billing/status",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const creds = getRazorpayCredentials();
      const inrPerUsd = await getUsdToInrRate();
      const pricing = computeAuthoritativePricing(inrPerUsd);

      const paymentIdParam =
        typeof req.query.paymentId === "string"
          ? req.query.paymentId.trim()
          : "";

      let paymentValid: boolean | null = null;

      if (creds && paymentIdParam && /^pay_[a-zA-Z0-9]+$/.test(paymentIdParam)) {
        try {
          const rzp = new Razorpay({
            key_id: creds.keyId,
            key_secret: creds.keySecret,
          });
          const payment = await rzp.payments.fetch(paymentIdParam);
          const notes = (payment.notes || {}) as Record<string, string>;
          const ownsPayment =
            !notes.uid || notes.uid === req.authUser!.uid;
          paymentValid =
            ownsPayment &&
            (payment.status === "captured" || payment.status === "authorized");
        } catch {
          paymentValid = null;
        }
      }

      res.json({
        configured: Boolean(creds),
        inrPerUsd,
        pricing,
        paymentValid,
      });
    }
  );

  app.post(
    "/api/billing/create-order",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const rzpBundle = getRazorpayClient();
      if (!rzpBundle) {
        res.status(503).json({
          error:
            "Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets.",
        });
        return;
      }

      try {
        const { applyDiscount = true, currency = "USD" } = req.body as {
          applyDiscount?: boolean;
          currency?: string;
        };

        const discount = Boolean(applyDiscount);
        const safeCurrency = currency === "INR" ? "INR" : "USD";
        const inrPerUsd = await getUsdToInrRate();
        const pricing = computeAuthoritativePricing(inrPerUsd);

        const usdCents = discount
          ? pricing.discountUsdCents
          : pricing.standardUsdCents;
        const amount =
          safeCurrency === "INR"
            ? discount
              ? pricing.discountInrPaise
              : pricing.standardInrPaise
            : usdCents;

        const authUser = req.authUser!;
        const receipt = `lct_${Date.now()}_${authUser.uid.slice(0, 8)}`;

        const order = await rzpBundle.client.orders.create({
          amount,
          currency: safeCurrency,
          receipt,
          notes: {
            app: "riely-storage",
            uid: authUser.uid,
            email: authUser.email,
            discountApplied: String(discount),
            usdCents: String(usdCents),
            billingCurrency: safeCurrency,
          },
        });

        res.json({
          orderId: order.id,
          amount: Number(order.amount),
          currency: safeCurrency,
          usdCents,
          inrPerUsd,
          discountApplied: discount,
          keyId: rzpBundle.keyId,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not initialize Razorpay checkout order.";
        res.status(502).json({ error: msg });
      }
    }
  );

  app.post(
    "/api/billing/verify-payment",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const rzpBundle = getRazorpayClient();
      if (!rzpBundle) {
        res.status(503).json({
          error: "Razorpay payment gateway is not configured.",
        });
        return;
      }

      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      } = req.body as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      if (
        !razorpay_order_id ||
        !razorpay_payment_id ||
        !razorpay_signature ||
        typeof razorpay_order_id !== "string" ||
        typeof razorpay_payment_id !== "string" ||
        typeof razorpay_signature !== "string" ||
        razorpay_order_id.length > 128 ||
        razorpay_payment_id.length > 128 ||
        razorpay_signature.length > 256
      ) {
        res.status(400).json({ error: "Missing or invalid Razorpay payment verification fields." });
        return;
      }

      try {
        const expectedHex = crypto
          .createHmac("sha256", rzpBundle.keySecret)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest("hex");

        const providedBuf = Buffer.from(razorpay_signature, "utf8");
        const expectedBuf = Buffer.from(expectedHex, "utf8");
        if (
          providedBuf.length !== expectedBuf.length ||
          !crypto.timingSafeEqual(providedBuf, expectedBuf)
        ) {
          res.status(403).json({
            error: "Payment signature verification failed.",
          });
          return;
        }

        const [order, payment] = await Promise.all([
          rzpBundle.client.orders.fetch(razorpay_order_id),
          rzpBundle.client.payments.fetch(razorpay_payment_id),
        ]);

        const orderNotes = (order.notes || {}) as Record<string, string>;
        if (orderNotes.uid !== req.authUser!.uid) {
          res.status(403).json({
            error: "This payment order does not belong to your account.",
          });
          return;
        }

        if (payment.order_id && payment.order_id !== razorpay_order_id) {
          res.status(400).json({
            error: "Payment does not match the created order.",
          });
          return;
        }

        if (payment.status === "authorized") {
          await rzpBundle.client.payments.capture(
            razorpay_payment_id,
            Number(order.amount),
            String(order.currency)
          );
        } else if (payment.status !== "captured") {
          res.status(402).json({
            error: `Payment status is "${payment.status}". Please complete payment.`,
          });
          return;
        }

        const discountApplied = orderNotes.discountApplied === "true";
        const monthlyRateCents =
          Number(orderNotes.usdCents) === 225 || discountApplied ? 225 : 500;
        const billingCurrency = order.currency === "INR" ? "INR" : "USD";
        const paidAmountMinor = Number(order.amount);

        res.json({
          verified: true,
          storagePlan: "pro_storage",
          monthlyRateCents,
          billingCurrency,
          paidAmountMinor,
          discountApplied,
          razorpayPaymentId: razorpay_payment_id,
          razorpayOrderId: razorpay_order_id,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not verify Razorpay payment.";
        res.status(502).json({ error: msg });
      }
    }
  );

  app.post(
    "/api/billing/cancel-subscription",
    requireAuth,
    (_req: AuthenticatedRequest, res) => {
      res.json({ canceled: true });
    }
  );

  // --- DOCUMENT EXTRACTION (.DOCX) ---

  app.post("/api/document/extract-docx", requireAuth, async (req, res) => {
    try {
      const {
        fileName = "document.docx",
        fileBase64,
        cleanWhitespace = true,
      } = req.body as {
        fileName?: string;
        fileBase64?: string;
        cleanWhitespace?: boolean;
      };

      const safeFileName = path.basename(String(fileName || "document.docx"));
      if (!safeFileName.toLowerCase().endsWith(".docx")) {
        res.status(400).json({
          error: "Only .docx Word documents are supported.",
        });
        return;
      }

      if (typeof fileBase64 !== "string" || !fileBase64.trim()) {
        res.status(400).json({ error: "No .docx file data received." });
        return;
      }

      const rawBase64 = fileBase64.includes(",")
        ? fileBase64.slice(fileBase64.indexOf(",") + 1)
        : fileBase64;
      const cleanedBase64 = rawBase64.replace(/\s+/g, "");

      if (cleanedBase64.length > Math.ceil(MAX_DOCX_BYTES * 1.45)) {
        res.status(413).json({
          error: "Word file is too large. Please upload a .docx file under 12 MB.",
        });
        return;
      }

      const buffer = Buffer.from(cleanedBase64, "base64");
      if (buffer.length < 4 || buffer.length > MAX_DOCX_BYTES) {
        res.status(400).json({
          error: "Invalid or oversized .docx file (maximum 12 MB).",
        });
        return;
      }

      // .docx files are ZIP containers starting with PK (0x50 0x4b)
      if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
        res.status(400).json({
          error: "This file does not appear to be a valid .docx Word document.",
        });
        return;
      }

      const result = await mammoth.extractRawText({ buffer });
      let extracted = (result.value || "").replace(/\r\n?/g, "\n");

      if (cleanWhitespace !== false) {
        extracted = extracted
          .replace(/[ \t]+$/gm, "")
          .replace(/[ \t]{2,}/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      } else {
        extracted = extracted.trim();
      }

      if (!extracted) {
        res.status(400).json({
          error:
            "This .docx document does not contain extractable text (it may only contain images or scans).",
        });
        return;
      }

      const originalCharCount = extracted.length;
      let truncated = false;
      let finalText = extracted;

      if (originalCharCount > MAX_PASSAGE_CHARS) {
        let cutIdx = MAX_PASSAGE_CHARS;
        const lastSpace = extracted.lastIndexOf(" ", MAX_PASSAGE_CHARS);
        const lastNewline = extracted.lastIndexOf("\n", MAX_PASSAGE_CHARS);
        const boundary = Math.max(lastSpace, lastNewline);
        if (boundary > MAX_PASSAGE_CHARS - 2000) {
          cutIdx = boundary;
        }
        finalText = extracted.slice(0, cutIdx).trim();
        truncated = true;
      }

      const wordCount = finalText ? finalText.split(/\s+/).length : 0;

      res.json({
        fileName: safeFileName,
        text: finalText,
        charCount: finalText.length,
        wordCount,
        truncated,
        originalCharCount,
      });
    } catch {
      res.status(400).json({
        error: "Could not read this .docx file. Please check that it is not password-protected or corrupted.",
      });
    }
  });

  // --- GEMINI AI ROUTES ---

  app.post("/api/lesson/analyze", requireAuth, async (req, res) => {
    try {
      getApiKey();
      const { text, depth = "simple" } = req.body as {
        text?: string;
        depth?: string;
      };

      const cleaned = (text || "").trim();
      if (!cleaned) {
        res.status(400).json({ error: "Please paste or enter some text first." });
        return;
      }
      if (cleaned.length > MAX_PASSAGE_CHARS) {
        res.status(400).json({
          error:
            "Passage is over 10,00,000 characters (10 lakh). Please shorten it slightly for a focused lesson.",
        });
        return;
      }

      const depthGuide = DEPTH_INSTRUCTIONS[depth] || DEPTH_INSTRUCTIONS.simple;

      if (cleaned.length > SINGLE_PASS_ANALYSIS_CHARS) {
        const longLesson = await analyzeLongPassage(cleaned, depthGuide);
        res.json(longLesson);
        return;
      }

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze and teach the following passage:\n\n"""\n${cleaned}\n"""`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `You are an exceptional personal professor and reading instructor.
Your job is to take any text a learner pastes and turn it into an effortless, guided spoken-and-visual lesson.

Teaching style requirement: ${depthGuide}

Rules:
1. Break the passage sequentially into logical teaching segments (usually 1-3 sentences each, between 2 and 8 segments total).
2. In each segment's "originalText", include the EXACT verbatim substring from the user's passage so all segments concatenated reproduce the passage without dropping anything.
3. In "simplifiedText", rewrite that segment from complex into plain, crystal-clear, easy-to-understand language.
4. In "professorNote", add a warm personal professor's aside: an analogy, intuition, or "why this matters" insight.
5. In "spokenScript", write a natural, conversational 2-4 sentence spoken lecture script that reads smoothly aloud as if a human professor is explaining this exact part to the listener (do not use markdown, asterisks, or bullet symbols in spokenScript).
6. In "vocabulary", identify 5 to 14 complicated, uncommon, academic, or technical words or short phrases that ACTUALLY APPEAR verbatim in the input text. Include accurate phonetic guides (e.g. /ɪnˈtæŋ.ɡəl.mənt/), simple everyday definitions, context-specific meanings, and short examples. Ensure "word" matches the exact spelling in the text.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING },
              summary: { type: Type.STRING },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.INTEGER },
                    heading: { type: Type.STRING },
                    originalText: { type: Type.STRING },
                    simplifiedText: { type: Type.STRING },
                    professorNote: { type: Type.STRING },
                    spokenScript: { type: Type.STRING },
                    keyTakeaway: { type: Type.STRING },
                  },
                  required: [
                    "id",
                    "heading",
                    "originalText",
                    "simplifiedText",
                    "professorNote",
                    "spokenScript",
                    "keyTakeaway",
                  ],
                },
              },
              vocabulary: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    phonetic: { type: Type.STRING },
                    partOfSpeech: { type: Type.STRING },
                    simpleMeaning: { type: Type.STRING },
                    inContextMeaning: { type: Type.STRING },
                    example: { type: Type.STRING },
                    spokenExplanation: { type: Type.STRING },
                  },
                  required: [
                    "word",
                    "phonetic",
                    "partOfSpeech",
                    "simpleMeaning",
                    "inContextMeaning",
                    "example",
                    "spokenExplanation",
                  ],
                },
              },
            },
            required: ["title", "subject", "summary", "segments", "vocabulary"],
          },
        },
      });

      const jsonText = (response.text || "{}").trim();
      const parsed = JSON.parse(jsonText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/tts", requireAuth, async (req, res) => {
    try {
      getApiKey();
      const {
        text,
        voiceName = "Charon",
        style = "Warm, articulate university professor explaining clearly at a comfortable pace",
      } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
      };

      const cleaned = (text || "").trim();
      if (!cleaned) {
        res.status(400).json({ error: "No text provided for speech synthesis." });
        return;
      }

      const allowedVoices = ["Charon", "Kore", "Fenrir", "Puck", "Zephyr"];
      const safeVoice = allowedVoices.includes(voiceName) ? voiceName : "Charon";

      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleaned,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({
          error: "Speech service did not return audio data. Please try again.",
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/professor/ask", requireAuth, async (req, res) => {
    try {
      getApiKey();
      const {
        passageText,
        currentSegmentText,
        currentSegmentSimplified,
        question,
        selectedPhrase,
        history = [],
        depth = "simple",
      } = req.body as {
        passageText?: string;
        currentSegmentText?: string;
        currentSegmentSimplified?: string;
        question?: string;
        selectedPhrase?: string;
        history?: Array<{ role: string; text: string }>;
        depth?: string;
      };

      if (!question?.trim()) {
        res.status(400).json({ error: "Please ask a question." });
        return;
      }

      const depthGuide = DEPTH_INSTRUCTIONS[depth] || DEPTH_INSTRUCTIONS.simple;
      const historyBlock =
        history.length > 0
          ? `Recent conversation:\n${history
              .slice(-6)
              .map(
                (m) => `${m.role === "user" ? "Student" : "Professor"}: ${m.text}`
              )
              .join("\n")}\n\n`
          : "";

      const passageContext = extractRelevantPassageContext(
        passageText || "",
        currentSegmentText || "",
        24_000
      );

      const prompt = `Full Passage Context:
"""
${passageContext}
"""

Currently Discussed Segment (Original):
"${currentSegmentText || ""}"

Currently Discussed Segment (Simplified):
"${currentSegmentSimplified || ""}"

${selectedPhrase ? `Highlighted Word or Phrase by Student: "${selectedPhrase}"\n` : ""}
${historyBlock}Student's Question: "${question.trim()}"`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `You are a warm, attentive, brilliant personal professor teaching a student one-on-one.
The student paused the audio lecture to ask you a question or clarify a word/concept.
Teaching style: ${depthGuide}

Respond in JSON with:
- "answer": Clear, friendly, well-structured explanation directly answering their question using everyday language and a concrete example or analogy where helpful.
- "spokenAnswer": A natural, conversational version of the answer (2-4 sentences, no markdown or symbols) ready to be spoken aloud by your voice.
- "followUpSuggestion": One short, curious follow-up question the student might want to explore next.
- "wordBreakdown": Include this ONLY if the student asked for the meaning of a specific word or phrase (or highlighted a phrase). Provide word, phonetic, partOfSpeech, simpleMeaning, inContextMeaning, example, and spokenExplanation.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              spokenAnswer: { type: Type.STRING },
              followUpSuggestion: { type: Type.STRING },
              wordBreakdown: {
                type: Type.OBJECT,
                nullable: true,
                properties: {
                  word: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  partOfSpeech: { type: Type.STRING },
                  simpleMeaning: { type: Type.STRING },
                  inContextMeaning: { type: Type.STRING },
                  example: { type: Type.STRING },
                  spokenExplanation: { type: Type.STRING },
                },
                required: [
                  "word",
                  "phonetic",
                  "partOfSpeech",
                  "simpleMeaning",
                  "inContextMeaning",
                  "example",
                  "spokenExplanation",
                ],
              },
            },
            required: ["answer", "spokenAnswer", "followUpSuggestion"],
          },
        },
      });

      const jsonText = (response.text || "{}").trim();
      res.json(JSON.parse(jsonText));
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/transcribe", requireAuth, async (req, res) => {
    try {
      getApiKey();
      const { audioBase64, mimeType = "audio/webm" } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64) {
        res.status(400).json({ error: "No audio recording received." });
        return;
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe the student's spoken question accurately in plain text without adding commentary.",
            },
          ],
        },
      });

      res.json({ transcript: (response.text || "").trim() });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Riely server listening on http://localhost:${PORT}`);
  });
}

startServer();
