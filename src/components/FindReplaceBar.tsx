import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, Replace, X } from "lucide-react";

interface FindReplaceBarProps {
  open: boolean;
  initialReplaceExpanded: boolean;
  matchCount: number;
  currentIndex: number;
  onQueryChange: (query: string, replaceWith: string, caseSensitive: boolean) => void;
  onFindNext: () => void;
  onFindPrev: () => void;
  onReplaceCurrent: (replaceWith: string) => void;
  onReplaceAll: (replaceWith: string) => void;
  onClose: () => void;
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  open,
  initialReplaceExpanded,
  matchCount,
  currentIndex,
  onQueryChange,
  onFindNext,
  onFindPrev,
  onReplaceCurrent,
  onReplaceAll,
  onClose,
}) => {
  const [query, setQuery] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [showReplace, setShowReplace] = useState(initialReplaceExpanded);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setShowReplace(initialReplaceExpanded);
  }, [initialReplaceExpanded]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    onQueryChange(query, replaceWith, caseSensitive);
  }, [open, query, replaceWith, caseSensitive, onQueryChange]);

  if (!open) return null;

  return (
    <div className="inkmark-findbar" role="dialog" aria-label="查找与替换">
      <div className="inkmark-findbar-row">
        <button
          type="button"
          className="inkmark-icon-btn"
          title="展开 / 收起替换"
          onClick={() => setShowReplace((v) => !v)}
        >
          {showReplace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <input
          ref={inputRef}
          type="text"
          className="inkmark-find-input"
          placeholder="查找..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) onFindPrev();
              else onFindNext();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
          }}
        />
        <span className="inkmark-find-count">
          {query ? (matchCount > 0 ? `${currentIndex + 1}/${matchCount}` : "无结果") : ""}
        </span>
        <button
          type="button"
          className={`inkmark-case-toggle ${caseSensitive ? "is-active" : ""}`}
          title="区分大小写"
          onClick={() => setCaseSensitive((v) => !v)}
        >
          Aa
        </button>
        <button
          type="button"
          className="inkmark-icon-btn"
          title="上一个 (Shift+Enter)"
          onClick={onFindPrev}
        >
          <ChevronUp size={14} />
        </button>
        <button
          type="button"
          className="inkmark-icon-btn"
          title="下一个 (Enter)"
          onClick={onFindNext}
        >
          <ChevronDown size={14} />
        </button>
        <button type="button" className="inkmark-icon-btn" title="关闭 (Esc)" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      {showReplace && (
        <div className="inkmark-findbar-row is-replace">
          <span className="inkmark-find-spacer">
            <Replace size={13} />
          </span>
          <input
            type="text"
            className="inkmark-find-input"
            placeholder="替换为..."
            value={replaceWith}
            onChange={(e) => setReplaceWith(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onReplaceCurrent(replaceWith);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
          />
          <button
            type="button"
            className="inkmark-btn-ghost"
            onClick={() => onReplaceCurrent(replaceWith)}
          >
            替换
          </button>
          <button
            type="button"
            className="inkmark-btn-ghost"
            onClick={() => onReplaceAll(replaceWith)}
          >
            全部替换
          </button>
        </div>
      )}
    </div>
  );
};
