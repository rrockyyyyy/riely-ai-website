import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  CreditCard,
  IndianRupee,
  Loader2,
  Lock,
  Tag,
  X,
} from "lucide-react";
import { BillingCurrency, BillingStatus } from "../types";
import { formatMinorCurrency } from "../utils/currency";

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (
    event: "payment.failed",
    handler: (resp: RazorpayFailureResponse) => void
  ) => void;
}

type RazorpayConstructor = new (options: {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpayCheckoutResponse) => void;
  modal?: { ondismiss?: () => void };
}) => RazorpayInstance;

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    const win = window as unknown as { Razorpay?: RazorpayConstructor };
    if (win.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface StorageCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  billing: BillingStatus;
  userEmail: string;
  userName: string;
  onGetAuthToken: () => Promise<string>;
  onSubscriptionActivated: (
    monthlyRateCents: number,
    billingCurrency: BillingCurrency,
    paidAmountMinor: number,
    discountApplied: boolean,
    razorpayPaymentId: string
  ) => Promise<void>;
  onSubscriptionCanceled: () => Promise<void>;
}

export const StorageCheckoutModal: React.FC<StorageCheckoutModalProps> = ({
  isOpen,
  onClose,
  billing,
  userEmail,
  userName,
  onGetAuthToken,
  onSubscriptionActivated,
  onSubscriptionCanceled,
}) => {
  const [applyDiscount, setApplyDiscount] = useState<boolean>(true);
  const [currency, setCurrency] = useState<BillingCurrency>("USD");
  const [promoInput, setPromoInput] = useState<string>("");
  const [promoAppliedText, setPromoAppliedText] = useState<string | null>(
    "Discount applied: 55% off ($2.25/month instead of $5.00)"
  );
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isCanceling, setIsCanceling] = useState<boolean>(false);
  const [confirmCancel, setConfirmCancel] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const standardMinor =
    currency === "INR"
      ? billing.pricing.standardInrPaise
      : billing.pricing.standardUsdCents;
  const discountMinor =
    currency === "INR"
      ? billing.pricing.discountInrPaise
      : billing.pricing.discountUsdCents;

  const selectedMinor = applyDiscount ? discountMinor : standardMinor;
  const selectedLabel = formatMinorCurrency(selectedMinor, currency);
  const standardLabel = formatMinorCurrency(standardMinor, currency);
  const discountLabel = formatMinorCurrency(discountMinor, currency);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (
      code === "SAVE55" ||
      code === "RIELY" ||
      code === "LECTORA" ||
      code === "DISCOUNT" ||
      code === "SAVE" ||
      code === "SAVE10"
    ) {
      setApplyDiscount(true);
      setPromoAppliedText(
        `Code ${code} applied: ${discountLabel}/month (55% off)`
      );
      setErrorMsg(null);
    } else {
      setErrorMsg(
        'Try promo code "SAVE55" or select the Discounted Monthly card directly.'
      );
    }
  };

  const handleStartRazorpay = async () => {
    setErrorMsg(null);
    setIsProcessing(true);

    try {
      const [token, scriptLoaded] = await Promise.all([
        onGetAuthToken(),
        loadRazorpayCheckoutScript(),
      ]);

      if (!scriptLoaded) {
        throw new Error(
          "Could not load Razorpay Checkout script. Please check your connection and try again."
        );
      }

      const win = window as unknown as { Razorpay?: RazorpayConstructor };
      if (!win.Razorpay) {
        throw new Error("Razorpay Checkout is unavailable in this browser.");
      }

      const orderResp = await fetch("/api/billing/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ applyDiscount, currency }),
      });
      const orderData = await orderResp.json();
      if (!orderResp.ok) {
        throw new Error(
          orderData.error || "Could not create Razorpay payment order."
        );
      }

      const rzp = new win.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "Riely",
        description: applyDiscount
          ? "Monthly Chat Storage (Discounted Plan)"
          : "Monthly Chat Storage (Standard Plan)",
        order_id: orderData.orderId,
        prefill: {
          name: userName || undefined,
          email: userEmail || undefined,
        },
        theme: {
          color: "#780026",
        },
        handler: async (rzpResp) => {
          try {
            const freshToken = await onGetAuthToken();
            const verifyResp = await fetch("/api/billing/verify-payment", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${freshToken}`,
              },
              body: JSON.stringify(rzpResp),
            });
            const verifyData = await verifyResp.json();
            if (!verifyResp.ok) {
              throw new Error(
                verifyData.error || "Razorpay payment verification failed."
              );
            }
            await onSubscriptionActivated(
              Number(verifyData.monthlyRateCents),
              verifyData.billingCurrency === "INR" ? "INR" : "USD",
              Number(verifyData.paidAmountMinor),
              Boolean(verifyData.discountApplied),
              String(verifyData.razorpayPaymentId || rzpResp.razorpay_payment_id)
            );
            setIsProcessing(false);
            onClose();
          } catch (err) {
            setIsProcessing(false);
            setErrorMsg(
              err instanceof Error
                ? err.message
                : "Payment succeeded, but verification failed."
            );
          }
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
          },
        },
      });

      rzp.on("payment.failed", (failure) => {
        setIsProcessing(false);
        setErrorMsg(
          failure?.error?.description ||
            "Payment was not completed. You can try again anytime."
        );
      });

      rzp.open();
    } catch (err) {
      setIsProcessing(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to open Razorpay payment gateway."
      );
    }
  };

  const handleCancelSubscription = async () => {
    setErrorMsg(null);
    setIsCanceling(true);
    try {
      const token = await onGetAuthToken();
      const resp = await fetch("/api/billing/cancel-subscription", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not cancel plan.");
      }
      await onSubscriptionCanceled();
      setConfirmCancel(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to cancel storage plan."
      );
    } finally {
      setIsCanceling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="storage-modal-title"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-xl w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <h2
              id="storage-modal-title"
              className="font-display text-xl font-bold text-light-on-surface dark:text-dark-on-surface"
            >
              Riely Chat Storage · Razorpay
            </h2>
            <p className="mt-1 font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Save your reading lessons and personal professor conversations across logins.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded border border-light-error dark:border-dark-error bg-light-surface-container dark:bg-dark-surface-container p-3 flex items-start gap-2.5 text-xs text-light-error dark:text-dark-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {billing.hasStoragePlan ? (
          <div className="space-y-4">
            <div className="rounded border border-light-tertiary dark:border-dark-tertiary bg-light-surface-container-low dark:bg-dark-surface-container p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-light-tertiary dark:text-dark-tertiary">
                  Chat Storage Active
                </span>
                <span className="font-mono text-sm font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatMinorCurrency(
                    billing.paidAmountMinor || billing.monthlyRateCents,
                    billing.billingCurrency
                  )}{" "}
                  / month
                  {billing.billingCurrency === "INR" && (
                    <span className="text-xs font-normal text-light-on-surface-variant ml-1.5">
                      (${(billing.monthlyRateCents / 100).toFixed(2)} USD)
                    </span>
                  )}
                </span>
              </div>
              <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Your lessons and Professor Q&amp;A threads are saved automatically.
                {billing.discountApplied ? " (55% launch discount applied.)" : ""}
              </p>
              {billing.razorpayPaymentId && (
                <div className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  Razorpay Payment ID: {billing.razorpayPaymentId}
                </div>
              )}
            </div>

            {confirmCancel ? (
              <div className="rounded border border-light-error dark:border-dark-error p-4 space-y-3">
                <p className="font-prose text-sm text-light-on-surface dark:text-dark-on-surface">
                  Canceling locks saving new chats immediately. Continue?
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isCanceling}
                    onClick={handleCancelSubscription}
                    className="px-3.5 py-2 text-xs font-semibold rounded bg-light-error text-white hover:opacity-90 cursor-pointer"
                  >
                    {isCanceling ? "Canceling..." : "Confirm Cancelation"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="px-3 py-2 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline cursor-pointer"
                  >
                    Keep Plan
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="text-xs font-semibold text-light-error dark:text-dark-error hover:underline cursor-pointer"
                >
                  Cancel Monthly Plan
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold rounded bg-light-primary text-light-on-primary cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {!billing.configured && (
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-3.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  Razorpay setup pending:
                </strong>{" "}
                Add <code className="font-mono">RAZORPAY_KEY_ID</code> and{" "}
                <code className="font-mono">RAZORPAY_KEY_SECRET</code> in{" "}
                <strong>Settings &gt; Secrets</strong> to activate live Razorpay Checkout. Without a storage plan, chats remain temporary and will not be saved.
              </div>
            )}

            {/* Currency Toggle: USD ($) vs INR (₹ Indian Rupees) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 bg-light-surface-container-low dark:bg-dark-surface-container rounded border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    setCurrency("USD");
                    if (applyDiscount) {
                      setPromoAppliedText(
                        "Discount applied: 55% off ($2.25/month instead of $5.00)"
                      );
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                    currency === "USD"
                      ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  USD ($)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrency("INR");
                    const inrDisc = formatMinorCurrency(
                      billing.pricing.discountInrPaise,
                      "INR"
                    );
                    const inrStd = formatMinorCurrency(
                      billing.pricing.standardInrPaise,
                      "INR"
                    );
                    if (applyDiscount) {
                      setPromoAppliedText(
                        `Discount applied: 55% off (${inrDisc}/month instead of ${inrStd})`
                      );
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                    currency === "INR"
                      ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  <IndianRupee className="w-3 h-3" />
                  <span>INR (Indian Rupees)</span>
                </button>
              </div>

              <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                1 USD = ₹{billing.inrPerUsd.toFixed(2)}
              </span>
            </div>

            {/* Pricing Plan Cards: $5.00 Standard vs $2.25 Discounted (with INR conversion) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setApplyDiscount(false);
                  setPromoAppliedText(null);
                }}
                className={`text-left rounded border p-4 transition-colors cursor-pointer ${
                  !applyDiscount
                    ? "border-light-primary dark:border-dark-primary bg-light-surface-container-low dark:bg-dark-surface-container"
                    : "border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container-low/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Standard Storage
                  </span>
                  <span className="font-mono text-base font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {standardLabel}/mo
                  </span>
                </div>
                <p className="mt-1.5 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {currency === "INR"
                    ? "Regular monthly rate ($5.00 USD converted to Indian Rupees)."
                    : "Regular monthly rate for unlimited saved chats and lessons."}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setApplyDiscount(true);
                  setPromoAppliedText(
                    `Discount applied: 55% off (${discountLabel}/month instead of ${standardLabel})`
                  );
                }}
                className={`text-left rounded border p-4 transition-colors cursor-pointer ${
                  applyDiscount
                    ? "border-light-primary dark:border-dark-primary bg-light-surface-container-low dark:bg-dark-surface-container"
                    : "border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container-low/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-light-primary dark:text-dark-primary">
                    Discounted Monthly
                  </span>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-mono text-xs line-through text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {standardLabel}
                    </span>
                    <span className="font-mono text-base font-bold text-light-primary dark:text-dark-primary">
                      {discountLabel}/mo
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {currency === "INR"
                    ? "55% off ($2.25 USD) — pay via UPI, RuPay, Cards, or NetBanking."
                    : "55% off regular price — save all chats & professor Q&A."}
                </p>
              </button>
            </div>

            {/* Promo code input */}
            <form onSubmit={handleApplyPromo} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Optional promo code (e.g. SAVE55)"
                  className="w-full h-9 pl-8 pr-3 text-xs rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3 text-xs font-semibold rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                Apply
              </button>
            </form>

            {promoAppliedText && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-light-tertiary dark:text-dark-tertiary">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{promoAppliedText}</span>
              </div>
            )}

            {/* What's included vs Free */}
            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface font-semibold">
                <Lock className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
                <span>Why upgrade? Without Chat Storage, conversations are temporary</span>
              </div>
              <p className="font-prose text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                Free accounts can read and ask questions in the current session, but chats are not saved when you leave or refresh. Pay securely via Razorpay (UPI, Cards, NetBanking, Wallets) to save every passage and Q&amp;A thread.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline cursor-pointer"
              >
                Stay on Free (Unsaved)
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleStartRazorpay}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary hover:bg-light-primary-container disabled:opacity-60 text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-sm font-semibold transition-colors cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Opening Razorpay...</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    <span>Pay {selectedLabel}/mo via Razorpay</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
