import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, User, getAuth } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import {
  BillingCurrency,
  LessonData,
  ProfessorMessage,
  SavedChatSummary,
  StoragePlan,
  TeachingDepth,
} from "./types";

export const OWNER_EMAIL = "dubbpratham8@gmail.com";
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export function isVerifiedOwner(user: User | null): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    (user.email || "").toLowerCase() === OWNER_EMAIL.toLowerCase()
  );
}

export interface AccountRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: "member" | "owner";
  storagePlan: StoragePlan;
  monthlyRateCents: number;
  billingCurrency: BillingCurrency;
  paidAmountMinor: number;
  discountApplied: boolean;
  razorpayPaymentId: string;
  lessonsCount: number;
  questionsCount: number;
  lastLessonTitle: string;
  createdAt: Timestamp | null;
  lastActiveAt: Timestamp | null;
}

export async function syncUserAccount(user: User): Promise<void> {
  if (!user.uid || !user.email) return;
  const accountRef = doc(db, "accounts", user.uid);
  const path = `accounts/${user.uid}`;

  const safeName = (user.displayName || user.email.split("@")[0] || "Learner")
    .trim()
    .slice(0, 120);
  const safeEmail = user.email.trim().slice(0, 254);
  const safePhoto = (user.photoURL || "").trim().slice(0, 512);
  const targetRole: "member" | "owner" = isVerifiedOwner(user)
    ? "owner"
    : "member";

  try {
    const snap = await getDoc(accountRef);
    if (!snap.exists()) {
      await setDoc(accountRef, {
        uid: user.uid,
        email: safeEmail,
        displayName: safeName,
        photoURL: safePhoto,
        role: targetRole,
        storagePlan: "free",
        monthlyRateCents: 0,
        billingCurrency: "USD",
        paidAmountMinor: 0,
        discountApplied: false,
        razorpayPaymentId: "",
        lessonsCount: 0,
        questionsCount: 0,
        lastLessonTitle: "",
        createdAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      const nextRole = isVerifiedOwner(user)
        ? "owner"
        : existingData?.role || "member";
      const needsSchemaUpgrade =
        !existingData?.storagePlan ||
        typeof existingData?.razorpayPaymentId !== "string" ||
        !existingData?.billingCurrency ||
        typeof existingData?.paidAmountMinor !== "number";

      if (needsSchemaUpgrade) {
        await updateDoc(accountRef, {
          displayName: safeName,
          photoURL: safePhoto,
          role: nextRole,
          storagePlan: "free",
          monthlyRateCents: 0,
          billingCurrency: "USD",
          paidAmountMinor: 0,
          discountApplied: false,
          razorpayPaymentId: "",
          lastActiveAt: serverTimestamp(),
        });
      } else {
        await updateDoc(accountRef, {
          displayName: safeName,
          photoURL: safePhoto,
          role: nextRole,
          lastActiveAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getAccountBillingRecord(uid: string): Promise<{
  storagePlan: StoragePlan;
  monthlyRateCents: number;
  billingCurrency: BillingCurrency;
  paidAmountMinor: number;
  discountApplied: boolean;
  razorpayPaymentId: string;
} | null> {
  if (!uid) return null;
  const path = `accounts/${uid}`;
  try {
    const snap = await getDoc(doc(db, "accounts", uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      storagePlan: d.storagePlan === "pro_storage" ? "pro_storage" : "free",
      monthlyRateCents: Number(d.monthlyRateCents || 0),
      billingCurrency: d.billingCurrency === "INR" ? "INR" : "USD",
      paidAmountMinor: Number(d.paidAmountMinor || 0),
      discountApplied: Boolean(d.discountApplied),
      razorpayPaymentId: String(d.razorpayPaymentId || ""),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncStorageSubscription(
  uid: string,
  storagePlan: StoragePlan,
  monthlyRateCents: number,
  billingCurrency: BillingCurrency,
  paidAmountMinor: number,
  discountApplied: boolean,
  razorpayPaymentId: string
): Promise<void> {
  if (!uid) return;
  const path = `accounts/${uid}`;
  const validRate =
    storagePlan === "pro_storage"
      ? monthlyRateCents === 225
        ? 225
        : 500
      : 0;
  const validCurrency: BillingCurrency =
    billingCurrency === "INR" ? "INR" : "USD";
  const validMinor =
    storagePlan === "pro_storage"
      ? Math.max(225, Math.min(10000000, Math.round(paidAmountMinor)))
      : 0;
  try {
    await updateDoc(doc(db, "accounts", uid), {
      storagePlan,
      monthlyRateCents: validRate,
      billingCurrency: validCurrency,
      paidAmountMinor: validMinor,
      discountApplied: storagePlan === "pro_storage" ? discountApplied : false,
      razorpayPaymentId:
        storagePlan === "pro_storage" ? razorpayPaymentId.slice(0, 128) : "",
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordLessonActivity(
  uid: string,
  lessonTitle: string
): Promise<void> {
  if (!uid) return;
  const path = `accounts/${uid}`;
  try {
    await updateDoc(doc(db, "accounts", uid), {
      lessonsCount: increment(1),
      lastLessonTitle: (lessonTitle || "Untitled passage").trim().slice(0, 160),
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordQuestionActivity(uid: string): Promise<void> {
  if (!uid) return;
  const path = `accounts/${uid}`;
  try {
    await updateDoc(doc(db, "accounts", uid), {
      questionsCount: increment(1),
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- PAID CHAT STORAGE HELPERS ---

export async function createSavedChat(
  uid: string,
  chatId: string,
  lesson: LessonData,
  depth: TeachingDepth,
  passageText: string
): Promise<void> {
  const path = `accounts/${uid}/savedChats/${chatId}`;
  try {
    await setDoc(doc(db, "accounts", uid, "savedChats", chatId), {
      id: chatId,
      ownerId: uid,
      title: (lesson.title || "Saved Lesson").slice(0, 200),
      subject: (lesson.subject || "Reading").slice(0, 100),
      summary: (lesson.summary || "").slice(0, 1200),
      depth,
      passageText: passageText.slice(0, 250000),
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveChatMessage(
  uid: string,
  chatId: string,
  msg: ProfessorMessage
): Promise<void> {
  const safeId = msg.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  const msgPath = `accounts/${uid}/savedChats/${chatId}/messages/${safeId}`;
  const chatPath = `accounts/${uid}/savedChats/${chatId}`;
  try {
    await setDoc(
      doc(db, "accounts", uid, "savedChats", chatId, "messages", safeId),
      {
        id: safeId,
        ownerId: uid,
        role: msg.role,
        text: msg.text.slice(0, 8000),
        spokenAnswer: (msg.spokenAnswer || "").slice(0, 4000),
        selectedPhrase: (msg.selectedPhrase || "").slice(0, 300),
        followUpSuggestion: (msg.followUpSuggestion || "").slice(0, 400),
        createdAt: serverTimestamp(),
      }
    );
    await updateDoc(doc(db, "accounts", uid, "savedChats", chatId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${msgPath} -> ${chatPath}`);
  }
}

export async function listSavedChats(uid: string): Promise<SavedChatSummary[]> {
  const path = `accounts/${uid}/savedChats`;
  try {
    const q = query(
      collection(db, "accounts", uid, "savedChats"),
      where("ownerId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const updated = data.updatedAt as Timestamp | null;
      return {
        updatedMs: updated ? updated.toMillis() : 0,
        summaryItem: {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || uid),
          title: String(data.title || "Saved Lesson"),
          subject: String(data.subject || "Reading"),
          summary: String(data.summary || ""),
          depth: (data.depth as TeachingDepth) || "simple",
          passageText: String(data.passageText || ""),
          messageCount: Number(data.messageCount || 0),
          updatedAtLabel: updated
            ? updated.toDate().toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "Just now",
        } satisfies SavedChatSummary,
      };
    });
    items.sort((a, b) => b.updatedMs - a.updatedMs);
    return items.map((i) => i.summaryItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadSavedChatMessages(
  uid: string,
  chatId: string
): Promise<ProfessorMessage[]> {
  const path = `accounts/${uid}/savedChats/${chatId}/messages`;
  try {
    const q = query(
      collection(db, "accounts", uid, "savedChats", chatId, "messages"),
      where("ownerId", "==", uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const created = data.createdAt as Timestamp | null;
      return {
        createdMs: created ? created.toMillis() : 0,
        message: {
          id: String(data.id || d.id),
          role: data.role === "user" ? "user" : "professor",
          text: String(data.text || ""),
          spokenAnswer: data.spokenAnswer ? String(data.spokenAnswer) : undefined,
          selectedPhrase: data.selectedPhrase
            ? String(data.selectedPhrase)
            : undefined,
          followUpSuggestion: data.followUpSuggestion
            ? String(data.followUpSuggestion)
            : undefined,
          timestamp: created
            ? created.toDate().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })
            : "",
        } satisfies ProfessorMessage,
      };
    });
    items.sort((a, b) => a.createdMs - b.createdMs);
    return items.map((i) => i.message);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function removeSavedChat(
  uid: string,
  chatId: string
): Promise<void> {
  const path = `accounts/${uid}/savedChats/${chatId}`;
  try {
    await deleteDoc(doc(db, "accounts", uid, "savedChats", chatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
