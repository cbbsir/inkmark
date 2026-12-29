import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Search } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { FileTreeNode } from "../types";

interface QuickOpenItem {
  key: string;
  title: string;
  subtitle: string;
  tabId?: string;
  path?: string;
  isOpenTab: boolean;
  dirty?: boolean;
}

function flattenFiles(nodes: FileTreeNode[], acc: FileTreeNode[] = []): FileTreeNode[] {
  for (const node of nodes) {
    if (node.isDir) {
      if (node.children) flattenFiles(node.children, acc);
    } else {
      acc.push(node);
    }
  }
  return acc;
}

function getRelativeSubtitle(fullPath: string, workspacePath: string | null): string {
  if (workspacePath) {
    const normalizedRoot = workspacePath.replace(/\/$/, "");
    if (fullPath.startsWith(`${normalizedRoot}/`)) {
      return fullPath.slice(normalizedRoot.length + 1);
    }
  }
  return fullPath;
}

/**
 * Compute fuzzy / substring match score. Returns -1 if no match.
 * Higher score means better match.
 */
function scoreMatch(query: string, title: string, subtitle: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;

  const t = title.toLowerCase();
  const s = subtitle.toLowerCase();

  // Direct substring matches are strongly preferred
  const titleIdx = t.indexOf(q);
  if (titleIdx >= 0) {
    return 1000 - titleIdx * 4 - (t.length - q.length);
  }

  const subIdx = s.indexOf(q);
  if (subIdx >= 0) {
    return 700 - subIdx * 2 - (s.length - q.length);
  }

  // Fuzzy subsequence match on combined target
  const target = `${t} ${s}`;
  let qi = 0;
  let score = 300;
  let streak = 0;

  for (let ti = 0; ti < target.length && qi < q.length; ti++) {
    if (target[ti] === q[qi]) {
      streak += 1;
      score += 12 + streak * 6;
      if (ti === 0 || target[ti - 1] === "/" || target[ti - 1] === "-" || target[ti - 1] === "_" || target[ti - 1] === " ") {
        score += 15;
      }
      qi += 1;
    } else {
      streak = 0;
      score -= 1;
    }
  }

  return qi === q.length ? Math.max(1, score) : -1;
}

export const QuickOpenModal: React.FC = () => {
  const visible = useAppStore((s) => s.quickOpenVisible);
  const setQuickOpenVisible = useAppStore((s) => s.setQuickOpenVisible);
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const fileTree = useAppStore((s) => s.fileTree);
  const workspacePath = useAppStore((s) => s.workspacePath);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openFileByPath = useAppStore((s) => s.openFileByPath);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const allItems = useMemo<QuickOpenItem[]>(() => {
    const items: QuickOpenItem[] = [];
    const seenPaths = new Set<string>();

    // Open tabs first (active tab slightly prioritized naturally)
    for (const tab of tabs) {
      if (tab.path) seenPaths.add(tab.path);
      items.push({
        key: `tab:${tab.id}`,
        title: tab.title,
        subtitle: tab.path
          ? getRelativeSubtitle(tab.path, workspacePath)
          : "未保存的草稿",
        tabId: tab.id,
        path: tab.path ?? undefined,
        isOpenTab: true,
        dirty: tab.dirty,
      });
    }

    // All workspace Markdown files
    const wsFiles = flattenFiles(fileTree);
    for (const f of wsFiles) {
      if (seenPaths.has(f.path)) continue;
      seenPaths.add(f.path);
      items.push({
        key: `file:${f.path}`,
        title: f.name,
        subtitle: getRelativeSubtitle(f.path, workspacePath),
        path: f.path,
        isOpenTab: false,
      });
    }

    return items;
  }, [tabs, fileTree, workspacePath]);

  const filteredItems = useMemo(() => {
    if (!query.trim()) return allItems;
    const scored: Array<{ item: QuickOpenItem; score: number }> = [];
    for (const item of allItems) {
      const score = scoreMatch(query, item.title, item.subtitle);
      if (score >= 0) {
        scored.push({
          item,
          score: score + (item.isOpenTab ? 25 : 0),
        });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((entry) => entry.item);
  }, [allItems, query]);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [visible]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!visible) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-quickopen-idx="${selectedIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, visible]);

  if (!visible) return null;

  const handleSelect = (item: QuickOpenItem) => {
    setQuickOpenVisible(false);
    if (item.tabId) {
      setActiveTab(item.tabId);
    } else if (item.path) {
      void openFileByPath(item.path);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setQuickOpenVisible(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex(
          (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
        );
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredItems[selectedIndex];
      if (target) handleSelect(target);
    }
  };

  return (
    <div
      className="inkmark-quickopen-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="快速打开文件"
      onClick={() => setQuickOpenVisible(false)}
    >
      <div
        className="inkmark-quickopen-modal"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="inkmark-quickopen-input-wrap">
          <Search size={15} className="inkmark-quickopen-search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="inkmark-quickopen-input"
            placeholder="输入文件名或路径以快速切换..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="inkmark-kbd">Esc</kbd>
        </div>

        <div className="inkmark-quickopen-list" ref={listRef} role="listbox">
          {filteredItems.length === 0 ? (
            <div className="inkmark-quickopen-empty">未找到匹配的文件或标签页</div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isCurrent = item.tabId === activeTabId;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-quickopen-idx={idx}
                  className={`inkmark-quickopen-item ${isSelected ? "is-selected" : ""}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(item)}
                >
                  <FileText size={14} className="inkmark-quickopen-file-icon" />
                  <div className="inkmark-quickopen-item-text">
                    <span className="inkmark-quickopen-title">
                      {item.title}
                      {item.dirty && <span className="inkmark-quickopen-dirty" />}
                    </span>
                    <span className="inkmark-quickopen-subtitle">{item.subtitle}</span>
                  </div>
                  {item.isOpenTab && (
                    <span className="inkmark-quickopen-badge">
                      {isCurrent ? "当前" : "已打开"}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="inkmark-quickopen-footer">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  );
};
