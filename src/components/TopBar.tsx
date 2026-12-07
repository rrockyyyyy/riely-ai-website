import React from "react";
import { BookOpen } from "lucide-react";

interface TopBarProps {
  isAuthenticated: boolean;
  isOwner: boolean;
  onNavigate: (
    target: "studio" | "vocabulary" | "professor" | "samples" | "owner"
  ) => void;
  onNewPassage: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  isAuthenticated,
  isOwner,
  onNavigate,
  onNewPassage,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
      <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("studio");
          }}
          className="inline-flex items-center gap-2.5 text-light-on-surface dark:text-dark-on-surface whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-light-primary"
        >
          <span className="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight">
            Riely
          </span>
        </a>

        {isAuthenticated ? (
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            <button
              type="button"
              onClick={() => onNavigate("studio")}
              className="hover:text-light-primary dark:hover:text-dark-primary hover:underline underline-offset-4 transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reading Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate("vocabulary")}
              className="hover:text-light-primary dark:hover:text-dark-primary hover:underline underline-offset-4 transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Word Guide
            </button>
            <button
              type="button"
              onClick={() => onNavigate("professor")}
              className="hover:text-light-primary dark:hover:text-dark-primary hover:underline underline-offset-4 transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask Professor
            </button>
            <button
              type="button"
              onClick={() => onNavigate("samples")}
              className="hover:text-light-primary dark:hover:text-dark-primary hover:underline underline-offset-4 transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sample Texts
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => onNavigate("owner")}
                className="text-light-primary dark:text-dark-primary hover:underline underline-offset-4 transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Accounts Dashboard
              </button>
            )}
          </nav>
        ) : (
          <div className="hidden md:block" />
        )}

        <div className="flex items-center shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onNewPassage}
              className="px-4 py-2 text-sm font-semibold rounded bg-light-primary hover:bg-light-primary-container text-light-on-primary dark:bg-dark-primary dark:hover:bg-dark-primary-container dark:text-dark-on-primary dark:hover:text-dark-on-primary-container transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
            >
              Paste New Text
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 text-sm font-semibold rounded bg-light-primary hover:bg-light-primary-container text-light-on-primary dark:bg-dark-primary dark:hover:bg-dark-primary-container dark:text-dark-on-primary dark:hover:text-dark-on-primary-container transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account Required
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
