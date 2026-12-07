import React, { useCallback, useEffect, useMemo, useState } from "react";
import { User } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import {
  AlertCircle,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import {
  AccountRecord,
  OperationType,
  db,
  handleFirestoreError,
  isVerifiedOwner,
} from "../firebase";
import { formatMinorCurrency } from "../utils/currency";

interface OwnerDashboardProps {
  user: User;
  onBackToStudio: () => void;
}

type FilterMode = "all" | "active_today" | "paid_storage";

function formatTimestamp(ts: Timestamp | null): string {
  if (!ts) return "Just now";
  const d = ts.toDate();
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isWithinHours(ts: Timestamp | null, hours: number): boolean {
  if (!ts) return false;
  const diffMs = Date.now() - ts.toDate().getTime();
  return diffMs <= hours * 3600 * 1000;
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  user,
  onBackToStudio,
}) => {
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const authorized = isVerifiedOwner(user);

  const loadAccounts = useCallback(async () => {
    if (!authorized) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    const path = "accounts";
    try {
      const q = query(
        collection(db, path),
        orderBy("createdAt", "desc"),
        limit(100)
      );
      const snapshot = await getDocs(q);
      const rows: AccountRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ""),
          displayName: String(data.displayName || "Learner"),
          photoURL: String(data.photoURL || ""),
          role: data.role === "owner" ? "owner" : "member",
          storagePlan:
            data.storagePlan === "pro_storage" ? "pro_storage" : "free",
          monthlyRateCents: Number(data.monthlyRateCents || 0),
          billingCurrency: data.billingCurrency === "INR" ? "INR" : "USD",
          paidAmountMinor: Number(
            data.paidAmountMinor || data.monthlyRateCents || 0
          ),
          discountApplied: Boolean(data.discountApplied),
          razorpayPaymentId: String(
            data.razorpayPaymentId || data.stripeSubscriptionId || ""
          ),
          lessonsCount: Number(data.lessonsCount || 0),
          questionsCount: Number(data.questionsCount || 0),
          lastLessonTitle: String(data.lastLessonTitle || ""),
          createdAt: (data.createdAt as Timestamp) ?? null,
          lastActiveAt: (data.lastActiveAt as Timestamp) ?? null,
        };
      });
      setAccounts(rows);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        setErrorMsg(
          wrapped instanceof Error
            ? wrapped.message
            : "Unable to load registered accounts."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleDeleteAccountRecord = async (targetUid: string) => {
    if (!authorized || targetUid === user.uid) return;
    setDeletingUid(targetUid);
    const path = `accounts/${targetUid}`;
    try {
      await deleteDoc(doc(db, "accounts", targetUid));
      setAccounts((prev) => prev.filter((a) => a.uid !== targetUid));
      setConfirmDeleteUid(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        setErrorMsg(
          wrapped instanceof Error
            ? wrapped.message
            : "Could not remove account record."
        );
      }
    } finally {
      setDeletingUid(null);
    }
  };

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (filter === "active_today" && !isWithinHours(acc.lastActiveAt, 24)) {
        return false;
      }
      if (filter === "paid_storage" && acc.storagePlan !== "pro_storage") {
        return false;
      }
      if (!q) return true;
      return (
        acc.displayName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.lastLessonTitle.toLowerCase().includes(q)
      );
    });
  }, [accounts, filter, searchQuery]);

  const stats = useMemo(() => {
    const totalAccounts = accounts.length;
    const paidAccounts = accounts.filter(
      (a) => a.storagePlan === "pro_storage"
    ).length;
    const monthlyRevenueDollars = accounts.reduce(
      (sum, a) =>
        a.storagePlan === "pro_storage" ? sum + a.monthlyRateCents / 100 : sum,
      0
    );
    const totalLessons = accounts.reduce((acc, r) => acc + r.lessonsCount, 0);
    const totalQuestions = accounts.reduce(
      (acc, r) => acc + r.questionsCount,
      0
    );
    return {
      totalAccounts,
      paidAccounts,
      monthlyRevenueDollars,
      totalLessons,
      totalQuestions,
    };
  }, [accounts]);

  if (!authorized) {
    return (
      <section className="max-w-lg mx-auto py-12">
        <div className="rounded-md border border-light-error dark:border-dark-error bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 space-y-4">
          <h1 className="font-display text-xl font-semibold text-light-error dark:text-dark-error">
            Owner access required
          </h1>
          <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            This account directory is restricted exclusively to the application owner.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-4 py-2 text-sm font-semibold rounded bg-light-primary text-light-on-primary cursor-pointer"
          >
            Back to Reading Studio
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <div className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Owner Console · {user.email}
          </div>
          <h1 className="mt-1 font-display text-2xl md:text-3xl font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface">
            Registered Accounts &amp; Storage Subscriptions
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={loadAccounts}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onBackToStudio}
            className="px-4 py-2 text-xs font-semibold rounded bg-light-primary hover:bg-light-primary-container text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Reading Studio
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-light-error dark:border-dark-error bg-light-surface-container dark:bg-dark-surface-container px-4 py-3 flex items-center gap-2.5 text-sm text-light-error dark:text-dark-error"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="break-all">{errorMsg}</span>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Total Accounts Created
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {stats.totalAccounts}
          </div>
          <div className="mt-1 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Verified Google account holders
          </div>
        </div>

        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Paid Chat Storage
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-light-secondary dark:text-dark-secondary tabular-nums">
            {stats.paidAccounts} · ${stats.monthlyRevenueDollars.toFixed(2)}/mo
          </div>
          <div className="mt-1 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Active $2.25 discounted &amp; $5 standard plans (USD / INR)
          </div>
        </div>

        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Lessons &amp; Questions
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-light-tertiary dark:text-dark-tertiary tabular-nums">
            {stats.totalLessons} / {stats.totalQuestions}
          </div>
          <div className="mt-1 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Passages simplified · questions asked
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-light-surface-container-low dark:bg-dark-surface-container rounded border border-light-outline-variant dark:border-dark-outline-variant self-start">
          {(
            [
              { id: "all", label: `All (${accounts.length})` },
              { id: "paid_storage", label: `Paid Storage (${stats.paidAccounts})` },
              { id: "active_today", label: "Active Today" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, or topic..."
            className="w-full h-9 pl-9 pr-3 text-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary dark:focus:border-dark-primary focus:outline-none"
          />
        </div>
      </div>

      {/* Accounts Table */}
      <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                    <div className="h-3 w-44 rounded bg-light-surface-container dark:bg-dark-surface-container" />
                  </div>
                </div>
                <div className="h-3.5 w-24 rounded bg-light-surface-container dark:bg-dark-surface-container" />
              </div>
            ))}
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-7 h-7 mx-auto text-light-on-surface-variant dark:text-dark-on-surface-variant" />
            <div className="font-display text-base font-semibold text-light-on-surface dark:text-dark-on-surface">
              No matching accounts found
            </div>
            <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {accounts.length === 0
                ? "New learners will appear here automatically as soon as they create an account."
                : "Try clearing your search or switching the active filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th className="py-2.5 px-4">Account Holder</th>
                  <th className="py-2.5 px-3">Storage Plan</th>
                  <th className="py-2.5 px-3">Created</th>
                  <th className="py-2.5 px-3">Last Active</th>
                  <th className="py-2.5 px-3 text-right">Lessons</th>
                  <th className="py-2.5 px-3 text-right">Questions</th>
                  <th className="py-2.5 px-3">Latest Passage</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-sm">
                {filteredAccounts.map((acc) => {
                  const isSelf = acc.uid === user.uid;
                  return (
                    <tr
                      key={acc.uid}
                      className="hover:bg-light-surface-container-low/40 dark:hover:bg-dark-surface-container/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          {acc.photoURL ? (
                            <img
                              src={acc.photoURL}
                              alt={acc.displayName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary flex items-center justify-center text-xs font-bold shrink-0">
                              {acc.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                              {acc.displayName}
                              {acc.role === "owner" ? " · Owner" : ""}
                            </div>
                            <div className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                              {acc.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-xs font-semibold">
                        {acc.storagePlan === "pro_storage" ? (
                          <span className="text-light-tertiary dark:text-dark-tertiary font-mono tabular-nums">
                            Pro ·{" "}
                            {formatMinorCurrency(
                              acc.paidAmountMinor || acc.monthlyRateCents,
                              acc.billingCurrency
                            )}
                            /mo
                          </span>
                        ) : (
                          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Free (Unsaved)
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {formatTimestamp(acc.createdAt)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {formatTimestamp(acc.lastActiveAt)}
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-xs font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {acc.lessonsCount}
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-xs font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {acc.questionsCount}
                      </td>

                      <td className="py-3 px-3 max-w-[180px]">
                        <span className="font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant block truncate">
                          {acc.lastLessonTitle || "—"}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            You
                          </span>
                        ) : confirmDeleteUid === acc.uid ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingUid === acc.uid}
                              onClick={() => handleDeleteAccountRecord(acc.uid)}
                              className="text-xs font-semibold text-light-error dark:text-dark-error hover:underline cursor-pointer"
                            >
                              {deletingUid === acc.uid
                                ? "Removing..."
                                : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUid(null)}
                              className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(acc.uid)}
                            title="Remove account record"
                            aria-label={`Remove ${acc.displayName}`}
                            className="p-1.5 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
