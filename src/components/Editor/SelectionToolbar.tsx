import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Quote,
  Strikethrough,
} from "lucide-react";
import type { FormatAction } from "./MilkdownEditor";

export interface SelectionToolbarProps {
  enabled: boolean;
  proseContainerRef: React.RefObject<HTMLDivElement | null>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onFormat: (action: FormatAction) => void;
}

interface ToolbarPos {
  top: number;
  left: number;
  placement: "above" | "below";
}

interface ToolbarItem {
  action: FormatAction;
  label: string;
  icon: React.ReactNode;
  dividerAfter?: boolean;
}

const TOOLBAR_ITEMS: ToolbarItem[] = [
  { action: "fmt_h1", label: "标题 1", icon: <Heading1 size={14} /> },
  { action: "fmt_h2", label: "标题 2", icon: <Heading2 size={14} /> },
  { action: "fmt_h3", label: "标题 3", icon: <Heading3 size={14} />, dividerAfter: true },
  { action: "fmt_bold", label: "加粗", icon: <Bold size={14} /> },
  { action: "fmt_italic", label: "斜体", icon: <Italic size={14} /> },
  { action: "fmt_strike", label: "删除线", icon: <Strikethrough size={14} /> },
  { action: "fmt_code", label: "行内代码", icon: <Code size={14} /> },
  { action: "fmt_quote", label: "引用", icon: <Quote size={14} /> },
];

const EXCLUDED_SELECTOR =
  ".milkdown-code-block, .inkmark-diagram-block, .cm-editor, .inkmark-selection-toolbar, .inkmark-slash-menu, .inkmark-table-toolbar, input, textarea";

function getElementFromNode(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  enabled,
  proseContainerRef,
  scrollContainerRef,
  onFormat,
}) => {
  const [pos, setPos] = useState<ToolbarPos | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const computePosition = useCallback(() => {
    if (!enabled) {
      setPos(null);
      return;
    }

    const proseEl = proseContainerRef.current;
    if (!proseEl) {
      setPos(null);
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPos(null);
      return;
    }

    const selectedText = sel.toString();
    if (!selectedText || selectedText.trim().length === 0) {
      setPos(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const startEl = getElementFromNode(range.startContainer);
    const endEl = getElementFromNode(range.endContainer);
    const commonEl = getElementFromNode(range.commonAncestorContainer);

    const proseMirrorEl = proseEl.querySelector(".ProseMirror") ?? proseEl;
    if (
      !startEl ||
      !endEl ||
      !proseMirrorEl.contains(startEl) ||
      !proseMirrorEl.contains(endEl)
    ) {
      setPos(null);
      return;
    }

    if (
      startEl.closest(EXCLUDED_SELECTOR) ||
      endEl.closest(EXCLUDED_SELECTOR) ||
      commonEl?.closest(EXCLUDED_SELECTOR)
    ) {
      setPos(null);
      return;
    }

    let rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      const firstRect = range.getClientRects()[0];
      if (!firstRect) {
        setPos(null);
        return;
      }
      rect = firstRect;
    }

    // Ensure selection is actually within the visible scroll viewport
    const scrollEl = scrollContainerRef.current;
    if (scrollEl) {
      const scrollRect = scrollEl.getBoundingClientRect();
      if (rect.bottom < scrollRect.top || rect.top > scrollRect.bottom) {
        setPos(null);
        return;
      }
    }

    const estimatedHalfWidth = (toolbarRef.current?.offsetWidth ?? 276) / 2;
    const toolbarHeight = toolbarRef.current?.offsetHeight ?? 36;
    const rawCenterX = rect.left + rect.width / 2;
    const minLeft = estimatedHalfWidth + 12;
    const maxLeft = Math.max(minLeft, window.innerWidth - estimatedHalfWidth - 12);
    const clampedLeft = Math.min(Math.max(rawCenterX, minLeft), maxLeft);

    const spaceAbove = rect.top - 44;
    if (spaceAbove >= toolbarHeight + 10) {
      setPos({
        top: rect.top - toolbarHeight - 10,
        left: clampedLeft,
        placement: "above",
      });
    } else {
      setPos({
        top: rect.bottom + 10,
        left: clampedLeft,
        placement: "below",
      });
    }
  }, [enabled, proseContainerRef, scrollContainerRef]);

  const scheduleUpdate = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      computePosition();
    });
  }, [computePosition]);

  useEffect(() => {
    if (!enabled) {
      setPos(null);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPos(null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Escape") return;
      scheduleUpdate();
    };

    const onScrollOrResize = () => {
      setPos(null);
    };

    document.addEventListener("selectionchange", scheduleUpdate);
    document.addEventListener("mouseup", scheduleUpdate);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScrollOrResize);

    const scroller = scrollContainerRef.current;
    scroller?.addEventListener("scroll", onScrollOrResize, { passive: true });

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.removeEventListener("selectionchange", scheduleUpdate);
      document.removeEventListener("mouseup", scheduleUpdate);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScrollOrResize);
      scroller?.removeEventListener("scroll", onScrollOrResize);
    };
  }, [enabled, scheduleUpdate, scrollContainerRef]);

  if (!enabled || !pos) return null;

  return (
    <div
      ref={toolbarRef}
      className={`inkmark-selection-toolbar is-${pos.placement}`}
      role="toolbar"
      aria-label="选区格式工具栏"
      style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {TOOLBAR_ITEMS.map((item) => (
        <React.Fragment key={item.action}>
          <button
            type="button"
            className="inkmark-selection-btn"
            title={item.label}
            aria-label={item.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onFormat(item.action);
              scheduleUpdate();
            }}
          >
            {item.icon}
          </button>
          {item.dividerAfter && <span className="inkmark-selection-sep" aria-hidden="true" />}
        </React.Fragment>
      ))}
    </div>
  );
};
