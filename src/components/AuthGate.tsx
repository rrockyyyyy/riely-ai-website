import React, { useState } from "react";
import { signInWithPopup } from "firebase/auth";
import {
  AlertCircle,
  BookMarked,
  Check,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  LogIn,
  RotateCcw,
} from "lucide-react";
import { FIREBASE_PROJECT_ID, auth, googleProvider } from "../firebase";

export const AuthGate: React.FC = () => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(
    null
  );
  const [copiedDomain, setCopiedDomain] = useState(false);

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (
        code === "auth/unauthorized-domain" ||
        rawMsg.includes("unauthorized-domain")
      ) {
        setUnauthorizedDomain(window.location.hostname);
        setAuthError(
          `This domain (${window.location.hostname}) is not yet authorized in Firebase Authentication.`
        );
      } else if (code === "auth/popup-closed-by-user") {
        setAuthError(
          "Sign-in window was closed before completing. Please try again."
        );
      } else if (code === "auth/popup-blocked") {
        setAuthError(
          "Your browser blocked the sign-in popup. Please allow popups for this site and click again."
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : "Could not sign in right now."
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <section className="max-w-5xl mx-auto w-full py-6 md:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Editorial Introduction */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <h1 className="font-display text-3xl md:text-[42px] md:leading-[50px] font-bold tracking-[-0.02em] text-light-on-surface dark:text-dark-on-surface text-balance">
            Read anything clearly, with your own personal professor.
          </h1>
          <p className="font-prose text-[18px] md:text-[19px] leading-[30px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
            Create an account or sign in to paste complex articles, listen at your own pace, uncover meanings for unfamiliar words, and ask questions mid-lecture.
          </p>

          <div className="flex flex-col gap-3 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center gap-3">
              <RotateCcw
                className="w-5 h-5 text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Listen with rewind, fast-forward, speed, and loop controls
              </span>
            </div>
            <div className="flex items-center gap-3">
              <BookMarked
                className="w-5 h-5 text-light-secondary dark:text-dark-secondary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Complicated words highlighted automatically with plain definitions
              </span>
            </div>
            <div className="flex items-center gap-3">
              <GraduationCap
                className="w-5 h-5 text-light-tertiary dark:text-dark-tertiary shrink-0"
                aria-hidden="true"
              />
              <span className="font-prose text-base text-light-on-surface dark:text-dark-on-surface">
                Interrupt the speech anytime to ask your instructor
              </span>
            </div>
          </div>
        </div>

        {/* Right Sign-In / Account Creation Card */}
        <div className="lg:col-span-5">
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 md:p-8 flex flex-col gap-5">
            <div className="space-y-1.5 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
              <h2 className="font-display text-xl font-semibold text-light-on-surface dark:text-dark-on-surface">
                Create an account to begin
              </h2>
              <p className="font-prose text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Access to Riely&apos;s audio reader and AI professor requires a signed-in account.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded border border-light-error dark:border-dark-error bg-light-surface-container dark:bg-dark-surface-container p-3.5 space-y-2.5 text-xs text-light-error dark:text-dark-error"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>

                {unauthorizedDomain && (
                  <div className="pt-2 border-t border-light-error/30 dark:border-dark-error/30 space-y-2 text-light-on-surface dark:text-dark-on-surface">
                    <p className="font-prose leading-relaxed">
                      Add this domain under{" "}
                      <strong>
                        Firebase Console → Authentication → Settings → Authorized domains
                      </strong>
                      :
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 truncate font-mono text-[11px] px-2 py-1.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant">
                        {unauthorizedDomain}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyDomain}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-[11px] font-semibold hover:border-light-primary cursor-pointer shrink-0"
                      >
                        {copiedDomain ? (
                          <>
                            <Check className="w-3 h-3 text-light-tertiary dark:text-dark-tertiary" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <a
                      href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-light-secondary dark:text-dark-secondary hover:underline"
                    >
                      <span>Open Firebase Authorized Domains</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded bg-light-primary hover:bg-light-primary-container disabled:opacity-60 text-light-on-primary dark:bg-dark-primary dark:hover:bg-dark-primary-container dark:text-dark-on-primary text-sm font-semibold transition-colors cursor-pointer"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Connecting your account...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <p className="font-prose text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              New visitors are registered automatically on first sign-in so your study session and account remain verified.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
