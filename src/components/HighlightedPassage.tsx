import React, { useMemo } from "react";
import { VocabularyItem } from "../types";

interface HighlightedPassageProps {
  text: string;
  vocabulary: VocabularyItem[];
  activeWord: string | null;
  onSelectWord: (item: VocabularyItem) => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const HighlightedPassage: React.FC<HighlightedPassageProps> = ({
  text,
  vocabulary,
  activeWord,
  onSelectWord,
}) => {
  const parts = useMemo(() => {
    if (!vocabulary.length || !text) {
      return [{ text, vocab: null as VocabularyItem | null }];
    }

    const sorted = [...vocabulary]
      .filter((v) => v.word && v.word.trim().length > 1)
      .sort((a, b) => b.word.length - a.word.length);

    if (!sorted.length) {
      return [{ text, vocab: null as VocabularyItem | null }];
    }

    const vocabLookup = new Map<string, VocabularyItem>();
    for (const v of sorted) {
      vocabLookup.set(v.word.toLowerCase(), v);
    }

    const pattern = sorted.map((v) => escapeRegExp(v.word)).join("|");
    const regex = new RegExp(`\\b(${pattern})\\b`, "gi");

    const result: Array<{ text: string; vocab: VocabularyItem | null }> = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result.push({
          text: text.slice(lastIndex, match.index),
          vocab: null,
        });
      }
      const matchedText = match[0];
      const vocabItem = vocabLookup.get(matchedText.toLowerCase()) || null;
      result.push({
        text: matchedText,
        vocab: vocabItem,
      });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      result.push({
        text: text.slice(lastIndex),
        vocab: null,
      });
    }

    return result;
  }, [text, vocabulary]);

  return (
    <span>
      {parts.map((part, idx) => {
        if (!part.vocab) {
          return <React.Fragment key={idx}>{part.text}</React.Fragment>;
        }
        const isActive =
          activeWord?.toLowerCase() === part.vocab.word.toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectWord(part.vocab!);
            }}
            title={`Click to see meaning of "${part.vocab.word}"`}
            className={`vocab-highlight inline font-inherit text-left align-baseline ${
              isActive ? "vocab-highlight-active" : ""
            }`}
          >
            {part.text}
          </button>
        );
      })}
    </span>
  );
};
